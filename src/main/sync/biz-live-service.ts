import { randomUUID } from 'node:crypto';
import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { isPrivatePath } from '../../shared/private';
import { commentsFileFor, EMPTY_COMMENTS, readComments, type NoteComments } from '../../shared/comments';
import { LIVE_DOCUMENT_BYTES, type LiveUpdate } from '../../shared/biz-live-wire';
import type { VaultKeys } from './crypto';
import { carried, isExcluded, safeRel } from './local';
import { commentSidecarNote, noteText } from './biz-live-base';
import { LiveSession, openLiveSocket } from './biz-live-session';

export interface LiveScope {
  root: string;
  keys: VaultKeys;
  epoch: number;
  device: string;
  keyDevice(): string | undefined;
  name(): string;
  apiBase(): string;
  token(): Promise<string | null>;
  mayWrite(): Promise<boolean>;
  ready?(): Promise<boolean>;
  initialAccess?: 'edit' | 'read';
  excluded(): readonly string[];
  paused(): boolean;
  base(path: string): Promise<string | null>;
  kick(): void;
  update(update: LiveUpdate): void;
}

interface Entry {
  id: string;
  rel: string;
  leases: Map<string, number>;
  session: LiveSession;
  socket?: WebSocket;
  timer?: ReturnType<typeof setTimeout>;
  revision: number;
  write: boolean;
  retry: number;
  retryDelay: number;
  previousText: string;
  previousComments: string;
  lastReadOnly: boolean;
  lastUpload: boolean;
}

const MAX_ROOMS = 24;
const LEASE_MS = 50_000;
const SAFE_LEASE = /^[a-f\d-]{36}$/;

async function readRoomFile(root: string, rel: string, absolute: string): Promise<string | null> {
  try {
    const [home, file] = await Promise.all([fsp.realpath(root), fsp.realpath(absolute)]);
    const relative = path.relative(home, file).split(path.sep).join('/');
    if (relative.normalize('NFC').toLowerCase() !== rel.normalize('NFC').toLowerCase()) return null;
    const stat = await fsp.stat(file);
    if (!stat.isFile() || stat.size > LIVE_DOCUMENT_BYTES) return null;
    const bytes = await fsp.readFile(file);
    return bytes.length > LIVE_DOCUMENT_BYTES ? null : noteText(bytes)?.replace(/^\uFEFF/, '') ?? null;
  } catch {
    return null;
  }
}

export class LiveEditing {
  private readonly entries = new Map<string, Entry>();
  private queue = Promise.resolve<unknown>(undefined);
  private stopped = false;
  private readonly tick: ReturnType<typeof setInterval>;

  private access: 'edit' | 'read' | 'removed';

  constructor(private readonly d: LiveScope) {
    this.access = d.initialAccess ?? 'edit';
    this.tick = setInterval(() => this.pulse(), 5_000);
    this.tick.unref();
  }

  get epoch(): number {
    return this.d.epoch;
  }

  get vaultId(): string {
    return this.d.keys.vaultId;
  }

  get keys(): VaultKeys {
    return this.d.keys;
  }

  rekey(keys: VaultKeys, epoch: number): void {
    this.d.keys = keys;
    this.d.epoch = epoch;
    for (const entry of this.entries.values()) {
      this.disconnect(entry);
      entry.session.rekey(keys, epoch);
      void this.connect(entry);
    }
  }

  setAccess(access: 'edit' | 'read' | 'removed'): void {
    if (this.access === access) return;
    this.access = access;
    for (const entry of this.entries.values()) {
      if (access === 'removed') this.remove(entry, true);
      else {
        entry.write = access === 'edit';
        this.publish(entry);
      }
    }
  }

  eligible(rel: unknown): rel is string {
    return safeRel(rel) && /\.(?:md|canvas|view\.json)$/i.test(rel) && !rel.startsWith('.') && !isPrivatePath(rel) && carried(rel) && !isExcluded(rel, this.d.excluded());
  }

  touch(rel: string, lease: string): boolean {
    const entry = this.entries.get(rel);
    if (!entry?.leases.has(lease)) return false;
    entry.leases.set(lease, Date.now());
    return true;
  }

  private isRemoved(): boolean {
    return this.access === 'removed';
  }

