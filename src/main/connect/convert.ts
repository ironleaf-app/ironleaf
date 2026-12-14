// SPDX-License-Identifier: AGPL-3.0-or-later
// Outlook (Microsoft Graph) and Google Calendar events in and out, in the one shape every calendar in Ironleaf takes
// (src/shared/calendar.ts CalendarEvent: the shape the calendar links and CalDAV events already use, so they show on
// Today, in Meetings and in every calendar view the same way). Pure: no network, no files.
//
// Calendar ids carry their provider ("outlook:<id>", "google:<id>"), so a write goes back to the right place; event ids
// are the provider's own.

import type { CalendarEvent, ExternalCalendar } from '../../shared/calendar';
import type { EventDraft } from '../../shared/calendar-sync';
import { localIso } from '../../shared/ics';
import type { Provider } from './config';

export const CAL_PREFIX: Record<Provider, string> = { microsoft: 'outlook:', google: 'google:' };

/** "outlook:abc" → { provider: 'microsoft', id: 'abc' }; anything else null. */
export function splitCalendarId(id: string): { provider: Provider; id: string } | null {
  for (const p of ['microsoft', 'google'] as const) if (id.startsWith(CAL_PREFIX[p]) && id.length > CAL_PREFIX[p].length) return { provider: p, id: id.slice(CAL_PREFIX[p].length) };
  return null;
}

const s = (v: unknown, max = 300): string => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max) : '');
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_PEOPLE = 30;

/** Graph gives times without an offset in the zone it was asked for (UTC here: Prefer outlook.timezone="UTC"). */
function graphMoment(v: unknown): number {
  const r = obj(v);
  const dt = s(r.dateTime, 40).replace(/(\.\d{3})\d*$/, '$1');
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(dt)) return NaN;
  const zone = s(r.timeZone, 60);
  return Date.parse(/Z|[+-]\d{2}:?\d{2}$/.test(dt) ? dt : `${dt}${zone && zone !== 'UTC' && zone !== 'Etc/UTC' ? '' : 'Z'}`);
}

/** A Microsoft Graph event as Ironleaf shows it; null for a cancelled or unreadable one. */
export function graphToEvent(raw: unknown, calendar: { id: string; name: string }): CalendarEvent | null {
  const e = obj(raw);
  const id = s(e.id, 200);
  if (!id || e.isCancelled === true) return null;
  const allDay = e.isAllDay === true;
  let start: string;
  let end: string;
  if (allDay) {
    start = s(obj(e.start).dateTime, 40).slice(0, 10);
    end = s(obj(e.end).dateTime, 40).slice(0, 10) || start;
    if (!DAY.test(start)) return null;
  } else {
    const a = graphMoment(e.start);
    const b = graphMoment(e.end);
    if (!Number.isFinite(a)) return null;
    start = localIso(a);
    end = localIso(Number.isFinite(b) ? b : a);
  }
  const online = obj(e.onlineMeeting);
  const meetingLink = s(online.joinUrl, 2000) || s(e.onlineMeetingUrl, 2000);
  const people: string[] = [];
  for (const a of Array.isArray(e.attendees) ? e.attendees : []) {
    const x = obj(a);
    if (x.type === 'resource') continue;
    const em = obj(x.emailAddress);
    const name = s(em.name, 120) || s(em.address, 120);
    if (name && !people.includes(name)) people.push(name);
    if (people.length >= MAX_PEOPLE) break;
  }
  const showAs = s(e.showAs, 20);
  const response = s(obj(e.responseStatus).response, 30);
  const updated = s(e.lastModifiedDateTime, 40);
  return {
    id,
    calendar: calendar.name,
    title: s(e.subject) || '(No title)',
    start,
    end,
    allDay,
    location: s(obj(e.location).displayName),
    meetingLink: /^https:\/\//i.test(meetingLink) ? meetingLink : '',
    link: /^https:\/\//i.test(s(e.webLink, 2000)) ? s(e.webLink, 2000) : '',
    ...(showAs === 'tentative' || response === 'tentativelyAccepted' ? { tentative: true } : {}),
    ...(showAs === 'free' ? { free: true } : {}),
    calendarId: CAL_PREFIX.microsoft + calendar.id,
    ...(updated && !Number.isNaN(Date.parse(updated)) ? { updated } : {}),
    ...(people.length ? { attendees: people } : {}),
  };
}

