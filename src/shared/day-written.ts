// Tasks as they are written down, for the day's journal (src/shared/day-story.ts), so a page can set what was finished
// against what came in. A task whose words were changed, or that moved to another note, is still the same one. Pure.

import { taskWords, type Journal, type JournalDay } from './day-story';
import { addDays, isoOf } from './hub';

const TASK = /^\s*(?:[-*+]|\d{1,9}[.)])\s+\[(.)\]\s+(.*\S)\s*$/;
/** How many days back a task that turns up in another note is known by its words. */
const KNOWN = 30;
/** The most kept for one day. */
const DAY_MAX = 400;

/** The open tasks that came into a note between two versions of it, and the tasks that went. One reworded is in both. */
export function writtenBetween(before: string, after: string): { came: string[]; went: string[] } {
  const tasks = (text: string) => text.split(/\r?\n/).flatMap((line) => {
    const m = TASK.exec(line);
    const words = m && taskWords(m[2]);
    return words ? [{ words, open: !/[xX-]/.test(m[1]) }] : [];
  });
  const left = new Map<string, number>();
  // Finished between the two: there again and open, it is the next time of one that repeats, not a new one.
  const done = new Map<string, number>();
  const some = (of: Map<string, number>, words: string, by: number) => of.set(words, (of.get(words) ?? 0) + by);
  for (const t of tasks(before)) (some(left, t.words, 1), t.open || some(done, t.words, -1));
  const now = tasks(after);
  for (const t of now) t.open || some(done, t.words, 1);
  const came: string[] = [];
  for (const t of now) {
    if (left.get(t.words)) some(left, t.words, -1);
    else if (t.open && !(done.get(t.words)! > 0)) came.push(t.words);
  }
  return { came, went: [...left].flatMap(([words, n]) => Array<string>(n).fill(words)) };
}

/** The journal with what came into one note, and went from it, at this time. */
export function addWritten(journal: Journal, { path, at, came, went }: { path: string; at: number; came: readonly string[]; went: readonly string[] }): Journal {
  const iso = isoOf(at);
  const day: JournalDay = journal[iso] ?? { ticked: [], changed: [] };
  let written = [...(day.written ?? [])];
  const here = (words: string) => written.findIndex((t) => t.path === path && t.words === words);
  const reworded = Math.min(came.length, went.length);
  went.forEach((words, i) => {
    const n = here(words);
    if (n < 0) return;
    if (i < reworded) written[n] = { ...written[n], words: came[i] };
    // Taken out again on the day it was written: it never came to anything.
    else written.splice(n, 1);
  });
  const from = addDays(iso, -KNOWN);
  for (const words of came.slice(reworded)) {
    const moved = written.findIndex((t) => t.words === words);
    if (moved >= 0) written[moved] = { ...written[moved], path };
    else if (!Object.entries(journal).some(([d, x]) => d >= from && d < iso && x.written?.some((t) => t.words === words))) written.push({ path, words: words.slice(0, 300), at });
  }
  written = written.slice(-DAY_MAX);
  return { ...journal, [iso]: { ...day, written } };
}

/** The first day tasks were noted as they were written; null while none has been. */
export const writtenSince = (journal: Journal): string | null => Object.keys(journal).filter((d) => journal[d].written).sort()[0] ?? null;
