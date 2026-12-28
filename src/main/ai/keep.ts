// What the assistant keeps on this computer so it can be answered or taken back later: the changes each answer made
// (for its Undo) and the actions waiting for a yes. One small file per library, in Ironleaf's own data, so closing the
// app loses neither. Private notes never enter. No Electron here, so tests drive it directly.

import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { isPrivatePath } from '../../shared/private';
import type { Change } from '../agent';
import { libraryKey } from '../library-state';
import { writeFileAtomic } from '../save-guard';

const DAY = 86_400_000;

/** A list kept in one file for the library that is open: read once, written whole, one write at a time. */
export class Kept<T extends { id: string; at: number }> {
  private list: T[] = [];
  private file = '';
  private queue: Promise<void> = Promise.resolve();
  private ready: Promise<void> = Promise.resolve();

  constructor(
    private readonly folder: string,
    private readonly rules: { most: number; days: number; bytes: number; read(v: unknown): T | null; /** As it goes on disk; undefined keeps it in memory only. */ write?(entry: T): unknown; holds?(entry: T): boolean },
  ) {}

  /** Follows the library that is open; null while none is. */
  use(root: string | null): Promise<void> {
    this.list = [];
    this.file = root ? path.join(this.folder, `${libraryKey(root)}.json`) : '';
    const file = this.file;
    this.ready = (async () => {
      if (!file) return;
      let found: unknown = [];
      try {
        found = JSON.parse(await fsp.readFile(file, 'utf8'));
      } catch {
        // Nothing kept yet, or a file that can't be read: it starts again.
      }
      if (this.file !== file || !Array.isArray(found)) return;
      const read = found.flatMap((v) => {
        const entry = this.rules.read(v);
        return entry ? [entry] : [];
      });
      this.list = this.trimmed([...this.list, ...read.filter((x) => !this.list.some((y) => y.id === x.id))]);
    })();
    return this.ready;
  }

  private trimmed(list: T[]): T[] {
    const since = Date.now() - this.rules.days * DAY;
    const sorted = [...list].sort((a, b) => b.at - a.at);
    return sorted.filter((e, i) => this.rules.holds?.(e) || (i < this.rules.most && e.at >= since));
  }

  private save(): Promise<void> {
    const file = this.file;
    if (!file) return Promise.resolve();
    this.queue = this.queue.then(async () => {
      if (this.file !== file) return;
      // The oldest go first when the file would be too big to keep.
      const out: string[] = [];
      let bytes = 2;
      for (const e of this.list) {
        const shape = this.rules.write ? this.rules.write(e) : e;
        if (shape === undefined) continue;
        const text = JSON.stringify(shape);
        if (out.length && bytes + text.length > this.rules.bytes) break;
        out.push(text);
        bytes += text.length + 1;
      }
      await fsp.mkdir(path.dirname(file), { recursive: true });
      await writeFileAtomic(file, `[${out.join(',')}]`);
    }).catch(() => undefined);
    return this.queue;
  }

  all(): T[] {
    return [...this.list];
  }

  get(id: string): T | undefined {
    return this.list.find((e) => e.id === id);
  }

  has(id: string): boolean {
    return this.list.some((e) => e.id === id);
  }

  async put(entry: T): Promise<void> {
    await this.ready;
    this.list = this.trimmed([entry, ...this.list.filter((e) => e.id !== entry.id)]);
    await this.save();
  }

  async take(id: string): Promise<T | undefined> {
    await this.ready;
    const entry = this.get(id);
    if (!entry) return undefined;
    this.list = this.list.filter((e) => e.id !== id);
    await this.save();
    return entry;
  }

  /** Everything kept so far is on the disk. */
  async settled(): Promise<void> {
    await this.ready;
    await this.queue;
  }
}

// ── What each answer changed ─────────────────────────────────────────────────────────────────────────────────────

export interface Journal {
  id: string;
  at: number;
  changes: Change[];
}

const pathsOf = (c: Change): string[] => (c.kind === 'moved' ? [c.from, c.to] : c.kind === 'file-made' || c.kind === 'file-edited' || c.kind === 'remembered' ? [] : c.kind === 'vault-file' ? [c.file.path] : [c.path]);