/** A Google Calendar event as Ironleaf shows it; null for a cancelled or unreadable one. */
export function googleToEvent(raw: unknown, calendar: { id: string; name: string }): CalendarEvent | null {
  const e = obj(raw);
  const id = s(e.id, 200);
  if (!id || e.status === 'cancelled') return null;
  const st = obj(e.start);
  const en = obj(e.end);
  const allDay = DAY.test(s(st.date, 10));
  let start: string;
  let end: string;
  if (allDay) {
    start = s(st.date, 10);
    end = DAY.test(s(en.date, 10)) ? s(en.date, 10) : start;
  } else {
    const a = Date.parse(s(st.dateTime, 40));
    const b = Date.parse(s(en.dateTime, 40));
    if (!Number.isFinite(a)) return null;
    start = localIso(a);
    end = localIso(Number.isFinite(b) ? b : a);
  }
  let meetingLink = s(e.hangoutLink, 2000);
  if (!meetingLink) for (const p of Array.isArray(obj(e.conferenceData).entryPoints) ? (obj(e.conferenceData).entryPoints as unknown[]) : []) if (obj(p).entryPointType === 'video') meetingLink = s(obj(p).uri, 2000);
  const people: string[] = [];
  let tentative = false;
  for (const a of Array.isArray(e.attendees) ? e.attendees : []) {
    const x = obj(a);
    if (x.resource === true) continue;
    if (x.self === true && x.responseStatus === 'tentative') tentative = true;
    const name = s(x.displayName, 120) || s(x.email, 120);
    if (name && !people.includes(name)) people.push(name);
    if (people.length >= MAX_PEOPLE) break;
  }
  const updated = s(e.updated, 40);
  return {
    id,
    calendar: calendar.name,
    title: s(e.summary) || '(No title)',
    start,
    end,
    allDay,
    location: s(e.location),
    meetingLink: /^https:\/\//i.test(meetingLink) ? meetingLink : '',
    link: /^https:\/\//i.test(s(e.htmlLink, 2000)) ? s(e.htmlLink, 2000) : '',
    ...(tentative || e.status === 'tentative' ? { tentative: true } : {}),
    ...(e.transparency === 'transparent' ? { free: true } : {}),
    calendarId: CAL_PREFIX.google + calendar.id,
    ...(updated && !Number.isNaN(Date.parse(updated)) ? { updated } : {}),
    ...(people.length ? { attendees: people } : {}),
  };
}

/** A calendar a person keeps at the provider, as Settings and the calendar list show it. */
export interface ProviderCalendar {
  id: string;
  name: string;
  primary: boolean;
  /** Ironleaf may put events on it. */
  canWrite: boolean;
  color?: string;
}

export function graphCalendars(raw: unknown): ProviderCalendar[] {
  const out: ProviderCalendar[] = [];
  for (const c of Array.isArray(obj(raw).value) ? (obj(raw).value as unknown[]) : []) {
    const x = obj(c);
    const id = s(x.id, 200);
    if (!id) continue;
    const color = s(x.hexColor, 9);
    out.push({ id, name: s(x.name, 120) || 'Calendar', primary: x.isDefaultCalendar === true, canWrite: x.canEdit !== false, ...(/^#[0-9a-f]{6}$/i.test(color) ? { color } : {}) });
  }
  return out;
}

export function googleCalendars(raw: unknown): ProviderCalendar[] {
  const out: ProviderCalendar[] = [];
  for (const c of Array.isArray(obj(raw).items) ? (obj(raw).items as unknown[]) : []) {
    const x = obj(c);
    const id = s(x.id, 200);
    if (!id || x.deleted === true) continue;
    const role = s(x.accessRole, 20);
    const color = s(x.backgroundColor, 9);
    out.push({ id, name: s(x.summaryOverride, 120) || s(x.summary, 120) || id, primary: x.primary === true, canWrite: role === 'owner' || role === 'writer', ...(/^#[0-9a-f]{6}$/i.test(color) ? { color } : {}) });
  }
  return out;
}

export function asExternal(provider: Provider, c: ProviderCalendar): ExternalCalendar {
  return { id: CAL_PREFIX[provider] + c.id, name: c.name, provider: provider === 'microsoft' ? 'outlook' : 'google', ...(c.primary ? { primary: true as const } : {}) };
}

const nextDay = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  const t = new Date(y, m - 1, d + 1);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
};
const utcWall = (moment: string) => new Date(Date.parse(moment)).toISOString().slice(0, 19);

/** What Ironleaf adds says where it came from, in the event's own words (no link back into the vault). */
export const MADE_BY = 'Added from Ironleaf.';

/** An event draft as Graph takes it (times in UTC, an all-day event from midnight to midnight). */
export function draftToGraph(d: EventDraft & { description?: string }): Record<string, unknown> {
  const day = d.start.slice(0, 10);
  const endDay = DAY.test(d.end.slice(0, 10)) && d.end.slice(0, 10) > day ? d.end.slice(0, 10) : nextDay(day);
  return {
    subject: d.title,
    isAllDay: d.allDay,
    start: d.allDay ? { dateTime: `${day}T00:00:00`, timeZone: 'UTC' } : { dateTime: utcWall(d.start), timeZone: 'UTC' },
    end: d.allDay ? { dateTime: `${endDay}T00:00:00`, timeZone: 'UTC' } : { dateTime: utcWall(d.end || d.start), timeZone: 'UTC' },
    location: { displayName: d.location ?? '' },
    body: { contentType: 'text', content: d.description ?? MADE_BY },
  };
}

/** An event draft as Google takes it (a moment with its offset, or a day for an all-day event). */
export function draftToGoogle(d: EventDraft & { description?: string }): Record<string, unknown> {
  const day = d.start.slice(0, 10);
  const endDay = DAY.test(d.end.slice(0, 10)) && d.end.slice(0, 10) > day ? d.end.slice(0, 10) : nextDay(day);
  return {
    summary: d.title,
    start: d.allDay ? { date: day } : { dateTime: d.start },
    end: d.allDay ? { date: endDay } : { dateTime: d.end || d.start },
    location: d.location ?? '',
    description: d.description ?? MADE_BY,
  };
}
