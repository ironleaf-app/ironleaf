// A light index of the copies Earlier versions keeps: for each note when each copy was kept, by whom, how much was new
// in it, its opening words, its things to do and how its project stood. It lets Rewind show any day at once without
// opening a copy. Built from the copies themselves in the background and added to as new ones are kept; it holds
// nothing they don't, and when it is lost or behind it is simply read again.

import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { followTodos, openingOf, saidIn, stoodIn, wordsAdded, type Kept, type Library, type Stood, type Todo } from '../../shared/rewind';
import { cleanAuthor } from '../../shared/versions';
import { isPrivatePath } from '../../shared/private';
import { writeFileAtomic } from '../save-guard';

interface Row {
  path: string;
  at: number[];
  /** A place in the index's authors; -1 not known. */
  by: number[];
  hash: string[];
  words: number[];
  said: [number, string][];
  todos: Todo[];
  stood?: Stood[];
  went?: number;
  names?: [number, string][];
}

interface Saved {
  version: 1;
  authors: string[];
  /** When the notes were last looked at: one that is gone now was still here then. */
  seen: number;
  rows: Record<string, Row>;
}

/** What is asked of the notes as they are now. */
export interface NowNote {
  path: string;
  title: string;
  mtime: number;
  born?: number;
  /** The project it belongs to. */
  of?: string;
  text: () => string | undefined;
}

const VERSION = 1;

export function hashOf(text: string): string {
  let a = 0x811c9dc5;
  let b = text.length;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x85ebca6b) + 1;
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

/** Copies read at once. */
const LOT = 32;
/** Reads copies some dozens at a time and hands them over in order: one wait for a lot of them, not one for each, which
 *  tells while the app is starting and every wait is long. One that can't be read is passed over. */
export async function readInLots<T>(of: readonly T[], read: (x: T) => Promise<string | null>, take: (x: T, text: string) => void): Promise<void> {
  for (let i = 0; i < of.length; i += LOT) {
    const lot = of.slice(i, i + LOT);
    const texts = await Promise.all(lot.map(read));
    texts.forEach((text, n) => text !== null && take(lot[n], text));
  }
}

const titleOf = (rel: string) => rel.split('/').at(-1)!.replace(/\.md$/i, '');

export class CopyIndex {
  private data: Saved = { version: VERSION, authors: [], seen: 0, rows: {} };
  private queue: Promise<void>;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private now = new Map<string, { mtime: number; hash: string }>();
  private closed = false;
  private open!: () => void;
  /** What was kept of the index is in, and it is known whether the copies have to be read for the first time. */
  readonly opened = new Promise<void>((done) => (this.open = done));
  /** While the copies are read for the first time. After that what is known is kept, and only what is new is read. */
  reading: { done: number; of: number } | undefined;

  constructor(
    /** The library's own folder of copies (src/main/recovery.ts). */
    private readonly copies: string,
    private readonly file: string,
    private readonly told: () => void = () => undefined,
  ) {
    this.queue = this.load();
  }

  /** Done once every copy there was when it was asked is in. */
  ready(): Promise<void> {
    return this.queue;
  }

  /** A note has a new copy. */
  kept(key: string): void {
    this.later(() => this.follow(key).then(() => this.told()));
  }

  /** A note has a new name; its copies went along. */
  renamed(from: string, fromKey: string, key: string): void {
    this.later(async () => {
      const row = this.data.rows[fromKey];
      delete this.data.rows[fromKey];
      if (row && !this.data.rows[key]) {
        // Only its place changed when the name is the same.
        if (titleOf(from) !== titleOf((await this.meta(key))?.path ?? from)) (row.names ??= []).push([Date.now(), titleOf(from)]);
        this.data.rows[key] = row;
      }
      await this.follow(key);
      this.told();
    });
  }

  async close(): Promise<void> {
    this.closed = true;
    await this.queue;
    if (this.timer) await this.save();
  }

  /** The day each note went that isn't there any more, where Ironleaf saw it go. */
  async findGone(notes: readonly NowNote[]): Promise<void> {
    const here = new Set(notes.map((n) => n.path.toLowerCase()));
    for (const [key, r] of Object.entries(this.data.rows)) {
      if (r.went === undefined && !here.has(r.path.toLowerCase())) r.went = (await this.meta(key))?.gone;
    }
  }

