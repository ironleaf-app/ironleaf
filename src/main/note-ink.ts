// The ink drawn on a note, "<Note> (ink).json" beside it: read, written, and carried wherever its note goes.

import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { inkFileOf } from '../shared/note-ink';
import { win32Abs } from '../shared/paths';
import { renameWithRetry, writeFileAtomic } from './save-guard';

/** Far more than a note's ink ever is: a file this big is something else. */
const MOST = 40_000_000;

/** The ink file of a note on this disk; null for what has none. Nothing outside the notes, hidden or reached through a link. */
export async function inkPlace(root: string, note: unknown): Promise<string | null> {
  const rel = typeof note === 'string' ? inkFileOf(note.replace(/\\/g, '/')) : null;
  if (!rel || rel.length > 900 || rel.includes('\0') || path.posix.isAbsolute(rel) || /^[a-z]:/i.test(rel)) return null;
  if (rel.split('/').some((s) => !s || s.startsWith('.'))) return null;
  const file = path.resolve(root, ...rel.split('/'));
  const [home, real] = await Promise.all([fsp.realpath(root), fsp.realpath(path.dirname(file)).catch(() => '')]);
  if (real !== home && !real.startsWith(home + path.sep)) return null;
  if (await fsp.lstat(win32Abs(file, process.platform)).then((s) => !s.isFile(), () => false)) return null;
  return win32Abs(file, process.platform);
}

export async function readInkFile(root: string, note: unknown): Promise<string | null> {
  const file = await inkPlace(root, note);
  if (!file) return null;
  const size = await fsp.stat(file).then((s) => s.size, () => -1);
  return size < 0 || size > MOST ? null : fsp.readFile(file, 'utf8');
}

/** Nothing left to keep takes the file away. */
export async function writeInkFile(root: string, note: unknown, text: string | null): Promise<void> {
  const file = await inkPlace(root, note);
  if (!file) throw new Error('This note can’t be drawn on.');
  if (text === null) return void (await fsp.rm(file, { force: true }));
  if (text.length > MOST) throw new Error('There is too much ink on this note to save.');
  await writeFileAtomic(file, text);
}

/** A note moved, renamed or copied takes its ink along. */
export async function carryInk(root: string, from: string, to: string, how: 'move' | 'copy' = 'move'): Promise<void> {
  const [a, b] = await Promise.all([inkPlace(root, from), inkPlace(root, to)]);
  if (!a || !b || a === b || !(await fsp.stat(a).catch(() => null))) return;
  if (how === 'copy') await fsp.copyFile(a, b);
  else await renameWithRetry(a, b);
}

const IN_BIN = 'ink.json';

/** Into Recently deleted with its note: kept in the item's own folder there. */
export async function binInk(root: string, note: string, home: string): Promise<void> {
  const file = await inkPlace(root, note);
  if (file && (await fsp.stat(file).catch(() => null))) await renameWithRetry(file, path.join(home, IN_BIN));
}

/** Back from there, beside the note under the name it came back with. Ink drawn there since then is never written over. */
export async function unbinInk(root: string, home: string, note: string): Promise<void> {
  const kept = path.join(home, IN_BIN);
  const file = await inkPlace(root, note);
  if (file && (await fsp.stat(kept).catch(() => null)) && !(await fsp.stat(file).catch(() => null))) await renameWithRetry(kept, file);
}
