// What the Meetings page reads: the meetings in the notes and the ones on the calendar, put together so each is there
// once, whichever of the two it is in.

import { isPerson, splitStood, type Stood } from '../../../../../shared/meets/stood';
import { useEffect, useMemo, useState } from 'react';
import { eventNow, type CalendarEvent } from '../../../../../shared/calendar';
import { timeMinutes } from '../../../../../shared/clock';
import { MEETING_LENGTH, onDay, type Span } from '../../../../../shared/day-hours';
import { addDays, isoOf } from '../../../../../shared/hub';
import { parseMeetingJoinUrl } from '../../../../../shared/meeting-join';
import { around } from '../../../../../shared/meeting-sums';
import { meetingTimeWords, mondayOfWeek, nextOfSeries, type MeetingActionRec, type MeetingRec, type MeetingsModel, type SeriesRec } from '../../../../../shared/work-meetings';
import { unmarked } from '../../../../../shared/step-marks';
import { useWork } from '../../../state/workModules';
import { clockOf } from '../../kit/figures';
import { bare, daysOff } from '../meeting/say';
import { minuteOf, useNow } from '../today/useDay';

export type Act = MeetingActionRec & { inProject: boolean; projectDone: boolean };
export type Meet = Omit<MeetingRec, 'actions'> & { actions: Act[] };
export type MeetingsView = Omit<MeetingsModel, 'meetings' | 'upcoming' | 'recent'> & { meetings: Meet[]; upcoming: Meet[]; recent: Meet[]; people: string[]; projects: { path: string; name: string }[]; folder: string; seriesFolder: string; prepOn: boolean; seriesOn: boolean };

export const isDone = (a: Act): boolean => a.done || a.projectDone;

/** A meeting on its day: a note, an event no note is written for yet, or a regular meeting's turn to come. */
export interface Meeting {
  key: string;
  name: string;
  day: string;
  /** When it starts, in words; nothing when nobody said. */
  time: string;
  /** When it is on, in minutes past midnight. Null: all day, or nobody said. */
  at: Span | null;
  /** Its end is known, not supposed. */
  ends: boolean;
  people: string[];
  where: string;
  over: boolean;
  join: boolean;
  note?: Meet;
  event?: CalendarEvent;
  series?: SeriesRec;
  /** A turn of a regular meeting after its next one: nothing can be written for it yet. */
  later?: boolean;
}

const spanOf = (time: string, minutes?: number): Span | null => {
  const from = timeMinutes(time);
  return from === null ? null : { from, to: Math.min(24 * 60, from + (minutes || MEETING_LENGTH)) };
};
/** "11 am"; a time nobody could read stays as it was written. */
const timeOf = (span: Span | null, written: string): string => (span ? clockOf(span.from) : meetingTimeWords(written));
export const timeWords = (written: string): string => timeOf(spanOf(written), written);
const WEEKDAYS = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'];
/** "Weekly on Mondays at 8 am" */
export const roundWords = (s: SeriesRec): string => [s.cadence === 'Ad hoc' ? 'Now and then' : s.cadence, s.day >= 0 && `on ${WEEKDAYS[s.day]}`, s.time && `at ${timeWords(s.time)}`].filter(Boolean).join(' ');
const byTime = (a: Meeting, b: Meeting) => a.day.localeCompare(b.day) || (a.at?.from ?? 1e4) - (b.at?.from ?? 1e4) || a.name.localeCompare(b.name);

/** Every meeting from one day to another (`to` left out: all there are). `turns`: every turn of the regular ones that
 *  falls in it, not only the next. */
