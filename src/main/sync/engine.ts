// Ironleaf Sync's engine (docs/SYNC.md § The client engine): pull the server's changes and apply them, scan the vault
// against what both sides last agreed, push what changed here. The server's compare-and-swap per slot decides who was
// first. The next PC merges the note against the agreed version or keeps a copy if the same words clash. A
// change that can't be applied or sent stays in the journal (saved with the state) and is tried again next round.
// No Electron here; `SyncRunner` below is the loop with its debounce, long poll, pause and back-off.

import { TeamKeyRing } from './team-keys';
import { randomBytes, randomUUID } from 'node:crypto';
import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { mergeCommentSidecar } from '../../shared/biz-live-comments';
import { mergeNote } from '../../shared/biz-live-merge';
import { commentSidecarNote, hasTextBase, markdownNote, noteText, type NoteBaseStore } from './biz-live-base';
import { VaultKeys, sha256hex, Tampered } from './crypto';
import { absOf, carried, hashFile, isExcluded, listLocal, safeRel, tempBeside, type LocalFile, type LocalWriter } from './local';
import { CHUNK_BYTES, SyncHttpError, type ChangeIn, type ChangeOut, type DeleteMeta, type FileMeta, type Meta, type SyncApi } from './protocol';

/** What this PC and the server last agreed for one slot. `sha` null: a tombstone (deleted everywhere). */
export interface BaseEntry {
  path: string;
  id: string;
  head: number;
  sha: string | null;
  size: number;
  /** For an excluded path: its sealed metadata, so it can be fetched when the folder is included again. */
  meta?: string;
  excluded?: boolean;
  /** For an excluded path: its latest change didn’t follow on from the version before it (see replayCheck). */
  doubt?: boolean;
  /** For an excluded path: the version on this PC's disk when the folder was excluded (to tell an edit made here meanwhile). */
  had?: string | null;
}

export interface SyncState {
  v: 1;
  vaultId: string;
  cursor: number;
  base: Record<string, BaseEntry>;
  /** Fingerprints by size and time, so unchanged files aren't read again. */
  seen: Record<string, { size: number; mtime: number; sha: string }>;
  journal: {
    /** Uploads in flight by slot: the file's SHA-256 and the nonces its chunks were sealed with (resume). */
    uploads: Record<string, { sha: string; id: string; nonces: string[] }>;
    /** Server changes not applied yet (a locked file, a full disk), in order, with how often they were tried. */
    remote: (ChangeOut & { tries?: number; doubt?: boolean })[];
    /** Conflict copies made, by slot: the SHA-256 of this PC's version kept, so a retried round never makes another. */
    copied?: Record<string, string>;
  };
  stats: { conflicts: number; lastOk: number };
}

export const emptyState = (vaultId: string): SyncState => ({ v: 1, vaultId, cursor: 0, base: {}, seen: {}, journal: { uploads: {}, remote: [] }, stats: { conflicts: 0, lastOk: 0 } });

export interface StateStore {
  load(): Promise<SyncState | null>;
  save(s: SyncState): Promise<void>;
}

/** The state as JSON in a file of Ironleaf's own data (never in the vault), written whole or not at all. */
export class FileStateStore implements StateStore {
  constructor(private readonly file: string) {}
  async load(): Promise<SyncState | null> {
    try {
      return JSON.parse(await fsp.readFile(this.file, 'utf8')) as SyncState;
    } catch {
      return null;
    }
  }
  async save(s: SyncState): Promise<void> {
    await fsp.mkdir(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${randomBytes(4).toString('hex')}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(s));
    await fsp.rename(tmp, this.file);
  }
}

export interface EngineDeps {
  api: SyncApi;
  keys: VaultKeys;
  root: string;
  device: { id: string; name: string };
  writer: LocalWriter;
  store: StateStore;
  excluded(): readonly string[];
  include?(rel: string): boolean;
  pathAllowed?(rel: string): Promise<boolean>;
  readOnly?(): boolean;
  needsKey?(): void;
  /** Files sync wrote, moved or removed (the app reads them again: index, links, recovery). */
  applied?(rels: string[], moves: [string, string][]): void;
  log?(message: string): void;
  now?(): number;
  /** A file changed on both sides that the app has its own rule for: merged bytes, 'theirs' (the server's version
   *  wins, this PC's goes to the Bin), or null for the usual conflict copy. */
  resolve?(rel: string, mine: Buffer, theirs: Buffer): Promise<{ bytes: Buffer } | 'theirs' | null>;
  /** Keeps this PC's version of a file the server's replaced ('theirs'), outside the vault. */
  keepAside?(rel: string, bytes: Buffer): Promise<void>;
  noteBases?: NoteBaseStore;
  keepVersions?(rel: string, mine: string, theirs: string): Promise<void>;
  mayUpload?(rel: string, hash?: string): boolean;
  /** A file here that the others have never had: whether it may go as it stands. */
  arriving?(rel: string): Promise<boolean>;
  liveSnapshot?(rel: string, local: string, remote: string): string | undefined;
  versionSeen?(change: ChangeOut, meta: Meta): void;
  activitySaved?(): Promise<void>;
  author?(rel?: string): string;
}

/** Keeps replaced versions in a folder of Ironleaf's own data: `<dir>/<time>-<random>.bin` with a line saying what each
 *  was (the folder is this PC's, never synced or sent). */
export function asideIn(dir: string): (rel: string, bytes: Buffer) => Promise<void> {
  return async (rel, bytes) => {
    await fsp.mkdir(dir, { recursive: true });
    const name = `${Date.now()}-${randomBytes(4).toString('hex')}`;
    await fsp.writeFile(path.join(dir, `${name}.bin`), bytes);
    await fsp.appendFile(path.join(dir, 'index.txt'), `${name}\t${rel}\n`);
  };
}

