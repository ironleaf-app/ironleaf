// Calendar links (ICS) for the standalone app (3.1, 9 Dec 2026; features list item 2): a pure reader for iCalendar
// files (the private "secret address in iCal format" Google, Outlook and iCloud give), and the events in a range of days
// in the shape src/shared/calendar.ts already checks, so Today's meetings and the week strip show them unchanged.
// Read only: nothing is ever written back. Handles folded lines, escaped text, all-day events, UTC, floating and TZID
// times (an IANA zone; a zone this PC doesn't know reads as this PC's), RRULE (daily, weekly with BYDAY, monthly by day
// of month or by "2nd Tuesday", yearly; INTERVAL, COUNT, UNTIL), EXDATE, and moved occurrences (RECURRENCE-ID).
// Tests: tests/ics.test.mjs.

import type { CalendarEvent } from './calendar';

interface Wall {
  y: number;
  m: number; // 1-12
  d: number;
  h: number;
  mi: number;
  s: number;
}

interface IcsTime {
  wall: Wall;
  /** 'utc' (…Z), 'float' (no zone: this PC's), or an IANA zone name. */
  zone: string;
  date: boolean;
}

export interface IcsEvent {
  uid: string;
  summary: string;
  location: string;
  description: string;
  url: string;
  start: IcsTime;
  end: IcsTime | null;
  /** Minutes long when there is no DTEND (DURATION, or none: 0, a day for an all-day event). */
  minutes: number;
  rrule: Record<string, string> | null;
  exdates: number[];
  recurrenceId: number | null;
  cancelled: boolean;
  transparent: boolean;
}

const MAX_EVENTS = 5000;
const MAX_STEPS = 3000;

/** The text's lines unfolded (a line starting with a space or tab carries on the one before). */
function unfold(text: string): string[] {
  return text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n');
}

// One pass, so an escaped backslash before an "n" ("C:\\notes") stays a backslash and an n.
const unescape = (v: string) => v.replace(/\\([nN,;\\])/g, (_, c: string) => (c === 'n' || c === 'N' ? '\n' : c));

/** Where a content line's name and parameters end (the first ':' outside double quotes), or -1. */
function valueAt(line: string): number {
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') quoted = !quoted;
    else if (ch === ':' && !quoted) return i;
  }
  return -1;
}

/** The head split on ';' outside double quotes (a quoted parameter value may hold ';' or ':'). */
function splitHead(head: string): string[] {
  const out: string[] = [];
  let quoted = false;
  let from = 0;
  for (let i = 0; i < head.length; i++) {
    if (head[i] === '"') quoted = !quoted;
    else if (head[i] === ';' && !quoted) {
      out.push(head.slice(from, i));
      from = i + 1;
    }
  }
  out.push(head.slice(from));
  return out;
}

function readTime(value: string, params: Record<string, string>): IcsTime | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/i.exec(value.trim());
  if (!m) return null;
  const date = !m[4] || params.value?.toLowerCase() === 'date';
  const wall = { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]), h: date ? 0 : Number(m[4]), mi: date ? 0 : Number(m[5]), s: date ? 0 : Number(m[6] ?? 0) };
  // 3.1 review (9 Dec 2026): a time that isn't real (month 13, day 45, 25:00) is no time, never a rolled-over day.
  if (wall.m < 1 || wall.m > 12 || wall.d < 1 || wall.d > new Date(Date.UTC(wall.y, wall.m, 0)).getUTCDate() || wall.h > 23 || wall.mi > 59 || wall.s > 60) return null;
  const zone = m[7] ? 'utc' : date ? 'float' : params.tzid ? params.tzid.replace(/^"|"$/g, '') : 'float';
  return { wall, zone, date };
}

/** How far ahead of UTC a zone's clocks are at a moment (ms); null when this PC doesn't know the zone. */
function zoneOffset(zone: string, ms: number): number | null {
  try {
    const f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
    return Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour) % 24, Number(p.minute), Number(p.second)) - Math.floor(ms / 1000) * 1000;
  } catch {
    return null;
  }
}

/** A wall time in its zone as a moment (ms). */
export function wallToMs(w: Wall, zone: string): number {
  if (zone === 'utc') return Date.UTC(w.y, w.m - 1, w.d, w.h, w.mi, w.s);
  const guess = Date.UTC(w.y, w.m - 1, w.d, w.h, w.mi, w.s);
  if (zone !== 'float') {
    const off = zoneOffset(zone, guess);
    if (off !== null) {
      const first = guess - off;
      const again = zoneOffset(zone, first);
      return again !== null && again !== off ? guess - again : first;
    }
  }
  return new Date(w.y, w.m - 1, w.d, w.h, w.mi, w.s).getTime();
}