export function meetingsFrom(view: MeetingsView, events: readonly CalendarEvent[], from: string, to: string | null, now: number, turns = false): Meeting[] {
  const { today } = view;
  const inside = (day: string) => day >= from && (!to || day <= to);
  const written = new Set(view.meetings.map((m) => m.calendarEvent).filter(Boolean));
  const at = new Map(events.map((e) => [e.id, e]));
  const isOver = (day: string, span: Span | null) => day < today || (day === today && !!span && span.to <= minuteOf(now));
  const out: Meeting[] = view.meetings.filter((m) => m.dated && inside(m.date)).map((m) => {
    const linked = at.get(m.calendarEvent);
    const event = linked && isoOf(new Date(linked.start)) === m.date ? linked : undefined;
    const timed = event && !event.allDay ? event : undefined;
    const span = timed ? onDay(timed.start, timed.end, m.date) : spanOf(m.time, m.minutes);
    return {
      key: m.path, name: bare(m.title), day: m.date, time: timeOf(span, m.time), at: span, ends: !!timed || !!m.minutes, people: m.people, where: m.where,
      over: event ? eventNow(event, now) === 'past' : isOver(m.date, span) || (m.date === today && (!!m.summary || m.transcripts > 0)),
      join: !!parseMeetingJoinUrl({ where: m.where, meetingLink: event?.meetingLink }), note: m, event,
    };
  });
  for (const e of events) {
    // Birthdays, holidays and time kept free are not meetings.
    if (written.has(e.id) || e.allDay || e.free) continue;
    const day = isoOf(new Date(e.start));
    if (!inside(day)) continue;
    const span = onDay(e.start, e.end, day);
    out.push({ key: e.id, name: e.title, day, time: timeOf(span, ''), at: span, ends: true, people: e.attendees ?? [], where: /^https?:/i.test(e.location) ? '' : e.location, over: eventNow(e, now) === 'past', join: !!parseMeetingJoinUrl({ meetingLink: e.meetingLink, location: e.location }), event: e });
  }
  for (const s of view.series) {
    const taken = (day: string) => out.some((c) => c.day === day && (c.note?.series.toLowerCase() === s.name.toLowerCase() || c.name.toLowerCase() === s.name.toLowerCase()));
    for (let day = s.next, n = 0; day && (!to || day <= to) && n < (turns ? 60 : 1); day = nextOfSeries(s, addDays(day, 1), day), n++) {
      if (day < today || !inside(day) || taken(day)) continue;
      out.push({ key: `${s.path} ${day}`, name: s.name, day, time: timeOf(spanOf(s.time), s.time), at: spanOf(s.time), ends: false, people: s.attendees, where: s.where, over: false, join: false, series: s, later: n > 0 });
    }
  }
  return out.sort(byTime);
}

/** The calendar from one day to another, again when a calendar changes. `part`: there was more than could be read. */
export function useCalendar(from: string, to: string): { events: CalendarEvent[]; part: boolean } {
  const [read, setRead] = useState<{ events: CalendarEvent[]; part: boolean }>({ events: [], part: false });
  const [tick, setTick] = useState(0);
  useEffect(() => window.nv.connect?.onChanged?.(() => setTick((n) => n + 1)), []);
  useEffect(() => {
    if (!from || !to) return;
    let live = true;
    window.nv.calendar.range(from, to).then((r) => live && setRead(r.connected ? { events: r.events, part: r.total > r.events.length } : { events: [], part: false }), () => undefined);
    return () => void (live = false);
  }, [from, to, tick]);
  return read;
}

const WEEKS = 8;
/** `coming`: from now on. `were`: the ones that have been, newest first. `weeks`: hours in meetings, the last eight. */
export function useMeetings(): { view: MeetingsView | null; error: string | null; coming: Meeting[]; were: Meeting[]; /** Every meeting of this week and the seven before, for the hours in them. */ lately: Meeting[] } {
  const { data: view, error } = useWork<MeetingsView>('meetings');
  // Every five minutes is often enough to see that one is over.
  const now = Math.floor(useNow() / 300_000) * 300_000;
  const today = view?.today ?? '';
  const monday = today && mondayOfWeek(today);
  const { events } = useCalendar(monday, today && addDays(today, 21));
  const before = useCalendar(monday && addDays(monday, -7 * (WEEKS - 1)), monday && addDays(monday, -1));
  return useMemo(() => {
    if (!view) return { view, error, coming: [], were: [], lately: [] };
    const near = meetingsFrom(view, events, monday, null, now);
    const old = meetingsFrom(view, before.events, '', addDays(monday, -1), now);
    const undated = view.meetings.filter((m) => !m.dated).map((m): Meeting => ({ key: m.path, name: bare(m.title), day: m.date, time: '', at: null, ends: false, people: m.people, where: m.where, over: true, join: false, note: m }));
    return {
      view,
      error,
      coming: near.filter((m) => !m.over),
      were: [...near.filter((m) => m.over).reverse(), ...old.filter((m) => m.note).reverse(), ...undated],
      lately: before.part ? [] : [...old, ...near].filter((m) => m.day >= addDays(monday, -7 * (WEEKS - 1)) && m.day <= addDays(monday, 6)),
    };
  }, [view, error, events, before, monday, today, now]);
}

