// SPDX-License-Identifier: AGPL-3.0-or-later
// The work ahead out of a list of tasks: what somebody has to do themselves and by when. What waits on another person, or
// on a task that isn't theirs, can't be planned and is told apart; what has no day and holds nothing up is kept for the
// room that is left over. Pure.

import type { Work } from './lay';
import { learnTakes, takes, type Learned, type Take } from './takes';

export interface Given {
  key: string;
  path: string;
  line: number;
  words: string;
  done: boolean;
  due: string | null;
  time?: string | null;
  reminder?: boolean;
  someday?: true;
  start?: string;
  scheduled?: string;
  length?: number;
  spent?: number;
  priority?: string;
  waits?: string[];
  /** Every id it goes by. */
  ids: readonly string[];
  parentLine?: number;
  parts?: { done: number; total: number };
  project: string | null;
  mtime: number;
  /** Whoever it is on, when that is somebody else; and whoever it waits for. */
  who?: string;
  waitsFor?: string;
  mine: boolean;
}
export interface Gathered {
  work: Work[];
  /** No day, and nothing waits on them: the most pressing first, then the newest. */
  loose: Work[];
  /** What can't be started yet, and what is in the way: a person's name, or the words of a task that is not theirs. */
  stuck: { key: string; on: string }[];
  takes: ReadonlyMap<string, Take>;
  learned: Learned;
}
const PRESSING: Record<string, number> = { highest: 3, high: 2, medium: 1 };
/** A job with parts of its own is only the last of it: its parts are counted by themselves. */
const LAST_OF_IT = 10;

export function gatherWork(tasks: readonly Given[], today: string): Gathered {
  const learned = learnTakes(tasks.filter((t) => t.mine));
  const open = tasks.filter((t) => !t.done);
  const byId = new Map(open.flatMap((t) => t.ids.map((id) => [id, t] as const)));
  const byLine = new Map(open.map((t) => [`${t.path}:${t.line}`, t]));
  const partsOf = new Map<string, string[]>();
  for (const t of open) if (t.parentLine !== undefined && t.mine) partsOf.set(`${t.path}:${t.parentLine}`, [...(partsOf.get(`${t.path}:${t.parentLine}`) ?? []), t.key]);
  const stuck: Gathered['stuck'] = [];
  const long = new Map<string, Take>();
  const mine: Work[] = [];
  const news = new Map<string, number>();
  for (const t of open) {
    if (!t.mine || t.reminder || t.someday) continue;
    if (t.waitsFor) {
      stuck.push({ key: t.key, on: t.waitsFor });
      continue;
    }
    const before = (t.waits ?? []).flatMap((id) => byId.get(id) ?? []);
    const theirs = before.find((b) => !b.mine);
    if (theirs) {
      stuck.push({ key: t.key, on: theirs.who || theirs.words });
      continue;
    }
    // A part is due when the whole is, if nobody said otherwise.
    const whole = t.parentLine === undefined ? undefined : byLine.get(`${t.path}:${t.parentLine}`);
    const due = t.due ?? whole?.due ?? null;
    const parts = t.parts && t.parts.total > t.parts.done;
    const take = parts && !t.length ? { min: LAST_OF_IT, from: 'usual' as const } : takes(t, learned);
    long.set(t.key, take);
    news.set(t.key, t.mtime);
    mine.push({
      key: t.key,
      words: t.words,
      min: take.min,
      due,
      start: t.start ?? null,
      planned: t.scheduled ?? null,
      pressing: PRESSING[t.priority ?? ''] ?? 0,
      after: [...before.map((b) => b.key), ...(parts ? partsOf.get(`${t.path}:${t.line}`) ?? [] : [])],
      fixed: !!t.time && !!t.due && t.due >= today,
      project: t.project,
    });
  }
  // One with no day of its own is needed when something with a day waits on it.
  const by = new Map(mine.map((w) => [w.key, w]));
  const needed = new Set<string>();
  const reach = (w: Work): void => {
    for (const k of w.after ?? []) if (!needed.has(k) && by.has(k)) (needed.add(k), reach(by.get(k)!));
  };
  for (const w of mine) if (w.due || w.planned) reach(w);
  const holdsDay = (w: Work) => !!w.due || !!w.planned || needed.has(w.key);
  return {
    work: mine.filter(holdsDay),
    loose: mine.filter((w) => !holdsDay(w) && !(w.start && w.start > today) && !(w.after ?? []).some((k) => by.has(k))).sort((a, b) => (b.pressing ?? 0) - (a.pressing ?? 0) || news.get(b.key)! - news.get(a.key)! || a.words.localeCompare(b.words)),
    stuck,
    takes: long,
    learned,
  };
}

/** The tasks with no day that would fit in what a day has left, the first of them first. */
export function roomFor(loose: readonly Work[], min: number, most = 3): Work[] {
  const out: Work[] = [];
  let left = min;
  for (const w of loose) if (w.min <= left && out.length < most) (out.push(w), (left -= w.min));
  return out;
}
