// One day as Today draws it: what its notes and the calendar hold, each meeting once, whichever of the two it is in.

import { useEffect, useMemo, useState } from 'react';
import { eventTime, type CalendarEvent } from '../../../../../shared/calendar';
import { clockWords, timeMinutes } from '../../../../../shared/clock';
import { MEETING_LENGTH, onDay, type Span } from '../../../../../shared/day-hours';
import { isoOf, type HubDay } from '../../../../../shared/hub';
import { showError, useApp } from '../../../state/store';
import { useRecorder } from '../../../state/recorder';
import { bare } from '../meeting/say';
import { useRan } from './ran';
import { useReading } from '../../kit/reading';

export interface DayMeet {
  id: string;
  name: string;
  /** Its note, once there is one. */
  path?: string;
  event?: CalendarEvent;
  /** When it is on, in minutes past midnight. Null: all day, or nobody said. */
  at: Span | null;
  /** Its end was said, not supposed. */
  ends: boolean;
  /** When it was meant to end, once it has gone on past that. */
  meant?: number;
  time: string;
  people: string[];
  where: string;
  is: 'over' | 'now' | 'next';
}

/** The minute it is now, turning over by itself. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const look = () => setNow(Date.now());
    const t = setInterval(look, 30_000);
    // Back at it after a while, or a computer woken: what time it is has moved on without a tick.
    window.addEventListener('focus', look);
    return () => {
      clearInterval(t);
      window.removeEventListener('focus', look);
    };
  }, []);
  return now;
}
export const minuteOf = (now: number): number => new Date(now).getHours() * 60 + new Date(now).getMinutes();

export function useDay(day: string, now: number): { hub: HubDay | null; meets: DayMeet[] } {
  const revision = useApp((s) => s.revision);
  const notes = useApp((s) => s.notes);
  const hub = useReading<HubDay>(day, [revision], () => window.nv.hub.day(day).catch((e) => { showError(e); throw e; }), 400);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [tick, setTick] = useState(0);
  useEffect(() => window.nv.connect?.onChanged?.(() => setTick((n) => n + 1)), []);
  useEffect(() => {
    let live = true;
    window.nv.calendar.range(day, day).then((r) => live && setEvents(r.connected ? r.events : []), () => live && setEvents([]));
    return () => void (live = false);
  }, [day, tick]);

  const here = hub?.date === day ? hub : null;
  const today = isoOf(now);
  const minute = minuteOf(now);
  const ran = useRan();
  const { live } = useRecorder();
  const recording = live.phase === 'recording' || live.phase === 'paused' ? live.note : null;
  const meets = useMemo(() => {
    // An event whose note is written is one meeting, not two.
    const noteOf = new Map(notes.flatMap((n) => (typeof n.props?.['calendar-event'] === 'string' ? [[n.props['calendar-event'], n.path] as const] : [])));
    const is = (at: Span | null): DayMeet['is'] => (day !== today ? (day < today ? 'over' : 'next') : !at || at.from > minute ? 'next' : at.to <= minute ? 'over' : 'now');
    const out: DayMeet[] = events.map((e) => {
      const at = e.allDay ? null : onDay(e.start, e.end, day);
      return { id: e.id, name: e.title, path: noteOf.get(e.id), event: e, at, ends: true, time: eventTime(e, day), people: e.attendees ?? [], where: /^https?:/i.test(e.location) ? '' : e.location, is: is(at) };
    });
    const booked = new Set(out.map((m) => m.path));
    for (const m of here?.meetings ?? []) {
      if (booked.has(m.path)) continue;
      const from = m.time ? timeMinutes(m.time) : null;
      const at = from === null ? null : { from, to: Math.min(24 * 60, from + MEETING_LENGTH) };
      out.push({ id: m.path, name: bare(m.title), path: m.path, at, ends: false, time: m.time ? clockWords(m.time) : '', people: m.attendees, where: '', is: is(at) });
    }
    // One that is still going: somebody said so, or it is being recorded past its end.
    if (day === today) {
      for (const m of out) {
        if (!m.at) continue;
        const to = Math.max(ran.day === day ? (ran.to[m.id] ?? 0) : 0, m.path && m.path === recording && minute >= m.at.to ? (Math.floor(minute / 5) + 2) * 5 : 0);
        if (to > m.at.to) Object.assign(m, { meant: m.at.to, at: { from: m.at.from, to: Math.min(24 * 60, to) } });
        m.is = is(m.at);
      }
    }
    return out.sort((a, b) => (a.at?.from ?? -1) - (b.at?.from ?? -1) || a.name.localeCompare(b.name));
  }, [events, here, notes, day, today, minute, ran, recording]);
  return { hub: here, meets };
}