export interface RoundResult {
  pulled: number;
  applied: number;
  pushed: number;
  conflicts: number;
  waiting: number;
  skipped: number;
}

/** A remote change that couldn't land now (the file changed under it, or is locked): tried again next round. */
class NotNow extends Error {}

const POST_BATCH = 100;
const PULL_LIMIT = 500;
const MAX_REMOTE_TRIES = 50;

export class SyncEngine {
  state!: SyncState;
  private loaded = false;
  private queue: Promise<unknown> = Promise.resolve();
  /** Entries the last scan couldn't read. */
  skipped = 0;
  /** Files changed here that are not on the server yet (after the last round). */
  waiting = 0;
  /** Changes whose metadata failed its check (never applied). */
  rejected = 0;

  constructor(private readonly d: EngineDeps) {}

  private now() {
    return this.d.now?.() ?? Date.now();
  }
  private get vid() {
    return this.d.keys.vaultId;
  }

  private includes(rel: string, excluded = this.d.excluded()): boolean {
    return carried(rel) && !isExcluded(rel, excluded) && this.d.include?.(rel) !== false;
  }

  private get epoch(): number | undefined {
    return this.d.keys instanceof TeamKeyRing ? this.d.keys.epoch : undefined;
  }

  async load(): Promise<SyncState> {
    if (!this.loaded) {
      const s = await this.d.store.load();
      this.state = s && s.v === 1 && s.vaultId === this.vid ? s : emptyState(this.vid);
      this.state.stats ??= { conflicts: 0, lastOk: 0 };
      this.loaded = true;
    }
    return this.state;
  }

  async syncedNote(rel: string): Promise<string | null> {
    const state = await this.load();
    const slot = this.d.keys.slot(rel);
    const base = state.base[slot];
    if (!base) return null;
    const bytes = await this.noteAncestor(slot, base);
    return bytes ? noteText(bytes) : null;
  }

  private save() {
    return this.d.store.save(this.state);
  }

  /** One round, one at a time: pull and apply, scan and push, again while the server had something newer. */
  sync(): Promise<RoundResult> {
    const run = this.queue.then(() => this.round());
    this.queue = run.catch(() => {});
    return run;
  }

  private async round(): Promise<RoundResult> {
    await this.load();
    const r: RoundResult = { pulled: 0, applied: 0, pushed: 0, conflicts: 0, waiting: 0, skipped: 0 };
    const wrote: string[] = [];
    const moves: [string, string][] = [];
    try {
      for (let i = 0; i < 4; i++) {
        r.pulled += await this.pull();
        await this.applyRemote(r, wrote, moves);
        if (this.d.readOnly?.()) break;
        const { pushed, conflicted } = await this.scanAndPush(wrote);
        r.pushed += pushed;
        if (!conflicted) break;
      }
      this.state.stats.lastOk = this.now();
      r.waiting = this.waiting;
      r.skipped = this.skipped;
      return r;
    } catch (err) {
      if (err instanceof SyncHttpError && err.code === 'stale_epoch') this.d.needsKey?.();
      throw err;
    } finally {
      await this.save();
      await this.d.noteBases?.prune(this.state.base).catch(() => {});
      if (wrote.length || moves.length) this.d.applied?.([...new Set(wrote)], moves);
    }
  }

  /** The server's changes since the cursor, into the journal (the cursor moves only once they are saved there). */
  private async pull(): Promise<number> {
    let n = 0;
    for (;;) {
      const { changes } = await this.d.api.changes(this.vid, this.state.cursor, { limit: PULL_LIMIT, device: this.d.device.id });
      for (const c of changes) {
        if (c.seq <= this.state.cursor) continue;
        if (c.epoch && this.epoch && c.epoch > this.epoch) {
          throw new SyncHttpError(409, 'stale_epoch', 'Waiting for the current shared space key.');
        }
        if (this.d.versionSeen) {
          const meta = this.openMeta(c);
          if (meta && this.includes(meta.path)) this.d.versionSeen(c, meta);
        }
        this.state.journal.remote.push(c);
        this.state.cursor = c.seq;
        n++;
      }
      if (changes.length) await this.d.activitySaved?.();
      await this.save();
      if (changes.length < PULL_LIMIT) return n;
    }
  }

  private openMeta(c: ChangeOut, quiet = false): Meta | null {
    try {
      const m = this.d.keys.openMeta<Meta>(c.slot, c.meta);
      // The path must be the one the slot was made from, and safe to write: else it was tampered with.
      if (!m || m.v !== 1 || !safeRel(m.path) || this.d.keys.slot(m.path) !== c.slot || typeof m.id !== 'string') throw new Tampered('change');
      if (!!m.deleted !== !!c.deleted) throw new Tampered('change');
      if (m.prev !== undefined && m.prev !== null && typeof m.prev !== 'string') throw new Tampered('change');
      return m;
    } catch {
      if (quiet) return null;
      this.rejected++;
      this.d.log?.('Sync: a change failed its integrity check and was not applied.');
      return null;
    }
  }

  private async localSha(rel: string): Promise<string | null> {
    const abs = absOf(this.d.root, rel);
    const st = await fsp.stat(abs).catch(() => null);
    if (!st?.isFile()) return null;
    const seen = this.state.seen[rel];
    const mtime = Math.round(st.mtimeMs);
    if (seen && seen.size === st.size && seen.mtime === mtime) return seen.sha;
    const sha = await hashFile(abs);
    if (sha === null) throw new NotNow('unreadable');
    this.state.seen[rel] = { size: st.size, mtime, sha };
    return sha;
  }