function readDuration(v: string): number {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v.trim());
  if (!m) return 0;
  const mins = Number(m[2] ?? 0) * 7 * 1440 + Number(m[3] ?? 0) * 1440 + Number(m[4] ?? 0) * 60 + Number(m[5] ?? 0) + Math.round(Number(m[6] ?? 0) / 60);
  return m[1] === '-' ? 0 : mins;
}

/** The VEVENTs in an iCalendar file (at most 5,000). */
export function parseIcs(text: string): { name: string; events: IcsEvent[] } {
  const events: IcsEvent[] = [];
  let name = '';
  let cur: Partial<IcsEvent> & { _dur?: number } | null = null;
  let depth = 0;
  for (const line of unfold(String(text ?? '')).slice(0, 400_000)) {
    if (!line) continue;
    const colon = valueAt(line);
    if (colon < 0) continue;
    const head = line.slice(0, colon);
    const value = line.slice(colon + 1);
    const [rawKey, ...rawParams] = splitHead(head);
    const key = rawKey.toLowerCase();
    const params: Record<string, string> = {};
    for (const p of rawParams) {
      const eq = p.indexOf('=');
      if (eq > 0) params[p.slice(0, eq).toLowerCase()] = p.slice(eq + 1);
    }
    if (key === 'begin') {
      if (value.trim().toLowerCase() === 'vevent') {
        cur = { uid: '', summary: '', location: '', description: '', url: '', end: null, minutes: -1, rrule: null, exdates: [], recurrenceId: null, cancelled: false, transparent: false };
        depth = 0;
      } else if (cur) depth++;
      continue;
    }
    if (key === 'end') {
      if (value.trim().toLowerCase() === 'vevent' && cur) {
        if (cur.start && events.length < MAX_EVENTS) {
          const minutes = cur.end ? -1 : cur._dur ?? (cur.start.date ? 1440 : 0);
          events.push({ ...(cur as IcsEvent), minutes, uid: cur.uid || `${cur.summary}-${cur.start.wall.y}${cur.start.wall.m}${cur.start.wall.d}` });
        }
        cur = null;
      } else if (cur && depth > 0) depth--;
      continue;
    }
    if (!cur) {
      if (key === 'x-wr-calname' && !name) name = unescape(value).trim().slice(0, 120);
      continue;
    }
    if (depth > 0) continue; // inside a VALARM
    switch (key) {
      case 'uid':
        cur.uid = value.trim().slice(0, 300);
        break;
      case 'summary':
        cur.summary = unescape(value).trim().slice(0, 300);
        break;
      case 'location':
        cur.location = unescape(value).trim().slice(0, 300);
        break;
      case 'description':
        cur.description = unescape(value).slice(0, 4000);
        break;
      case 'url':
        cur.url = value.trim().slice(0, 2000);
        break;
      case 'dtstart':
        cur.start = readTime(value, params) ?? undefined;
        break;
      case 'dtend':
        cur.end = readTime(value, params);
        break;
      case 'duration':
        cur._dur = readDuration(value);
        break;
      case 'status':
        cur.cancelled = value.trim().toLowerCase() === 'cancelled';
        break;
      case 'transp':
        cur.transparent = value.trim().toLowerCase() === 'transparent';
        break;
      case 'rrule':
        cur.rrule = Object.fromEntries(value.split(';').map((p) => p.split('=')).filter((p) => p.length === 2).map(([k, v]) => [k.toLowerCase(), v.toLowerCase()]));
        break;
      case 'exdate':
        for (const v of value.split(',')) {
          const t = readTime(v, params);
          if (t) cur.exdates!.push(wallToMs(t.wall, t.zone));
        }
        break;
      case 'recurrence-id': {
        const t = readTime(value, params);
        if (t) cur.recurrenceId = wallToMs(t.wall, t.zone);
        break;
      }
    }
  }
  return { name, events };
}

