// The day a task's own words give it. "Mooring: deadline **12 Jan**, then ask again" and "Sat 9 Jan: meet the boat" both say when,
// but not in the way a task keeps its day, so they stood among the ones with no day and nothing was ever due. Read only
// where the words say it is the task's day: a day in brackets, or one something happened on, is left alone. Never
// written by itself: the Tasks page offers the days it read, and one press gives them.

import { isoDay, readDay } from './days';

export interface DaySaid {
  /** The day, as 2026-12-29. */
  iso: string;
  /** The words it was read from, without their marks: "Deadline 12 Jan". */
  said: string;
}

const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*';
const WEEKDAY = '(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?';
const DAY = `(?:${WEEKDAY},?\\s+)?(?:\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH}|${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?)(?:,?\\s+(?:19|20)\\d\\d)?|(?:19|20)\\d\\d-\\d\\d-\\d\\d`;
/** Said outright, then said as the last moment for it, then only as something it has to come before. */
const SAYS: readonly RegExp[] = [
  new RegExp(`(?:^|[\\s(—–:,;-])((?:deadline|due|cut-?off|expires?|closes?|needed)(?:\\s+(?:is|on|by|before|from))?[\\s:]+[~≈]?\\s*(${DAY}))(?![\\w/-])`, 'gi'),
  new RegExp(`^((?:this week\\s*)?(${DAY}))(?=\\s*(?::|—|–|\\s-\\s))`, 'gi'),
  new RegExp(`(?:^|[\\s(—–:,;-])((?:by|no later than|on or before)\\s+[~≈]?\\s*(${DAY}))(?![\\w/-])`, 'gi'),
  new RegExp(`(?:^|[\\s(—–:,;-])((?:before|ahead of|until|till)\\s+(?:the\\s+)?[~≈]?\\s*(${DAY}))(?![\\w/-])`, 'gi'),
];
/** What has a day of its own without being the task's: "not needed from 1 Feb", "the quote due 3 Dec came". */
const NOT = /\b(?:not|no longer|was|were|had been|since)\s+$/i;

/** The year nobody wrote is the one that puts the day nearest to when it was read. */
function nearest(words: string, ref: Date): Date | null {
  if (/(?:19|20)\d\d/.test(words)) return readDay(words, ref);
  const plain = words.replace(new RegExp(`^${WEEKDAY},?\\s+`, 'i'), '');
  const year = ref.getFullYear();
  const days = [year - 1, year, year + 1].flatMap((y) => readDay(`${plain} ${y}`, ref) ?? []);
  // A weekday that goes with it settles which year, or that it was written wrongly.
  const named = plain === words ? '' : words.slice(0, 3).toLowerCase();
  const near = days.filter((d) => Math.abs(+d - +ref) < 200 * 864e5);
  const fit = named ? near.filter((d) => d.toLocaleDateString('en-AU', { weekday: 'short' }).slice(0, 3).toLowerCase() === named) : near;
  return fit.sort((a, b) => Math.abs(+a - +ref) - Math.abs(+b - +ref))[0] ?? null;
}

export function dayInWords(words: string, ref: Date = new Date()): DaySaid | null {
  // A line through words, a code mark and stars are not part of what is said.
  const plain = words.replace(/~~[^~]*~~/g, ' ').replace(/[*_`]+/g, '').replace(/\s+/g, ' ').trim();
  for (const says of SAYS) {
    for (const m of plain.matchAll(says)) {
      if (NOT.test(plain.slice(0, (m.index ?? 0) + m[0].length - m[1].length))) continue;
      const day = nearest(m[2].replace(/,/g, ' ').replace(/\s+/g, ' '), ref);
      if (day) return { iso: isoDay(day), said: m[1].trim() };
    }
  }
  return null;
}
