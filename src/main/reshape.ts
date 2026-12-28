// SPDX-License-Identifier: AGPL-3.0-or-later
// A page rearranged, kept as one job with one Undo. Every file is looked at before anything is written, and one that
// changed underneath stops the whole job. The notes made or added to are written first and the page itself last, so a
// crash half way leaves words twice, never gone. What a job did is kept on disk for each library, so it can be undone
// after a restart. No Electron here: tests drive it directly.

import { randomUUID } from 'node:crypto';
import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { libraryKey } from './library-state';
import { writeFileAtomic } from './save-guard';

const MOST_JOBS = 20;
/** Above this many characters in all, the oldest jobs go. */
const MOST_WORDS = 6_000_000;
const MOST_FILES = 200;

export interface ReshapeFile {
  path: string;
  /** Null when the note is made here. */
  was: string | null;
  text: string;
}
export interface ReshapeJob {
  id: string;
  at: number;
  /** What was done, in a few words. */
  said: string;
  path: string;
  files: ReshapeFile[];
}
export interface ReshapeHost {
  /** The words on disk now, or null when there is no such file. */
  read(path: string): Promise<string | null>;
  write(path: string, text: string, was: string | null): Promise<void>;
  /** Puts a note back as it was. */
  back(path: string, text: string, now: string): Promise<void>;
  /** Moves a note to the bin. */
  bin(path: string): Promise<void>;
  /** A name no file has, beside `beside`. */
  free(beside: string, title: string): Promise<string>;
}

const clean = (v: unknown): ReshapeFile[] =>
  (Array.isArray(v) ? v : []).flatMap((f: Partial<ReshapeFile> | null) => (f && typeof f.path === 'string' && typeof f.text === 'string' && (f.was === null || typeof f.was === 'string') ? [{ path: f.path, was: f.was, text: f.text }] : []));

export class ReshapeStore {
  private jobs: ReshapeJob[] = [];
  private file = '';
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly dataDir: string,
    private readonly host: ReshapeHost,
  ) {}

  async use(root: string | null): Promise<void> {
    this.jobs = [];
    this.file = root ? path.join(this.dataDir, 'reshape', `${libraryKey(root)}.json`) : '';
    if (!this.file) return;
    try {
      const v: unknown = JSON.parse(await fsp.readFile(this.file, 'utf8'));
      this.jobs = (Array.isArray(v) ? (v as Partial<ReshapeJob>[]) : []).flatMap((j) => (j && typeof j.id === 'string' && typeof j.at === 'number' && typeof j.path === 'string' ? [{ id: j.id, at: j.at, path: j.path, said: String(j.said ?? ''), files: clean(j.files) }] : [])).slice(0, MOST_JOBS);
    } catch {
      this.jobs = [];
    }
  }

  /** One at a time: two jobs never read and write across each other. */
  private one<T>(run: () => Promise<T>): Promise<T> {
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async save(): Promise<void> {
    let words = 0;
    this.jobs = this.jobs.slice(0, MOST_JOBS).filter((j, i) => (words += j.files.reduce((n, f) => n + f.text.length + (f.was?.length ?? 0), 0)) <= MOST_WORDS || i === 0);
    if (!this.file) return;
    await fsp.mkdir(path.dirname(this.file), { recursive: true });
    await writeFileAtomic(this.file, JSON.stringify(this.jobs));
  }

  apply(input: { path: string; files: ReshapeFile[]; bin: { title: string; text: string }[]; said: string }): Promise<{ id: string; made: string[]; changed: string[] }> {
    return this.one(async () => {
      const files = clean(input.files);
      if (!files.length) throw new Error('Nothing has been changed.');
      if (files.length + input.bin.length > MOST_FILES) throw new Error(`That is more than ${MOST_FILES} notes in one go. Do part of it, keep it, then do the rest.`);
      for (const f of files) {
        const now = await this.host.read(f.path);
        if (now === f.was) continue;
        const name = f.path.split('/').pop()!.replace(/\.md$/i, '');
        throw new Error(f.was === null ? `There is already a note called “${name}” there. Nothing was changed.` : now === null ? `“${name}” isn’t there any more. Nothing was changed.` : `“${name}” was changed since you opened this. Nothing was changed: what you did is now set over how it is, so look again, then keep it.`);
      }
      // The page last: until it is written, every word is still on it.
      const order = [...files].sort((a, b) => Number(a.path === input.path) - Number(b.path === input.path));
      const done: ReshapeFile[] = [];
      try {
        for (const b of input.bin) {
          const p = await this.host.free(input.path, b.title);
          await this.host.write(p, b.text, null);
          await this.host.bin(p);
        }
        for (const f of order) {
          await this.host.write(f.path, f.text, f.was);
          done.push(f);
        }
      } catch (err) {
        // One that can't be written takes the others back with it.
        for (const f of done.reverse()) await this.put(f).catch(() => undefined);
        throw err;
      }
      const job: ReshapeJob = { id: randomUUID(), at: Date.now(), said: input.said, path: input.path, files };
      this.jobs.unshift(job);
      await this.save();
      return { id: job.id, made: files.filter((f) => f.was === null).map((f) => f.path), changed: files.filter((f) => f.was !== null).map((f) => f.path) };
    });
  }

  /** One file as it was before; false when it has been changed since. */
  private async put(f: ReshapeFile): Promise<boolean> {
    const now = await this.host.read(f.path);
    if (now !== f.text) return false;
    if (f.was === null) await this.host.bin(f.path);
    else await this.host.back(f.path, f.was, now);
    return true;
  }

  undo(id: string): Promise<{ words: string; back: number; missed: string[] }> {
    return this.one(async () => {
      const job = this.jobs.find((j) => j.id === id);
      if (!job) throw new Error('That can’t be undone any more. How the note was before is in its Earlier versions.');
      const missed: string[] = [];
      let back = 0;
      // The page first: its words are home before the notes they went to are put away.
      const order = [...job.files].sort((a, b) => Number(b.path === job.path) - Number(a.path === job.path));
      for (const f of order) {
        const ok = await this.put(f).catch(() => false);
        if (ok) back++;
        else {
          missed.push(f.path.split('/').pop()!.replace(/\.md$/i, ''));
          // The page wasn't put back, so the notes its words went to have to stay.
          if (f.path === job.path) return { words: `“${missed[0]}” was changed since, so nothing was undone. How it was before is in its Earlier versions.`, back: 0, missed };
        }
      }
      this.jobs = this.jobs.filter((j) => j !== job);
      await this.save();
      return { words: missed.length ? `Put back, except ${missed.length === 1 ? `“${missed[0]}”, which was` : `${missed.length} notes that were`} changed since.` : 'Put back as it was.', back, missed };
    });
  }

  /** The jobs that can still be undone, the latest first. */
  list(note?: string): Omit<ReshapeJob, 'files'>[] {
    return this.jobs.filter((j) => !note || j.path === note).map(({ id, at, said, path: p }) => ({ id, at, said, path: p }));
  }
}
