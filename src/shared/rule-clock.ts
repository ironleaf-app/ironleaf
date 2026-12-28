// When a rule on the clock is due (9.0): every Friday at 4 pm, or two days before the day in a note's "due". Pure: the
// main side looks once a minute (src/main/rules.ts) and asks here. A time missed while the PC was off is made up once,
// when it is back; a rule never works for a time before it was made, switched on or last changed.

import { addDays, dateOf, daysApart, isIsoDay, isoOf } from './hub';

export const RULE_EVERY = ['day', 'weekday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'month'] as const;
export type RuleEvery = (typeof RULE_EVERY)[number];
export interface Schedule {
  every: RuleEvery;
  /** 24-hour, "16:00". */
  at: string;
  /** The day of the month; one the month doesn't have is its last. */
  on?: number;
}
export interface Arrival {
  propKey: string;
  /** Days before the day. */
  before?: number;
  at: string;
  /** Birthdays, renewals: the day comes round each year. */
  yearly?: boolean;
}
/** What is kept for each rule on the clock, beside the rules. */
export interface RuleClock {
  /** The trigger as it was: changed, it starts afresh. */
  as: string;
  /** When it began: made, switched on or last changed. */
  from: number;
  /** The rule has been looked after up to here. */
  at: number;
  /** Notes it has worked for, "2026-12-31|Bills/Rent.md": one given today's date later in the day still counts, once. */
  seen?: string[];
}

/** How long a date rule looks back after the PC was off. */
export const LOOK_BACK = 14;
/** One look never works on more notes than this for a rule: the rest wait for the next look. */
export const MOST_AT_ONCE = 25;

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const pad = (n: number) => String(n).padStart(2, '0');

export const cleanTime = (v: unknown, usual = '09:00'): string => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(v ?? '').trim());
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? `${pad(Number(m[1]))}:${m[2]}` : usual;
};
/** "4 pm", "9:30 am". */
export const timeWords = (at: string): string => {
  const [h, m] = at.split(':').map(Number);
  return `${h % 12 || 12}${m ? `:${pad(m)}` : ''} ${h < 12 ? 'am' : 'pm'}`;
};
const ordinal = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
export const everyWords = (s: Schedule): string =>
  s.every === 'month' ? `month on the ${s.on === 31 ? 'last day' : ordinal(s.on ?? 1)}` : s.every === 'day' || s.every === 'weekday' ? s.every : s.every.replace(/^./, (c) => c.toUpperCase());

const moment = (iso: string, at: string): number => {
  const d = dateOf(iso);
  const [h, m] = at.split(':').map(Number);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).getTime();
};

const isOn = (s: Schedule, iso: string): boolean => {
  const d = dateOf(iso);
  if (s.every === 'day') return true;
  if (s.every === 'weekday') return d.getDay() > 0 && d.getDay() < 6;
  if (s.every === 'month') return d.getDate() === Math.min(s.on ?? 1, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate());
  return DAYS[d.getDay()] === s.every;
};

/** The last time the schedule came round, up to now. */
export function lastTime(s: Schedule, now: number): number {
  for (let iso = isoOf(now), n = 0; n < 32; n++, iso = addDays(iso, -1)) {
    const at = moment(iso, s.at);
    if (at <= now && isOn(s, iso)) return at;
  }
  return 0;
}
/** The next time it comes round. */
export function nextTime(s: Schedule, now: number): number {
  for (let iso = isoOf(now), n = 0; n < 33; n++, iso = addDays(iso, 1)) {
    const at = moment(iso, s.at);
    if (at > now && isOn(s, iso)) return at;
  }
  return 0;
}

/** The day a value holds, when it is one: 2026-12-31, on its own or with a time. */
export const dayIn = (value: unknown): string | null => {
  const s = String(Array.isArray(value) ? value[0] : value ?? '').trim().slice(0, 10);
  return isIsoDay(s) ? s : null;
};

/** The day in this note the rule works for now, and the day it does so; null when it has nothing to do. */
export function arrivedOn(r: Arrival, value: unknown, c: Pick<RuleClock, 'from' | 'at'>, now: number): { day: string; on: string } | null {
  const day = dayIn(value);
  if (!day) return null;
  const today = isoOf(now);
  // A 29 February comes round on the 28th in the other years.
  const inYear = (year: number) => (isIsoDay(`${year}${day.slice(4)}`) ? `${year}${day.slice(4)}` : `${year}-02-28`);
  const years = r.yearly ? [-1, 0, 1].map((n) => inYear(Number(today.slice(0, 4)) + n)) : [day];
  for (const one of years) {
    if (one < day) continue;
    const on = addDays(one, -(r.before ?? 0));
    const due = moment(on, r.at);
    if (due > now || due <= c.from || daysApart(on, today) > LOOK_BACK) continue;
    if (due > c.at || on === today) return { day: one, on };
  }
  return null;
}