  /** Remembers what a file sync just wrote looks like, so the next scan doesn't read it again. */
  private async noteSeen(rel: string, sha: string) {
    const st = await fsp.stat(absOf(this.d.root, rel)).catch(() => null);
    if (st) this.state.seen[rel] = { size: st.size, mtime: Math.round(st.mtimeMs), sha };
  }

  /** The journal's server changes applied in order; one that can't land now holds back later ones for its slot only. */
  private async applyRemote(r: RoundResult, wrote: string[], moves: [string, string][]) {
    const left: SyncState['journal']['remote'] = [];
    const held = new Set<string>();
    // Each change carries its slot's whole state, so only a slot's latest matters (an older one's chunks may be gone).
    const latest = new Map<string, number>();
    for (const c of this.state.journal.remote) latest.set(c.slot, c.seq);
    const doubt = this.replayCheck();
    for (const c of this.state.journal.remote) {
      if (latest.get(c.slot) !== c.seq) continue;
      // Kept with the change, since the earlier ones it was checked against are dropped from the journal now.
      if (doubt.has(c.seq)) c.doubt = doubt.get(c.seq);
      if (held.has(c.slot)) {
        left.push(c);
        continue;
      }
      try {
        if (await this.applyOne(c, r, wrote, moves, !!c.doubt)) r.applied++;
      } catch (err) {
        c.tries = (c.tries ?? 0) + 1;
        if (c.tries < MAX_REMOTE_TRIES || !(err instanceof Tampered)) {
          left.push(c);
          held.add(c.slot);
        }
        if (!(err instanceof NotNow)) this.d.log?.(`Sync: a change couldn’t be applied yet (${errCode(err)}).`);
      }
    }
    this.state.journal.remote = left;
    await this.save();
  }

  /** Each change says which version it replaced (`prev`). A slot's changes are walked in order from the version this PC
   *  agreed: one that doesn't follow on from the version before it is an old change sent again by the server, and the
   *  slot's later changes stay in doubt for this pass. By seq: true when in doubt. Changes from older versions (no
   *  `prev`) are taken as they come, and a slot this PC never agreed on has nothing to check against. */
  private replayCheck(): Map<number, boolean> {
    const out = new Map<number, boolean>();
    const at = new Map<string, { sha: string | null | undefined; doubt: boolean }>();
    for (const c of this.state.journal.remote) {
      const b = this.state.base[c.slot];
      if (b && b.head >= c.seq) continue;
      const m = this.openMeta(c, true);
      if (!m) continue;
      let s = at.get(c.slot);
      if (!s) at.set(c.slot, (s = { sha: b ? b.sha : undefined, doubt: false }));
      // Checked in an earlier pass (the changes before it are gone now): its answer then stands.
      if (c.doubt !== undefined) s.doubt = c.doubt;
      else if (m.prev !== undefined && s.sha !== undefined && m.prev !== s.sha) s.doubt = true;
      s.sha = m.deleted ? null : m.sha;
      out.set(c.seq, s.doubt);
    }
    return out;
  }