  open(rel: unknown, lease: unknown, display: unknown): Promise<LiveUpdate | null> {
    if (this.stopped || !this.eligible(rel) || typeof lease !== 'string' || !SAFE_LEASE.test(lease) || typeof display !== 'string' || Buffer.byteLength(display) > LIVE_DOCUMENT_BYTES) return Promise.resolve(null);
    const run = this.queue.then(async () => {
      if (this.stopped) return null;
      if (this.isRemoved()) return this.removed(rel);
      let entry = this.entries.get(rel);
      if (!entry) {
        if (this.entries.size >= MAX_ROOMS || this.d.paused()) return null;
        if (!(await this.d.mayWrite())) return null;
        const text = await readRoomFile(this.d.root, rel, path.join(this.d.root, rel));
        if (typeof text !== 'string' || Buffer.byteLength(text) > LIVE_DOCUMENT_BYTES) return null;
        const base = await this.d.base(rel).catch(() => null);
        const file = commentsFileFor(rel);
        const comments = file ? await readRoomFile(this.d.root, file, path.join(this.d.root, file)).then((raw) => raw ? readComments(JSON.parse(raw)) : EMPTY_COMMENTS).catch(() => EMPTY_COMMENTS) : EMPTY_COMMENTS;
        if (this.stopped || this.d.paused() || !this.eligible(rel)) return null;
        if (this.isRemoved()) return this.removed(rel);
        const session = new LiveSession({
          keys: this.d.keys, epoch: this.d.epoch, path: rel,
          base: base ?? text, text: display, comments, name: this.d.name(),
          changed: () => { if (entry && this.entries.get(rel) === entry) this.publish(entry); },
          writable: () => !!entry?.write,
        });
        entry = { id: randomUUID(), rel, leases: new Map(), session, revision: 0, write: this.access === 'edit', retry: 0, retryDelay: 1_000, previousText: display, previousComments: JSON.stringify(comments), lastReadOnly: this.access !== 'edit', lastUpload: this.access === 'edit' };
        this.entries.set(rel, entry);
        void this.connect(entry);
      }
      entry.leases.set(lease, Date.now());
      return this.snapshot(entry, display !== entry.session.text);
    });
    this.queue = run.catch(() => {});
    return run;
  }

  edit(rel: string, lease: string, before: unknown, after: unknown): LiveUpdate | null {
    const entry = this.entries.get(rel);
    if (!entry?.leases.has(lease) || !this.eligible(rel) || typeof before !== 'string' || typeof after !== 'string') return null;
    if (Buffer.byteLength(after) > LIVE_DOCUMENT_BYTES || Buffer.byteLength(before) > LIVE_DOCUMENT_BYTES) {
      this.remove(entry);
      return null;
    }
    entry.session.edit(before, after);
    this.publish(entry);
    return this.snapshot(entry, true);
  }

  comments(rel: string, before: NoteComments, after: NoteComments): void {
    const entry = this.entries.get(rel);
    if (entry && this.eligible(rel)) entry.session.editComments(before, after);
  }

  select(rel: string, lease: string, raw: unknown): void {
    const entry = this.entries.get(rel);
    if (!entry?.leases.has(lease)) return;
    const position = raw as { anchor: number; head: number } | null;
    entry.session.select(position && Number.isSafeInteger(position.anchor) && Number.isSafeInteger(position.head) ? position : null);
    if (!entry.timer) entry.timer = setTimeout(() => {
      entry.timer = undefined;
      entry.session.pulsePresence();
    }, 80);
  }

  close(rel: string, lease: string): void {
    const entry = this.entries.get(rel);
    if (!entry?.leases.delete(lease)) return;
    if (!entry.leases.size) this.remove(entry);
  }

  mayUpload(rel: string, hash?: string): boolean {
    const sidecar = commentSidecarNote(rel);
    const room = this.entries.get(sidecar ?? rel)?.session;
    return !room || (room.canUpload && (!hash || !!sidecar || room.diskReady(hash)));
  }

  recognises(rel: string, lease: string, current: unknown, disk: unknown): boolean {
    const entry = this.entries.get(rel);
    return !!entry?.leases.has(lease) && typeof current === 'string' && typeof disk === 'string' && entry.session.recognises(current, disk);
  }

  synced(rel: string, sha: string): void {
    this.entries.get(rel)?.session.synced(sha);
  }

  author(rel: string): string | undefined {
    return this.entries.get(rel)?.session.author();
  }

  version(rel: string, remote: string): string | undefined {
    return this.entries.get(rel)?.session.snapshot(remote);
  }

  matches(rel: string, local: string, remote: string): boolean {
    return this.entries.get(rel)?.session.matches(local, remote) ?? false;
  }

  onlinePeers(): string[] {
    const names = new Set<string>();
    for (const entry of this.entries.values()) {
      for (const peer of entry.session.cursors) {
        if (peer.name.trim()) names.add(peer.name.trim());
      }
    }
    return [...names];
  }

