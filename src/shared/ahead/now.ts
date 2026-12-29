// SPDX-License-Identifier: AGPL-3.0-or-later
// The one thing to do now, and why it is that. It is today's laid work, in its order, but only what fits before the next
// thing at a time. Somebody can say "something else" as often as they like. Pure.

import type { Bit, Laid, Work } from './lay';

export interface Pick {
  key: string;
  min: number;
  why: Bit['why'];
  /** It is longer than the time there is, so only a start can be made on it. */
  start?: true;
  /** It is a hard one, and these are the hours they get finished in. */
  good?: true;
}
export interface Now {
  one: Pick | null;
  /** What comes after it today, in order. */
  then: Pick[];
  /** Minutes until something booked, null when nothing is. */
  until: number | null;
}
export function whatNow({ laid, work, minute, booked, not = new Set(), hard }: { laid: Laid; work: ReadonlyMap<string, Work>; minute: number; booked: readonly { from: number; to: number }[]; not?: ReadonlySet<string>; /** Given in somebody's good hours: which are hard, so one of today's comes first. */ hard?: (key: string) => boolean }): Now {
  const day = laid.days[0];
  const next = booked.filter((b) => b.from > minute).sort((a, b) => a.from - b.from)[0];
  const busy = booked.some((b) => b.from <= minute && b.to > minute);
  const until = busy ? 0 : next ? next.from - minute : null;
  // Today's first, then what the days after hold that could as well be done today: a day over, a day off, or one long job
  // turned down leaves those.
  const seen = new Set<string>();
  const could = (key: string, later: boolean): boolean => {
    const w = work.get(key);
    if (!w || seen.has(key) || not.has(key)) return false;
    seen.add(key);
    return !later || !((w.start && w.start > day.iso) || (w.planned && w.planned > day.iso) || (w.fixed && w.due && w.due > day.iso) || w.after?.some((a) => work.has(a)));
  };
  const all = laid.days.flatMap((d, i) => d.of.filter((b) => could(b.key, i > 0))).map((b): Pick => ({ key: b.key, min: b.min, why: b.why }));
  if (!all.length) return { one: null, then: [], until };
  const fits = until === null ? all[0] : all.find((p) => p.min <= until - 5);
  const todays = new Set(day.of.map((b) => b.key));
  const good = hard && all.find((p) => todays.has(p.key) && hard(p.key) && (until === null || p.min <= until - 5));
  const one = good ? { ...good, good: true as const } : fits ?? (until !== null && until >= 20 ? { ...all[0], start: true as const } : all[0]);
  return { one, then: all.filter((p) => p.key !== one.key).slice(0, 3), until };
}
