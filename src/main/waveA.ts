// Wave A's window requests (3.1): comments kept beside notes (#3) and writing in place (#10). Registered from app.ts in
// one line, through its trusted-page handler.

import { mergeCommentSidecar } from '../shared/biz-live-comments';
import { randomUUID } from 'node:crypto';
import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { marginsIn, type MarginOf } from '../shared/margins';
import { commentsFileFor, mentionsPerson, readComments, type CommentMention, type NoteComments } from '../shared/comments';
import type { Job } from './ai/jobs';
import { KeyedQueue } from './save-guard';
import { isPrivatePath } from '../shared/private';
import { cleanAnswer, isWriteAction, placeAnswer, WRITE_SYSTEM, writeAsk } from '../shared/write-in-place';

interface WaveADeps {
  commentsChanged?(rel: string, before: NoteComments, after: NoteComments): void;
  spaceFor?(rel: string): { folder: string; rel: string } | null;
  spaces?(): { folder: string }[];
  canEdit?(rel: string): boolean;
  root: () => string | null;
  /** The one door for jobs (src/main/ai/jobs.ts). */
  job: Job;
  /** Offers the note's change as suggested changes (NoteSuggestions.offer): how many changes wait. */
  offer: (rel: string, current: string, after: string) => number;
}

type Handle = (channel: string, fn: (...args: any[]) => unknown) => void;

const str = (v: unknown) => (typeof v === 'string' ? v : '');
/** A note's path as the window names it: forward slashes (so "Private notes\\x.md" is seen as private too). */
const notePath = (v: unknown) => str(v).replace(/\\/g, '/');

/** Reference files: at most this many, each at most this big, and this much in all (3.1 review: twenty 8 MB files once
 *  went to the window on every "[@"). */
const CITE_FILES = 20;
const CITE_FILE_BYTES = 8_000_000;
const CITE_TOTAL_BYTES = 16_000_000;

function sidecar(root: string, rel: string, spaceFor?: WaveADeps['spaceFor']): string | null {
  const space = spaceFor?.(rel);
  const home = space ? path.resolve(root, ...space.folder.split('/')) : root;
  const file = commentsFileFor(space ? space.rel : rel);
  if (!file) return null;
  const full = path.resolve(home, file);
  const base = path.resolve(home, '.neuralvault', 'comments');
  return full.startsWith(base + path.sep) ? full : null;
}

async function readFileJson(file: string): Promise<unknown> {
  try {
    return JSON.parse(await fsp.readFile(file, 'utf8'));
  } catch {
    return null;
  }
}

async function* sidecars(dir: string): AsyncGenerator<string> {
  let entries: import('node:fs').Dirent[] = [];
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) yield* sidecars(full);
    else if (e.name.endsWith('.json')) yield full;
  }
}

export interface WaveAApi {
  /** Moves (or drops when moving into private notes) the comments sidecar(s) for a renamed/moved note or folder. */
  moveComments(from: string, to: string): Promise<void>;
}