function readChange(v: unknown): Change | null {
  if (!v || typeof v !== 'object') return null;
  const c = v as Record<string, unknown>;
  const words = (...keys: string[]) => keys.every((k) => typeof c[k] === 'string');
  switch (c.kind) {
    case 'made':
      return words('path', 'text') ? (c as unknown as Change) : null;
    case 'edited':
      return words('path', 'before', 'after') ? (c as unknown as Change) : null;
    case 'moved':
      return words('from', 'to') ? (c as unknown as Change) : null;
    case 'folder':
      return words('path') ? (c as unknown as Change) : null;
    case 'binned':
      return words('id', 'path', 'title') ? (c as unknown as Change) : null;
    case 'restored':
      return words('path', 'text') ? (c as unknown as Change) : null;
    case 'remembered':
      return words('id', 'words') ? (c as unknown as Change) : null;
    case 'file-made':
      return words('abs', 'name', 'hash') ? (c as unknown as Change) : null;
    case 'file-edited':
      return words('abs', 'name', 'hash', 'before') ? ({ ...c, before: Buffer.from(c.before as string, 'base64') } as unknown as Change) : null;
    case 'vault-file': {
      const f = c.file as Record<string, unknown> | undefined;
      const whole = f && typeof f.path === 'string' && (f.kind === 'file-made' ? typeof f.text === 'string' : f.kind === 'file-edited' && typeof f.before === 'string' && typeof f.after === 'string');
      return whole && words('library') ? (c as unknown as Change) : null;
    }
    default:
      return null;
  }
}

/** The journals of answers' changes, newest first: a month of them, while they fit in 24 MB. */
export const journalStore = (dataDir: string): Kept<Journal> =>
  new Kept<Journal>(path.join(dataDir, 'assistant', 'undo'), {
    most: 200,
    days: 30,
    bytes: 24 * 1024 * 1024,
    read(v) {
      const e = v as Partial<Journal> | null;
      if (!e || typeof e.id !== 'string' || typeof e.at !== 'number' || !Array.isArray(e.changes)) return null;
      const changes = e.changes.map(readChange);
      // One that can't be read whole can't be taken back whole: it isn't offered.
      if (!changes.length || changes.some((c) => !c)) return null;
      return { id: e.id, at: e.at, changes: changes as Change[] };
    },
    write: (e) => (mayKeep(e.changes) ? { ...e, changes: e.changes.map((c) => (c.kind === 'file-edited' ? { ...c, before: c.before.toString('base64') } : c)) } : undefined),
  });

/** Whether a set of changes may be kept on disk: a private note's words never are. */
export const mayKeep = (changes: Change[]): boolean => !changes.some((c) => pathsOf(c).some(isPrivatePath));

// ── Actions waiting for a yes ────────────────────────────────────────────────────────────────────────────────────

/** Something the assistant would like to do, held until the person says so. */
export interface Waiting {
  id: string;
  at: number;
  /** The question it came from. */
  asked: string;
  action: string;
  args: Record<string, unknown>;
  /** What it will do, as a button's sentence: "Move Old menu to the Bin". */
  words: string;
  /** What it will do it with, a line each. */
  facts: { label: string; value: string }[];
  /** The notes it touches, to open and look at first. */
  paths: string[];
  state: 'waiting' | 'done' | 'left';
  /** What came of it. */
  result?: string;
  /** To undo it, once done. */
  turnId?: string;
}

/** What waits is never dropped for its age or number; what was answered goes after a month. */
export const waitingStore = (dataDir: string): Kept<Waiting> =>
  new Kept<Waiting>(path.join(dataDir, 'assistant', 'waiting'), {
    most: 100,
    days: 30,
    bytes: 4 * 1024 * 1024,
    holds: (e) => e.state === 'waiting' && e.at >= Date.now() - 90 * DAY,
    read(v) {
      const e = v as Partial<Waiting> | null;
      if (!e || typeof e.id !== 'string' || typeof e.at !== 'number' || typeof e.action !== 'string' || typeof e.words !== 'string' || !e.args || typeof e.args !== 'object') return null;
      const texts = (list: unknown) => (Array.isArray(list) ? list.filter((p): p is string => typeof p === 'string') : []);
      return {
        id: e.id,
        at: e.at,
        asked: typeof e.asked === 'string' ? e.asked : '',
        action: e.action,
        args: e.args,
        words: e.words,
        facts: Array.isArray(e.facts) ? e.facts.filter((f) => f && typeof f.label === 'string' && typeof f.value === 'string') : [],
        paths: texts(e.paths),
        state: e.state === 'done' || e.state === 'left' ? e.state : 'waiting',
        ...(typeof e.result === 'string' ? { result: e.result } : {}),
        ...(typeof e.turnId === 'string' ? { turnId: e.turnId } : {}),
      };
    },
  });

// ── Words in pencil ──────────────────────────────────────────────────────────────────────────────────────────────

/** Changes to one note's words that wait in it (src/main/suggestions.ts), by the note's path. */
export interface Pencil {
  id: string;
  at: number;
  base: string;
  after: string;
}

export const pencilStore = (dataDir: string): Kept<Pencil> =>
  new Kept<Pencil>(path.join(dataDir, 'assistant', 'pencil'), {
    most: 400,
    days: 90,
    bytes: 24 * 1024 * 1024,
    read(v) {
      const e = v as Partial<Pencil> | null;
      if (!e || typeof e.id !== 'string' || typeof e.at !== 'number' || typeof e.base !== 'string' || typeof e.after !== 'string' || isPrivatePath(e.id)) return null;
      return { id: e.id, at: e.at, base: e.base, after: e.after };
    },
  });
