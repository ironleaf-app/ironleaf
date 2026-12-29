// The work ahead, laid into the days that have room for it (src/shared/ahead): the same tasks every page has, how long
// such things have taken, the meetings in the notes and on the calendar, public holidays and days away. Worked out once,
// however many pages show it. Nothing here writes; keeping a plan is keepPlan below.

import { useEffect, useMemo, useState } from 'react';
import { alike, gatherWork, goodHours, inGoodHours, isHard, layOut, LIKE_DAYS, roomIn, takes, usualDay, whatNow, type Alike, type Booked, type Gathered, type GoodHours, type Laid, type Now, type Pick, type Room, type Usual, type Ways, type Work } from '../../../../shared/ahead';
import { minutesTaken } from '../../../../shared/day-hours';
import { addDays, isoOf } from '../../../../shared/hub';
import { holidayOn } from '../../../../shared/holidays';
import { taskIdsOf } from '../../../../shared/task-deps';
import { readDay } from '../../../../shared/timeline';
import { useWork } from '../../state/workModules';
import { meetingsFrom, useCalendar, type Meeting, type MeetingsView } from '../sheets/meetings/data';
import { minuteOf, useNow } from '../sheets/today/useDay';
import type { Job, JobsApi } from './jobs';
import { usePast } from './past';

/** How far ahead it looks: six weeks. */
export const AHEAD_DAYS = 42;
/** What a day off is called in a calendar. */
const LEAVE = /\b(?:annual leave|on leave|leave|day off|days off|holiday|vacation|out of office|away)\b/i;

// ── How much time there is, as somebody says it ──
export interface Said {
  /** Minutes a day; absent: what they usually get done. */
  day?: number;
  works?: number[];
  away?: { from: string; to: string; what?: string }[];
}
const KEEP = 'nv:ahead';
const listeners = new Set<() => void>();
let said: Said | null = null;
export function readSaid(): Said {
  if (said) return said;
  try {
    const v = JSON.parse(localStorage.getItem(KEEP) ?? '{}') as Said;
    said = v && typeof v === 'object' ? v : {};
  } catch {
    said = {};
  }
  return said;
}
export function say(patch: Said): void {
  said = { ...readSaid(), ...patch };
  localStorage.setItem(KEEP, JSON.stringify(said));
  listeners.forEach((l) => l());
}
export function useSaid(): Said {
  const [, again] = useState(0);
  useEffect(() => {
    const hear = () => again((n) => n + 1);
    listeners.add(hear);
    return () => void listeners.delete(hear);
  }, []);
  return readSaid();
}

export interface AheadView extends Gathered {
  today: string;
  now: number;
  jobs: ReadonlyMap<string, Job>;
  by: ReadonlyMap<string, Work>;
  laid: Laid;
  rooms: readonly Room[];
  usual: Usual;
  ways: Ways;
  /** Whether the hours are the person's own word, not worked out. */
  saidHours: boolean;
  meetings: readonly Meeting[];
  /** What was finished on days like today, and the hours the hard ones get finished in. Null until there is enough to go by. */
  like: Alike | null;
  good: GoodHours | null;
}

