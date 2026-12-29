// Meetings on a calendar: a week by the hour, or a month. Both stand on the same day, so going from one to the other
// stays where you are, and both read the calendars for just the days they show.

import { useMemo, useState } from 'react';
import { minutesTaken } from '../../../../../shared/day-hours';
import { addDays, dateOf, isoOf, monthGrid, weekOf } from '../../../../../shared/hub';
import { halfHours } from '../../../../../shared/meeting-sums';
import { Btn, Tool } from '../../kit/parts';
import { useNow } from '../today/useDay';
import type { MeetingActs } from './acts';
import { meetingsFrom, useCalendar, type Meeting, type MeetingsView } from './data';
import { Month } from './Month';
import { Week } from './Week';

export interface CalendarPart {
  meetings: readonly Meeting[];
  days: readonly string[];
  today: string;
  acts: MeetingActs;
  /** A new meeting on a day, at a time ("10 am") when a place by the hour was pressed. */
  onNew?(day: string, time: string): void;
  near(m: Meeting): void;
  /** To the week or month before or after; the keys stay in it. */
  go(by: number): void;
}

const said = (iso: string, how: Intl.DateTimeFormatOptions) => dateOf(iso).toLocaleDateString('en-AU', how);
const year = (iso: string, today: string) => (iso.slice(0, 4) === today.slice(0, 4) ? '' : ` ${iso.slice(0, 4)}`);
const span = (a: string, b: string, today: string) => `${said(a, a.slice(0, 7) === b.slice(0, 7) ? { day: 'numeric' } : { day: 'numeric', month: 'long' })} to ${said(b, { day: 'numeric', month: 'long' })}${year(b, today)}`;
const WEEKS: Record<number, string> = { [-7]: 'Last week', 0: 'This week', 7: 'Next week' };

export function Calendar({ way, view, fits, acts, onNew, near }: { way: 'week' | 'month'; view: MeetingsView; fits(m: Meeting): boolean; acts: MeetingActs; onNew?(day: string, time: string): void; near(m: Meeting): void }) {
  const { today } = view;
  const [on, setOn] = useState(today);
  const now = Math.floor(useNow() / 60_000) * 60_000;
  const days = useMemo(() => {
    if (way === 'week') return weekOf(on);
    // Only the weeks the month is in.
    const grid = monthGrid(on);
    const after = grid.findIndex((d, i) => i > 7 && i % 7 === 0 && d.slice(0, 7) !== on.slice(0, 7));
    return after < 0 ? grid : grid.slice(0, after);
  }, [way, on]);
  const [from, to] = [days[0], days[days.length - 1]];
  const { events, part } = useCalendar(from, to);
  const all = useMemo(() => meetingsFrom(view, events, from, to, now, true), [view, events, from, to, now]);
  const meetings = all.filter(fits);
  const mine = way === 'week' ? meetings : meetings.filter((m) => m.day.slice(0, 7) === on.slice(0, 7));
  const hours = Math.round(days.reduce((n, d) => n + minutesTaken(mine.flatMap((m) => (m.day === d && m.at ? [m.at] : []))), 0) / 30) / 2;
  const go = (by: number) => {
    const d = dateOf(on);
    setOn(way === 'week' ? addDays(on, 7 * by) : isoOf(new Date(d.getFullYear(), d.getMonth() + by, 1)));
  };
  const near7 = WEEKS[Math.round((dateOf(from).getTime() - dateOf(weekOf(today)[0]).getTime()) / 86_400_000)];
  const name = way === 'month' ? `${said(on, { month: 'long' })}${year(on, today)}` : (near7 ?? span(from, to, today));
  const props: CalendarPart = { meetings, days, today, acts, onNew, near, go };
  return (
    <section aria-label={name}>
      <header className="d-bar pp-cal-top">
        <h3 className="d-sub" aria-live="polite">{name}</h3>
        <span className="d-count">{[way === 'week' && near7 && span(from, to, today), mine.length ? `${mine.length} ${mine.length === 1 ? 'meeting' : 'meetings'}` : way === 'week' && near7 ? 'no meetings' : 'No meetings', hours > 0 && `${halfHours(hours)} ${hours === 1 || hours === 0.5 ? 'hour' : 'hours'}`].filter(Boolean).join(', ')}{part && '. There is more on your calendar than can be shown'}</span>
        <span className="d-gap" />
        <Tool icon="back" name={way === 'week' ? 'The week before' : 'The month before'} onClick={() => go(-1)} />
        <Btn kind="quiet" onClick={() => setOn(today)}>Today</Btn>
        <Tool icon="forward" name={way === 'week' ? 'The week after' : 'The month after'} onClick={() => go(1)} />
      </header>
      {way === 'week' ? <Week {...props} now={now} /> : <Month {...props} month={on.slice(0, 7)} />}
    </section>
  );
}
