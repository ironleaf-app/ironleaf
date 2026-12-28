// The Vault's calendar kept in step both ways with the person's calendars (8.9, 31 Oct 2026: the Vault to match what
// the best notes apps can do). Inside the former host app the Vault uses the former host app's own calendar
// connections (Settings › Connections there); it never signs in a second time. On its own it says plainly it needs
// the former host app. Nothing syncs until the person turns it on in Settings › Today and calendars (off by default).
//
// A meeting the person adds to a calendar keeps three props in its note: calendar-event (the event's id),
// calendar-id (which calendar) and calendar-synced (when the two last agreed, ms). An event never becomes a note by
// itself; the person makes it one with a click. Moving either side moves the other on the next sync; when both moved
// the latest wins and the clash is said plainly. A meeting removed from the calendar goes to the Bin, never gone for
// good; a note put in the Bin takes its event off the calendar. Teams and Meet links are left to the calendar: the
// Vault never makes one, it only shows what the calendar gives. Pure: the main side reads and writes (calendar.ts).

import { readClockTime } from './clock';

export interface SyncLocal {
  path: string;
  title: string;
  /** Its day (YYYY-MM-DD). */
  date: string;
  /** Its time as written (10:00 AM, 14:30, '' for any time). */
  time: string;
  where: string;
  /** When the note last changed (ms). */
  updatedMs: number;
  /** In the Bin (put there by the person, or by an earlier sync). */
  inBin?: boolean;
  /** The linked event and calendar ('' when not added yet). */
  calendarEvent: string;
  calendarId: string;
  /** When the two last agreed (ms, 0 when never). */
  syncedAt: number;
}

export interface EventDraft {
  title: string;
  /** A time with the PC's offset (2026-10-30T15:00:00+11:00), or a day for an all-day event. */
  start: string;
  end: string;
  allDay: boolean;
  location: string;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const bareTitle = (t: string) => t.replace(/^\d{4}-\d{2}-\d{2}\s*/, '').trim() || t.trim() || 'Meeting';
const pad = (n: number) => String(n).padStart(2, '0');

/** A meeting's time as HH:MM (24 hour), or '' when it has none or it cannot be read. */
export function meetingHM(time: string): string {
  const t = readClockTime((time ?? '').trim());
  return t ? `${pad(t.hours)}:${pad(t.minutes)}` : '';
}

/** A local moment with the PC's offset (2026-10-30T15:00:00+11:00), as the calendar reads it. */
function withOffset(day: string, hm: string): string {
  const d = new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)), Number(hm.slice(0, 2)), Number(hm.slice(3, 5)));
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const a = Math.abs(off);
  return `${day}T${hm}:00${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}

function addDaysIso(day: string, n: number): string {
  const d = new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)) + n);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** A meeting as a new or changed event: its title without the day, its start (an hour long; all day when it has no
 *  time) and where it is. Never a meeting link: Teams and Meet links are the calendar's to make. */
export function meetingDraft(m: Pick<SyncLocal, 'title' | 'date' | 'time' | 'where'>): EventDraft {
  const title = bareTitle(m.title).slice(0, 300);
  const hm = meetingHM(m.time);
  const day = ISO_DAY.test(m.date) ? m.date : '';
  if (!day) return { title, start: '', end: '', allDay: true, location: m.where.trim().slice(0, 300) };
  if (!hm) return { title, start: day, end: addDaysIso(day, 1), allDay: true, location: m.where.trim().slice(0, 300) };
  const start = withOffset(day, hm);
  const endMs = Date.parse(start) + 60 * 60 * 1000;
  const e = new Date(endMs);
  const off = -e.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const a = Math.abs(off);
  const end = `${e.getFullYear()}-${pad(e.getMonth() + 1)}-${pad(e.getDate())}T${pad(e.getHours())}:${pad(e.getMinutes())}:00${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
  return { title, start, end, allDay: false, location: m.where.trim().slice(0, 300) };
}