  private async applyOne(c: ChangeOut, r: RoundResult, wrote: string[], moves: [string, string][], doubt = false): Promise<boolean> {
    const b = this.state.base[c.slot];
    if (b && b.head >= c.seq) return false; // this PC's own change, or one already agreed
    const m = this.openMeta(c);
    if (!m) return false;
    const rel = m.path;
    const remote: BaseEntry = { path: rel, id: m.id, head: c.seq, sha: m.deleted ? null : m.sha, size: m.deleted ? 0 : m.size };
    if (!this.includes(rel)) {
      const had = b && !b.excluded ? b.sha : b?.had;
      this.state.base[c.slot] = { ...remote, excluded: true, ...(m.deleted ? {} : { meta: c.meta }), ...(had !== undefined ? { had } : {}), ...(doubt ? { doubt } : {}) };
      return false;
    }
    if (this.d.pathAllowed && !await this.d.pathAllowed(rel)) throw new NotNow('path');
    // A case-only rename on the other PC: the slot is the same, the name isn't. The old spelling is what's on disk here.
    const here = b && b.path !== rel && b.path.toLowerCase() === rel.toLowerCase() ? b.path : rel;
    const local = await this.localSha(here);
    // A path just included again is compared with what this PC had on disk when it was excluded.
    const baseSha = b?.excluded ? (b.had ?? null) : (b?.sha ?? null);
    if (doubt && local !== remote.sha) return this.keepAgainstReplay(c.slot, m, remote, r, wrote);
    const snapshot = !m.deleted && here === rel && local !== null ? this.d.liveSnapshot?.(rel, local, m.sha) : undefined;
    if (snapshot !== undefined && !m.deleted) {
      await this.d.noteBases?.keep(c.slot, m.sha, Buffer.from(snapshot));
      this.state.base[c.slot] = remote;
      return false;
    }
    if (local === remote.sha) {
      // Already the same here (the same edit, or the same file on both PCs before they first synced).
      if (here !== rel && local !== null) {
        if ((await this.d.writer.move(here, rel, local)) !== 'ok') throw new NotNow('changed');
        moves.push([here, rel]);
        delete this.state.seen[here];
        await this.noteSeen(rel, local);
      }
      if (!m.deleted && hasTextBase(rel, m.size)) await this.rememberBase(rel, m.sha);
      this.state.base[c.slot] = remote;
      return here !== rel;
    }
    if (local === baseSha) {
      // Unchanged here: the server's version lands.
      if (m.deleted) {
        if (local !== null) {
          if ((await this.d.writer.remove(here, local)) !== 'ok') throw new NotNow('changed');
          delete this.state.seen[here];
          wrote.push(here);
        }
      } else {
        const moved = local === null ? await this.renamedFrom(c.slot, m) : null;
        if (moved && (await this.d.writer.move(moved, rel, m.sha)) === 'ok') {
          moves.push([moved, rel]);
          delete this.state.seen[moved];
          await this.noteSeen(rel, m.sha);
          if (hasTextBase(rel, m.size)) await this.rememberBase(rel, m.sha);
        } else {
          await this.download(rel, m, local);
          wrote.push(rel);
        }
      }
      this.state.base[c.slot] = remote;
      return true;
    }
    // Changed here too.
    if (m.deleted) {
      // Deleted there, changed here: the change stays and goes up again as a new file.
      this.state.base[c.slot] = { ...remote, id: randomUUID() };
      return true;
    }
    if (local === null) {
      // Deleted here, changed there: it comes back.
      await this.download(rel, m, null);
      wrote.push(rel);
      this.state.base[c.slot] = remote;
      return true;
    }
    // Changed on both. A file the app merges itself (its keyed settings documents) is merged, or one only the server's
    // version of makes sense (the vault's identity) takes it with this PC's to the Bin: the app says which (resolve).
    if (here === rel && (this.d.resolve || commentSidecarNote(rel)) && (await this.resolveBoth(rel, m, local, wrote, b, c.slot))) {
      this.state.base[c.slot] = remote;
      return true;
    }
    // Markdown merges from the agreed text. If the edits clash, the server's version takes the name, this PC's is kept beside it (sent up next scan). The server's is
    // fetched and checked first, and the copy made once per version, so a round that fails part-way never repeats it.
    const theirs = await tempBeside(this.d.root, rel);
    try {
      await this.fetchInto(theirs, m);
      if (markdownNote(rel, m.size) && here === rel) {
        const theirBytes = await fsp.readFile(theirs);
        await this.d.noteBases?.keep(c.slot, m.sha, theirBytes);
        const stat = await fsp.stat(absOf(this.d.root, rel));
        if (markdownNote(rel, stat.size)) {
          const mineBytes = await fsp.readFile(absOf(this.d.root, rel));
          if (sha256hex(mineBytes) !== local) throw new NotNow('changed');
          const mine = noteText(mineBytes);
          const theirText = noteText(theirBytes);
          if (mine !== null && theirText !== null) {
            await this.d.keepVersions?.(rel, mine, theirText);
            const ancestor = b?.id === m.id ? await this.noteAncestor(c.slot, b) : null;
            const base = ancestor && noteText(ancestor);
            const merged = base === null ? null : mergeNote(base, mine, theirText);
            if (merged !== null) {
              const bytes = Buffer.from(merged);
              await fsp.writeFile(theirs, bytes);
              if ((await this.d.writer.place(rel, theirs, local)) !== 'ok') throw new NotNow('changed');
              await this.noteSeen(rel, sha256hex(bytes));
              wrote.push(rel);
              this.state.base[c.slot] = remote;
              return true;
            }
          }
        }
      }
      const copied = (this.state.journal.copied ??= {});
      await this.keepConflictCopy(c.slot, rel, here, local, wrote);
      if (here !== rel && (await this.d.writer.remove(here, local)) !== 'ok') throw new NotNow('changed');
      if ((await this.d.writer.place(rel, theirs, here !== rel ? null : local)) !== 'ok') throw new NotNow('changed');
      await this.noteSeen(rel, m.sha);
      delete copied[c.slot];
    } finally {
      await fsp.rm(theirs, { force: true }).catch(() => {});
    }
    wrote.push(rel);
    this.state.base[c.slot] = remote;
    this.state.stats.conflicts++;
    r.conflicts++;
    this.d.log?.('Sync: changed on two PCs; this PC’s version kept as a conflict copy.');
    return true;
  }

  /** A change in doubt (an old one sent again) never replaces or bins what is here: a file stays at its path and goes
   *  up again, and the server's version is kept beside it as a conflict copy. */
  private async keepAgainstReplay(slot: string, m: Meta, remote: BaseEntry, r: RoundResult, wrote: string[]): Promise<boolean> {
    if (m.deleted) {
      this.state.base[slot] = { ...remote, id: randomUUID() };
    } else {
      const copy = await this.d.writer.conflictName(m.path);
      await this.download(copy, m, null);
      wrote.push(copy);
      this.state.base[slot] = remote;
      this.state.stats.conflicts++;
      r.conflicts++;
    }
    this.d.log?.('Sync: a change didn’t follow on from the version here; this PC’s version kept.');
    return true;
  }

  /** This PC's version (at `here`, SHA-256 `local`) kept beside `rel` as a conflict copy, once per version, so a retried
   *  round never makes another. The copy's path, or null when it was made in an earlier round. */
  private async keepConflictCopy(slot: string, rel: string, here: string, local: string, wrote: string[]): Promise<string | null> {
    const copied = (this.state.journal.copied ??= {});
    if (copied[slot] === local) return null;
    const copy = await this.d.writer.conflictName(rel);
    const temp = await tempBeside(this.d.root, copy);
    await fsp.copyFile(absOf(this.d.root, here), temp);
    if ((await hashFile(temp)) !== local || (await this.d.writer.place(copy, temp, null)) !== 'ok') {
      await fsp.rm(temp, { force: true }).catch(() => {});
      throw new NotNow('changed');
    }
    copied[slot] = local;
    await this.save();
    wrote.push(copy);
    return copy;
  }

  /** The metadata of the change this PC and the server agreed for a slot (its latest), fetched again from the log. */
  private async agreedMeta(slot: string, base: BaseEntry): Promise<FileMeta | null> {
    if (!base.sha || !base.head) return null;
    const { changes } = await this.d.api.changes(this.vid, base.head - 1, { limit: 1 });
    const entry = changes[0];
    const meta = entry?.seq === base.head && entry.slot === slot ? this.openMeta(entry) : null;
    return meta && !meta.deleted && meta.sha === base.sha && meta.id === base.id ? meta : null;
  }

