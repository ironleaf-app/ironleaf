// Earlier versions: copies of notes as they change (at most every few minutes each, kept for some days), so an earlier
// version can be brought back even after the note was overwritten or deleted. Kept in Ironleaf's data folder, one folder
// per library and per note. Each copy says who made the change (19 Oct 2026, 5.0.0: the person, the assistant, The former
// host app, a sync…; src/shared/versions.ts): when someone else changes a note straight after, the last words are kept
// first under their own author, so the history never credits one person's typing to another.

import { createHash } from 'node:crypto';
import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { libraryKey } from './library-state';
import type { Snapshot, SnapshotFile } from '../shared/types';
import { cleanAuthor, type VersionAuthor } from '../shared/versions';

interface Meta {
  path: string;
  /** Who made each copy, by its id. */
  by?: Record<string, string>;
  /** The copy the note was made with, when Ironleaf saw it made: nothing in it was there before. */
  made?: string;
  /** When the note went from the folder, when Ironleaf saw it go. */
  gone?: number;
}

/** What a note said before the change being kept, and when that was saved; null: the change made the note. */
type Before = { text: string; at: number } | null;

const noteKey = (rel: string) => createHash('sha1').update(rel.toLowerCase()).digest('hex').slice(0, 24);

export class Recovery {
  private root = '';
  private dir = '';
  private lastTime = new Map<string, number>();
  private lastText = new Map<string, string>();
  /** The last write heard for each note, kept as a copy or not: its words and who made them. */
  private lastWrite = new Map<string, { text: string; by?: VersionAuthor }>();
  /** Copies are kept one at a time (a note written twice quickly never has its copies crossed). */
  private queue: Promise<void> = Promise.resolve();
  private lastStamp = 0;
  /** Told of each copy once it is kept, and of a note's copies going to its new name (src/main/parts/story.ts). */
  onKept: ((rel: string) => void) | null = null;
  onRenamed: ((from: string, to: string) => void) | null = null;

  constructor(
    private readonly dataDir: string,
    private readonly prefs: () => { minutes: number; days: number },
  ) {}

  /** Follows the library that is open. */
  use(libraryRoot: string): void {
    this.root = libraryRoot;
    this.dir = path.join(this.dataDir, 'recovery', libraryKey(libraryRoot));
    this.lastTime.clear();
    this.lastText.clear();
    this.lastWrite.clear();
    void this.prune();
  }

  private noteDir(rel: string): string {
    if (!this.dir) throw new Error('No notes are open.');
    return path.join(this.dir, noteKey(rel));
  }

  /**
   * Keeps a copy of this note's text when the last copy is old enough and the text has changed; `by` is who changed it
   * (left out: whoever wrote it last). A change by someone else is always kept, whatever the time since the last copy.
   */
  keep(rel: string, text: string, opts: boolean | { force?: boolean; by?: VersionAuthor; was?: Before } = {}): Promise<void> {
    const o = typeof opts === 'boolean' ? { force: opts } : opts;
    const run = this.queue.then(() => this.keepNow(rel, text, o.force === true, o.by, o.was));
    this.queue = run.catch(() => {});
    return run;
  }

