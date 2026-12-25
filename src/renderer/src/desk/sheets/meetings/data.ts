// What the Meetings page reads: the meetings in the notes, the calendar's next few weeks, and the two put together.

import { useEffect, useMemo, useState } from 'react';
import { eventNow, eventTime, type CalendarEvent } from '../../../../../shared/calendar';
import { addDays } from '../../../../../shared/hub';
import { parseMeetingJoinUrl } from '../../../../../shared/meeting-join';
import { meetingTimeWords, mondayOfWeek, type MeetingActionRec, type MeetingRec, type MeetingsModel, type SeriesRec } from '../../../../../shared/work-meetings';
import { useWork } from '../../../state/workModules';
import { bare, daysOff } from '../meeting/say';

export type Act = MeetingActionRec & { inProject: boolean; projectDone: boolean };
export type Meet = Omit<MeetingRec, 'actions'> & { actions: Act[] };
export type MeetingsView = Omit<MeetingsModel, 'meetings' | 'upcoming' | 'recent'> & { meetings: Meet[]; upcoming: Meet[]; recent: Meet[]; people: string[]; projects: { path: string; name: string }[]; folder: string; seriesFolder: string; prepOn: boolean; seriesOn: boolean };

export const isDone = (a: Act): boolean => a.done || a.projectDone;

/** One coming meeting: a note, an event no note is written for yet, or a regular meeting's next turn. */
export interface Coming {
  key: string;
  name: string;
  day: string;
  time: string;
  /** For the order within a day. */
  sort: string;
  people: string[];
  where: string;
  over: boolean;
  join: boolean;
  note?: Meet;
  event?: CalendarEvent;
  series?: SeriesRec;
}

const clock = (words: string): string => {
  const m = /(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?/i.exec(words);
  if (!m) return '99';
  const hour = (Number(m[1]) % 12) + (/pm/i.test(m[3] ?? '') ? 12 : !m[3] && Number(m[1]) >= 12 ? 12 : 0);
  return `${String(hour).padStart(2, '0')}:${m[2] ?? '00'}`;
};

const startOf = (e: CalendarEvent, day: string) => eventTime(e, day).split(' – ')[0];

export function useMeetings(): { view: MeetingsView | null; error: string | null; coming: Coming[]; past: Meet[] } {
  const { data: view, error } = useWork<MeetingsView>('meetings');
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [tick, setTick] = useState(0);
  const today = view?.today;
  useEffect(() => window.nv.connect?.onChanged?.(() => setTick((n) => n + 1)), []);
  useEffect(() => {
    if (!today) return;
    let live = true;
    window.nv.calendar.range(today, addDays(today, 21)).then((r) => live && setEvents(r.connected ? r.events : []), () => undefined);
    return () => void (live = false);
  }, [today, tick]);

  return useMemo(() => {
    if (!view || !today) return { view, error, coming: [], past: [] };
    const now = Date.now();
    const byEvent = new Map(view.meetings.filter((m) => m.calendarEvent).map((m) => [m.calendarEvent, m]));
    const at = new Map(events.map((e) => [e.id, e]));
    const ahead = view.meetings.filter((m) => m.dated && m.date >= today);
    const coming: Coming[] = ahead.map((m) => {
      const event = at.get(m.calendarEvent);
      const time = event && !event.allDay ? startOf(event, m.date) : meetingTimeWords(m.time);
      return { key: m.path, name: bare(m.title), day: m.date, time, sort: clock(time), people: m.people, where: m.where, over: event ? eventNow(event, now) === 'past' : m.date === today && (!!m.summary || m.transcripts > 0), join: !!parseMeetingJoinUrl({ where: m.where, meetingLink: event?.meetingLink }), note: m, event };
    });
    for (const e of events) {
      // Birthdays, holidays and time kept free are not meetings.
      if (byEvent.has(e.id) || e.allDay || e.free) continue;
      const day = e.start.slice(0, 10);
      const time = startOf(e, day);
      coming.push({ key: e.id, name: e.title, day, time, sort: clock(time), people: e.attendees ?? [], where: /^https?:/i.test(e.location) ? '' : e.location, over: eventNow(e, now) === 'past', join: !!parseMeetingJoinUrl({ meetingLink: e.meetingLink, location: e.location }), event: e });
    }
    for (const s of view.series) {
      if (!s.next || s.next < today || coming.some((c) => c.day === s.next && (c.note?.series || c.name.toLowerCase() === s.name.toLowerCase()))) continue;
      const time = meetingTimeWords(s.time);
      coming.push({ key: s.path, name: s.name, day: s.next, time, sort: clock(time), people: s.attendees, where: s.where, over: false, join: false, series: s });
    }
    coming.sort((a, b) => a.day.localeCompare(b.day) || a.sort.localeCompare(b.sort) || a.name.localeCompare(b.name));
    return { view, error, coming, past: view.meetings.filter((m) => !m.dated || m.date < today) };
  }, [view, error, events, today]);
}

/** Past meetings by week, newest first: "This week", "Last week", "Week of 30 November", then by month once they are old. */
export function byWeek(meetings: readonly Meet[], today: string): { name: string; meetings: Meet[] }[] {
  const out: { name: string; meetings: Meet[] }[] = [];
  const thisWeek = mondayOfWeek(today);
  for (const m of meetings) {
    const week = mondayOfWeek(m.date);
    const off = daysOff(week, thisWeek);
    const day = new Date(`${off < -35 ? m.date : week}T12:00:00`);
    const name = !m.dated ? 'No day set' : off === 0 ? 'Earlier this week' : off === -7 ? 'Last week' : off >= -35 ? `Week of ${day.toLocaleDateString('en-AU', { day: 'numeric', month: 'long' })}` : day.toLocaleDateString('en-AU', { month: 'long', year: 'numeric' });
    const last = out.find((g) => g.name === name);
    if (last) last.meetings.push(m);
    else out.push({ name, meetings: [m] });
  }
  return out;
}

/** What Find looks through: names, people, project, place, what was said and what came of it. */
export function hayOf(m: Meet): string {
  return [m.title, ...m.people, m.project, m.where, m.summary, ...m.agenda.map((x) => x.text), ...m.decisions.map((x) => x.text), ...m.actions.map((x) => x.what), ...m.questions.map((x) => x.what), m.transcriptText ?? ''].join(' ').toLowerCase();
}

/** The first sentence of a meeting's summary, else what was decided. */
export function gist(m: Meet): string {
  const plain = m.summary.replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1').replace(/[*_`#>]+/g, '').replace(/^\s*[-+]\s+/gm, '').replace(/\s+/g, ' ').trim();
  return /^.+?[.!?](?=\s|$)/.exec(plain)?.[0] ?? (plain || m.decisions[0]?.text || '');
}
