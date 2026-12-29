// SPDX-License-Identifier: AGPL-3.0-or-later
// The room each day has for work of one's own: the hours of the day, less what is booked, never more than somebody
// usually gets done in one. A weekday nothing is ever finished on is a day off. Pure.

import { freeTimes, minutesTaken, type Span } from '../day-hours';
import { addDays, dateOf, daysApart } from '../hub';

export interface Room {
  iso: string;
  /** Minutes for tasks. */
  min: number;
  /** Minutes booked in the hours of the day. */
  booked: number;
  /** Free stretches, in minutes past midnight. */
  free: Span[];
  /** Why there is none: a weekend, a holiday's name, "Away". */
  off?: string;
}
export interface Ways {
  /** Minutes a day of one's own work. */
  day: number;
  /** The weekdays worked on, 0 Sunday to 6 Saturday. */
  works: readonly number[];
}
/** The hours a day is taken to have. */
export const DAY_FROM = 8 * 60;
export const DAY_TO = 18 * 60;
const WEEKDAYS = [1, 2, 3, 4, 5];
const LOOKS = 56;

export interface Usual extends Ways {
  /** Tasks finished on a day worked, and how many days it was read from. Null: too little to go on. */
  tasks: number | null;
  days: number;
}
/** What somebody gets through in a day, from the last eight weeks of what they finished. */
export function usualDay(finished: readonly { iso: string; min: number }[], today: string, since: string | null): Usual {
  const from = [addDays(today, -LOOKS), since ?? today].sort()[1];
  const n = daysApart(from, today);
  const by = new Map<string, { n: number; min: number }>();
  for (const f of finished) if (f.iso >= from && f.iso < today) by.set(f.iso, { n: (by.get(f.iso)?.n ?? 0) + 1, min: (by.get(f.iso)?.min ?? 0) + f.min });
  if (n < 14 || by.size < 6) return { day: 180, works: WEEKDAYS, tasks: null, days: by.size };
  const weeks = n / 7;
  const seen = Array<number>(7).fill(0);
  for (const iso of by.keys()) seen[dateOf(iso).getDay()]++;
  // A weekend is worked when it is worked most weeks; a weekday is not when it never is.
  const works = [0, 1, 2, 3, 4, 5, 6].filter((d) => (d === 0 || d === 6 ? seen[d] / weeks > 0.5 : seen[d] / weeks > 0.12));
  const days = [...by.values()].sort((a, b) => a.min - b.min);
  // A good day, not the best: what is reached on one in four.
  const good = days[Math.floor((days.length - 1) * 0.75)];
  const tasks = days.reduce((t, d) => t + d.n, 0) / days.length;
  return { day: Math.min(480, Math.max(60, Math.round(good.min / 15) * 15)), works: works.length ? works : WEEKDAYS, tasks: Math.round(tasks * 10) / 10, days: by.size };
}

export interface Booked {
  iso: string;
  at: Span | null;
  /** All day long, and it takes the day (a leave day, not a birthday). */
  away?: boolean;
}
export function roomIn({ today, days, ways, booked = [], holiday = () => null, away = [], now, like }: { today: string; days: number; ways: Ways; booked?: readonly Booked[]; holiday?: (iso: string) => string | null; away?: readonly { from: string; to: string }[]; now?: number; /** Minutes finished on days like that one, where it is known and nobody has said their own. */ like?: (iso: string, booked: number) => number | null }): Room[] {
  const by = new Map<string, Span[]>();
  const gone = new Set<string>();
  for (const b of booked) if (b.at) by.set(b.iso, [...(by.get(b.iso) ?? []), b.at]);
  else if (b.away) gone.add(b.iso);
  return Array.from({ length: days }, (_, i): Room => {
    const iso = addDays(today, i);
    const spans = by.get(iso) ?? [];
    const from = i ? DAY_FROM : Math.min(DAY_TO, Math.max(DAY_FROM, Math.ceil((now ?? 0) / 15) * 15));
    const free = from >= DAY_TO ? [] : freeTimes(spans, from, DAY_TO, 15);
    const open = free.reduce((t, f) => t + f.to - f.from, 0);
    const whole = freeTimes(spans, DAY_FROM, DAY_TO, 15).reduce((t, f) => t + f.to - f.from, 0);
    const base = { iso, booked: DAY_TO - DAY_FROM - whole, free };
    const off = gone.has(iso) || away.some((a) => iso >= a.from && iso <= a.to) ? 'Away' : holiday(iso) ?? (ways.works.includes(dateOf(iso).getDay()) ? '' : 'Day off');
    if (off) return { ...base, min: 0, off };
    // Between meetings some of the time goes on getting to them and back; and a day half gone holds half as much.
    const day = like?.(iso, spans.length ? minutesTaken(spans) : 0) ?? ways.day;
    return { ...base, min: Math.floor(Math.min(day * Math.min(1, open / Math.max(1, whole)), open * 0.6) / 5) * 5 };
  });
}