  private async rememberBase(rel: string, sha: string, file = absOf(this.d.root, rel)) {
    if (this.d.noteBases) await this.d.noteBases.keep(this.d.keys.slot(rel), sha, await fsp.readFile(file));
  }

  private async noteAncestor(slot: string, base: BaseEntry): Promise<Buffer | null> {
    if (!base.sha || !base.head || !hasTextBase(base.path, base.size)) return null;
    const saved = await this.d.noteBases?.read(slot, base.sha);
    if (saved) return saved;
    // An older installation has only the fingerprint and the sequence. Recover the base while its chunks exist.
    const meta = await this.agreedMeta(slot, base);
    if (!meta) return null;
    const temp = await tempBeside(this.d.root, base.path);
    try {
      await this.fetchInto(temp, meta);
      return await fsp.readFile(temp);
    } catch (err) {
      if (err instanceof SyncHttpError && err.status === 404) return null;
      throw err;
    } finally {
      await fsp.rm(temp, { force: true });
    }
  }

  /** The path of a file here that is the same file (same id, same bytes) as an add from a rename on another PC. */
  private async renamedFrom(slot: string, m: FileMeta): Promise<string | null> {
    for (const [s, e] of Object.entries(this.state.base)) {
      if (s === slot || e.id !== m.id || e.sha !== m.sha || e.excluded || !this.includes(e.path)) continue;
      if (this.d.pathAllowed && !await this.d.pathAllowed(e.path)) continue;
      if ((await this.localSha(e.path).catch(() => null)) === m.sha) return e.path;
    }
    return null;
  }

  /** A file's chunks fetched, checked and opened into a temp beside it, then put in place if the file here is still `expect`. */
  /** Both changed and the app has a rule for the file: true when it was applied (merged, or the server's taken). */
  private async resolveBoth(rel: string, m: FileMeta, local: string, wrote: string[], base: BaseEntry | undefined, slot: string): Promise<boolean> {
    const theirsTemp = await tempBeside(this.d.root, rel);
    try {
      await this.fetchInto(theirsTemp, m);
      const mine = await fsp.readFile(absOf(this.d.root, rel));
      if (sha256hex(mine) !== local) throw new NotNow('changed');
      const theirs = await fsp.readFile(theirsTemp);
      let choice: { bytes: Buffer } | 'theirs' | null | undefined;
      if (commentSidecarNote(rel) && hasTextBase(rel, Math.max(mine.length, m.size))) {
        const ancestor = base?.id === m.id ? await this.noteAncestor(slot, base) : null;
        try {
          const before = ancestor ? JSON.parse(ancestor.toString('utf8')) : {};
          const merged = mergeCommentSidecar(before, JSON.parse(mine.toString('utf8')), JSON.parse(theirs.toString('utf8')));
          choice = { bytes: Buffer.from(JSON.stringify(merged, null, 2)) };
          await this.d.noteBases?.keep(slot, m.sha, theirs);
        } catch {
          // An unreadable sidecar follows the app's existing recovery rule for a config file.
        }
      }
      choice ??= await this.d.resolve?.(rel, mine, theirs);
      if (!choice) return false;
      if (choice === 'theirs') {
        // This PC's version kept aside in Ironleaf's own data (recoverable, never in the vault), the server's in its place.
        if (!this.d.keepAside) return false;
        await this.d.keepAside(rel, mine);
        if ((await this.d.writer.place(rel, theirsTemp, local)) !== 'ok') throw new NotNow('changed');
        await this.noteSeen(rel, m.sha);
      } else {
        // Merged: lands here, and goes up as this PC's next change on top of the server's.
        const t = await tempBeside(this.d.root, rel);
        try {
          await fsp.writeFile(t, choice.bytes);
          if ((await this.d.writer.place(rel, t, local)) !== 'ok') throw new NotNow('changed');
        } finally {
          await fsp.rm(t, { force: true }).catch(() => {});
        }
        await this.noteSeen(rel, sha256hex(choice.bytes));
      }
      wrote.push(rel);
      return true;
    } finally {
      await fsp.rm(theirsTemp, { force: true }).catch(() => {});
    }
  }

  /** A file's chunks fetched, checked and opened into `temp` (its SHA-256 checked against the metadata). */
  private async fetchInto(temp: string, m: FileMeta): Promise<void> {
    const key = this.d.keys.fileKey(m.id);
    const fh = await fsp.open(temp, 'w');
    try {
      for (let i = 0; i < m.chunks.length; i++) {
        const ch = m.chunks[i]!;
        const sealed = await this.d.api.getBlob(this.vid, ch.h);
        if (sha256hex(sealed) !== ch.h) throw new Tampered('file');
        const plain = this.d.keys.openChunk(key, m.id, i, sealed);
        if (plain.length !== ch.n) throw new Tampered('file');
        await fh.write(plain);
      }
      await fh.sync();
    } finally {
      await fh.close();
    }
    if ((await hashFile(temp)) !== m.sha) throw new Tampered('file');
  }

  private async download(rel: string, m: FileMeta, expect: string | null): Promise<void> {
    const temp = await tempBeside(this.d.root, rel);
    try {
      await this.fetchInto(temp, m);
      if (hasTextBase(rel, m.size)) await this.rememberBase(rel, m.sha, temp);
      if ((await this.d.writer.place(rel, temp, expect)) !== 'ok') throw new NotNow('changed');
      await this.noteSeen(rel, m.sha);
    } finally {
      await fsp.rm(temp, { force: true }).catch(() => {});
    }
  }

  // ---- Scan and push ----------------------------------------------------------------------------------------------

