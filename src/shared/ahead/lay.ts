// SPDX-License-Identifier: AGPL-3.0-or-later
// The work ahead laid into the days that have room for it. Backwards first: from each day something is due, filling the
// room before it, to find the last day it can be started and still be done. Then forwards: each day takes what can least
// afford to wait. What won't fit is said, with the day it would land. Nothing is written: this is a drawing. Pure.

import { addDays, daysApart } from '../hub';
import type { Room } from './room';

export interface Work {
  key: string;
  words: string;
  min: number;
  due: string | null;
  /** Not before this day. */
  start?: string | null;
  /** The day somebody put it on themselves. */
  planned?: string | null;
  /** 0 none said, up to 3 the most pressing. */
  pressing?: number;
  /** Tasks that must be done first. */
  after?: readonly string[];
  /** On a day at a time: it stays there. */
  fixed?: boolean;
  project?: string | null;
}
export type Why =
  | { is: 'holds'; n: number }
  | { is: 'pressing' }
  | { is: 'planned' }
  | { is: 'late'; days: number }
  | { is: 'last'; due: string }
  | { is: 'due'; due: string }
  | { is: 'room' };
export interface Bit {
  key: string;
  min: number;
  /** Not the whole of it: which part of how many. */
  part?: [number, number];
  why: Why;
}
export interface LaidDay extends Room {
  of: Bit[];
  used: number;
}
export interface Laid {
  days: LaidDay[];
  /** The day each is done. */
  lands: ReadonlyMap<string, string>;
  /** The last day each could be started and be done by its day. Before today: it can't be. */
  startBy: ReadonlyMap<string, string>;
  /** Done after its day, though it isn't late yet. */
  misses: { key: string; due: string; lands: string | null; by: number }[];
  /** No room for them in the days there are. */
  over: string[];
  /** How many wait on each, near and far. */
  holds: ReadonlyMap<string, number>;
}
/** The least worth starting on a day, and the longest anybody sits at one thing in it. */
const LEAST = 30;
/** The most of a day that goes to one that will be late whatever is done. */
const SHARE = 0.65;
/** Days in hand before the last day to start. */
const EASE = 4;

