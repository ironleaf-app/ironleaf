// SPDX-License-Identifier: AGPL-3.0-or-later
// The phone's sync (docs/SYNC.md § Objects and protocol): the same change log, compare-and-swap and sealing as a PC's
// engine (src/main/sync/engine.ts), shaped for a phone. A phone keeps no folder to scan: it pulls the change log into an
// index of the vault's files, fetches the notes' text (attachments only when opened), and sends the changes made here
// from an outbox. Each change in the outbox is applied to the latest version as it is sent, so a tick made on the train
// lands on whatever the PCs wrote meanwhile; a slot someone changed first answers "conflict", the phone pulls and tries
// again. Nothing leaves the outbox until the server has it.

import { CHUNK_BYTES, SyncHttpError, type ChangeOut, type DeleteMeta, type FileMeta, type Meta, type SyncApi } from '../../../src/main/sync/protocol';
import { concat, fromHex, fromUtf8, random, toHex, utf8 } from './bytes';
import { sha256hex, Tampered, type VaultKeys } from './crypto';
import type { TeamKeyRing } from './team-keys';
import { applyOp, freePath } from './ops';
import type { Entry, Op, PhoneStore } from './store';

export type SyncKeys = VaultKeys | TeamKeyRing;

export class ReadOnlyVaultError extends Error {
  constructor(message = 'This shared space is view-only. Viewers can read notes, not change them.') {
    super(message);
    this.name = 'ReadOnlyVaultError';
  }
}

/** Notes fetched as soon as they're known (bigger ones and every attachment wait until they're opened). */
export const NOTE_FETCH_MAX = 2 * 1024 * 1024;
const PULL_LIMIT = 500;

export const safeRel = (rel: unknown): rel is string =>
  typeof rel === 'string' &&
  rel.length > 0 &&
  rel.length < 1024 &&
  !rel.startsWith('/') &&
  !rel.includes('\\') &&
  !rel.split('/').some((s) => s === '..' || s === '' || s === '.') &&
  !/[\u0000-\u001f]/.test(rel) &&
  !/^[A-Za-z]:/.test(rel);

export const isNote = (path: string) => /\.md$/i.test(path);

export interface PhoneSyncDeps {
  api: SyncApi;
  keys: SyncKeys;
  store: PhoneStore;
  device: string;
  /** Viewers of a team space stay strictly read-only. */
  readOnly?: boolean | (() => boolean);
  /** Team space key epoch, if applicable. */
  epoch?: number;
  now?(): number;
  /** Something the screens show changed (files, the outbox). */
  changed?(): void;
}

export interface PushResult {
  sent: number;
  waiting: number;
  /** Changes that could no longer apply (a task changed elsewhere): what to tell the person. */
  dropped: string[];
}

