// Sums on days written YYYY-MM-DD, and a day or a run of days in words, for the lines that lean on the day they were
// written (day-words.ts) and those that have gone by (gone-by.ts). Weeks start on Monday. Pure.

import { MONTHS, WEEKDAYS, addDays, daysBetween, isoDay } from './days';

const FULL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const dateOfIso = (iso: string): Date => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
export const plusDays = (iso: string, n: number): string => isoDay(addDays(dateOfIso(iso), n));
export const daysFrom = (a: string, b: string): number => daysBetween(dateOfIso(a), dateOfIso(b));
/** 0 Monday to 6 Sunday. */
export const weekdayOf = (iso: string): number => (dateOfIso(iso).getDay() + 6) % 7;
export const mondayOf = (iso: string): string => plusDays(iso, -weekdayOf(iso));

/** Months on (or back), the day kept: a month on from 31 January is the last day of February. */
export function plusMonths(iso: string, n: number): string {
  const d = dateOfIso(iso);
  const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate();
  return isoDay(new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last)));
}

/** One day, or a run of them. */
export interface Span {
  from: string;
  to: string;
}
export const oneDay = (iso: string): Span => ({ from: iso, to: iso });
export function monthSpan(iso: string, on = 0): Span {
  const d = dateOfIso(iso);
  return { from: isoDay(new Date(d.getFullYear(), d.getMonth() + on, 1)), to: isoDay(new Date(d.getFullYear(), d.getMonth() + on + 1, 0)) };
}
export const yearSpan = (year: number): Span => ({ from: `${year}-01-01`, to: `${year}-12-31` });

const yearIf = (iso: string, near: string) => (iso.slice(0, 4) === near.slice(0, 4) ? '' : ` ${Number(iso.slice(0, 4))}`);
const dayMonth = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;
const short = (iso: string) => WEEKDAYS[dateOfIso(iso).getDay()].slice(0, 3);

/** "Fri 20 Nov", with its year when that isn't the year of `near`. */
export const sayDay = (iso: string, near: string): string => `${short(iso)} ${dayMonth(iso)}${yearIf(iso, near)}`;

/** A day or a run of days: "Fri 20 Nov", "Mon 9 to Sun 15 Nov", "December 2026", "2027". */
export function saySpan({ from, to }: Span, near: string): string {
  if (from === to) return sayDay(from, near);
  if (from.endsWith('-01-01') && to.endsWith('-12-31')) return from.slice(0, 4) === to.slice(0, 4) ? from.slice(0, 4) : `${from.slice(0, 4)} to ${to.slice(0, 4)}`;
  if (from.endsWith('-01') && plusDays(to, 1).endsWith('-01')) {
    const name = (iso: string) => FULL_MONTHS[Number(iso.slice(5, 7)) - 1];
    if (from.slice(0, 7) === to.slice(0, 7)) return `${name(from)} ${from.slice(0, 4)}`;
    return `${name(from)}${from.slice(0, 4) === to.slice(0, 4) ? '' : ` ${from.slice(0, 4)}`} to ${name(to)} ${to.slice(0, 4)}`;
  }
  const first = from.slice(0, 7) === to.slice(0, 7) ? `${short(from)} ${Number(from.slice(8, 10))}` : `${short(from)} ${dayMonth(from)}${from.slice(0, 4) === to.slice(0, 4) ? '' : yearIf(from, near)}`;
  return `${first} to ${sayDay(to, near)}`;
}

const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const many = (n: number, one: string) => `${COUNT[n] ?? n} ${one}${n === 1 ? '' : 's'}`;
/** How long ago a day was: "yesterday", "six days ago", "three weeks ago", "two years ago". */
export function sayAgo(iso: string, today: string): string {
  const n = daysFrom(iso, today);
  if (n <= 0) return n === 0 ? 'today' : `in ${many(-n, 'day')}`;
  if (n === 1) return 'yesterday';
  if (n < 21) return `${many(n, 'day')} ago`;
  if (n < 70) return `${many(Math.round(n / 7), 'week')} ago`;
  if (n < 700) return `${many(Math.max(2, Math.round(n / 30.4)), 'month')} ago`;
  return `${many(Math.round(n / 365.25), 'year')} ago`;
}
