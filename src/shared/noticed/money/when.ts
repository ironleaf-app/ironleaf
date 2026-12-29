// The time a row or a line is about, when its label is one: a month, a week, a day of the week, a quarter, a year, a date.
// And how a sentence says it: "in March, where every other month…". Pure.

import { isIsoDay, plainDay } from '../../hub';
import { isoDay, readDay } from '../../days';

export type Beat = 'month' | 'week' | 'weekday' | 'quarter' | 'year' | 'day';
export interface When {
  beat: Beat;
  /** As a sentence says it: "in March", "on Tuesday", "on Fri 5 Dec". */
  words: string;
  /** The first day of it, when it says a year. */
  iso?: string;
}
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const one = (of: readonly string[], w: string): number => of.findIndex((x) => x.toLowerCase().startsWith(w.toLowerCase().slice(0, 3)));

const MONTH_ONLY = new RegExp(`^(${MONTH})(?:,?\\s+(?:'|’)?(\\d{2}|\\d{4}))?$`, 'i');
const DAY_SAID = new RegExp(`^(?:\\d{4}-\\d{2}-\\d{2}|\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?|(?:[a-z]{3,9}\\.?,?\\s+)?\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH}(?:,?\\s+\\d{4})?)$`, 'i');

/** `today` is what a date with no year is read against, and how far off it is said. */
export function whenOf(label: string, today: string): When | null {
  const s = label.trim().replace(/[*_`]+/g, '').replace(/[.:]$/, '').trim();
  if (!s || s.length > 30) return null;
  let m = MONTH_ONLY.exec(s);
  if (m) {
    const at = one(MONTHS, m[1]);
    const year = m[2] ? (m[2].length === 2 ? `20${m[2]}` : m[2]) : '';
    return { beat: 'month', words: `in ${MONTHS[at]}${year && year !== today.slice(0, 4) ? ` ${year}` : ''}`, ...(year && { iso: `${year}-${String(at + 1).padStart(2, '0')}-01` }) };
  }
  if ((m = /^(\d{4})-(\d{2})$/.exec(s)) && Number(m[2]) >= 1 && Number(m[2]) <= 12) return { beat: 'month', words: `in ${MONTHS[Number(m[2]) - 1]}${m[1] !== today.slice(0, 4) ? ` ${m[1]}` : ''}`, iso: `${m[1]}-${m[2]}-01` };
  if ((m = /^(?:week|wk|w)\s?(\d{1,2})$/i.exec(s) ?? /^\d{4}-W(\d{1,2})$/i.exec(s))) return { beat: 'week', words: `in week ${Number(m[1])}` };
  if (/^(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?$/i.test(s)) return { beat: 'weekday', words: `on ${DAYS[one(DAYS, s)]}` };
  if ((m = /^Q([1-4])(?:\s+(\d{4}))?$/i.exec(s))) return { beat: 'quarter', words: `in ${['the first', 'the second', 'the third', 'the last'][Number(m[1]) - 1]} quarter${m[2] && m[2] !== today.slice(0, 4) ? ` of ${m[2]}` : ''}` };
  if (/^(?:19|20)\d{2}$/.test(s)) return { beat: 'year', words: `in ${s}`, iso: `${s}-01-01` };
  if (DAY_SAID.test(s)) {
    const d = readDay(s, new Date(`${today}T12:00:00`));
    const iso = d && isoDay(d);
    if (iso && isIsoDay(iso)) return { beat: 'day', words: `on ${plainDay(iso, today)}`.replace(/^on (Today|Yesterday|Tomorrow)$/, (_, w: string) => w.toLowerCase()), iso };
  }
  return null;
}
/** "every other month", "every other time". */
export const others = (beat: Beat): string => `every other ${beat === 'day' ? 'time' : beat === 'weekday' ? 'day' : beat}`;
