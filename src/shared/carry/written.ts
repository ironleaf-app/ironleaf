// A day written out in a line, in whichever way it was written ("Fri 5 Feb", "5th of February 2027", "Feb 5", "5/2/27",
// "2027-02-05"), and the same way of writing said of another day. Only a whole numbered date counts: a weekday on its own,
// "the 5th" and one end of "5–9 Feb" are left alone, since moving those would be a guess. Pure; tests/carry.test.mjs.

import { isoDay, readDay } from '../days';
import { dateOf, DAY_NAMES, MONTH_NAMES } from '../hub';

export interface DaySaid {
  from: number;
  to: number;
  words: string;
  iso: string;
}

const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const WEEK = '(?:(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?\\.?,?\\s+(?:the\\s+)?)?';
const DAY = new RegExp(
  `(?<![\\w/.-])(?:\\d{4}-\\d{2}-\\d{2}(?![\\w-])|${WEEK}\\d{1,2}(?:st|nd|rd|th)?(?:\\s+of)?\\s+${MONTH}(?:,?\\s+\\d{4}(?!\\d))?(?![\\w])|${WEEK}${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4}(?!\\d))?(?![\\w:/])|\\d{1,2}/\\d{1,2}(?:/(?:\\d{4}|\\d{2}))?(?![\\w/]))`,
  'giu',
);
/** One end of a run of days: "5–9 Feb", "5 to 9 Feb", "5 and 9 Feb"; and what is after it. */
const RUN_BEFORE = /\d(?:st|nd|rd|th)?\s*(?:[–—-]|\bto\b|\band\b|&|\/)\s*$/iu;
/** Marks whose day is not when it is: planned, started, done, dropped, made. */
const OTHER_MARK = /(?:⏳|🛫|✅|❌|➕)️?\s*$/u;
/** Code, links' addresses and comments are not words a person dates things in. */
const NOT_WORDS = /`[^`]*`|\]\([^)]*\)|https?:\/\/\S+|<!--.*?-->/gu;

/** Every whole date in a line. `ref`: the day it was written, or near it, for one that says no year. */
export function daysSaid(line: string, ref: string): DaySaid[] {
  if (!/\d/.test(line)) return [];
  const off: [number, number][] = [...line.matchAll(NOT_WORDS)].map((m) => [m.index, m.index + m[0].length]);
  const near = dateOf(ref);
  const out: DaySaid[] = [];
  for (const m of line.matchAll(DAY)) {
    const from = m.index;
    const to = from + m[0].length;
    if (off.some(([a, b]) => from < b && to > a)) continue;
    const before = line.slice(0, from);
    if (OTHER_MARK.test(before) || (RUN_BEFORE.test(before) && !/\d{4}-\d{2}-\d{2}/.test(m[0]))) continue;
    const day = readDay(m[0].replace(/\.(?=\s|$|,)/g, ''), near);
    // The dot after "5 Feb." may be the sentence's: it is left where it is.
    const words = m[0].replace(/\.$/, '');
    if (day) out.push({ from, to: from + words.length, words, iso: isoDay(day) });
  }
  return out;
}

const cased = (word: string, like: string): string => {
  // eslint-disable-next-line no-restricted-syntax
  if (like.length > 1 && like === like.toLocaleUpperCase('en-AU')) return word.toLocaleUpperCase('en-AU');
  return like[0] === like[0].toLocaleLowerCase('en-AU') ? word.toLocaleLowerCase('en-AU') : word;
};
const ordinal = (n: number): string => (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
const two = (n: number) => String(n).padStart(2, '0');

/** `iso` said the way `like` says its own day. `ref`: as above, so a year is added when the words alone would mean another. */
export function sayLike(like: string, iso: string, ref: string): string {
  const d = dateOf(iso);
  if (/^\d{4}-\d{2}-\d{2}$/.test(like)) return iso;
  const slash = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/.exec(like);
  let said: string;
  if (slash) {
    const wide = slash[1].length === 2 && slash[2].length === 2;
    const n = (x: number) => (wide && (slash[1].startsWith('0') || slash[2].startsWith('0')) ? two(x) : String(x));
    said = `${n(d.getDate())}/${n(d.getMonth() + 1)}${slash[3] ? `/${slash[3].length === 2 ? two(d.getFullYear() % 100) : d.getFullYear()}` : ''}`;
  } else {
    said = like.replace(/\d{4}|\d{1,2}(st|nd|rd|th)?|[a-z]+/giu, (part, th: string | undefined) => {
      if (/^\d{4}$/.test(part)) return String(d.getFullYear());
      if (/^\d/.test(part)) return `${d.getDate()}${th ? cased(ordinal(d.getDate()), th) : ''}`;
      const low = part.toLowerCase();
      if (low === 'the' || low === 'of') return part;
      const weekday = DAY_NAMES.find((n) => n.toLowerCase().startsWith(low) || low.startsWith(n.slice(0, 3).toLowerCase()) && n.toLowerCase().startsWith(low.slice(0, 3)));
      const long = weekday ? DAY_NAMES[d.getDay()] : MONTH_NAMES[d.getMonth()];
      const own = weekday ?? MONTH_NAMES.find((n) => n.toLowerCase().startsWith(low.slice(0, 3)))!;
      return cased(low === own.toLowerCase() && own.length > 3 ? long : long.slice(0, 3), part);
    });
  }
  const means = readDay(said.replace(/\.(?=\s|$|,)/g, ''), dateOf(ref));
  return means && isoDay(means) === iso ? said : `${said}${slash ? '/' : ' '}${d.getFullYear()}`;
}