const DAYS = ['su', 'mo', 'tu', 'we', 'th', 'fr', 'sa'];
const addDaysWall = (w: Wall, n: number): Wall => {
  const d = new Date(Date.UTC(w.y, w.m - 1, w.d + n));
  return { ...w, y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
};
const weekday = (w: Wall) => new Date(Date.UTC(w.y, w.m - 1, w.d)).getUTCDay();
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** The nth (1…5, or −1 for last) weekday of a month, or null. */
function nthWeekday(y: number, m: number, day: number, n: number): number | null {
  if (n > 0) {
    const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    const d = 1 + ((day - first + 7) % 7) + (n - 1) * 7;
    return d <= daysIn(y, m) ? d : null;
  }
  const lastDay = daysIn(y, m);
  const last = new Date(Date.UTC(y, m - 1, lastDay)).getUTCDay();
  const d = lastDay - ((last - day + 7) % 7) + (n + 1) * 7;
  return d >= 1 ? d : null;
}

/** Each start of a repeating event (wall times in its zone), in order, up to a moment. `fromMs`: none starting before
 *  it is needed, so a daily or weekly repeat with no COUNT skips ahead to it (a years-old daily stand-up still shows). */
function occurrences(e: IcsEvent, untilMs: number, fromMs = -Infinity): Wall[] {
  const start = e.start.wall;
  const r = e.rrule;
  if (!r) return [start];
  const freq = r.freq;
  const interval = Math.max(1, Number(r.interval) || 1);
  const count = r.count ? Math.max(0, Number(r.count)) : Infinity;
  const until = r.until ? (() => {
    const t = readTime(r.until, {});
    return t ? wallToMs(t.wall, t.zone === 'float' ? e.start.zone : t.zone) + (t.date ? 86_399_000 : 0) : Infinity;
  })() : Infinity;
  const stop = Math.min(until, untilMs);
  const out: Wall[] = [];
  const push = (w: Wall): boolean => {
    if (out.length >= count) return false;
    const ms = wallToMs(w, e.start.zone);
    if (!Number.isFinite(ms) || ms > stop) return false;
    out.push(w);
    return true;
  };
  const byday = (r.byday ?? '').split(',').filter(Boolean);
  // 3.1 review (9 Dec 2026): with no COUNT, the steps wholly before `fromMs` are skipped (two steps' margin for
  // clock changes), so the 3,000-step cap counts from the days asked for, not from the first one.
  let first = 0;
  const stepDays = freq === 'daily' ? interval : freq === 'weekly' ? 7 * interval : 0;
  if (stepDays && count === Infinity && Number.isFinite(fromMs)) {
    const behind = fromMs - Date.UTC(start.y, start.m - 1, start.d);
    if (behind > 0) first = Math.max(0, Math.floor(behind / (stepDays * 86_400_000)) - 2);
  }
  for (let step = first; step < first + MAX_STEPS; step++) {
    if (freq === 'daily') {
      if (!push(addDaysWall(start, step * interval))) break;
    } else if (freq === 'weekly') {
      const days = byday.length ? byday.map((b) => DAYS.indexOf(b.slice(-2))).filter((d) => d >= 0).sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)) : [weekday(start)];
      const monday = addDaysWall(start, -((weekday(start) + 6) % 7) + step * 7 * interval);
      let more = true;
      for (const d of days) {
        const w = addDaysWall(monday, (d + 6) % 7);
        if (Date.UTC(w.y, w.m - 1, w.d) < Date.UTC(start.y, start.m - 1, start.d)) continue;
        if (!push(w)) {
          more = false;
          break;
        }
      }
      if (!more) break;
    } else if (freq === 'monthly') {
      const mAll = start.m - 1 + step * interval;
      const y = start.y + Math.floor(mAll / 12);
      const m = (mAll % 12) + 1;
      const days: number[] = [];
      if (byday.length) {
        for (const b of byday) {
          const mm = /^([+-]?\d)?(su|mo|tu|we|th|fr|sa)$/.exec(b);
          if (!mm) continue;
          const n = mm[1] ? Number(mm[1]) : 0;
          const wd = DAYS.indexOf(mm[2]);
          if (n) {
            const d = nthWeekday(y, m, wd, n);
            if (d) days.push(d);
          } else for (let d = 1; d <= daysIn(y, m); d++) if (new Date(Date.UTC(y, m - 1, d)).getUTCDay() === wd) days.push(d);
        }
      } else if (r.bymonthday) {
        for (const v of r.bymonthday.split(',')) {
          const n = Number(v);
          const d = n < 0 ? daysIn(y, m) + n + 1 : n;
          if (d >= 1 && d <= daysIn(y, m)) days.push(d);
        }
      } else if (start.d <= daysIn(y, m)) days.push(start.d);
      let more = true;
      for (const d of days.sort((a, b) => a - b)) {
        const w = { ...start, y, m, d };
        if (Date.UTC(y, m - 1, d) < Date.UTC(start.y, start.m - 1, start.d)) continue;
        if (!push(w)) {
          more = false;
          break;
        }
      }
      if (!more) break;
    } else if (freq === 'yearly') {
      const y = start.y + step * interval;
      if (start.d > daysIn(y, start.m)) continue;
      if (!push({ ...start, y })) break;
    } else {
      push(start);
      break;
    }
  }
  return out;
}