  private async scanAndPush(wrote: string[]): Promise<{ pushed: number; conflicted: boolean }> {
    const excluded = this.d.excluded();
    const { files, skipped, unreadable, big } = await listLocal(this.d.root, excluded);
    this.skipped = skipped;
    // Left out of the listing but still on disk (a folder or file that couldn't be read, a file over the limit): never a delete.
    const notListed = [...unreadable, ...big];
    const pendingSlots = new Set(this.state.journal.remote.map((c) => c.slot));
    // Folders included again: what the server has there comes down.
    for (const [slot, e] of Object.entries(this.state.base)) {
      if (!e.excluded || !this.includes(e.path, excluded)) continue;
      if (this.d.pathAllowed && !await this.d.pathAllowed(e.path)) continue;
      try {
        if (!(await this.reinclude(slot, e, files, wrote))) continue;
      } catch (err) {
        this.d.log?.(`Sync: a file in a folder included again couldn’t be fetched yet (${errCode(err)}).`);
        continue;
      }
      delete e.excluded;
      delete e.meta;
      delete e.had;
      delete e.doubt;
    }
    const bySlot = new Map<string, LocalFile & { slot: string }>();
    for (const f of files.values()) if (this.includes(f.rel, excluded)) bySlot.set(this.d.keys.slot(f.rel), { ...f, slot: this.d.keys.slot(f.rel) });

    interface Put {
      f: LocalFile;
      slot: string;
      sha: string;
      id: string;
      base: number;
      /** The version it replaces at the server: the one agreed at `base`. */
      prev: string | null;
    }
    interface Del {
      e: BaseEntry;
      slot: string;
      to?: string;
    }
    const puts: Put[] = [];
    const dels: Del[] = [];
    const seen: SyncState['seen'] = {};
    for (const [slot, f] of bySlot) {
      if (pendingSlots.has(slot)) continue;
      const b = this.state.base[slot];
      const s = this.state.seen[f.rel];
      let sha = s && s.size === f.size && s.mtime === f.mtime ? s.sha : null;
      if (!sha) {
        sha = await hashFile(f.abs);
        if (!sha) {
          this.skipped++;
          continue;
        }
      }
      seen[f.rel] = { size: f.size, mtime: f.mtime, sha };
      if (b && !b.excluded && b.sha === sha && b.path === f.rel) continue;
      if (b?.excluded && b.doubt) continue; // waiting for a change it can trust (reinclude)
      if (this.d.mayUpload?.(f.rel, sha) === false) continue;
      if (!b && this.d.arriving && !(await this.d.arriving(f.rel))) continue;
      const j = this.state.journal.uploads[slot];
      // A file keeps its id; a new one reuses the id of its interrupted upload, so the chunks already sent still match.
      const id = b && b.sha !== null && !b.excluded ? b.id : j && j.sha === sha ? j.id : randomUUID();
      puts.push({ f, slot, sha, id, base: b?.head ?? 0, prev: b?.sha ?? null });
    }
    for (const [slot, e] of Object.entries(this.state.base)) {
      if (e.sha === null || e.excluded || bySlot.has(slot) || pendingSlots.has(slot)) continue;
      if (!this.includes(e.path, excluded)) {
        // Excluded on this PC now: kept on the server and the other PCs, never deleted from here.
        e.excluded = true;
        e.had = e.sha;
        continue;
      }
      if (this.d.mayUpload?.(e.path) === false) continue;
      if (isExcluded(e.path, notListed)) continue;
      dels.push({ e, slot });
    }
    // Renames: a delete and an add of the same bytes keep the file's id, so the other PCs move it instead.
    for (const d of dels) {
      const p = puts.find((x) => x.sha === d.e.sha && !this.state.base[x.slot]?.sha && !dels.some((o) => o.to === x.f.rel));
      if (p) {
        p.id = d.e.id;
        d.to = p.f.rel;
      }
    }
    this.state.seen = { ...seen };

    let pushed = 0;
    let conflicted = false;
    const ready: { change: ChangeIn; done: () => void }[] = [];
    for (const p of puts) {
      try {
        if (!this.includes(p.f.rel) || (this.d.pathAllowed && !await this.d.pathAllowed(p.f.rel))) continue;
        const up = await this.upload(p.f, p.slot, p.sha, p.id);
        if (!up) continue;
        if (this.d.mayUpload?.(p.f.rel, p.sha) === false) continue;
        const meta: FileMeta = { v: 1, id: p.id, path: p.f.rel, sha: p.sha, size: p.f.size, mtime: p.f.mtime, chunks: up.chunks, prev: p.prev, by: this.d.device.id, author: this.d.author?.(p.f.rel) };
        ready.push({
          change: { slot: p.slot, base: p.base, meta: this.d.keys.sealMeta(p.slot, meta), blobs: up.chunks.map((c) => c.h), size: up.bytes, deleted: false },
          done: () => {
            this.state.base[p.slot] = { path: p.f.rel, id: p.id, head: 0, sha: p.sha, size: p.f.size };
            delete this.state.journal.uploads[p.slot];
          },
        });
      } catch (err) {
        if (err instanceof SyncHttpError && (err.status === 401 || err.status === 403 || ['quota', 'stale_epoch'].includes(err.code))) throw err;
        this.d.log?.(`Sync: a file couldn’t be sent yet (${errCode(err)}).`);
      }
    }
    for (const d of dels) {
      if (!this.includes(d.e.path) || (d.to && !this.includes(d.to))) continue;
      const meta: DeleteMeta = { v: 1, id: d.e.id, path: d.e.path, deleted: true, ...(d.to ? { to: d.to } : {}), prev: d.e.sha, by: this.d.device.id, author: this.d.author?.(d.e.path) };
      ready.push({
        change: { slot: d.slot, base: d.e.head, meta: this.d.keys.sealMeta(d.slot, meta), blobs: [], size: 0, deleted: true },
        done: () => {
          this.state.base[d.slot] = { path: d.e.path, id: d.e.id, head: 0, sha: null, size: 0 };
        },
      });
    }
    for (let i = 0; i < ready.length; i += POST_BATCH) {
      const batch = ready.slice(i, i + POST_BATCH);
      const results = await this.d.api.postChanges(this.vid, this.d.device.id, batch.map((x) => x.change), this.epoch);
      batch.forEach((x, j) => {
        const res = results[j];
        if (res?.ok) {
          x.done();
          this.state.base[x.change.slot]!.head = res.seq;
          pushed++;
        } else if (res && 'conflict' in res) conflicted = true;
      });
      await this.save();
    }
    this.waiting = puts.length + dels.length - pushed;
    return { pushed, conflicted };
  }

