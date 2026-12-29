// Sensitivity levels and the audit trail on the main side (Wave 4, 24 Oct 2026; the rules are src/shared/sensitivity.ts).
// The vault's sensitivity file (.neuralvault/sensitivity.json: folder and type defaults, files' and assets' levels, each
// agent's access, how Family-private photos are asked for) is read here and written whole, so it syncs and every PC and
// the former host app decide the same. A note's own level is its `sensitivity:` property, read from the index.
//
// The audit trail: one JSON Lines file per PC per month in .neuralvault/audit, so two PCs never write the same file; who
// or what read, saw, changed or was refused which sensitive item, and when (never a secret's value, never an Open item's
// everyday reads). The former host app writes its own lines there the same way.
//
// Agents get in only through a gate made here (src/main/agent-gate.ts): the side chat, outside agents and Full control.
//
// The file damaged (a sync cut short, a power cut, another program): it never reads as "nothing marked", which would open
// every note. Each time it reads well a copy is kept in Ironleaf's own data on this PC; when it doesn't, that copy is
// used, and with none every note is closed to AI. The window is told either way (health), and putRight mends it.

import { promises as fsp, readFileSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { SeenBy } from '../shared/ai-seen';
import { recordCandidates } from '../shared/file-records';
import { libraryKey } from './library-state';
import { renameWithRetry, writeFileAtomic } from './save-guard';
import {
  aiNever,
  allows,
  auditFileName,
  auditLine,
  AUDIT_FOLDER,
  decide,
  emptyStore,
  fileKeptHere,
  fileLevelOf,
  isDestination,
  keptHereRefusal,
  levelLabel,
  levelOf,
  marksAnything,
  NEVER_REFUSAL,
  NOT_TOLD,
  privacyWords,
  readAuditLine,
  readSensitivity,
  refusal,
  SENSITIVITY_FILE,
  writeSensitivity,
  type AgentId,
  type AuditEntry,
  type Decision,
  type Destination,
  type KeptHere,
  type Level,
  type LevelOf,
  type PrivacyHealth,
  type PutRight,
  type SensitivityStore,
  UNREADABLE,
} from '../shared/sensitivity';

export interface SensitivityHost {
  root(): string | null;
  /** A note's properties as the index has them (undefined: not a note the index knows). */
  props(rel: string): Record<string, unknown> | undefined;
  /** This PC's name in the audit trail. */
  pc?: string;
  /** Ironleaf's own data on this PC: the last good copy of each vault's file is kept there, never in the vault. */
  dataDir?: string;
  /** The open vault's identity (null: it has none yet), so a copy is only ever used for the vault it was made from. */
  vaultId?(root: string): string | null;
  log?(message: string): void;
}

/** The last good copy of one vault's file. */
interface Copy {
  at: number;
  vault: string | null;
  store: SensitivityStore;
}

/** The file as last read. */
interface Read {
  root: string;
  mtime: number;
  size: number;
  checked: number;
  store: SensitivityStore;
  state: PrivacyHealth['state'];
  copyAt?: number;
}

/** A one-use OK from the person for a Family-private photo (an agent's request, allowed on its card). */
interface Grant {
  who: AgentId;
  rel: string;
  until: number;
}

const GRANT_MS = 10 * 60 * 1000;
const RECHECK_MS = 1500;

const COPIES = 'privacy';
const CLOSED_EDIT = 'Your privacy settings couldn’t be read, so they can’t be changed yet. Put them right first in Settings › Privacy and secrets.';

export class Sensitivity {
  private cache: Read | null = null;
  private grants: Grant[] = [];
  private writing: Promise<void> = Promise.resolve();
  private listeners = new Set<() => void>();
  /** Told of everything an assistant or a program read, whatever its level. */
  onSeen: ((s: SeenBy) => void) | null = null;
  readonly pc: string;

  constructor(private host: SensitivityHost) {
    this.pc = host.pc || os.hostname() || 'this PC';
  }

  private file(root: string) {
    return path.join(root, ...SENSITIVITY_FILE.split('/'));
  }

  /** The vault's sensitivity file as it is now (read again when it changed on disk: another PC synced it). */
  store(): SensitivityStore {
    const root = this.host.root();
    if (!root) return emptyStore();
    const now = Date.now();
    const had = this.cache?.root === root ? this.cache : null;
    if (had && now - had.checked < RECHECK_MS) return had.store;
    let mtime = -1;
    let size = -1;
    let gone = false;
    let store: SensitivityStore | null = null;
    try {
      const st = statSync(this.file(root));
      mtime = st.mtimeMs;
      size = st.size;
      // One that read well is read again only when it changed; one that didn't, every time (a lock or a sync passes).
      if (had?.state === 'fine' && had.mtime === mtime && had.size === size) {
        had.checked = now;
        return had.store;
      }
      store = readSensitivity(readFileSync(this.file(root), 'utf8'));
    } catch (err) {
      gone = ['ENOENT', 'ENOTDIR'].includes((err as NodeJS.ErrnoException).code ?? '');
    }
    // What is kept to this computer, dropped by a version of Ironleaf that doesn't know it: still the person's choice.
    if (store && !store.hereOnly) {
      const kept = this.copyOf(root)?.store.hereOnly;
      if (kept) store = { ...store, hereOnly: kept };
    }
    const next = this.stateOf(root, store, gone);
    this.cache = { root, mtime, size, checked: now, ...next };
    if (store && (!had || had.state !== 'fine' || had.mtime !== mtime || had.size !== size)) this.keepCopy(root, store);
    if (next.state !== 'fine' && had?.state !== next.state) this.host.log?.(`Privacy settings: the vault’s file ${gone ? 'is gone' : 'couldn’t be read'}; ${next.state === 'copy' ? 'this PC’s last good copy is used' : 'there is no copy here, so every note is closed to AI'}.`);
    if (had && (had.mtime !== mtime || had.size !== size || had.state !== next.state)) for (const fn of this.listeners) fn();
    return this.cache.store;
  }

  /** What the file's words come to: themselves, this PC's copy, or everything closed. */
  private stateOf(root: string, store: SensitivityStore | null, gone: boolean): Pick<Read, 'store' | 'state' | 'copyAt'> {
    if (store) return { store, state: 'fine' };
    const copy = this.copyOf(root);
    // No file, and nothing was ever marked here: a vault as it starts.
    if (gone && !(copy && marksAnything(copy.store))) return { store: emptyStore(), state: 'fine' };
    if (copy) return { store: copy.store, state: 'copy', copyAt: copy.at };
    return { store: { ...emptyStore(), closed: true }, state: 'closed' };
  }

  // ── The last good copy, on this PC ──

  private copyFile(root: string): string | null {
    return this.host.dataDir ? path.join(this.host.dataDir, COPIES, libraryKey(root), 'last-good.json') : null;
  }

  private copyOf(root: string): Copy | null {
    const file = this.copyFile(root);
    if (!file) return null;
    try {
      const v = JSON.parse(readFileSync(file, 'utf8')) as { at?: unknown; vault?: unknown; levels?: unknown };
      const store = readSensitivity(JSON.stringify(v.levels ?? null));
      if (!store || typeof v.at !== 'number') return null;
      const vault = typeof v.vault === 'string' ? v.vault : null;
      // Another vault made at the same place is not the one this was copied from.
      const here = this.host.vaultId?.(root) ?? null;
      return vault && here && vault !== here ? null : { at: v.at, vault, store };
    } catch {
      return null;
    }
  }

  private keepCopy(root: string, store: SensitivityStore): void {
    const file = this.copyFile(root);
    if (!file) return;
    const words = JSON.stringify({ version: 1, at: Date.now(), vault: this.host.vaultId?.(root) ?? null, levels: JSON.parse(writeSensitivity(store)) }, null, 1);
    this.writing = this.writing.then(async () => {
      try {
        await fsp.mkdir(path.dirname(file), { recursive: true });
        await writeFileAtomic(file, `${words}\n`);
      } catch (err) {
        this.host.log?.(`Privacy settings: this PC’s copy couldn’t be kept (${err instanceof Error ? err.message : String(err)})`);
      }
    });
  }

  /** Whether the file reads, in a state the window can show. */
  health(): PrivacyHealth {
    this.store();
    const { state, copyAt } = (this.host.root() ? this.cache : null) ?? { state: 'fine' as const, copyAt: undefined };
    return { state, words: privacyWords({ state, copyAt }, Date.now()), ...(copyAt === undefined ? {} : { copyAt }) };
  }

  /** The file read once more, or put right by the person (PutRight says what each does). */
  async putRight(how: PutRight): Promise<PrivacyHealth> {
    if (how === 'again') {
      if (this.cache) this.cache.checked = 0;
      return this.health();
    }
    await this.write((now, state) => {
      if (state === 'fine') return null;
      if (how === 'nothing-marked') return emptyStore();
      if (state !== 'copy') throw new Error('There is no copy of your privacy settings on this PC.');
      return now;
    });
    return this.health();
  }

  /** Changes whenever the file does (gates keep their records apart by it). */
  stamp(): string {
    this.store();
    return `${this.cache?.mtime ?? -1}:${this.cache?.state ?? 'fine'}:${this.cache?.copyAt ?? ''}`;
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** The file changed by `mutate` and written whole (through a temporary file, so it is never half written). */
  async update(mutate: (s: SensitivityStore) => void): Promise<SensitivityStore> {
    await this.write((now, state) => {
      // With no copy, one change on top of nothing would open every other note.
      if (state === 'closed') throw new Error(CLOSED_EDIT);
      const next = structuredClone(now);
      mutate(next);
      return next;
    });
    return this.store();
  }

  /** The file as `change` makes it of what is there now (null: left as it is). One that couldn't be read is put aside
   *  first, never written over. */
  private async write(change: (now: SensitivityStore, state: PrivacyHealth['state']) => SensitivityStore | null): Promise<void> {
    const root = this.host.root();
    if (!root) throw new Error('Open a vault first.');
    const run = this.writing.then(async () => {
      this.cache = null;
      const now = this.store();
      const state = (this.cache as Read | null)?.state ?? 'fine';
      const next = change(now, state);
      if (!next) return;
      const abs = this.file(root);
      await fsp.mkdir(path.dirname(abs), { recursive: true });
      if (state !== 'fine') await this.putAside(abs);
      await writeFileAtomic(abs, writeSensitivity(next));
      this.cache = null;
      this.store();
    });
    this.writing = run.catch(() => {});
    await run;
    for (const fn of this.listeners) fn();
  }

  /** A file that couldn't be read, kept beside its place under a dated name. */
  private async putAside(abs: string): Promise<void> {
    if (!(await fsp.lstat(abs).catch(() => null))) return;
    const d = new Date();
    const two = (x: number) => String(x).padStart(2, '0');
    const day = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
    let to = '';
    for (let i = 1; !to || (await fsp.lstat(to).catch(() => null)); i++) to = abs.replace(/\.json$/i, `.unreadable-${day}${i > 1 ? `-${i}` : ''}.json`);
    await renameWithRetry(abs, to, undefined, 'put aside');
    this.host.log?.(`Privacy settings: the file that couldn’t be read is kept as ${path.basename(to)}.`);
  }

  /** A note's or file's level and where it comes from. */
  levelOf(rel: string): LevelOf {
    // A file kept with a record is as private as its record (a family album's photos are Family-private).
    if (!/\.md$/i.test(rel)) return fileLevelOf(this.store(), rel, (r) => this.host.props(r));
    const props = this.host.props(rel);
    return levelOf(this.store(), rel, props?.sensitivity, props?.type, props?.area);
  }

  level(rel: string): Level {
    return this.levelOf(rel).level;
  }

  /** Whether a level is open to an agent at all, for words that go `to` there. */
  allows(who: AgentId, level: Level, to: Destination | undefined): boolean {
    return this.refusal(who, level, 'This agent', to) === null;
  }

  /** Why a level isn't open to an agent, in words (null: it is). */
  refusal(who: AgentId, level: Level, name: string, to: Destination | undefined): string | null {
    const store = this.store();
    if (store.closed) return UNREADABLE;
    if (!isDestination(to)) return NOT_TOLD;
    if (!allows(store, who, level)) return refusal(level, name);
    if (to !== 'here' && store.hereOnly?.levels.includes(level)) return keptHereRefusal({ by: 'level', name: levelLabel(level) }, to, name);
    return null;
  }

  /** Which of the person's choices keeps this item to models on this computer (null: none). */
  keptHere(rel: string): KeptHere | null {
    const store = this.store();
    return store.hereOnly ? fileKeptHere(store, rel, this.level(rel), (r) => this.host.props(r)) : null;
  }

  /** Whether the person keeps this one from every AI: a note by its own `ai: never`, a file by the note it is kept with. */
  never(rel: string): boolean {
    const says = (p: string) => aiNever(this.host.props(p)?.ai);
    return /\.md$/i.test(rel) ? says(rel) : recordCandidates(rel).some(says);
  }

  /** Whether an agent may have this item now, for words that go `to` there (a Family-private photo: only with the
   *  person's OK for this use). Not told where: refused. */
  decide(who: AgentId, rel: string, name: string, to: Destination | undefined): Decision {
    const level = this.level(rel);
    const store = this.store();
    const no = (why: string): Decision => ({ ok: false, level, consent: false, why });
    if (this.never(rel)) return no(NEVER_REFUSAL);
    if (!store.closed && !isDestination(to)) return no(NOT_TOLD);
    const d = decide(store, who, rel, level, name);
    if (!d.ok && !d.consent) return d;
    if (to !== 'here') {
      const kept = this.keptHere(rel);
      if (kept) return no(keptHereRefusal(kept, to ?? 'cloud', name));
    }
    if (!d.ok && this.hasGrant(who, rel)) return { ok: true, level };
    return d;
  }

  // ── One-use OKs for Family-private photos ──

  grant(who: AgentId, rel: string): void {
    this.grants = this.grants.filter((g) => g.until > Date.now() && !(g.who === who && g.rel === rel));
    this.grants.push({ who, rel, until: Date.now() + GRANT_MS });
  }

  private hasGrant(who: AgentId, rel: string): boolean {
    return this.grants.some((g) => g.who === who && g.rel.toLowerCase() === rel.toLowerCase() && g.until > Date.now());
  }

  /** The OK used up (one use). */
  useGrant(who: AgentId, rel: string): boolean {
    const i = this.grants.findIndex((g) => g.who === who && g.rel.toLowerCase() === rel.toLowerCase() && g.until > Date.now());
    if (i < 0) return false;
    this.grants.splice(i, 1);
    return true;
  }

  // ── The audit trail ──

  private auditDir(root: string) {
    return path.join(root, ...AUDIT_FOLDER.split('/'));
  }

  /** One line in this PC's file for the month (written in order; a failure is logged, never thrown at an agent). */
  audit(entry: Omit<AuditEntry, 'at' | 'pc'> & { at?: number }): void {
    const root = this.host.root();
    if (!root) return;
    const e: AuditEntry = { ...entry, at: entry.at ?? Date.now(), pc: this.pc };
    this.writing = this.writing.then(async () => {
      try {
        const dir = this.auditDir(root);
        await fsp.mkdir(dir, { recursive: true });
        await fsp.appendFile(path.join(dir, auditFileName(e.at, this.pc)), auditLine(e), 'utf8');
      } catch (err) {
        this.host.log?.(`Audit trail: a line couldn’t be written (${err instanceof Error ? err.message : String(err)})`);
      }
    });
  }

  /** Waits for lines written so far (tests, export). */
  async settled(): Promise<void> {
    await this.writing;
  }

  /** The trail, newest first, from every PC's files (the last `months` months). */
  async trail(opts: { months?: number; limit?: number } = {}): Promise<AuditEntry[]> {
    await this.settled();
    const root = this.host.root();
    if (!root) return [];
    const dir = this.auditDir(root);
    let names: string[] = [];
    try {
      names = (await fsp.readdir(dir)).filter((n) => /^\d{4}-\d{2} .+\.jsonl$/.test(n));
    } catch {
      return [];
    }
    const months = Math.max(1, opts.months ?? 12);
    const from = new Date();
    from.setMonth(from.getMonth() - (months - 1));
    const first = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, '0')}`;
    const out: AuditEntry[] = [];
    for (const n of names.filter((x) => x.slice(0, 7) >= first)) {
      let text = '';
      try {
        text = await fsp.readFile(path.join(dir, n), 'utf8');
      } catch {
        continue;
      }
      for (const line of text.split('\n')) {
        if (!line.trim()) continue;
        const e = readAuditLine(line);
        if (e) out.push(e);
      }
    }
    out.sort((a, b) => b.at - a.at);
    return out.slice(0, opts.limit ?? 5000);
  }
}
