// The days ahead as finders see them: the same work, the same room and the same laying-out as Ahead's page
// (src/shared/ahead), from what is gathered. Pure.

import { minutesTaken, type Span } from '../../day-hours';
import { alike, gatherWork, layOut, roomIn, takes, usualDay, type Gathered, type Given, type Laid, type Room, type Usual, type Ways, type Work } from '../../ahead';
import { holidayOn } from '../../holidays';
import { readDay } from '../../timeline';
import type { All, SeenJob } from '../types';

export interface DaysAhead extends Gathered {
  laid: Laid;
  /** Today first. */
  rooms: readonly Room[];
  usual: Usual;
  ways: Ways;
  by: ReadonlyMap<string, Work>;
  job: ReadonlyMap<string, SeenJob>;
}
const DAYS = 21;
export const isMine = (j: SeenJob): boolean => !j.who;
const given = (j: SeenJob): Given => ({
  key: j.key, path: j.path, line: j.line, words: j.words, done: j.done, due: j.due, time: j.time, reminder: j.reminder, ids: j.ids, waits: [...j.waits], project: j.project, mtime: j.mtime, mine: j.done || isMine(j),
  ...(j.someday && { someday: true as const }), ...(j.start && { start: j.start }), ...(j.planned && { scheduled: j.planned }), ...(j.length && { length: j.length }), ...(j.spent && { spent: j.spent }), ...(j.priority && { priority: j.priority }),
  ...(j.parentLine !== undefined && { parentLine: j.parentLine }), ...(j.parts && { parts: j.parts }), ...(j.who && { who: j.who }), ...(j.waitsFor && { waitsFor: j.waitsFor }),
});

export function daysAhead(all: All): DaysAhead {
  const { today } = all;
  const got = gatherWork(all.jobs.map(given), today);
  const finished = all.finished.map((f) => ({ iso: f.iso, min: takes({ words: f.words }, got.learned).min }));
  const since = all.finished[0]?.iso ?? null;
  const usual = usualDay(finished, today, since);
  const spans = new Map<string, Span[]>();
  for (const m of all.meets) if (m.day < today && m.at) spans.set(m.day, [...(spans.get(m.day) ?? []), m.at]);
  const past = { finished, meets: new Map([...spans].map(([iso, of]) => [iso, minutesTaken(of)])), since, today };
  const ways: Ways = { day: all.hours?.day ?? usual.day, works: all.hours?.works ?? usual.works };
  const rooms = roomIn({
    today, days: DAYS, ways, now: all.minute, away: all.hours?.away, booked: all.meets.flatMap((m) => (m.day >= today ? [{ iso: m.day, at: m.at }] : [])),
    ...(all.hours?.day === undefined && { like: (iso: string, on: number) => { const l = alike(iso, on, past); return l && Math.max(30, l.min); } }),
    holiday: (iso) => { const d = readDay(iso); return d === null ? null : holidayOn(d); },
  });
  return { ...got, usual, ways, rooms, laid: layOut(got.work, rooms), by: new Map([...got.work, ...got.loose].map((w) => [w.key, w])), job: new Map(all.jobs.map((j) => [j.key, j])) };
}