  /** A file's chunks sealed and sent (only those the server doesn't have: an interrupted upload picks up where it
   *  stopped, since the same bytes are sealed with the same nonces again). Null when the file changed meanwhile. */
  /** One path of a folder included again, made to agree with the server before the scan compares it. False leaves it
   *  known but not here (still marked excluded): nothing is sent for it, so it is never deleted anywhere, and it is tried
   *  again next scan or comes down with the slot's next change. */
  private async reinclude(slot: string, e: BaseEntry, files: Map<string, LocalFile>, wrote: string[]): Promise<boolean> {
    if (e.sha === null) return true; // deleted everywhere meanwhile: a file here goes up as a new one
    const f = files.get(e.path);
    const local = f ? await hashFile(f.abs) : null;
    if (f && local === null) return false;
    if (local === e.sha) return true;
    // No newer version arrived while excluded, so a different file here is only an edit made here: sent up as usual.
    if (f && !e.meta) return true;
    // The newest change came in doubt while excluded: nothing here is replaced by it (see keepAgainstReplay). With
    // nothing here, or only the copy from before the folder was excluded, the path waits for a change it can trust.
    if (e.doubt && (local === null || local === (e.had ?? null))) return false;
    // Fetch the server's version: from what was kept while excluded, or the agreed change in the log (a file removed here).
    const m = e.meta ? this.d.keys.openMeta<FileMeta>(slot, e.meta) : await this.agreedMeta(slot, e);
    if (!m || m.deleted || m.sha !== e.sha) return false;
    const temp = await tempBeside(this.d.root, e.path);
    try {
      await this.fetchInto(temp, m);
      if (e.doubt) {
        // This PC's file stays and goes up again; the server's version is kept beside it.
        const copy = await this.d.writer.conflictName(e.path);
        if (hasTextBase(copy, m.size)) await this.rememberBase(copy, m.sha, temp);
        if ((await this.d.writer.place(copy, temp, null)) !== 'ok') throw new NotNow('changed');
        await this.noteSeen(copy, m.sha);
        wrote.push(copy);
        this.state.stats.conflicts++;
        return true;
      }
      // Edited here while a newer version arrived: the server's takes the path, this PC's is kept beside it.
      if (local !== null && local !== (e.had ?? null)) {
        const copy = await this.keepConflictCopy(slot, e.path, e.path, local, wrote);
        if (copy) {
          const st = await fsp.stat(absOf(this.d.root, copy));
          files.set(copy, { rel: copy, abs: absOf(this.d.root, copy), size: st.size, mtime: Math.round(st.mtimeMs) });
          this.state.stats.conflicts++;
        }
      }
      if (hasTextBase(e.path, m.size)) await this.rememberBase(e.path, m.sha, temp);
      if ((await this.d.writer.place(e.path, temp, local)) !== 'ok') throw new NotNow('changed');
      await this.noteSeen(e.path, m.sha);
      if (this.state.journal.copied) delete this.state.journal.copied[slot];
    } finally {
      await fsp.rm(temp, { force: true }).catch(() => {});
    }
    wrote.push(e.path);
    const st = await fsp.stat(absOf(this.d.root, e.path));
    files.set(e.path, { rel: e.path, abs: absOf(this.d.root, e.path), size: st.size, mtime: Math.round(st.mtimeMs) });
    return true;
  }

  private async upload(f: LocalFile, slot: string, sha: string, id: string): Promise<{ chunks: { h: string; n: number }[]; bytes: number } | null> {
    const count = Math.max(1, Math.ceil(f.size / CHUNK_BYTES));
    let j = this.state.journal.uploads[slot];
    if (!j || j.sha !== sha || j.id !== id || j.nonces.length !== count) {
      j = { sha, id, nonces: Array.from({ length: count }, () => randomBytes(12).toString('hex')) };
      this.state.journal.uploads[slot] = j;
      await this.save();
    }
    const key = this.d.keys.fileKey(id);
    const sealAll = async (want: Set<number> | null, each: (i: number, sealed: Buffer, n: number) => Promise<void>) => {
      const fh = await fsp.open(f.abs, 'r');
      try {
        const buf = Buffer.alloc(Math.min(CHUNK_BYTES, Math.max(f.size, 1)));
        for (let i = 0; i < count; i++) {
          const { bytesRead } = await fh.read(buf, 0, Math.min(CHUNK_BYTES, f.size - i * CHUNK_BYTES), i * CHUNK_BYTES);
          if (want && !want.has(i)) continue;
          const plain = buf.subarray(0, bytesRead);
          await each(i, this.d.keys.sealChunk(key, id, i, plain, Buffer.from(j!.nonces[i]!, 'hex')), bytesRead);
        }
      } finally {
        await fh.close();
      }
    };
    const chunks: { h: string; n: number }[] = [];
    let bytes = 0;
    await sealAll(null, async (_i, sealed, n) => {
      chunks.push({ h: sha256hex(sealed), n });
      bytes += sealed.length;
    });
    if ((await hashFile(f.abs)) !== sha) return null; // changed while being read: next round
    if (hasTextBase(f.rel, f.size)) await this.rememberBase(f.rel, sha, f.abs);
    const missing = new Set(await this.d.api.missing(this.vid, [...new Set(chunks.map((c) => c.h))]));
    if (missing.size) {
      const want = new Set(chunks.map((c, i) => (missing.has(c.h) ? i : -1)).filter((i) => i >= 0));
      await sealAll(want, async (i, sealed) => {
        const h = sha256hex(sealed);
        if (h !== chunks[i]!.h) throw new NotNow('changed');
        if (!missing.has(h)) return;
        await this.d.api.putBlob(this.vid, h, sealed, this.epoch);
        missing.delete(h);
      });
    }
    return { chunks, bytes };
  }
}

