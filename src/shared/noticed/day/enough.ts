// What is left of today against the time left of it: what has to stay, and what harms nobody by waiting. A thing can wait
// only when nothing says otherwise: it isn't due today, nobody is named as waiting for it, nothing else waits on it, it
// has no time of its own, and there is a day with room for it before it is due. Pure.

import { isFor, namedIn } from '../../named';
import { setScheduled } from '../../task-plan';
import { clockAt, soonIn, soonOn, upper } from '../say';
import type { All, SeenJob } from '../types';
import { daysAhead, isMine, type DaysAhead } from './ahead';

export interface Stays { path: string; line: number; words: string; min: number; why: string }
export interface Waits extends Stays { raw: string; next: string; to: string }
export interface LeftToday {
  /** Minutes there still are for work today, and minutes of it left. */
  room: number;
  need: number;
  stays: Stays[];
  /** The least needed first. */
  waits: Waits[];
}

export const forToday = (j: SeenJob, today: string): boolean => !j.done && !j.reminder && !j.someday && !j.waitsFor && isMine(j) && !(j.start && j.start > today) && (j.due === today || (!!j.planned && j.planned <= today));
/** Minutes left for one's own work today: a day off somebody has put work on is taken as a day worked. */
export function roomToday({ rooms, ways }: Pick<DaysAhead, 'rooms' | 'ways'>): number {
  const [r] = rooms;
  if (!r.off) return r.min;
  const open = r.free.reduce((t, f) => t + f.to - f.from, 0);
  return Math.floor(Math.min(ways.day * Math.min(1, open / 600), open * 0.6) / 5) * 5;
}

export function leftToday(all: All, d: DaysAhead = daysAhead(all)): LeftToday {
  const { today } = all;
  const minOf = (j: SeenJob): number => d.takes.get(j.key)?.min ?? j.length ?? 30;
  // What each day after has left: its room, less what is on it already.
  const on = new Map<string, number>();
  for (const j of all.jobs) if (!j.done && isMine(j) && !j.someday && !j.reminder) for (const iso of new Set([j.due, j.planned])) if (iso) on.set(iso, (on.get(iso) ?? 0) + minOf(j));
  const left = d.rooms.slice(1).filter((r) => !r.off).map((r) => ({ iso: r.iso, left: r.min - (on.get(r.iso) ?? 0) }));
  const held = new Set(all.jobs.filter((j) => !j.done).flatMap((j) => j.waits));
  const why = (j: SeenJob): string => {
    if (j.time && j.due === today) return `It is at ${clockAt(Number(j.time.slice(0, 2)) * 60 + Number(j.time.slice(3, 5)))}`;
    if (j.due && j.due <= today) return j.due === today ? 'Due today' : `Was due ${soonOn(j.due, today)}`;
    if (j.ids.some((id) => held.has(id)) || (d.laid.holds.get(j.key) ?? 0) > 0) return 'Something else waits on it';
    const who = isFor(j.words, all.known, all.me);
    if (who) return `${who} is waiting for it`;
    if (j.priority === 'highest' || j.priority === 'high') return 'You marked it as pressing';
    // Somebody named, and not clear for what: not ours to call harmless.
    const named = namedIn(j.words, all.known, all.me)[0];
    return named ? `It is with ${named}` : '';
  };
  const stays: Stays[] = [];
  const can: { j: SeenJob; min: number }[] = [];
  const jobs = all.jobs.filter((j) => forToday(j, today) && !j.waits.some((id) => all.jobs.some((b) => !b.done && b.ids.includes(id)))).toSorted((a, b) => a.path.localeCompare(b.path) || a.line - b.line);
  const base = (j: SeenJob) => ({ path: j.path, line: j.line, words: j.words, min: minOf(j) });
  for (const j of jobs) {
    const w = why(j);
    if (w) stays.push({ ...base(j), why: w });
    else can.push({ j, min: minOf(j) });
  }
  // The shortest finds room soonest; then they are told the longest first, as one gone makes the most of the day.
  const waits: Waits[] = [];
  for (const { j, min } of can.toSorted((a, b) => (a.j.due ?? '9').localeCompare(b.j.due ?? '9') || a.min - b.min || a.j.words.localeCompare(b.j.words))) {
    const day = left.find((x) => x.left >= Math.min(min, d.ways.day) && (!j.due || x.iso <= j.due));
    const next = day && setScheduled(j.raw, day.iso);
    if (!day || !next || next === j.raw) { stays.push({ ...base(j), why: day ? 'Its line can’t be changed from here' : j.due ? `No day before it is due ${soonOn(j.due, today)} has room` : 'No day ahead has room for it' }); continue; }
    day.left -= min;
    waits.push({ ...base(j), raw: j.raw, next, to: day.iso, why: j.due ? `Not due until ${soonIn(j.due, today)}` : 'Nothing says it has to be today' });
  }
  waits.sort((a, b) => b.min - a.min || a.words.localeCompare(b.words));
  return { room: roomToday(d), need: [...stays, ...waits].reduce((t, x) => t + x.min, 0), stays, waits };
}

/** How many of those that can wait have to, for the rest to fit; all of them once the day is nearly over. */
export function letGo(l: LeftToday, minute: number): number {
  if (minute >= 17 * 60) return l.waits.length;
  let need = l.need;
  let n = 0;
  while (n < l.waits.length && need > l.room) need -= l.waits[n++].min;
  return n;
}
export const moveWords = (n: number, days: readonly string[], today: string): string => (new Set(days).size === 1 ? `${n === 1 ? 'It' : upper(n === 2 ? 'both' : 'they')} moved to ${soonIn(days[0], today)}.` : `${n} things moved, each to a day with room for it.`);