  /** Everything Rewind needs, with the notes as they are now. */
  library(notes: readonly NowNote[], keep: Library['keep']): Library {
    const here = new Map(notes.map((n) => [n.path.toLowerCase(), n]));
    const rows = new Map<string, Row>();
    const out: Kept[] = [];
    const seen = Date.now();
    for (const r of Object.values(this.data.rows)) {
      if (isPrivatePath(r.path) || !r.at.length) continue;
      if (here.has(r.path.toLowerCase())) {
        delete r.went;
        rows.set(r.path.toLowerCase(), r);
        continue;
      }
      r.went ??= Math.max(r.at.at(-1)!, Math.min(this.data.seen, seen));
      out.push({ path: r.path, title: titleOf(r.path), here: false, made: r.at[0], changed: r.at.at(-1)!, went: r.went, same: [], ...this.common(r) });
    }
    for (const n of notes) {
      const r = rows.get(n.path.toLowerCase());
      const made = Math.min(n.born ?? n.mtime, n.mtime, r?.at[0] ?? Infinity);
      if (!r) {
        out.push({ path: n.path, title: n.title, here: true, made, changed: n.mtime, at: [], by: [], words: [], same: [], said: [], todos: [], ...(n.of && { of: n.of }) });
        continue;
      }
      const hash = this.hashNow(n);
      const same = r.hash.flatMap((h, i) => (h === hash ? [i] : []));
      // A file can carry an older date than the words in it (a sync, a restore): the copies know better.
      let run = r.hash.length;
      while (run > 0 && r.hash[run - 1] === hash) run--;
      const changed = Math.max(n.mtime, run > 0 ? (r.at[run] ?? r.at.at(-1)! + 1) : 0);
      out.push({ path: n.path, title: n.title, here: true, made, changed, same, ...(n.of && { of: n.of }), ...this.common(r) });
    }
    if (seen - this.data.seen > 600_000) this.soon();
    // Nothing can be said of a note whose copies haven't been read yet.
    if (!this.reading) this.data.seen = seen;
    return { notes: out, authors: this.data.authors, keep, ...(this.reading && { reading: this.reading }) };
  }

  private common(r: Row) {
    return { at: r.at, by: r.by, words: r.words, said: r.said, todos: r.todos, ...(r.stood && { stood: r.stood }), ...(r.names && { names: r.names }) };
  }

  private hashNow(n: NowNote): string {
    const known = this.now.get(n.path);
    if (known?.mtime === n.mtime) return known.hash;
    const hash = hashOf(n.text() ?? '');
    this.now.set(n.path, { mtime: n.mtime, hash });
    return hash;
  }

  private later(job: () => Promise<void>): void {
    this.queue = this.queue.then(() => (this.closed ? undefined : job())).catch(() => undefined);
  }

  private async load(): Promise<void> {
    try {
      const was = JSON.parse(await fsp.readFile(this.file, 'utf8')) as Saved;
      if (was?.version === VERSION && was.rows && typeof was.rows === 'object' && Array.isArray(was.authors)) this.data = was;
    } catch {
      // Nothing kept yet, or not whole: the copies are read again.
    }
    const folders = new Set(await fsp.readdir(this.copies).catch(() => [] as string[]));
    for (const key of Object.keys(this.data.rows)) if (!folders.has(key)) delete this.data.rows[key];
    let n = 0;
    if (!Object.keys(this.data.rows).length) this.reading = { done: 0, of: folders.size };
    this.open();
    for (const key of folders) {
      if (this.closed) return;
      await this.follow(key).catch(() => undefined);
      n++;
      if (this.reading) this.reading.done = n;
      // Room for whatever the window asks in the meantime.
      if (n % 20 === 0) await new Promise((r) => setImmediate(r));
    }
    this.reading = undefined;
    if (n) this.told();
  }

  private async meta(key: string): Promise<{ path: string; by: Record<string, string>; made?: string; gone?: number } | null> {
    try {
      const m = JSON.parse(await fsp.readFile(path.join(this.copies, key, 'meta.json'), 'utf8')) as { path?: unknown; by?: Record<string, string>; made?: string; gone?: number };
      return typeof m.path === 'string' ? { path: m.path, by: m.by ?? {}, ...(m.made && { made: m.made }), ...(m.gone && { gone: m.gone }) } : null;
    } catch {
      return null;
    }
  }

