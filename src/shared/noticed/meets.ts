// The meetings near today as finders read them: from their notes, from the calendar, and the next turn of regular ones,
// each once. The same joining the Meetings page does, on fewer facts. Pure.

import type { CalendarEvent } from '../calendar';
import { timeMinutes } from '../clock';
import { MEETING_LENGTH, onDay, type Span } from '../day-hours';
import { addDays, isoOf } from '../hub';
import { parseMeetingJoinUrl } from '../meeting-join';
import { nextOfSeries, readSeries, type MeetingRec } from '../work-meetings';
import type { SeenMeet, SeenNote } from './types';

/** "2026-12-30 Tasting" is "Tasting". */
const bare = (title: string): string => title.replace(/^\d{4}-\d{2}-\d{2}[ _-]+/, '');
const isLink = (s: string): boolean => /^https?:/i.test(s.trim());
const spanOf = (time: string, minutes?: number): Span | null => {
  const from = timeMinutes(time);
  return from === null ? null : { from, to: Math.min(24 * 60, from + (minutes || MEETING_LENGTH)) };
};

export function meetsOf({ notes, events, from, to, today, read }: { notes: readonly SeenNote[]; events: readonly CalendarEvent[]; from: string; to: string; today: string; read(n: SeenNote): MeetingRec }): SeenMeet[] {
  const at = new Map(events.map((e) => [e.id, e]));
  const out: SeenMeet[] = [];
  const written = new Set<string>();
  const recs: MeetingRec[] = [];
  const series: SeenNote[] = [];
  for (const n of notes) {
    if (String(n.props.type ?? '').toLowerCase() === 'meeting-series') { series.push(n); continue; }
    if (n.is !== 'meeting' || (n.day && (n.day < addDays(from, -1) || n.day > addDays(to, 1)))) continue;
    const m = read(n);
    if (m.calendarEvent) written.add(m.calendarEvent);
    recs.push(m);
    if (!m.dated || m.date < from || m.date > to) continue;
    const linked = at.get(m.calendarEvent);
    const event = linked && isoOf(new Date(linked.start)) === m.date ? linked : undefined;
    const timed = event && !event.allDay ? event : undefined;
    const where = m.where || (event && !isLink(event.location) ? event.location : '');
    out.push({
      key: m.path, name: bare(m.title), day: m.date, at: timed ? onDay(timed.start, timed.end, m.date) : spanOf(m.time, m.minutes), ends: !!timed || !!m.minutes, where: isLink(where) ? '' : where,
      join: !!parseMeetingJoinUrl({ where: m.where, meetingLink: event?.meetingLink }) || isLink(m.where), people: m.people, path: m.path, ...(event && { event }), project: n.project,
    });
  }
  for (const e of events) {
    // Birthdays, holidays and time kept free are not meetings.
    if (written.has(e.id) || e.allDay || e.free) continue;
    const day = isoOf(new Date(e.start));
    if (day < from || day > to) continue;
    out.push({ key: `event ${e.id}`, name: e.title, day, at: onDay(e.start, e.end, day), ends: true, where: isLink(e.location) ? '' : e.location, join: !!parseMeetingJoinUrl({ meetingLink: e.meetingLink, location: e.location }) || isLink(e.location), people: e.attendees ?? [], event: e, project: null });
  }
  for (const n of series) {
    const s = readSeries({ path: n.path, title: n.title, props: n.props, content: n.text }, recs, today);
    const taken = (day: string) => out.some((m) => m.day === day && (m.name.toLowerCase() === s.name.toLowerCase() || recs.some((r) => r.path === m.path && r.series.toLowerCase() === s.name.toLowerCase())));
    for (let day = s.next, i = 0; day && day <= to && i < 30; day = nextOfSeries(s, addDays(day, 1), day), i++) {
      if (day < today || day < from || taken(day)) continue;
      out.push({ key: `${n.path} ${day}`, name: s.name, day, at: spanOf(s.time), ends: false, where: isLink(s.where) ? '' : s.where, join: isLink(s.where), people: s.attendees, project: n.project });
    }
  }
  return out.sort((a, b) => a.day.localeCompare(b.day) || (a.at?.from ?? 1e4) - (b.at?.from ?? 1e4) || a.name.localeCompare(b.name));
}
