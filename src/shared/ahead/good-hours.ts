// SPDX-License-Identifier: AGPL-3.0-or-later
// The hours somebody finishes hard things in, from when they were ticked: a stretch of the day that holds most of the hard
// ones and not as much of the rest. Said only once there is enough to go on. Pure.

import { isoOf } from '../hub';
import { readLength, readSpent } from '../task-plan';
import { sortOf } from './takes';

export interface GoodHours {
  /** When hard things get finished, in minutes past midnight. */
  from: number;
  to: number;
  /** "before eleven", "between one and three", "after three". */
  words: string;
}
/** Long, or work of the head: writing, designing, pricing, planning. */
const HARD = /^(?:please\s+)?(?:write|draft|rewrite|design|price|quote|plan|prepare|budget|estimate|research|work out|put together|present|document|review|analy[sz]e|compare|decide|build)\b/i;
const LONG = 45;
export function isHard(words: string, long?: number | null): boolean {
  const min = long || readSpent(words) || readLength(words);
  if (min) return min >= LONG;
  return HARD.test(words.replace(/^[^\p{L}]+/u, '')) || sortOf(words) === 'make';
}

/** Six weeks of it, before it is called how somebody works. */
const DAYS = 42;
const TICKS = 30;
const HARDS = 10;
const HARD_DAYS = 6;
/** Ticked one after another at the end of a day: it says when somebody sat down to tick, not when anything was finished. */
const RUN = 4;
const RUN_IN = 10 * 60_000;
const minuteOf = (at: number): number => { const d = new Date(at); return d.getHours() * 60 + d.getMinutes(); };

export function goodHours(finished: readonly { at?: number; words: string }[], now: number): GoodHours | null {
  const all = finished.filter((f): f is { at: number; words: string } => !!f.at && f.at <= now && f.at > now - 84 * 86_400_000).toSorted((a, b) => a.at - b.at);
  const alone = all.filter((f, i) => { let [a, b] = [i, i]; while (a > 0 && f.at - all[a - 1].at <= RUN_IN) a--; while (b < all.length - 1 && all[b + 1].at - f.at <= RUN_IN) b++; return b - a + 1 < RUN; });
  if (alone.length < TICKS || alone.at(-1)!.at - alone[0].at < DAYS * 86_400_000) return null;
  const hard = alone.filter((f) => isHard(f.words));
  if (hard.length < HARDS || new Set(hard.map((f) => isoOf(f.at))).size < HARD_DAYS) return null;
  const share = (of: readonly { at: number }[], from: number, to: number) => of.filter((f) => minuteOf(f.at) >= from && minuteOf(f.at) < to).length / of.length;
  const rest = alone.filter((f) => !hard.includes(f));
  let best: { from: number; to: number; by: number } | null = null;
  for (const wide of [2, 3]) for (let h = 5; h + wide <= 23; h++) {
    const [from, to] = [h * 60, (h + wide) * 60];
    const holds = share(hard, from, to);
    const other = rest.length ? share(rest, from, to) : 1;
    // Most of the hard ones, and half as many again as of anything else.
    if (holds < 0.5 || holds < other * 1.5) continue;
    const by = holds - other - wide * 0.03;
    if (!best || by > best.by) best = { from, to, by };
  }
  if (!best) return null;
  const { from, to } = best;
  const early = share(hard, 0, to) >= 0.6 && to <= 13 * 60;
  const after = share(hard, from, 24 * 60) >= 0.6 && from >= 14 * 60;
  return { from, to, words: early ? `before ${hour(to)}` : after ? `after ${hour(from)}` : `between ${hour(from)} and ${hour(to)}` };
}
const HOURS = ['midnight', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven'];
const hour = (min: number): string => (min === 720 ? 'noon' : HOURS[Math.round(min / 60) % 12]);
/** Whether now is one of them: what is finished in them is begun up to an hour before. */
export const inGoodHours = (g: GoodHours | null, minute: number): boolean => !!g && minute >= g.from - 60 && minute < g.to - 15;
export const goodSays = (g: GoodHours): string => `You finish the hard ones ${g.words}.`;

/** The day's work with the hard ones in the good hours: short ones before them, the rest after, else in the order given. */
export function inGoodOrder<T extends { min: number; hard: boolean }>(of: readonly T[], start: number, g: GoodHours | null): T[] {
  if (!g || start >= g.to) return [...of];
  const [hard, rest] = [of.filter((x) => x.hard), of.filter((x) => !x.hard)];
  const out: T[] = [];
  let at = start;
  while (hard.length || rest.length) {
    const before = at < g.from - 60 ? rest.findIndex((x) => at + x.min <= g.from - 30) : -1;
    const next = before >= 0 ? rest.splice(before, 1)[0] : hard.length ? hard.shift()! : rest.shift()!;
    out.push(next);
    at += next.min;
  }
  return out;
}