  /** Brings one note's row up to the copies there are: ones that have gone are dropped and new ones read. */
  private async follow(key: string): Promise<void> {
    const dir = path.join(this.copies, key);
    const files = await fsp.readdir(dir).catch(() => null);
    const stamps = (files ?? []).flatMap((f) => (/^\d{10,16}\.md$/.test(f) ? [Number(f.slice(0, -3))] : [])).sort((a, b) => a - b);
    const was = this.data.rows[key];
    if (was && was.at.length === stamps.length && was.at.at(-1) === stamps.at(-1) && was.at[0] === stamps[0]) return;
    const meta = stamps.length ? await this.meta(key) : null;
    if (!meta) {
      if (was) delete this.data.rows[key];
      return this.soon();
    }
    let row: Row = was ?? { path: meta.path, at: [], by: [], hash: [], words: [], said: [], todos: [] };
    const still = new Set(stamps);
    const kept = row.at.filter((t) => still.has(t));
    const last = kept.at(-1) ?? 0;
    // A copy from before the ones that are known (another device's): the row is read again from the start.
    if (stamps.some((t) => t < last && !kept.includes(t))) row = { path: meta.path, at: [], by: [], hash: [], words: [], said: [], todos: [], ...(row.names && { names: row.names }) };
    else if (kept.length < row.at.length) this.drop(row, kept[0] ?? Infinity);
    row.path = meta.path;
    const from = row.at.at(-1) ?? 0;
    let before = from ? await this.read(dir, from) : null;
    const next = stamps.filter((at) => at > from);
    await readInLots(next, (at) => this.read(dir, at), (at, text) => {
      this.add(row, at, text, before, meta.by[String(at)], meta.made === String(at));
      before = text;
    });
    if (row.at.length) this.data.rows[key] = row;
    else delete this.data.rows[key];
    this.soon();
  }

  private read(dir: string, at: number): Promise<string | null> {
    return fsp.readFile(path.join(dir, `${at}.md`), 'utf8').catch(() => null);
  }

  private add(row: Row, at: number, text: string, before: string | null, by: string | undefined, made: boolean): void {
    const who = cleanAuthor(by);
    let author = who ? this.data.authors.indexOf(who) : -1;
    if (who && author < 0) author = this.data.authors.push(who) - 1;
    row.at.push(at);
    row.by.push(author);
    row.hash.push(hashOf(text));
    // Nothing says how much of the first copy was written that day, unless the note was made with it.
    row.words.push(before === null ? (made ? saidIn(text).length : 0) : wordsAdded(before, text));
    const said = openingOf(text, titleOf(row.path));
    if (row.said.at(-1)?.[1] !== said) row.said.push([at, said]);
    row.todos = followTodos(row.todos, before, text, at);
    const stood = stoodIn(text, row.path, at);
    const last = row.stood?.at(-1);
    if (stood && JSON.stringify({ ...last, at }) !== JSON.stringify(stood)) (row.stood ??= []).push(stood);
  }

  /** Forgets what was only in copies that have gone. */
  private drop(row: Row, first: number): void {
    const n = row.at.findIndex((t) => t >= first);
    const gone = n < 0 ? row.at.length : n;
    for (const list of [row.at, row.by, row.hash, row.words]) list.splice(0, gone);
    const since = <T,>(list: T[], at: (x: T) => number) => {
      const from = list.findLastIndex((x) => at(x) <= first);
      return from > 0 ? list.slice(from) : list;
    };
    row.said = since(row.said, (s) => s[0]);
    if (row.stood) row.stood = since(row.stood, (s) => s.at);
    row.todos = row.todos.filter((t) => t.to === undefined || t.to > first);
  }

  private soon(): void {
    if (this.timer || this.closed) return;
    this.timer = setTimeout(() => void this.save(), 10_000);
    this.timer.unref?.();
  }

  private async save(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    try {
      await fsp.mkdir(path.dirname(this.file), { recursive: true });
      await writeFileAtomic(this.file, JSON.stringify(this.data));
    } catch {
      // Read again next time.
    }
  }
}