const errCode = (err: unknown): string =>
  err instanceof SyncHttpError ? `${err.status} ${err.code}` : err && typeof err === 'object' && 'code' in err && typeof (err as { code: unknown }).code === 'string' ? (err as { code: string }).code : err instanceof Error ? err.constructor.name : 'error';

// ---- The loop ---------------------------------------------------------------------------------------------------

export type RunnerState = 'idle' | 'syncing' | 'paused' | 'offline' | 'error' | 'stopped';

export interface RunnerDeps {
  engine: SyncEngine;
  api: SyncApi;
  vaultId: string;
  deviceId: string;
  /** Long-poll seconds (0: plain polling every `pollMs`). */
  wait?: number;
  pollMs?: number;
  debounceMs?: number;
  /** A full round at least this often even with nothing heard (config folders the watcher leaves out). */
  sweepMs?: number;
  /** Whether this PC may write the vault now (another app holding it: sync waits). */
  gate?(): Promise<boolean>;
  onStatus?(s: RunnerState, detail: { error?: string; err?: unknown; result?: RoundResult }): void;
}

/** Runs rounds: on a kick (the vault's watcher, debounced), when the long poll hears something, and now and then. */
export class SyncRunner {
  state: RunnerState = 'stopped';
  error = '';
  last: RoundResult | null = null;
  private running = false;
  private paused = false;
  private wake: (() => void) | null = null;
  private poll: AbortController | null = null;
  private debounce: NodeJS.Timeout | undefined;
  private kicked = false;
  private backoff = 0;
  private loop: Promise<void> | null = null;

  constructor(private readonly d: RunnerDeps) {}

  private set(s: RunnerState, detail: { error?: string; err?: unknown; result?: RoundResult } = {}) {
    this.state = s;
    this.d.onStatus?.(s, detail);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.kicked = true;
    this.loop = this.run();
  }

  async stop(): Promise<void> {
    this.running = false;
    clearTimeout(this.debounce);
    this.poll?.abort();
    this.wake?.();
    await this.loop?.catch(() => {});
    this.loop = null;
    this.set('stopped');
  }

  pause(): void {
    this.paused = true;
    this.poll?.abort();
    this.set('paused');
  }

  resume(): void {
    this.paused = false;
    this.kick(0);
  }

  get isPaused() {
    return this.paused;
  }

  /** Something changed here: a round after the debounce (another change restarts the wait). */
  kick(ms = this.d.debounceMs ?? 2000): void {
    clearTimeout(this.debounce);
    this.debounce = setTimeout(() => {
      this.kicked = true;
      this.poll?.abort();
      this.wake?.();
    }, ms);
    this.debounce.unref?.();
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const t = setTimeout(() => {
        this.wake = null;
        resolve();
      }, ms);
      t.unref?.();
      this.wake = () => {
        clearTimeout(t);
        this.wake = null;
        resolve();
      };
    });
  }

  private async run(): Promise<void> {
    let lastRound = 0;
    while (this.running) {
      if (this.paused) {
        await this.sleep(60_000);
        continue;
      }
      const due = this.kicked || Date.now() - lastRound >= (this.d.sweepMs ?? 5 * 60_000);
      const allowed = !due || !this.d.gate || await this.d.gate().catch(() => false);
      if (!this.running) break;
      if (!allowed) {
        this.set('stopped', { error: 'read-only' });
        await this.sleep(30_000);
        continue;
      }
      if (due) {
        this.kicked = false;
        this.set('syncing');
        try {
          this.last = await this.d.engine.sync();
          lastRound = Date.now();
          this.backoff = 0;
          this.error = '';
          this.set('idle', { result: this.last });
        } catch (err) {
          const offline = !(err instanceof SyncHttpError) || err.status >= 500;
          this.error = err instanceof Error ? err.message : String(err);
          this.set(offline ? 'offline' : 'error', { error: this.error, err });
          this.backoff = Math.min(300_000, this.backoff ? this.backoff * 2 : 5_000);
          await this.sleep(this.backoff);
          this.kicked = true;
          continue;
        }
      }
      if (!this.running || this.paused) continue;
      // Wait for the server to have something newer (long poll), a kick, or the next sweep.
      const wait = this.d.wait ?? 25;
      if (wait > 0) {
        this.poll = new AbortController();
        try {
          const { changes } = await this.d.api.changes(this.d.vaultId, this.d.engine.state.cursor, { limit: 1, wait, device: this.d.deviceId, signal: this.poll.signal });
          if (changes.length) this.kicked = true;
        } catch (err) {
          if (!this.poll.signal.aborted) await this.sleep(Math.min(60_000, 5_000 + this.backoff));
          void err;
        } finally {
          this.poll = null;
        }
      } else await this.sleep(this.d.pollMs ?? 30_000);
    }
  }
}
