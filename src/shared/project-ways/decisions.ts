// What was decided in a project, wherever it is written: its own list and its meetings, each once, the newest first. Pure.

import { decisionsIn } from '../decided';
import { daysApart } from '../hub';
import { bareWords } from '../plain-text';
import { isoDayOf, parseProject } from '../project-file';
import { noteName, thingsIn } from '../noticed/alike';
import { stepKey } from '../noticed/plan-story';
import type { All } from '../noticed/types';

export interface Decision {
  key: string;
  /** '' when it has none. */
  day: string;
  words: string;
  /** Without its "because". */
  why: string;
  path: string;
  line?: number;
  title: string;
}
/** As words to read: without the moment of the recording it was said at, "(5:08)". */
const tidy = (s: string): string => bareWords(s).replace(/\s*\((?:\d{1,2}:)?\d{1,2}:\d{2}\)(?=\s*[.;]?\s*$)/, '').replace(/\s+/g, ' ').trim();
const about = (d: Decision) => new Set(thingsIn(d.words.split(/ \(decided by /)[0]).slice(0, 12));
/** One decision told twice, by the project and by the meeting it was made in: said within days, and mostly the same things. */
const same = (a: Decision, b: Decision): boolean => {
  if (stepKey(a.words) === stepKey(b.words)) return true;
  if (!a.day || !b.day || Math.abs(daysApart(a.day, b.day)) > 3) return false;
  const [x, y] = [about(a), about(b)];
  const both = [...x].filter((w) => y.has(w)).length;
  return both >= 3 && both / Math.min(x.size, y.size) >= 0.7;
};

const kept = new WeakMap<object, Map<string, Decision[]>>();
export function decisionsOf(all: All, path: string): Decision[] {
  let had = kept.get(all.notes);
  if (!had) kept.set(all.notes, (had = new Map()));
  if (!had.has(path)) had.set(path, read(all, path));
  return had.get(path)!;
}
function read(all: All, path: string): Decision[] {
  const p = all.project(path);
  if (!p) return [];
  const lines = p.text.split(/\r?\n/);
  const own = parseProject(p.text, p.name).decisions.map((d): Decision => {
    const line = lines.findIndex((l) => l.includes(d.what.trim().slice(0, 60)));
    return { key: stepKey(d.what), day: isoDayOf(d.date) ?? '', words: tidy(d.what), why: tidy(d.why ?? '').replace(/^because\s+/i, ''), path, ...(line < 0 ? {} : { line }), title: p.name };
  });
  const met = all.notes.filter((n) => n.project === path && n.path !== path && n.is === 'meeting' && n.day <= all.today).toSorted((a, b) => b.day.localeCompare(a.day) || a.path.localeCompare(b.path));
  const theirs = met.flatMap((n) => decisionsIn({ path: n.path, title: n.title, text: n.text, day: n.day, with: n.people }).map((d): Decision => {
    const [words, why] = splitWhy(tidy(d.words));
    return { key: stepKey(d.words), day: n.day, words, why, path: n.path, line: d.line, title: noteName(n.title) };
  }));
  const found: Decision[] = [];
  for (const d of [...own, ...theirs]) if (d.words && !found.some((x) => same(x, d))) found.push(d);
  return found.sort((a, b) => b.day.localeCompare(a.day));
}
/** "Keep the winch, because the children like it": what was chosen, and why. */
export function splitWhy(words: string): [string, string] {
  const m = /^(.{8,}?)[,;:]?\s+because\s+(.{6,})$/i.exec(words);
  return m && !/\bnot$/i.test(m[1]) ? [m[1], m[2].replace(/[.]+$/, '')] : [words, ''];
}