  private snapshot(entry: Entry, text: boolean): LiveUpdate {
    return {
      path: entry.rel, room: entry.id, revision: entry.revision, cursors: entry.session.cursors, readOnly: entry.session.readonly,
      connected: entry.socket?.readyState === WebSocket.OPEN,
      ...(text ? { text: entry.session.text } : {}),
    };
  }

  private publish(entry: Entry): void {
    const text = entry.session.text;
    const comments = entry.session.comments;
    const serial = JSON.stringify(comments);
    const update = this.snapshot(entry, text !== entry.previousText);
    update.revision = ++entry.revision;
    if (serial !== entry.previousComments) update.comments = comments;
    const upload = entry.session.canUpload;
    if (upload !== entry.lastUpload || entry.lastReadOnly !== entry.session.readonly) this.d.kick();
    entry.lastUpload = upload;
    entry.lastReadOnly = entry.session.readonly;
    entry.previousText = text;
    entry.previousComments = serial;
    this.d.update(update);
  }

  private removed(rel: string, room = '', revision = 0): LiveUpdate {
    return { path: rel, room, revision, cursors: [], readOnly: true, accessRemoved: true };
  }

  private disconnect(entry: Entry): void {
    const socket = entry.socket;
    entry.socket = undefined;
    socket?.close();
    entry.session.disconnect();
  }

  private remove(entry: Entry, removed = false): void {
    this.entries.delete(entry.rel);
    clearTimeout(entry.timer);
    this.disconnect(entry);
    entry.session.dispose();
    this.d.update(removed ? this.removed(entry.rel, entry.id, ++entry.revision) : { path: entry.rel, room: entry.id, revision: ++entry.revision, cursors: [], readOnly: entry.lastReadOnly });
    this.d.kick();
  }

  private pulse(): void {
    const now = Date.now();
    for (const entry of this.entries.values()) {
      for (const [lease, touched] of entry.leases) if (now - touched > LEASE_MS) entry.leases.delete(lease);
      if (!entry.leases.size || !this.eligible(entry.rel) || this.d.paused()) {
        this.remove(entry);
        continue;
      }
      if (!entry.socket && now >= entry.retry) void this.connect(entry);
      else entry.session.pulse();
    }
  }

  private async connect(entry: Entry): Promise<void> {
    const epoch = this.d.epoch;
    entry.retry = Infinity;
    const retryLater = () => {
      entry.retry = Date.now() + entry.retryDelay;
      entry.retryDelay = Math.min(60_000, 2 * entry.retryDelay);
    };
    try {
      const token = await this.d.token();
      if (!token || !await this.d.mayWrite() || (this.d.ready && !await this.d.ready())) return;
      if (epoch !== this.d.epoch || entry.socket || !this.eligible(entry.rel) || this.d.paused() || this.entries.get(entry.rel) !== entry) return;
      const conn = openLiveSocket(this.d.apiBase(), this.d.keys.vaultId, token, this.d.device, this.d.epoch, entry.session.room, this.d.keyDevice());
      entry.socket = conn;
      const timeout = setTimeout(() => { if (conn.readyState !== WebSocket.OPEN) conn.close(); }, 10_000);
      timeout.unref();
      entry.session.connect((frame) => {
        if (conn.readyState === WebSocket.OPEN && conn.bufferedAmount < 2 * LIVE_DOCUMENT_BYTES) conn.send(frame);
      });
      conn.onopen = () => {
        clearTimeout(timeout);
        if (this.entries.get(entry.rel) !== entry) conn.close();
        else this.publish(entry);
      };
      conn.onmessage = ({ data }) => {
        if (typeof data !== 'string' || entry.socket !== conn || this.entries.get(entry.rel) !== entry) return;
        if (entry.session.receive(data)) entry.retryDelay = 1_000;
      };
      conn.onerror = () => conn.close();
      conn.onclose = () => {
        clearTimeout(timeout);
        if (entry.socket !== conn) return;
        entry.socket = undefined;
        entry.session.disconnect();
        if (this.entries.get(entry.rel) === entry) this.publish(entry);
        void this.d.ready?.().catch(() => {});
        retryLater();
        this.d.kick();
      };
    } catch {
      // Local saves continue and the next tick tries to join again.
    } finally {
      if (!entry.socket && epoch === this.d.epoch) retryLater();
    }
  }

  accountChanged(): void {
    void this.d.token().then((token) => {
      if (!token) for (const entry of this.entries.values()) entry.socket?.close();
    }).catch(() => {});
  }

  stop(): void {
    this.stopped = true;
    clearInterval(this.tick);
    for (const entry of this.entries.values()) this.remove(entry);
  }
}
