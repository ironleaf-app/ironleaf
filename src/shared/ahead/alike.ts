// SPDX-License-Identifier: AGPL-3.0-or-later
// A day like this one: the same day of the week, with near as much of it in meetings, and what was finished on such days.
// So a plan holds what a day like it has held, not what an empty one might. Pure.

import { addDays, dateOf } from '../hub';

export interface Alike {
  /** Tasks finished on such a day, the middle one of them. */
  n: number;
  /** Minutes of work finished on a good one. */
  min: number;
  /** How many such days it is read from. */
  days: number;
}
/** How far back such days are looked for, and how near their meetings have to be to this one's. */
export const LIKE_DAYS = 84;
const NEAR = 60;
const ENOUGH = 4;
/** Days kept, before anything is said of how they go. */
const KEPT = 42;

export interface PastDays {
  finished: readonly { iso: string; min: number }[];
  /** Minutes in meetings, by day. */
  meets: ReadonlyMap<string, number>;
  /** The first day anything was kept. */
  since: string | null;
  today: string;
}
export function alike(iso: string, meeting: number, { finished, meets, since, today }: PastDays): Alike | null {
  if (!since || since > addDays(today, -KEPT)) return null;
  const by = new Map<string, { n: number; min: number }>();
  for (const f of finished) by.set(f.iso, { n: (by.get(f.iso)?.n ?? 0) + 1, min: (by.get(f.iso)?.min ?? 0) + f.min });
  const like: { n: number; min: number }[] = [];
  const back = (dateOf(today).getDay() - dateOf(iso).getDay() + 7) % 7 || 7;
  for (let day = addDays(today, -back); day >= since && day >= addDays(today, -LIKE_DAYS); day = addDays(day, -7)) {
    if (Math.abs((meets.get(day) ?? 0) - meeting) > NEAR) continue;
    const did = by.get(day);
    // Nothing met and nothing finished is a day away, not a day like this one.
    if (did || meets.get(day)) like.push(did ?? { n: 0, min: 0 });
  }
  if (like.length < ENOUGH) return null;
  const at = (of: number[], part: number) => of.toSorted((a, b) => a - b)[Math.floor((of.length - 1) * part)];
  return { n: at(like.map((d) => d.n), 0.5), min: Math.round(at(like.map((d) => d.min), 0.75) / 15) * 15, days: like.length };
}
const SMALL = ['nothing', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
/** "On days like this you finish about two." */
export const alikeSays = (a: Alike): string => (a.n ? `On days like this you finish ${a.n === 1 ? 'one thing' : `about ${SMALL[a.n] ?? a.n}`}.` : 'On days like this you mostly finish nothing of your own.');
export const alikeFrom = (a: Alike): string => `From the last ${a.days} days like it: the same day of the week, with about as long in meetings`;