const pad = (n: number) => String(n).padStart(2, '0');
/** A moment as this PC writes it, with its offset (2026-12-09T09:00:00+11:00). */
export function localIso(ms: number): string {
  const d = new Date(ms);
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${sign}${pad(Math.floor(Math.abs(off) / 60))}:${pad(Math.abs(off) % 60)}`;
}
const dayIso = (w: Wall) => `${w.y}-${pad(w.m)}-${pad(w.d)}`;

const MEETING_LINK = /https:\/\/(?:[\w-]+\.)?(?:zoom\.us|teams\.microsoft\.com|teams\.live\.com|meet\.google\.com|whereby\.com|webex\.com)\/[^\s"'<>]*/i;

/** The events between two days (YYYY-MM-DD, both kept), each occurrence its own event in calendar.ts's shape. */
export function icsEventsBetween(events: readonly IcsEvent[], from: string, to: string, calendar: string): CalendarEvent[] {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  const fromMs = new Date(fy, fm - 1, fd).getTime();
  const toMs = new Date(ty, tm - 1, td + 1).getTime();
  // Moved or changed occurrences replace the one they stand for.
  const moved = new Map<string, Set<number>>();
  for (const e of events) if (e.recurrenceId !== null) (moved.get(e.uid) ?? moved.set(e.uid, new Set()).get(e.uid)!).add(e.recurrenceId);
  const out: CalendarEvent[] = [];
  for (const e of events) {
    if (e.cancelled) continue;
    const firstMs = wallToMs(e.start.wall, e.start.zone);
    const lengthMs = e.end ? Math.max(0, wallToMs(e.end.wall, e.end.zone) - firstMs) : e.minutes * 60_000;
    const starts = e.recurrenceId !== null ? [e.start.wall] : occurrences(e, toMs, fromMs - lengthMs - 2 * 86_400_000);
    const skip = new Set([...e.exdates, ...(e.recurrenceId === null ? moved.get(e.uid) ?? [] : [])]);
    for (const w of starts) {
      const s = e.start.date ? new Date(w.y, w.m - 1, w.d).getTime() : wallToMs(w, e.start.zone);
      if (skip.has(s)) continue;
      const f = e.start.date ? new Date(w.y, w.m - 1, w.d + Math.max(1, Math.round(lengthMs / 86_400_000))).getTime() : s + lengthMs;
      if (f <= fromMs && !(f === s && s >= fromMs)) continue;
      if (s >= toMs) continue;
      const link = /^https?:\/\//i.test(e.url) ? e.url : '';
      const meeting = MEETING_LINK.exec(`${e.location} ${e.description}`)?.[0] ?? '';
      out.push({
        id: `${e.uid}#${e.start.date ? dayIso(w) : s}`,
        calendar,
        title: e.summary || '(No title)',
        start: e.start.date ? dayIso(w) : localIso(s),
        end: e.start.date ? dayIso(addDaysWall(w, Math.max(1, Math.round(lengthMs / 86_400_000)))) : localIso(f),
        allDay: e.start.date,
        location: e.location,
        meetingLink: meeting,
        link,
        ...(e.transparent ? { free: true } : {}),
      });
      if (out.length >= MAX_EVENTS) return out;
    }
  }
  return out;
}

/** A calendar link tidied: https (webcal:// is the same address over https), or a local .ics file path. */
export function cleanIcsAddress(raw: unknown): { kind: 'url' | 'file'; address: string } | null {
  const v = typeof raw === 'string' ? raw.trim() : '';
  if (!v || v.length > 2000) return null;
  if (/^(?:webcals?|https?):\/\//i.test(v)) {
    // 3.1 review (9 Dec 2026): webcal:// is checked as strictly as https:// (no spaces, a real address), so a pasted
    // link that doesn't read is refused here rather than failing later with the private address in the message.
    const address = v.replace(/^webcals?:\/\//i, 'https://');
    if (!/^https?:\/\/[^\s"'<>]+$/i.test(address)) return null;
    try {
      const u = new URL(address);
      return u.hostname ? { kind: 'url', address } : null;
    } catch {
      return null;
    }
  }
  if (/\.ics$/i.test(v) && !/^[a-z]+:\/\//i.test(v) && !/[\u0000-\u001f]/.test(v)) return { kind: 'file', address: v };
  return null;
}