export function registerWaveA(handle: Handle, deps: WaveADeps): WaveAApi {
  const need = () => {
    const root = deps.root();
    if (!root) throw new Error('Open a notes folder first.');
    return root;
  };
  // One note's comments are written one at a time (3.1 review: two writes at once shared a temp file and could lose
  // the note's comments or bring back a deleted thread).
  const queue = new KeyedQueue();

  // Comments (#3): read and write one note's threads; a private note never keeps any.
  handle('comments:read', async (rel: unknown) => {
    const r = notePath(rel);
    if (isPrivatePath(r)) return { version: 1, threads: [] };
    const file = sidecar(need(), r, deps.spaceFor);
    return file ? readComments(await readFileJson(file)) : { version: 1, threads: [] };
  });
  handle('comments:write', async (rel: unknown, data: unknown, source?: { before?: NoteComments; live?: boolean }) => {
    const r = notePath(rel);
    if (isPrivatePath(r)) throw new Error('Private notes don’t keep comments.');
    if (!source?.live && deps.canEdit && !deps.canEdit(r)) throw new Error('This shared space is read-only on this PC.');
    const file = sidecar(need(), r, deps.spaceFor);
    if (!file) throw new Error('This note’s comments can’t be kept.');
    const clean: NoteComments = readComments(data);
    await queue.run(file, async () => {
      const previous = await readFileJson(file);
      const before = source?.before ? readComments(source.before) : readComments(previous);
      const merged = mergeCommentSidecar(readComments(before), clean, previous);
      if (!readComments(merged).threads.length && Object.keys(merged).length === 2) {
        await fsp.rm(file, { force: true });
        if (!source?.live) deps.commentsChanged?.(r, before, clean);
        return;
      }
      await fsp.mkdir(path.dirname(file), { recursive: true });
      const temp = `${file}.${process.pid}.${randomUUID()}.tmp`;
      try {
        await fsp.writeFile(temp, JSON.stringify(merged, null, 2), 'utf8');
        await fsp.rename(temp, file);
        if (!source?.live) deps.commentsChanged?.(r, before, clean);
      } finally {
        await fsp.rm(temp, { force: true }).catch(() => undefined);
      }
    });
  });
  // A note moved or renamed: its comments go with it. Into private notes they don't go: they are let go.
  const moveComments = async (from: unknown, to: unknown): Promise<void> => {
    const root = deps.root();
    if (!root) return;
    const a = sidecar(root, notePath(from), deps.spaceFor);
    if (!a) return;
    const dirA = a.slice(0, -'.json'.length);
    if (isPrivatePath(notePath(to))) {
      await queue.run(a, async () => {
        await fsp.rm(a, { force: true });
        await fsp.rm(dirA, { recursive: true, force: true });
      });
      return;
    }
    const b = sidecar(root, notePath(to), deps.spaceFor);
    if (!b || a === b) return;
    // Both places held, always in the same order, the queue's own (its keys are lower case), so two moves the other
    // way round never wait on each other (3.1, 10 Dec 2026: B.md→a.md beside a.md→b.md waited for ever); a rename in
    // case only is one place to the queue.
    const [first, second] = a.toLowerCase() < b.toLowerCase() ? [a, b] : [b, a];
    const both = (fn: () => Promise<void>) => (first.toLowerCase() === second.toLowerCase() ? queue.run(first, fn) : queue.run(first, () => queue.run(second, fn)));
    await both(async () => {
      try {
        await fsp.mkdir(path.dirname(b), { recursive: true });
        await fsp.rename(a, b);
      } catch {
        // No comments to move.
      }
      // A folder moved or renamed (polish 2, 9 Dec 2026): the comments of every note inside it go with it.
      const dirB = b.slice(0, -'.json'.length);
      try {
        if ((await fsp.stat(dirA)).isDirectory()) {
          await fsp.mkdir(path.dirname(dirB), { recursive: true });
          await fsp.rename(dirA, dirB);
        }
      } catch {
        // No folder of comments to move.
      }
    });
  };
  handle('comments:move', async (from: unknown, to: unknown) => {
    need();
    await moveComments(from, to);
  });
  // Every note in a margin (shared/margins.ts). One whose note is gone, or is private, is left out.
  handle('comments:margins', async () => {
    const root = need();
    const out: MarginOf[] = [];
    const roots = [{ folder: '', dir: path.join(root, '.neuralvault', 'comments') }, ...(deps.spaces?.() ?? []).map((s) => ({ folder: s.folder, dir: path.join(root, s.folder, '.neuralvault', 'comments') }))];
    for (const { folder, dir } of roots) {
      for await (const file of sidecars(dir)) {
        const rel = path.relative(dir, file).split(path.sep).join('/').replace(/\.json$/, '');
        const note = folder ? `${folder}/${rel}` : rel;
        if (isPrivatePath(rel) || isPrivatePath(note)) continue;
        const found = marginsIn(note, readComments(await readFileJson(file)).threads);
        if (found.length && (await fsp.stat(path.join(root, note)).catch(() => null))) out.push(...found);
      }
    }
    return out;
  });
  // Every comment that names a person (their page's list), newest first.
  handle('comments:mentions', async (name: unknown) => {
    const who = str(name);
    const root = need();
    const out: CommentMention[] = [];
    if (!who.trim()) return out;
    const roots = [{ folder: '', dir: path.join(root, '.neuralvault', 'comments') }, ...(deps.spaces?.() ?? []).map((s) => ({ folder: s.folder, dir: path.join(root, ...s.folder.split('/'), '.neuralvault', 'comments') }))];
    for (const { folder, dir } of roots) {
      for await (const file of sidecars(dir)) {
        const rel = path.relative(dir, file).split(path.sep).join('/').replace(/\.json$/, '');
        const note = folder ? `${folder}/${rel}` : rel;
        if (isPrivatePath(rel) || isPrivatePath(note)) continue;
        const data = readComments(await readFileJson(file));
        for (const t of data.threads) {
          for (const m of t.messages) {
            if (mentionsPerson(m.text, who)) out.push({ note, thread: t.id, quote: t.anchor.quote, text: m.text, author: m.author, at: m.at, resolved: t.resolved });
          }
        }
      }
    }
    return out.sort((x, y) => y.at.localeCompare(x.at)).slice(0, 200);
  });

  // Citations (#22): the reference files in the notes folder (BibTeX .bib, CSL JSON .csl.json or references.json,
  // as a reference manager exports them), read from disk only; nothing is looked up on the web.
  // A file read before and unchanged since is not read again.
  const citeCache = new Map<string, { mtime: number; size: number; text: string }>();
  handle('citations:files', async () => {
    const root = need();
    const out: { rel: string; text: string }[] = [];
    let total = 0;
    const full = () => out.length >= CITE_FILES || total >= CITE_TOTAL_BYTES;
    const walk = async (dir: string, depth: number): Promise<void> => {
      if (depth > 6 || full()) return;
      let entries: import('node:fs').Dirent[] = [];
      try {
        entries = await fsp.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        if (full()) return;
        if (e.name.startsWith('.') || e.name === 'node_modules') continue;
        const at = path.join(dir, e.name);
        if (e.isDirectory()) await walk(at, depth + 1);
        // A plain file only: a link (which may point out of the notes) or a device is never read.
        else if (e.isFile() && (/\.(bib|csl\.json)$/i.test(e.name) || /^(references|bibliography|library)\.json$/i.test(e.name))) {
          try {
            const stat = await fsp.lstat(at);
            if (!stat.isFile() || stat.size > CITE_FILE_BYTES || total + stat.size > CITE_TOTAL_BYTES) continue;
            const kept = citeCache.get(at);
            const text = kept && kept.mtime === stat.mtimeMs && kept.size === stat.size ? kept.text : await fsp.readFile(at, 'utf8');
            citeCache.set(at, { mtime: stat.mtimeMs, size: stat.size, text });
            total += stat.size;
            out.push({ rel: path.relative(root, at).split(path.sep).join('/'), text });
          } catch {
            // Unreadable: left out.
          }
        }
      }
    };
    await walk(root, 0);
    // Only files still there are kept read (3.1, 10 Dec 2026: renamed, deleted or another vault's stayed in memory).
    const seen = new Set(out.map((f) => path.join(root, f.rel)));
    for (const at of [...citeCache.keys()]) if (!seen.has(at)) citeCache.delete(at);
    return out;
  });

  // Writing in place (#10): the selection rewritten by the person's model, offered as suggested changes.
  handle('write:in-place', async (rel: unknown, current: unknown, from: unknown, to: unknown, action: unknown, language: unknown) => {
    const r = str(rel);
    const text = str(current);
    if (isPrivatePath(r)) return { error: 'Private notes aren’t sent to the AI.' };
    if (!isWriteAction(action)) return { error: 'Choose what to do with the words.' };
    const a = typeof from === 'number' ? from : -1;
    const b = typeof to === 'number' ? to : -1;
    if (a < 0 || b < a || b > text.length) return { error: 'Select the words first.' };
    const passage = text.slice(a, b);
    if (!passage.trim()) return { error: 'Select the words first.' };
    if (passage.length > 12000) return { error: 'Select a shorter passage (up to about two pages).' };
    const { reply, error } = await deps.job({ kind: 'write', sources: [{ path: r, words: passage.trim(), needed: true }], system: WRITE_SYSTEM, user: writeAsk(action, str(language)), whole: true });
    if (error) return { error };
    const words = cleanAnswer(reply ?? '');
    if (!words) return { error: 'The model gave no words back. Try again.' };
    const after = placeAnswer(text, a, b, action, words);
    const count = deps.offer(r, text, after);
    return { count };
  });

  return { moveComments };
}
