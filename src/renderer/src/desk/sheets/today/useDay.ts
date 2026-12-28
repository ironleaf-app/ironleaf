// One day as Today draws it: what its notes and the calendar hold, each meeting once, whichever of the two it is in.

import { useEffect, useMemo, useState } from 'react';
import { eventTime, type CalendarEvent } from '../../../../../shared/calendar';
import { clockWords, timeMinutes } from '../../../../../shared/clock';
import { MEETING_LENGTH, onDay, type Span } from '../../../../../shared/day-hours';
import { isoOf, type HubDay } from '../../../../../shared/hub';
import { showError, useApp } from '../../../state/store';
import { bare } from '../meeting/say';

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
  time: string;
  people: string[];
  where: string;
  is: 'over' | 'now' | 'next';
}

/** The minute it is now, turning over by itself. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}
export const minuteOf = (now: number): number => new Date(now).getHours() * 60 + new Date(now).getMinutes();

export function useDay(day: string, now: number): { hub: HubDay | null; meets: DayMeet[] } {
  const revision = useApp((s) => s.revision);
  const notes = useApp((s) => s.notes);
  const [hub, setHub] = useState<HubDay | null>(null);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [tick, setTick] = useState(0);
  useEffect(() => window.nv.connect?.onChanged?.(() => setTick((n) => n + 1)), []);
  useEffect(() => {
    let live = true;
    const wait = setTimeout(() => void window.nv.hub.day(day).then((d) => live && setHub(d), showError), hub?.date === day ? 400 : 0);
    return () => {
      live = false;
      clearTimeout(wait);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day, revision]);
  useEffect(() => {
    let live = true;
    window.nv.calendar.range(day, day).then((r) => live && setEvents(r.connected ? r.events : []), () => live && setEvents([]));
    return () => void (live = false);
  }, [day, tick]);

  const here = hub?.date === day ? hub : null;
  const today = isoOf(now);
  const minute = minuteOf(now);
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
    return out.sort((a, b) => (a.at?.from ?? -1) - (b.at?.from ?? -1) || a.name.localeCompare(b.name));
  }, [events, here, notes, day, today, minute]);
  return { hub: here, meets };
}