export function layOut(work: readonly Work[], rooms: readonly Room[]): Laid {
  const today = rooms[0]?.iso ?? '';
  const by = new Map(work.map((w) => [w.key, w]));
  const next = new Map<string, string[]>();
  for (const w of work) for (const a of w.after ?? []) if (by.has(a) && a !== w.key) next.set(a, [...(next.get(a) ?? []), w.key]);

  // What waits on each, all the way along; and the day it is truly needed by.
  const holds = new Map<string, number>();
  const need = new Map<string, string | null>();
  const all = (key: string, seen: Set<string>): Set<string> => {
    for (const k of next.get(key) ?? []) if (!seen.has(k)) (seen.add(k), all(k, seen));
    return seen;
  };
  const dayBefore = (iso: string) => addDays(iso, -1);
  const needed = (key: string, trail: ReadonlySet<string> = new Set()): string | null => {
    if (need.has(key)) return need.get(key)!;
    if (trail.has(key)) return by.get(key)!.due;
    let d = by.get(key)!.due;
    for (const k of next.get(key) ?? []) {
      const n = needed(k, new Set(trail).add(key));
      if (n && (!d || dayBefore(n) < d)) d = dayBefore(n);
    }
    need.set(key, d);
    return d;
  };
  for (const w of work) {
    const on = all(w.key, new Set());
    on.delete(w.key);
    holds.set(w.key, on.size);
    needed(w.key);
  }

  // ── What can be done in time ── When there is more than the days hold, somebody has to be let down: as few as can be.
  // Soonest needed first, and whenever they are too many for the days until then, the longest and least pressing steps out.
  const at = new Map(rooms.map((r, i) => [r.iso, i]));
  const gone = new Set<string>();
  {
    const until: number[] = [];
    for (const r of rooms) until.push((until.at(-1) ?? 0) + r.min);
    const bulk = (w: Work) => (w.fixed || w.planned ? -1 : w.min / (1 + (w.pressing ?? 0) + Math.min(4, holds.get(w.key)!) / 2));
    const kept: { w: Work; bulk: number }[] = [];
    // One that steps out is late, but what waits on it needs it all the same: it comes back with their day.
    const lost = new Set<string>();
    const feeds = (key: string): string => (next.get(key) ?? []).reduce((d, k) => { const n = need.get(k); return n && (!d || dayBefore(n) < d) ? dayBefore(n) : d; }, '');
    const queue = work.filter((w) => at.has(need.get(w.key) ?? '')).map((w) => ({ w, on: need.get(w.key)! })).sort((a, b) => a.on.localeCompare(b.on));
    let sum = 0;
    for (let q = 0; q < queue.length; q++) {
      const { w, on } = queue[q];
      if (w.after?.some((a) => lost.has(a))) { gone.add(w.key); lost.add(w.key); continue; }
      const b = bulk(w);
      let [lo, hi] = [0, kept.length];
      while (lo < hi) { const m = (lo + hi) >> 1; if (kept[m].bulk < b) lo = m + 1; else hi = m; }
      kept.splice(lo, 0, { w, bulk: b });
      sum += w.min;
      while (sum > until[at.get(on)!] && kept.length && kept.at(-1)!.bulk >= 0) {
        const out = kept.pop()!.w;
        sum -= out.min;
        const then = gone.has(out.key) ? '' : feeds(out.key);
        gone.add(out.key);
        if (then > on && at.has(then)) {
          let k = q + 1;
          while (k < queue.length && queue[k].on < then) k++;
          queue.splice(k, 0, { w: out, on: then });
        } else lost.add(out.key);
      }
    }
  }

  // ── Backwards: the last day to start ──
  const left = rooms.map((r) => r.min);
  const startBy = new Map<string, string>();
  const lastFirst = work.filter((w) => need.get(w.key)).sort((a, b) => need.get(b.key)!.localeCompare(need.get(a.key)!) || (a.pressing ?? 0) - (b.pressing ?? 0) || b.min - a.min);
  for (const w of lastFirst) {
    if (gone.has(w.key)) { startBy.set(w.key, dayBefore(today)); continue; }
    const due = need.get(w.key)!;
    let i = at.get(due) ?? (due > (rooms.at(-1)?.iso ?? '') ? -2 : -1);
    if (i === -2) continue; // Beyond the days there are: nothing to say yet.
    let todo = w.min;
    for (; i >= 0 && todo > 0; i--) {
      const take = Math.min(left[i], todo);
      if (take < Math.min(LEAST, todo)) continue;
      left[i] -= take;
      todo -= take;
      if (todo <= 0) startBy.set(w.key, rooms[i].iso);
    }
    if (todo > 0) startBy.set(w.key, dayBefore(today));
  }

  // ── Forwards: each day takes what can least wait ──
  const days: LaidDay[] = rooms.map((r) => ({ ...r, of: [], used: 0 }));
  const todo = new Map(work.map((w) => [w.key, w.min]));
  const parts = new Map<string, Bit[]>();
  const lands = new Map<string, string>();
  const whyOf = (w: Work, iso: string): Why => {
    const due = w.due;
    if (w.planned && w.planned <= iso) return { is: 'planned' };
    if (holds.get(w.key)! > 0) return { is: 'holds', n: holds.get(w.key)! };
    if (due && due < today) return { is: 'late', days: daysApart(due, today) };
    if (due && startBy.get(w.key) === iso) return { is: 'last', due };
    if ((w.pressing ?? 0) > 1) return { is: 'pressing' };
    return due ? { is: 'due', due } : { is: 'room' };
  };
  // A task due far off waits for its turn: it is not pulled in front of one with a day this week.
  const rank = (w: Work, iso: string): (number | string)[] => {
    const last = startBy.get(w.key);
    const late = !!w.due && w.due < today;
    return [
      w.fixed && w.due === iso ? 0 : w.planned && w.planned <= iso ? 1 : 2,
      // What can still be done in time if it starts now comes first, then what can't be but is not late yet; what is late
      // already costs no more tomorrow.
      last && !late && last <= iso ? (last >= today && need.get(w.key)! >= iso ? 0 : 1) : 2,
      -((w.pressing ?? 0) + Math.min(4, holds.get(w.key)!) * 1.5),
      late ? 0 : 1,
      last ?? need.get(w.key) ?? '9999',
      w.min,
      w.words,
    ];
  };
  const less = (a: (number | string)[], b: (number | string)[]): number => {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
    return 0;
  };
  for (const day of days) {
    const can = (w: Work): boolean => {
      if (!todo.get(w.key)) return false;
      if (w.start && w.start > day.iso) return false;
      if (w.planned && w.planned > day.iso) return false;
      if (w.fixed && w.due && w.due > day.iso) return false;
      const last = startBy.get(w.key);
      // Not weeks early: a few days before it has to be started is time enough, and the days until then stay clear.
      if (!w.planned && (last ? addDays(last, -EASE) > day.iso : !!w.due && w.due > (rooms.at(-1)?.iso ?? ''))) return false;
      return (w.after ?? []).every((a) => !by.has(a) || (lands.has(a) && lands.get(a)! <= day.iso));
    };
    const ready = work.filter(can);
    const own = (w: Work) => (w.fixed && w.due === day.iso) || (!!w.planned && (w.planned === day.iso || (day === days[0] && w.planned < today)));
    if (day.off && !ready.some(own)) continue;
    for (const w of ready.map((w) => ({ w, r: rank(w, day.iso) })).sort((a, b) => less(a.r, b.r)).map((x) => x.w)) {
      const want = todo.get(w.key)!;
      // One that can't be done by its day whatever is done leaves part of each day to the rest, or it takes them down with it.
      const doomed = want > 90 && ready.length > 1 && !!startBy.get(w.key) && startBy.get(w.key)! < today;
      const room = doomed ? Math.floor((day.min * SHARE - day.used) / 5) * 5 : day.min - day.used;
      // Somebody's own choice of day stands, full or not.
      let take = own(w) ? want : room >= want ? want : want > 90 && room >= 45 ? room : 0;
      if (!take && !day.of.length && room >= LEAST) take = Math.min(room, want);
      if (!take || (day.off && !own(w))) continue;
      const bit: Bit = { key: w.key, min: take, why: whyOf(w, day.iso) };
      day.of.push(bit);
      day.used += take;
      parts.set(w.key, [...(parts.get(w.key) ?? []), bit]);
      todo.set(w.key, want - take);
      if (want - take <= 0) lands.set(w.key, day.iso);
    }
    // Half an hour over goes to one that can't wait, rather than to nothing.
    const over = Math.floor((day.min - day.used) / 5) * 5;
    const more = over >= LEAST && !day.off && work.filter((w) => (startBy.get(w.key) ?? '9') < today && (todo.get(w.key) ?? 0) >= over && can(w)).map((w) => ({ w, r: rank(w, day.iso) })).sort((a, b) => less(a.r, b.r))[0]?.w;
    if (more) {
      const had = day.of.find((b) => b.key === more.key);
      const want = todo.get(more.key)!;
      if (had) had.min += over;
      else {
        const bit: Bit = { key: more.key, min: over, why: whyOf(more, day.iso) };
        day.of.push(bit);
        parts.set(more.key, [...(parts.get(more.key) ?? []), bit]);
      }
      day.used += over;
      todo.set(more.key, want - over);
      if (want - over <= 0) lands.set(more.key, day.iso);
    }
  }
  for (const bits of parts.values()) if (bits.length > 1) bits.forEach((b, i) => (b.part = [i + 1, bits.length]));

  const misses = work.flatMap((w) => {
    if (!w.due || w.due < today) return [];
    const l = lands.get(w.key) ?? null;
    if (l ? l <= w.due : w.due > (rooms.at(-1)?.iso ?? '')) return [];
    return [{ key: w.key, due: w.due, lands: l, by: l ? daysApart(w.due, l) : daysApart(w.due, rooms.at(-1)!.iso) }];
  });
  return { days, lands, startBy, misses: misses.sort((a, b) => a.due.localeCompare(b.due)), over: work.filter((w) => !lands.has(w.key)).map((w) => w.key), holds };
}
