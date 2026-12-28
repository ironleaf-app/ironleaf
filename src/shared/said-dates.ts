// Dates written out in a line ("4 December", "Fri 4 Dec 2026", "8–12 Dec", "2026-12-04"), where each stands, and the day it
// is. One with no year is the first such day from about when the line was last known to be written. Pure.

import { isoDay } from './days';
import { plusDays, type Span } from './day-count';

export interface SaidDate {
  from: number;
  to: number;
  words: string;
  /** Its last day, when it is a run of them. */
  day: string;
  /** The year is written too. */
  year: boolean;
  /** Only a month is said: "until March". */
  month?: boolean;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const WEEKDAY = '(?:(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?,?\\s{1,3}(?:the\\s{1,3})?)?';
const DATES = new RegExp(
  `(?<![\\p{L}\\p{N}/.$-])(?:(?<iso>\\d{4}-\\d{2}-\\d{2})|${WEEKDAY}(?:\\d{1,2}(?:st|nd|rd|th)?\\s?(?:-|–|to|and|&)\\s?)?(?<d1>\\d{1,2})(?:st|nd|rd|th)?\\s{1,3}(?:of\\s{1,3})?${MONTH.replace('(', '(?<m1>')}(?:,?\\s{1,3}(?<y1>\\d{4}))?|${WEEKDAY}${MONTH.replace('(', '(?<m2>')}\\s{1,3}(?<d2>\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s{1,3}(?<y2>\\d{4}))?|${WEEKDAY}(?<d3>\\d{1,2})/(?<m3>\\d{1,2})/(?<y3>\\d{4}))(?![\\p{L}\\p{N}/-])`,
  'giu',
);
const TO_MONTH = /(?<=(?:^|[^\p{L}])(?:until|till|through|thru)\s{1,3})(?:the\s{1,3}end\s{1,3}of\s{1,3})?(January|February|March|April|May|June|July|August|September|October|November|December)(?:\s{1,3}(\d{4}))?(?![\p{L}\p{N}]|\s{1,3}\d)/gu;

function day(year: number, month: number, date: number): string | null {
  const d = new Date(year, month, date);
  return d.getMonth() === month && d.getDate() === date ? isoDay(d) : null;
}
/** The first one from two months before it was last known to be written: people write of what is coming, or just was. */
function firstFrom(month: number, date: number, near: string): string | null {
  const start = plusDays(near, -60);
  const year = Number(start.slice(0, 4));
  for (const y of [year, year + 1, year + 2, year + 3, year + 4]) {
    const d = day(y, month, date);
    if (d && d >= start) return d;
  }
  return null;
}

/** The dates in a line whose words have been through `plainOnly`. `near` is when it was written, or last could have been. */
export function saidDates(words: string, near: Span): SaidDate[] {
  const out: SaidDate[] = [];
  if (!/\d/.test(words) && !/\b(?:until|till|through|thru)\b/i.test(words)) return out;
  for (const m of words.matchAll(DATES)) {
    const g = m.groups!;
    const month = g.m1 ?? g.m2;
    const y = g.y1 ?? g.y2 ?? g.y3;
    const at = month ? MONTHS.indexOf(month.slice(0, 3).toLowerCase()) : Number(g.m3) - 1;
    const date = Number(g.d1 ?? g.d2 ?? g.d3);
    const found = g.iso ? day(Number(g.iso.slice(0, 4)), Number(g.iso.slice(5, 7)) - 1, Number(g.iso.slice(8))) : y ? day(Number(y), at, date) : firstFrom(at, date, near.to);
    if (found) out.push({ from: m.index, to: m.index + m[0].length, words: m[0], day: found, year: !!(g.iso || y) });
  }
  for (const m of words.matchAll(TO_MONTH)) {
    const at = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
    const first = m[2] ? day(Number(m[2]), at, 1) : firstFrom(at, 1, near.to);
    if (!first) continue;
    const last = isoDay(new Date(Number(first.slice(0, 4)), at + 1, 0));
    out.push({ from: m.index, to: m.index + m[0].length, words: m[0], day: last, year: !!m[2], month: true });
  }
  return out;
}