  private async keepNow(rel: string, text: string, force: boolean, by: VersionAuthor | undefined, was: Before | undefined): Promise<void> {
    const { minutes } = this.prefs();
    if (!this.dir || (!force && !text.trim())) return;
    const key = rel.toLowerCase();
    const prev = this.lastWrite.get(key);
    // The same words again (the folder watcher hearing Ironleaf's own write): nothing new, and nobody new to credit.
    if (!force && prev && prev.text === text) return;
    const author = by ?? prev?.by;
    this.lastWrite.set(key, { text, ...(author ? { by: author } : {}) });
    if (!force && minutes <= 0) return;
    const now = Date.now();
    const handover = !!prev && !!author && prev.by !== author;
    try {
      // The last words before someone else's change, when no copy has them yet: kept under their own author first.
      if (handover && prev.text.trim() && this.lastText.get(key) !== prev.text) await this.write(rel, prev.text, prev.by);
      if (!force && !handover && now - (this.lastTime.get(key) ?? 0) < minutes * 60_000) return;
      if (this.lastText.get(key) === text) return;
      // The newest copy on disk may be the same text (from before Ironleaf started).
      const versions = await this.versions(rel);
      // The first change to a note with no copies yet: what it said until now is kept too, under the time it was saved.
      const first = !versions.length && !prev;
      if (first && was?.text.trim() && was.text !== text) await this.write(rel, was.text, undefined, Math.floor(was.at));
      if (versions[0] && !force) {
        const newest = await fsp.readFile(path.join(this.noteDir(rel), `${versions[0].id}.md`), 'utf8').catch(() => '');
        if (newest === text) {
          this.lastTime.set(key, now);
          this.lastText.set(key, text);
          return;
        }
      }
      await this.write(rel, text, author, undefined, first && was === null);
    } catch {
      // Recovery is a safety net: a copy that can't be written never stops the note being saved.
    }
  }

  /** One copy written, with who made it, under a time of its own (two in the same moment never share a name). `at` is
   *  for words saved some time ago. */
  private async write(rel: string, text: string, by: VersionAuthor | undefined, at?: number, made = false): Promise<void> {
    const dir = this.noteDir(rel);
    const key = rel.toLowerCase();
    const now = Math.max(Date.now(), this.lastStamp + 1);
    const stamp = at && at > 1e10 && at < now ? at : now;
    if (stamp === now) this.lastStamp = stamp;
    await fsp.mkdir(dir, { recursive: true });
    const meta = await this.meta(dir);
    const authors = { ...(meta?.by ?? {}), ...(by ? { [String(stamp)]: by } : {}) };
    await fsp.writeFile(path.join(dir, 'meta.json'), JSON.stringify({ path: rel, ...(Object.keys(authors).length ? { by: authors } : {}), ...(made ? { made: String(stamp) } : meta?.made ? { made: meta.made } : {}) } satisfies Meta), 'utf8');
    await fsp.writeFile(path.join(dir, `${stamp}.md`), text, 'utf8');
    this.lastTime.set(key, stamp);
    this.lastText.set(key, text);
    this.onKept?.(rel);
  }

  /** Notes that have gone from the folder: the day is put beside their copies. Written again, a note is back. */
  gone(rels: readonly string[]): Promise<void> {
    const run = this.queue.then(async () => {
      for (const rel of rels) {
        const dir = this.dir ? this.noteDir(rel) : '';
        const meta = dir ? await this.meta(dir) : null;
        if (!meta) continue;
        await fsp.writeFile(path.join(dir, 'meta.json'), JSON.stringify({ ...meta, gone: Date.now() } satisfies Meta), 'utf8');
        this.onKept?.(rel);
      }
    });
    this.queue = run.catch(() => {});
    return this.queue;
  }

  /** How often a copy is kept, and for how long. */
  keeps(): { minutes: number; days: number } {
    return this.prefs();
  }

  /** The words last heard for a note, a copy of them kept or not, and whose they are. */
  last(rel: string): { text: string; by?: VersionAuthor } | undefined {
    return this.lastWrite.get(rel.toLowerCase());
  }

  /** The copy a note was made with, when that is known and still kept. */
  async madeWith(rel: string): Promise<string | undefined> {
    return (await this.meta(this.noteDir(rel)))?.made;
  }

  private async meta(dir: string): Promise<Meta | null> {
    try {
      const v = JSON.parse(await fsp.readFile(path.join(dir, 'meta.json'), 'utf8')) as Meta;
      return v && typeof v.path === 'string' ? v : null;
    } catch {
      return null;
    }
  }