export class PhoneSync {
  /** By slot. */
  readonly entries = new Map<string, Entry>();
  /** Live files by lower-cased path. */
  private byPath = new Map<string, Entry>();
  private outbox: Op[] = [];
  cursor = 0;
  rejected = 0;
  private loaded = false;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly d: PhoneSyncDeps) {}

  private get vid() {
    return this.d.keys.vaultId;
  }
  private now() {
    return this.d.now?.() ?? Date.now();
  }
  isReadOnly(): boolean {
    return typeof this.d.readOnly === 'function' ? this.d.readOnly() : !!this.d.readOnly;
  }
  private epoch(): number | undefined {
    if (this.d.epoch !== undefined) return this.d.epoch;
    return 'epoch' in this.d.keys ? this.d.keys.epoch : undefined;
  }

  async load(): Promise<void> {
    if (this.loaded) return;
    this.cursor = (await this.d.store.get<number>('cursor')) ?? 0;
    for (const e of await this.d.store.entries()) this.index(e);
    this.outbox = await this.d.store.ops();
    this.loaded = true;
  }

  private index(e: Entry) {
    const old = this.entries.get(e.slot);
    if (old) this.byPath.delete(old.path.toLowerCase());
    this.entries.set(e.slot, e);
    if (e.sha !== null) this.byPath.set(e.path.toLowerCase(), e);
  }

  // ---- What the screens read ------------------------------------------------------------------------------------

  /** Every file as the phone sees it: the server's, with the outbox's new and edited files on top. */
  files(): { path: string; size: number; mtime: number; pending: boolean }[] {
    const out = new Map<string, { path: string; size: number; mtime: number; pending: boolean }>();
    for (const e of this.byPath.values()) out.set(e.path.toLowerCase(), { path: e.path, size: e.size, mtime: e.mtime, pending: false });
    for (const op of this.outbox) {
      const low = op.path.toLowerCase();
      const had = out.get(low);
      if (op.kind === 'create') out.set(low, { path: op.path, size: op.bytes.length, mtime: op.at, pending: true });
      else if (op.kind === 'write') out.set(low, { path: had?.path ?? op.path, size: utf8(op.text).length, mtime: Math.max(had?.mtime ?? 0, op.at), pending: true });
      else if (op.kind === 'append' && !had) out.set(low, { path: op.path, size: 0, mtime: op.at, pending: true });
      else if (had) out.set(low, { ...had, mtime: Math.max(had.mtime, op.at), pending: true });
    }
    return [...out.values()];
  }

  entry(path: string): Entry | undefined {
    return this.byPath.get(path.toLowerCase());
  }

  pending(): number {
    return this.outbox.length;
  }

  /** A file's bytes as this phone has them now (the server's version with the outbox's changes on top). */
  async read(path: string, fetch = true): Promise<Uint8Array | null> {
    await this.load();
    const low = path.toLowerCase();
    const matching = this.outbox.filter((o) => o.path.toLowerCase() === low);
    let lastCreate = -1;
    for (let i = matching.length - 1; i >= 0; i--) {
      if (matching[i]!.kind === 'create') {
        lastCreate = i;
        break;
      }
    }

    let bytes: Uint8Array | null;
    let ops: Exclude<Op, { kind: 'create' }>[];
    if (lastCreate >= 0) {
      const created = matching[lastCreate] as Op & { kind: 'create' };
      bytes = created.bytes;
      ops = matching.slice(lastCreate + 1) as Exclude<Op, { kind: 'create' }>[];
    } else {
      const e = this.entry(path);
      bytes = e ? await this.baseBytes(e, fetch) : null;
      ops = matching as Exclude<Op, { kind: 'create' }>[];
      if (!ops.length) return bytes;
      // If a full write op exists later, we can still reconstruct even if server bytes weren't fetched locally.
      if (e && !bytes && !ops.some((o) => o.kind === 'write')) return null;
    }

    if (!ops.length) return bytes;
    let text: string | null = bytes ? fromUtf8(bytes) : null;
    for (const op of ops) {
      const r = applyOp(text, op);
      if ('text' in r) text = r.text;
    }
    return text === null ? null : utf8(text);
  }

  async text(path: string, fetch = true): Promise<string | null> {
    const b = await this.read(path, fetch);
    return b ? fromUtf8(b) : null;
  }

  private async baseBytes(e: Entry, fetch: boolean): Promise<Uint8Array | null> {
    if (e.sha === null) return null;
    const have = await this.d.store.content(e.slot, e.sha);
    if (have) return have;
    if (!fetch) return null;
    const bytes = await this.download(e);
    if (isNote(e.path) && e.size <= NOTE_FETCH_MAX) await this.d.store.putContent(e.slot, e.sha, bytes);
    return bytes;
  }

  private async download(e: Entry): Promise<Uint8Array> {
    const key = await this.d.keys.fileKey(e.id);
    const parts: Uint8Array[] = [];
    for (let i = 0; i < e.chunks.length; i++) {
      const ch = e.chunks[i]!;
      const sealed = await this.d.api.getBlob(this.vid, ch.h);
      if ((await sha256hex(sealed)) !== ch.h) throw new Tampered('file');
      const plain = await this.d.keys.openChunk(key, e.id, i, sealed);
      if (plain.length !== ch.n) throw new Tampered('file');
      parts.push(plain);
    }
    const all = concat(...parts);
    if ((await sha256hex(all)) !== e.sha) throw new Tampered('file');
    return all;
  }

  // ---- Changes made here ----------------------------------------------------------------------------------------

  /** A new file (a photo, a recording, a note). Its name is made free now, and again if someone takes it first. */
  async create(path: string, bytes: Uint8Array): Promise<string> {
    await this.load();
    const taken = new Set(this.files().map((f) => f.path.toLowerCase()));
    const free = freePath(path, (p) => taken.has(p));
    await this.enqueue({ kind: 'create', key: this.opKey(), at: this.now(), path: free, bytes });
    return free;
  }

  /** Replaces an existing note's full Markdown text (or creates it at `path` if missing) via the encrypted sync outbox. */
  async write(path: string, text: string): Promise<void> {
    await this.enqueue({ kind: 'write', key: this.opKey(), at: this.now(), path, text });
  }

  async append(path: string, lines: string[], heading?: string): Promise<void> {
    await this.enqueue({ kind: 'append', key: this.opKey(), at: this.now(), path, lines, ...(heading ? { heading } : {}) });
  }

  async tick(path: string, line: number, text: string, done: boolean): Promise<void> {
    await this.enqueue({ kind: 'tick', key: this.opKey(), at: this.now(), path, line, text, done });
  }

  private seq = 0;
  private opKey() {
    return `${this.now().toString(36).padStart(9, '0')}-${(this.seq++).toString(36)}-${toHex(random(4))}`;
  }

  private async enqueue(op: Op) {
    if (this.isReadOnly()) throw new ReadOnlyVaultError();
    await this.load();
    if (!safeRel(op.path)) throw new Error('That name can’t be used in your notes.');
    await this.d.store.putOp(op);
    this.outbox.push(op);
    this.d.changed?.();
  }

  // ---- The round ------------------------------------------------------------------------------------------------

  /** One round at a time: pull, send the outbox, fetch the notes' text. */
  sync(): Promise<PushResult & { pulled: number }> {
    const run = this.queue.then(async () => {
      await this.load();
      let pulled = await this.pull();
      const r = await this.push();
      pulled += await this.fetchNotes();
      return { ...r, pulled };
    });
    this.queue = run.catch(() => {});
    return run;
  }

  async pull(): Promise<number> {
    await this.load();
    let n = 0;
    for (;;) {
      const { changes } = await this.d.api.changes(this.vid, this.cursor, { limit: PULL_LIMIT, ...(this.isReadOnly() ? {} : { device: this.d.device }) });
      const touched: Entry[] = [];
      for (const c of changes) {
        if (c.seq <= this.cursor) continue;
        this.cursor = c.seq;
        const m = await this.openMeta(c);
        if (!m) continue;
        const e: Entry = m.deleted
          ? { slot: c.slot, path: m.path, id: m.id, sha: null, size: 0, head: c.seq, mtime: c.at, chunks: [] }
          : { slot: c.slot, path: m.path, id: m.id, sha: m.sha, size: m.size, head: c.seq, mtime: m.mtime || c.at, chunks: m.chunks };
        if (m.deleted) await this.d.store.dropContent(c.slot);
        this.index(e);
        touched.push(e);
        n++;
      }
      if (touched.length) await this.d.store.putEntries(touched);
      await this.d.store.set('cursor', this.cursor);
      if (touched.length) this.d.changed?.();
      if (changes.length < PULL_LIMIT) return n;
    }
  }

  private async openMeta(c: ChangeOut): Promise<Meta | null> {
    try {
      const m = await this.d.keys.openMeta<Meta>(c.slot, c.meta);
      if (!m || m.v !== 1 || !safeRel(m.path) || (await this.d.keys.slot(m.path)) !== c.slot || typeof m.id !== 'string') throw new Tampered('change');
      if (!!m.deleted !== !!c.deleted) throw new Tampered('change');
      if (!m.deleted && (!/^[0-9a-f]{64}$/.test(m.sha) || !Array.isArray(m.chunks))) throw new Tampered('change');
      return m;
    } catch {
      this.rejected++;
      return null;
    }
  }

  /** The notes' text fetched (a few at a time), so Today, Tasks and search work without a signal. */
  async fetchNotes(): Promise<number> {
    const want = [...this.byPath.values()].filter((e) => isNote(e.path) && e.size <= NOTE_FETCH_MAX);
    const todo: Entry[] = [];
    for (const e of want) if (!(await this.d.store.content(e.slot, e.sha!))) todo.push(e);
    let n = 0;
    const worker = async () => {
      for (let e = todo.shift(); e; e = todo.shift()) {
        try {
          const bytes = await this.download(e);
          // Changed again while it came down: the next round fetches the newer one.
          if (this.entries.get(e.slot)?.sha === e.sha) await this.d.store.putContent(e.slot, e.sha!, bytes);
          n++;
        } catch (err) {
          if (err instanceof SyncHttpError && (err.status === 401 || err.status === 403)) throw err;
        }
      }
    };
    await Promise.all(Array.from({ length: 4 }, worker));
    if (n) this.d.changed?.();
    return n;
  }

  /** The outbox sent in order. Stops at the first change that can't go now (offline), keeping it and those after. */
  async push(): Promise<PushResult> {
    await this.load();
    if (this.isReadOnly()) return { sent: 0, waiting: this.outbox.length, dropped: [] };
    const dropped: string[] = [];
    let sent = 0;
    for (const op of [...this.outbox]) {
      let done = false;
      for (let attempt = 0; attempt < 4 && !done; attempt++) {
        const r = await this.sendOne(op);
        if (r === 'conflict') {
          await this.pull();
          continue;
        }
        if (typeof r === 'object') dropped.push(r.drop);
        else sent++;
        done = true;
      }
      if (!done) break;
      await this.d.store.dropOp(op.key);
      this.outbox = this.outbox.filter((o) => o.key !== op.key);
      this.d.changed?.();
    }
    return { sent, waiting: this.outbox.length, dropped };
  }

  private async sendOne(op: Op): Promise<'ok' | 'conflict' | { drop: string }> {
    let path = op.path;
    let bytes: Uint8Array;
    let id: string;
    let base: number;
    if (op.kind === 'create') {
      // Someone made a file of that name first: this one takes the next free name.
      const there = this.entry(path);
      if (there) {
        path = freePath(path, (p) => this.byPath.has(p));
        op.path = path;
        await this.d.store.putOp(op);
      }
      bytes = op.bytes;
      if (!op.id) {
        op.id = crypto.randomUUID();
        await this.d.store.putOp(op);
      }
      id = op.id;
      base = this.entries.get(await this.d.keys.slot(path))?.head ?? 0;
    } else {
      const e = this.entry(path);
      const current = e ? await this.baseBytes(e, true) : null;
      const r = applyOp(current ? fromUtf8(current) : null, op);
      if ('drop' in r) return r;
      if (e && r.text === fromUtf8(current!)) return 'ok';
      bytes = utf8(r.text);
      id = e?.id ?? crypto.randomUUID();
      base = e?.head ?? this.entries.get(await this.d.keys.slot(path))?.head ?? 0;
      if (!e) path = op.path;
    }
    const slot = await this.d.keys.slot(path);
    const sha = await sha256hex(bytes);
    const up = await this.upload(bytes, id, op.kind === 'create' ? op : null);
    const meta: FileMeta = { v: 1, id, path, sha, size: bytes.length, mtime: this.now(), chunks: up.chunks, by: this.d.device };
    const [res] = await this.d.api.postChanges(this.vid, this.d.device, [{ slot, base, meta: await this.d.keys.sealMeta(slot, meta), blobs: up.chunks.map((c) => c.h), size: up.bytes, deleted: false }], this.epoch());
    if (!res) throw new SyncHttpError(500, 'no-answer');
    if (res.ok) {
      const e: Entry = { slot, path, id, sha, size: bytes.length, head: res.seq, mtime: meta.mtime, chunks: up.chunks };
      this.index(e);
      await this.d.store.putEntries([e]);
      if (isNote(path) && bytes.length <= NOTE_FETCH_MAX) await this.d.store.putContent(slot, sha, bytes);
      return 'ok';
    }
    if ('conflict' in res) return 'conflict';
    throw new SyncHttpError(409, 'missing');
  }

  /** The chunks sealed and the ones the server lacks sent. A new file keeps its nonces in the outbox, so an upload cut
   *  off on a train picks up where it stopped (the same bytes seal to the same chunks). */
  private async upload(bytes: Uint8Array, id: string, op: (Op & { kind: 'create' }) | null): Promise<{ chunks: { h: string; n: number }[]; bytes: number }> {
    const count = Math.max(1, Math.ceil(bytes.length / CHUNK_BYTES));
    let nonces = op?.nonces;
    if (!nonces || nonces.length !== count) {
      nonces = Array.from({ length: count }, () => toHex(random(12)));
      if (op) {
        op.nonces = nonces;
        await this.d.store.putOp(op);
      }
    }
    const key = await this.d.keys.fileKey(id);
    const sealed: Uint8Array[] = [];
    const chunks: { h: string; n: number }[] = [];
    let total = 0;
    for (let i = 0; i < count; i++) {
      const plain = bytes.subarray(i * CHUNK_BYTES, Math.min(bytes.length, (i + 1) * CHUNK_BYTES));
      const s = await this.d.keys.sealChunk(key, id, i, plain, fromHex(nonces[i]!));
      sealed.push(s);
      chunks.push({ h: await sha256hex(s), n: plain.length });
      total += s.length;
    }
    const missing = new Set(await this.d.api.missing(this.vid, [...new Set(chunks.map((c) => c.h))]));
    for (let i = 0; i < count; i++) {
      const h = chunks[i]!.h;
      if (!missing.has(h)) continue;
      await this.d.api.putBlob(this.vid, h, sealed[i]!, this.epoch());
      missing.delete(h);
    }
    return { chunks, bytes: total };
  }
}

export type { DeleteMeta, FileMeta };
