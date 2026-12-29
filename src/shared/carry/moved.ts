// What moved between two versions of a note: the same words with another day in them. A project's own days are read from its
// properties and its list of dates. One that comes round again, and a line whose words changed too, did not move. Pure.

import { parseProject, isProjectText, isoDayOf } from '../project-file';
import { daysSaid } from './written';

export interface Moved {
  path: string;
  /** What it is a day for, in its own words. */
  words: string;
  from: string;
  to: string;
  /** For a figure, `from` and `to` are the two as they were written. */
  kind: 'line' | 'project' | 'figure';
  /** The line as it is now, when it is one line. */
  line?: string;
  /** Which of the line's figures it is. */
  at?: number;
}

const REPEATS = /🔁|\brepeat(?:s|ing)?::/u;
const DONE = /^\s*(?:[-*+]|\d{1,9}[.)])\s+\[[xX-]\]/;
/** Properties that say when a note was touched, not when something is. */
const TOUCHED = /^\s*(?:updated|modified|created|checked|reviewed|date|day|last\b[^:]*|read|added)\s*:/i;
const DUE = /📅️?\s*(\d{4}-\d{2}-\d{2})/u;
const HOLE = '\u0001';
const MARKS = /(?:📅|⏳|🛫|✅|❌|➕|⏫|🔺|🔼|🔽|⏬|⏱|🔔)️?|\[[a-z-]+::[^\]]*\]|(?:🆔|⛔)️?\s*[\w,-]+/giu;

/** A line's own words, without its days and marks. */
export function plainWords(line: string, ref: string): string {
  let out = line;
  // A row of a table: the cell that says what it is, which is the one with the most words.
  if (/^\s*\|.*\|\s*$/.test(line)) {
    const cells = line.split(/(?<!\\)\|/).map((c) => plainWords(` ${c.trim()}`, ref));
    return cells.reduce((a, c) => (c.length > a.length ? c : a), '');
  }
  for (const d of daysSaid(line, ref).reverse()) out = out.slice(0, d.from) + ' ' + out.slice(d.to);
  return out
    .replace(/(?:⏳|🛫|✅|❌|➕)️?\s*\d{4}-\d{2}-\d{2}/gu, ' ')
    .replace(/⏱️?\s*\S+/gu, ' ')
    .replace(MARKS, ' ')
    .replace(/^\s*(?:>\s*)*(?:(?:[-*+]|\d{1,9}[.)])\s+)?(?:\[.\]\s+)?(?:#{1,6}\s+)?/, '')
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1')
    .replace(/[*_~`]+/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+(?:by|on|due|until|before|from|at|is|for)?\s*[:–—,-]?\s*$/i, '')
    .trim();
}

/** A line with a hole where each day was, and the days. A task's own day is a mark that may stand anywhere among its
 *  marks, so it is read on its own and the marks are left out. */
function shape(line: string, ref: string): { key: string; days: string[] } {
  const due = DUE.exec(line);
  const rest = due ? line.slice(0, due.index) + ' ' + line.slice(due.index + due[0].length) : line;
  const days = daysSaid(rest, ref);
  let key = rest;
  for (const d of [...days].reverse()) key = key.slice(0, d.from) + HOLE + key.slice(d.to);
  key = key.replace(/(?:⏳|🛫|✅|❌|➕)️?\s*\d{4}-\d{2}-\d{2}/gu, ' ').replace(/⏱️?\s*\S+/gu, ' ').replace(MARKS, ' ');
  return { key: key.replace(/\s+/g, ' ').trim(), days: [...days.map((d) => d.iso), ...(due ? [due[1]] : [])] };
}

/** Every day that moved in one note between two of its versions. `ref`: today, for a day that says no year. */
export function movedIn(path: string, before: string, after: string, ref: string): Moved[] {
  if (before === after) return [];
  const name = (path.split('/').pop() ?? path).replace(/\.md$/i, '');
  const out: Moved[] = [];
  let was = before;
  let is = after;
  if (isProjectText(before) && isProjectText(after)) {
    const [a, b] = [parseProject(before, name), parseProject(after, name)];
    const [from, to] = [isoDayOf(a.due), isoDayOf(b.due)];
    if (from && to && from !== to) out.push({ path, words: b.name || name, from, to, kind: 'project' });
    // Its properties are its own: the days in them were just read.
    [was, is] = [was, is].map((t) => t.replace(/^---\r?\n[\s\S]*?\n---(?:\r?\n|$)/, ''));
  }
  const old = was.split(/\r?\n/);
  const now = is.split(/\r?\n/);
  const kept = new Map<string, number>();
  for (const l of now) kept.set(l, (kept.get(l) ?? 0) + 1);
  // Lines that went, by their words without their days.
  const gone = new Map<string, string[][]>();
  for (const l of old) {
    const n = kept.get(l) ?? 0;
    if (n) kept.set(l, n - 1);
    else if (/\d/.test(l)) {
      const s = shape(l, ref);
      if (s.days.length) gone.set(s.key, [...(gone.get(s.key) ?? []), s.days]);
    }
  }
  if (!gone.size) return out;
  const there = new Set(old);
  for (const l of now) {
    if (there.has(l) || !/\d/.test(l) || REPEATS.test(l) || DONE.test(l) || TOUCHED.test(l)) continue;
    const s = shape(l, ref);
    const days = gone.get(s.key)?.shift();
    if (!days || days.length !== s.days.length) continue;
    const at = s.days.findIndex((d, i) => d !== days[i]);
    // Two days changed at once is a line written again, or a run of days: which one to carry is not known.
    if (at < 0 || s.days.some((d, i) => i !== at && d !== days[i])) continue;
    const words = plainWords(l, ref);
    if (words) out.push({ path, words, from: days[at], to: s.days[at], kind: 'line', line: l });
  }
  return out;
}
