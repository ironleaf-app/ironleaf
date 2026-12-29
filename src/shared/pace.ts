// How work is going, as sums a figure can draw: what was finished each week, how far a project is, where it should be by
// now, and where its pace leads. Pure: the app side gathers the ticks (src/main/day-story.ts `finished`), the figures
// draw them (desk/kit/figures.tsx). Nothing here guesses: too little to go on is null, and a page then says nothing.

import { addDays, daysApart, weekOf } from './hub';

/** One task ticked (or written down): the day, the note it is in, that note's project, its words. */
export interface Finished {
  iso: string;
  path: string;
  project: string | null;
  words: string;
  /** The moment it was ticked, where that was seen: a day written on the line says no time. */
  at?: number;
}

export interface PastWork {
  /** The first day anything was written down, so a week before it is never drawn as a week with nothing done. */
  since: string | null;
  finished: Finished[];
  /** How many notes were written in, by day. */
  wrote: Record<string, number>;
  /** Tasks as they were written down, and the first day that was noted; absent until one has been. */
  added?: { since: string; tasks: Finished[] };
}

export interface WeekSum {
  /** Its Monday. */
  week: string;
  n: number;
}

/** A sum for each week, oldest first, the last one being this week. Weeks before `since` are left out. */
export function byWeek(days: Iterable<{ iso: string; n?: number }>, today: string, weeks: number, since?: string | null): WeekSum[] {
  const now = weekOf(today)[0];
  const from = addDays(now, -7 * (weeks - 1));
  const sums = new Map<string, number>();
  for (const d of days) {
    const week = weekOf(d.iso)[0];
    sums.set(week, (sums.get(week) ?? 0) + (d.n ?? 1));
  }
  const first = since ? weekOf(since)[0] : from;
  const out: WeekSum[] = [];
  for (let w = from; w <= now; w = addDays(w, 7)) if (w >= first || sums.has(w)) out.push({ week: w, n: sums.get(w) ?? 0 });
  return out;
}

export interface Along {
  /** 0 to 1. */
  part: number;
  /** Written down by its person (the project's own per cent), not counted from its tasks. */
  said: boolean;
  done: number;
  of: number;
}

/** How far a project is: what its person says, else its tasks done out of all of them. Null: neither is known. */
export function along({ progress, done, open }: { progress?: number; done: number; open: number }): Along | null {
  const of = done + open;
  if (progress !== undefined && Number.isFinite(progress)) return { part: Math.max(0, Math.min(1, progress / 100)), said: true, done, of };
  return of ? { part: done / of, said: false, done, of } : null;
}

/** The part of its time that has gone: where it should be by now if it went evenly. Null without both ends. */
export function timeGone(started: string | null | undefined, due: string | null | undefined, today: string): number | null {
  if (!started || !due || due <= started) return null;
  return Math.max(0, Math.min(1, daysApart(started, today) / daysApart(started, due)));
}

/** Behind by more than this is worth saying. */
export const BEHIND = 0.12;

/** How many days of ticks a pace is read from. */
const PACE_DAYS = 28;

/** The day its open tasks would be done at the pace of the last four weeks. Null: fewer than three finished in that time,
 *  less than ten days to read, or further off than two years. */
export function leadsTo({ open, finished, today, since }: { open: number; finished: readonly { iso: string }[]; today: string; since?: string | null }): string | null {
  if (!open) return null;
  const from = [addDays(today, -PACE_DAYS), since ?? ''].sort()[1];
  const span = daysApart(from, today);
  const n = finished.filter((f) => f.iso > from && f.iso <= today).length;
  if (n < 3 || span < 10) return null;
  const days = Math.ceil((open * span) / n);
  return days > 730 ? null : addDays(today, days);
}

/** Done so far at the end of each day something was finished, for a rising line: starts at nought on `from`. */
export function climb(finished: readonly { iso: string }[], from: string, today: string, doneNow: number): { iso: string; n: number }[] {
  const days = finished.map((f) => f.iso).filter((d) => d <= today).sort();
  // Ticked before anything was written down about when: they were done by the time the line starts.
  const early = Math.max(0, doneNow - days.filter((d) => d > from).length);
  const out = [{ iso: from, n: early }];
  let n = early;
  for (const d of days) {
    if (d <= from) continue;
    n++;
    if (out.at(-1)!.iso === d) out.at(-1)!.n = n;
    else out.push({ iso: d, n });
  }
  if (out.at(-1)!.iso !== today) out.push({ iso: today, n });
  return out;
}
