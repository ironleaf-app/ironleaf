// The day's events from the calendar links (3.1, 9 Dec 2026; src/main/ics-calendars.ts), at the top of Today's
// Meetings: time, title, where, and Join when the event carries a meeting link. Read only. Nothing shows when there is no
// calendar (on Ironleaf's own with no link added, the former host app's calendar not connected) or the day has none.

import { useEffect, useState } from 'react';
import { eventNow, eventTime, type CalendarEvent } from '../../../../shared/calendar';
import { parseMeetingJoinUrl } from '../../../../shared/meeting-join';
import { Icon } from '../../components/Icon';

export function useCalendarDays(from: string, to: string, excludeIds?: ReadonlySet<string>): Record<string, number> {
  const [events, setEvents] = useState<CalendarEvent[] | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const off = window.nv.connect?.onChanged?.(() => setTick((n) => n + 1));
    return () => {
      off?.();
    };
  }, []);
  useEffect(() => {
    let live = true;
    window.nv.calendar.range(from, to).then(
      (r) => {
        if (!live) return;
        setEvents(r.connected ? r.events : null);
      },
      () => live && setEvents(null),
    );
    return () => {
      live = false;
    };
  }, [from, to, tick]);
  return events ? calendarDayCounts(events, from, to, excludeIds) : {};
}

/**
 * Each day's count of events, every day an event is on counted (3.1 round 5): the day's card lists every event that
 * overlaps it, so an event from 23:00 Friday to 01:00 Saturday, or a three-day all-day event, counts on each of its
 * days. Counted by start day only, the hero said 0 Meetings beside a card showing one. Days are local; an event ending
 * exactly at midnight is not on the next day, as the calendar reads it (src/shared/ics.ts). Events already linked to
 * a meeting note on that day (`excludeIds`) are not double-counted alongside the note.
 */
export function calendarDayCounts(
  events: readonly (Pick<CalendarEvent, 'start' | 'end' | 'allDay'> & { id?: string })[],
  from: string,
  to: string,
  excludeIds?: ReadonlySet<string>,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of events) {
    if (excludeIds && e.id && excludeIds.has(e.id)) continue;
    let first: string;
    let last: string;
    if (e.allDay) {
      first = e.start.slice(0, 10);
      const end = /^\d{4}-\d{2}-\d{2}/.test(e.end ?? '') ? e.end.slice(0, 10) : '';
      last = end > first ? addDay(end, -1) : first;
    } else {
      const s = Date.parse(e.start);
      const f = Date.parse(e.end);
      first = isoOfMs(s);
      last = Number.isFinite(f) && f > s ? isoOfMs(f - 1) : first;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(first)) continue;
    if (!(last >= first)) last = first;
    let d = first < from ? from : first;
    for (let n = 0; d <= last && d <= to && n < 400; n++, d = addDay(d, 1)) out[d] = (out[d] ?? 0) + 1;
  }
  return out;
}

const addDay = (iso: string, by: number): string => {
  const [y, m, d] = iso.split('-').map(Number);
  return isoOfMs(new Date(y, m - 1, d + by).getTime());
};

const pad = (n: number) => String(n).padStart(2, '0');
const isoOfMs = (ms: number) => {
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const isoToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Take notes (4.0): which events already have their meeting note, and how to make or open one. Left out, the list
 *  is read only, as before. */
export interface TakeNotes {
  noted: ReadonlySet<string>;
  canEdit: boolean;
  open(e: CalendarEvent, day: string): void;
}

export function CalendarDayEvents({
  day,
  notes,
  joinAndRecordEvent,
}: {
  day: string;
  notes?: TakeNotes;
  joinAndRecordEvent?: (e: CalendarEvent, day: string) => void | Promise<void>;
}) {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [now, setNow] = useState(Date.now());
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const off = window.nv.connect?.onChanged?.(() => setTick((n) => n + 1));
    return () => {
      off?.();
    };
  }, []);
  useEffect(() => {
    let live = true;
    window.nv.calendar.range(day, day).then(
      (r) => live && setEvents(r.connected ? r.events : []),
      () => live && setEvents([]),
    );
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [day, tick]);
  if (!events.length) return null;
  return (
    <ul className="cal-ev-list" aria-label="From your calendars">
      {events.map((e) => {
        const join = parseMeetingJoinUrl({ meetingLink: e.meetingLink, location: e.location });
        const canJoinAndRecord = !!join && !!joinAndRecordEvent && !e.allDay && !e.free && !!notes?.canEdit;
        return (
          <li key={e.id} className={`cal-ev is-${eventNow(e, now)}${e.free ? ' is-free' : ''}`}>
            <span className="cal-ev-time">{eventTime(e, day)}</span>
            <span className="cal-ev-main">
              <span className="cal-ev-title">{e.title}</span>
              {(e.location || e.calendar) && <span className="cal-ev-where">{[e.location, e.calendar].filter(Boolean).join(' · ')}</span>}
            </span>
            {canJoinAndRecord ? (
              <button
                type="button"
                className="button small primary p3-join-rec"
                title={`Open ${join.label} and start recording into the meeting note`}
                onClick={() => void joinAndRecordEvent?.(e, day)}
              >
                <Icon name="mic" size={12} />
                <span>Join and record</span>
              </button>
            ) : (
              e.meetingLink && (
                <a className="cal-ev-join" href={e.meetingLink} target="_blank" rel="noreferrer">
                  Join
                </a>
              )
            )}
            {/* Today's booked meetings (4.0): a meeting note linked to the event, with its title, time and who is
                invited; the note already made opens instead. */}
            {notes && day === isoToday() && !e.allDay && !e.free && (notes.noted.has(e.id) || notes.canEdit) && (
              <button type="button" className="cal-ev-notes" onClick={() => notes.open(e, day)} title={notes.noted.has(e.id) ? 'Open the meeting note made from this event' : 'A meeting note for this event, with its time and who is invited'}>
                {notes.noted.has(e.id) ? 'Open notes' : 'Take notes'}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
