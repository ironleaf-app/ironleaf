// SPDX-License-Identifier: AGPL-3.0-or-later
// A day that has slipped, laid out again: a meeting ran over, or a job's time went by and it isn't done. As little is
// moved as can be. What can still happen when it was meant to stays there; the rest goes into what is free, the most
// needed first; what has no room left goes to the next day that has. Nothing is written here: this is what would be. Pure.

import { freeTimes, type Span } from './day-hours';
import { DAY_TO } from './ahead/room';

export interface TimedJob {
  key: string;
  words: string;
  at: number;
  min: number;
  /** The most needed is highest: what waits on it, how pressing it is, how late. */
  need: number;
  /** People its words name. */
  people: readonly string[];
}
export interface OnToday extends Span {
  name: string;
  people: readonly string[];
  /** When it was meant to end, where it ran on past that. */
  meant?: number;
}
export interface NewTime {
  key: string;
  from: number;
  to: number;
  /** It was fine where it was, and gave its place to one more needed. */
  gave?: true;
}
export interface OffToday {
  key: string;
  day: string;
}
export interface Tell {
  who: string;
  /** What it is about: jobs that moved to another day, or a meeting that will start late. */
  jobs: string[];
  meeting?: { name: string; from: number; late: number };
}
export interface Mended {
  /** The meeting that ran over, when that is what did it. */
  over: { name: string; by: number } | null;
  slipped: string[];
  moves: NewTime[];
  later: OffToday[];
  stays: string[];
  tell: Tell[];
}

/** Times are written to the nearest five minutes. */
const STEP = 5;
const up = (n: number): number => Math.ceil(n / STEP) * STEP;
/** Between one thing and the next there is a breath. */
const BREATH = 5;
/** How much more needed one has to be to take another's place: a little more is no reason to move two things. */
const MORE = 2;

/** Null: the day is as it was meant to be. `days`: those after today with the minutes each still has, soonest first.
 *  `working`: the one being done now, which has not slipped however long it takes. */
export function mendDay({ minute, jobs, meets, days, working }: { minute: number; jobs: readonly TimedJob[]; meets: readonly OnToday[]; days: readonly { iso: string; left: number }[]; working?: string }): Mended | null {
  const ran = meets.filter((m) => m.meant !== undefined && m.to > m.meant).sort((a, b) => b.to - a.to)[0];
  const hits = (j: TimedJob): boolean => !!ran && j.at < ran.to && j.at + j.min > ran.meant!;
  const slipped = jobs.filter((j) => j.key !== working && (j.at + j.min <= minute || hits(j)));
  const soon = ran && minute < ran.to ? meets.filter((m) => m !== ran && m.from >= ran.meant! && m.from < ran.to) : [];
  if (!slipped.length && !soon.length) return null;

  const start = up(Math.max(minute, ...meets.filter((m) => m.from <= minute && m.to > minute).map((m) => m.to)));
  const stays = new Map(jobs.filter((j) => !slipped.includes(j)).map((j) => [j.key, j]));
  const placed = new Map<string, NewTime>();
  const taken = (): Span[] => [
    ...meets.filter((m) => m.to > start).map((m) => ({ from: m.from, to: m.to + BREATH })),
    ...[...stays.values()].map((j) => ({ from: j.at, to: j.at + j.min })),
    ...[...placed.values()].map((p) => ({ from: p.from, to: p.to + BREATH })),
  ];
  const gapFor = (min: number, but?: string): number | null => {
    const busy = but ? taken().filter((s) => s.from !== stays.get(but)!.at || s.to !== stays.get(but)!.at + stays.get(but)!.min) : taken();
    return freeTimes(busy, start, DAY_TO, min).map((f) => up(f.from)).find((from) => freeTimes(busy, from, DAY_TO, min).some((f) => f.from <= from && f.to >= from + min)) ?? null;
  };
  const off: TimedJob[] = [];
  const put = (j: TimedJob, from: number, gave?: true) => void placed.set(j.key, { key: j.key, from, to: from + j.min, ...(gave && { gave }) });
  // The most needed first, then the one that was to be done first.
  for (const j of slipped.toSorted((a, b) => b.need - a.need || a.at - b.at)) {
    const free = gapFor(j.min);
    if (free !== null) { put(j, free); continue; }
    // No room: one that is less needed gives up its place, the least needed of those that would make enough of it.
    const giver = [...stays.values()].filter((s) => s.need + MORE <= j.need && s.at >= start && s.key !== working).sort((a, b) => a.need - b.need || b.min - a.min).find((s) => gapFor(j.min, s.key) !== null);
    if (!giver) { off.push(j); continue; }
    const from = gapFor(j.min, giver.key)!;
    stays.delete(giver.key);
    put(j, from);
    const other = gapFor(giver.min);
    if (other !== null) put(giver, other, true);
    else off.push(giver);
  }

  // Another day: the first with room for the whole of it, and that room is then spoken for.
  const left = days.map((d) => ({ ...d }));
  const later = off.toSorted((a, b) => b.need - a.need || a.at - b.at).flatMap((j): OffToday[] => {
    const d = left.find((x) => x.left >= j.min) ?? left.find((x) => x.left > 0) ?? left[0];
    if (!d) return [];
    d.left -= j.min;
    return [{ key: j.key, day: d.iso }];
  });

  const tell = new Map<string, Tell>();
  const of = (who: string): Tell => tell.get(who) ?? tell.set(who, { who, jobs: [] }).get(who)!;
  for (const m of soon) for (const who of m.people) if (!ran!.people.includes(who)) of(who).meeting ??= { name: m.name, from: m.from, late: ran!.to - m.from };
  const by = new Map(jobs.map((j) => [j.key, j]));
  for (const l of later) for (const who of by.get(l.key)!.people) of(who).jobs.push(l.key);

  return {
    over: ran ? { name: ran.name, by: ran.to - ran.meant! } : null,
    slipped: slipped.map((j) => j.key),
    moves: [...placed.values()].sort((a, b) => a.from - b.from),
    later,
    stays: [...stays.keys()],
    tell: [...tell.values()],
  };
}