/** Meetings that have been by week, newest first: "Earlier this week", "Last week", "Week of 30 November", then by month
 *  once they are old. */
export function byWeek(meetings: readonly Meeting[], today: string): { name: string; meetings: Meeting[] }[] {
  const out: { name: string; meetings: Meeting[] }[] = [];
  const thisWeek = mondayOfWeek(today);
  for (const m of meetings) {
    const week = mondayOfWeek(m.day);
    const off = daysOff(week, thisWeek);
    const day = new Date(`${off < -35 ? m.day : week}T12:00:00`);
    const name = m.note && !m.note.dated ? 'No day set' : off === 0 ? 'Earlier this week' : off === -7 ? 'Last week' : off >= -35 ? `Week of ${day.toLocaleDateString('en-AU', { day: 'numeric', month: 'long' })}` : day.toLocaleDateString('en-AU', { month: 'long', year: 'numeric' });
    const last = out.find((g) => g.name === name);
    if (last) last.meetings.push(m);
    else out.push({ name, meetings: [m] });
  }
  return out;
}

const inside = (n: Meet): string[] => [n.summary, ...n.decisions.map((x) => x.text), ...n.actions.map((x) => x.what), ...n.agenda.map((x) => x.text), ...n.questions.map((x) => `${x.what} ${x.answer ?? ''}`), n.transcriptText ?? ''].filter(Boolean);
const hays = new WeakMap<Meet, string>();
/** What Find looks through: names, people, project, place, what was said and what came of it. */
export function hayOf(m: Meeting): string {
  const n = m.note;
  if (n && !hays.has(n)) hays.set(n, [n.title, n.project, ...inside(n)].join(' ').toLowerCase());
  return `${[m.name, ...m.people, m.where].join(' ').toLowerCase()} ${n ? hays.get(n) : ''}`;
}
/** The words around what Find found inside a meeting, when its name, its people and its project don't say why it is here. */
export function foundIn(m: Meeting, words: readonly string[]): { before: string; hit: string; after: string } | null {
  const plain = [m.name, ...m.people, m.note?.project ?? '', m.where].join(' ').toLowerCase();
  const hidden = words.find((w) => !plain.includes(w));
  if (!hidden || !m.note) return null;
  for (const text of inside(m.note)) {
    const at = around(text, hidden);
    if (at) return at;
  }
  return null;
}

/** The first sentence of a meeting's summary, else what was decided. */
export function gist(m: Meet): string {
  const plain = m.summary.replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1').replace(/[*_`#>]+/g, '').replace(/^\s*[-+]\s+/gm, '').replace(/\s+/g, ' ').trim();
  const said = plain || decided(m.decisions[0]?.text ?? '').name;
  return /^.+?[.!?][”"')]*(?=\s|$)/.exec(said)?.[0] ?? said;
}

/** What was decided, and apart from it by whom, and who wanted it and who didn't. */
export function decided(text: string, people: readonly string[] = []): { name: string; who?: string; stood: Stood | null } {
  const said = splitStood(unmarked(text), (p) => people.some((w) => isPerson(w, p)));
  const [, name, who] = /^(.*?)(?:\s*\(decided by ([^)]*)\))?$/i.exec(said.words)!;
  return { name, stood: said.stood, who: who && /^(all|everyone|everybody|all of us)$/i.test(who.trim()) ? 'Everyone' : who };
}