/** Null until the tasks are read. `api` is the page's own list of tasks. */
export function useAhead(api: JobsApi): AheadView | null {
  const now = useNow();
  // A quarter of an hour is often enough to lay the rest of today again.
  const quarter = Math.floor(now / 900_000) * 900_000;
  const today = isoOf(now);
  const until = addDays(today, AHEAD_DAYS - 1);
  const past = usePast();
  const told = useSaid();
  const { data: view } = useWork<MeetingsView>('meetings');
  const { events } = useCalendar(today, until);
  const before = useCalendar(addDays(today, -LIKE_DAYS), addDays(today, -1));

  const gathered = useMemo(() => {
    if (!api.data || !api.jobs) return null;
    const infos = new Map(api.jobs.map((j) => [j.t.key, j]));
    return gatherWork(
      api.data.tasks.map((t) => {
        const j = infos.get(t.key);
        return { ...t, done: api.ticked.get(t.key) ?? t.done, ids: taskIdsOf(t.text), mine: t.done || j?.info.ownership === 'mine', who: j?.who, waitsFor: j?.waitsFor, words: j?.info.title || t.words };
      }),
      today,
    );
  }, [api.data, api.jobs, api.ticked, today]);

  const did = useMemo(() => (past?.finished ?? []).map((f) => ({ iso: f.iso, min: takes({ words: f.words }, gathered?.learned).min })), [past, gathered?.learned]);
  const usual = useMemo(() => usualDay(did, today, past?.since ?? null), [did, past, today]);
  const good = useMemo(() => goodHours(past?.finished ?? [], quarter), [past, quarter]);
  // What a day like another held: with a calendar only partly read its meetings aren't known, so nothing is said.
  const likeOf = useMemo(() => {
    if (!view || before.part) return () => null;
    const spans = new Map<string, { from: number; to: number }[]>();
    for (const m of meetingsFrom(view, before.events, addDays(today, -LIKE_DAYS), addDays(today, -1), now)) if (m.at) spans.set(m.day, [...(spans.get(m.day) ?? []), m.at]);
    const days = { finished: did, meets: new Map([...spans].map(([iso, of]) => [iso, minutesTaken(of)])), since: past?.since ?? null, today };
    return (iso: string, booked: number) => alike(iso, booked, days);
  }, [view, before, did, past, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const meetings = useMemo(() => (view ? meetingsFrom(view, events, today, until, now, true) : []), [view, events, today, until, quarter]); // eslint-disable-line react-hooks/exhaustive-deps
  const ways = useMemo<Ways>(() => ({ day: told.day ?? usual.day, works: told.works ?? usual.works }), [told.day, told.works, usual]);
  const rooms = useMemo(() => {
    const booked: Booked[] = meetings.map((m) => ({ iso: m.day, at: m.at }));
    for (const e of events) if (e.allDay && !e.free && LEAVE.test(e.title)) for (let d = e.start.slice(0, 10); d < (e.end.slice(0, 10) > d ? e.end.slice(0, 10) : addDays(d, 1)); d = addDays(d, 1)) booked.push({ iso: d, at: null, away: true });
    return roomIn({ today, days: AHEAD_DAYS, ways, booked, holiday: (iso) => { const d = readDay(iso); return d === null ? null : holidayOn(d); }, away: told.away, now: minuteOf(quarter), ...(told.day === undefined && { like: (iso: string, on: number) => { const l = likeOf(iso, on); return l && Math.max(30, l.min); } }) });
  }, [meetings, events, ways, told.day, told.away, likeOf, today, quarter]);
  const like = useMemo(() => likeOf(today, minutesTaken(meetings.flatMap((m) => (m.day === today && m.at ? [m.at] : [])))), [likeOf, meetings, today]);

  return useMemo(() => {
    if (!gathered || !api.jobs) return null;
    return { ...gathered, today, now: quarter, jobs: new Map(api.jobs.map((j) => [j.t.key, j])), by: new Map([...gathered.work, ...gathered.loose].map((w) => [w.key, w])), laid: layOut(gathered.work, rooms), rooms, usual, ways, saidHours: told.day !== undefined, meetings, like, good };
  }, [gathered, api.jobs, rooms, usual, ways, told.day, meetings, like, good, today, quarter]);
}

/** The one thing to do now, out of a laid plan: with nothing on a day, the first of what has none. */
export function nowOf(a: AheadView, minute: number, booked: readonly { from: number; to: number }[], not: ReadonlySet<string>): Now {
  const hard = (key: string): boolean => { const t = a.jobs.get(key)?.t; return !!t && isHard(a.by.get(key)?.words ?? t.words, t.length ?? t.spent); };
  const got = whatNow({ laid: a.laid, work: a.by, minute, booked, not, ...(inGoodHours(a.good, minute) && { hard }) });
  if (got.one) return got;
  const next = a.loose.filter((w) => !not.has(w.key)).slice(0, 4).map((w): Pick => ({ key: w.key, min: w.min, why: { is: 'room' } }));
  return { ...got, one: next[0] ?? null, then: next.slice(1) };
}

/** Writes the day each of some tasks was laid on as the day it is planned for; the day it is due stays. */
export function keepPlan(api: JobsApi, a: AheadView, until: string, keys?: ReadonlySet<string>, said = (n: number): string => `${n} planned.`): void {
  const first = new Map<string, string>();
  for (const d of a.laid.days) if (d.iso <= until) for (const b of d.of) if (!first.has(b.key) && (!keys || keys.has(b.key))) first.set(b.key, d.iso);
  const list = [...first].flatMap(([key, iso]) => {
    const t = a.jobs.get(key)?.t;
    // One that is already there needs nothing written.
    return t && !t.reminder && t.scheduled !== iso && !(t.due === iso && !t.scheduled) ? [t] : [];
  });
  if (list.length) void api.change(list, (t) => ({ planned: first.get(t.key)! }), said);
}