  /** The notes that have copies, newest first. */
  async list(): Promise<SnapshotFile[]> {
    if (!this.dir) return [];
    const out: SnapshotFile[] = [];
    let entries: string[] = [];
    try {
      entries = await fsp.readdir(this.dir);
    } catch {
      return [];
    }
    for (const entry of entries) {
      try {
        const meta = JSON.parse(await fsp.readFile(path.join(this.dir, entry, 'meta.json'), 'utf8')) as Meta;
        const times = (await fsp.readdir(path.join(this.dir, entry))).filter((f) => /^\d+\.md$/.test(f)).map((f) => Number(f.slice(0, -3)));
        if (times.length) out.push({ path: meta.path, count: times.length, latest: Math.max(...times) });
      } catch {
        // A folder without its record is skipped.
      }
    }
    return out.sort((a, b) => b.latest - a.latest);
  }

  async versions(rel: string): Promise<Snapshot[]> {
    const dir = this.noteDir(rel);
    let files: string[] = [];
    try {
      files = (await fsp.readdir(dir)).filter((f) => /^\d+\.md$/.test(f));
    } catch {
      return [];
    }
    const authors = (await this.meta(dir))?.by ?? {};
    const out = await Promise.all(
      files.map(async (f): Promise<Snapshot> => {
        const stat = await fsp.stat(path.join(dir, f)).catch(() => null);
        const id = f.slice(0, -3);
        const by = cleanAuthor(authors[id]);
        return { id, time: Number(id), size: stat?.size ?? 0, ...(by ? { by } : {}) };
      }),
    );
    return out.sort((a, b) => b.time - a.time);
  }

  async read(rel: string, id: string): Promise<string> {
    if (!/^\d{10,16}$/.test(id)) throw new Error('Unknown copy.');
    return fsp.readFile(path.join(this.noteDir(rel), `${id}.md`), 'utf8');
  }

  /** A renamed or moved note keeps its copies. */
  async renamed(from: string, to: string): Promise<void> {
    if (!this.dir || from.toLowerCase() === to.toLowerCase()) return;
    const src = this.noteDir(from);
    const dest = this.noteDir(to);
    try {
      await fsp.access(src);
    } catch {
      return;
    }
    try {
      const [own, old] = [await this.meta(src), await this.meta(dest)];
      const by = { ...(old?.by ?? {}), ...(own?.by ?? {}) };
      await fsp.mkdir(dest, { recursive: true });
      for (const f of await fsp.readdir(src)) if (/^\d+\.md$/.test(f)) await fsp.rename(path.join(src, f), path.join(dest, f)).catch(() => {});
      await fsp.writeFile(path.join(dest, 'meta.json'), JSON.stringify({ path: to, ...(Object.keys(by).length ? { by } : {}), ...(own?.made && !old ? { made: own.made } : {}) } satisfies Meta), 'utf8');
      const was = this.lastWrite.get(from.toLowerCase());
      if (was) this.lastWrite.set(to.toLowerCase(), was);
      await fsp.rm(src, { recursive: true, force: true });
      this.onRenamed?.(from, to);
    } catch {
      // The copies stay under the old name.
    }
  }

  /** Copies older than the days set in Settings go (Ironleaf's own copies, never a note). A note with newer ones keeps
   *  the last of the old: it is what the note said on the first of those days. */
  async prune(): Promise<void> {
    const dir = this.dir;
    if (!dir) return;
    const cutoff = Date.now() - this.prefs().days * 86_400_000;
    let entries: string[] = [];
    try {
      entries = await fsp.readdir(dir);
    } catch {
      return;
    }
    for (const entry of entries) {
      const folder = path.join(dir, entry);
      try {
        const files = (await fsp.readdir(folder)).filter((f) => /^\d+\.md$/.test(f));
        const old = files.filter((f) => Number(f.slice(0, -3)) < cutoff).sort((a, b) => Number(a.slice(0, -3)) - Number(b.slice(0, -3)));
        if (old.length < files.length) old.pop();
        for (const f of old) await fsp.rm(path.join(folder, f), { force: true });
        if (old.length === files.length) await fsp.rm(folder, { recursive: true, force: true });
      } catch {
        // Skipped this time.
      }
    }
  }

  get library(): string {
    return this.root;
  }
}
