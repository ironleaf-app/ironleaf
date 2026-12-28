// The next one like it: notes written again and again ("Crew meeting 8 Dec", "Crew meeting 15 Dec"), told by their names
// and their days, and the day the next is due. Nobody sets this up: three in step are enough to see it. Pure;
// tests/again.test.mjs.

import { daysSaid } from '../carry';
import { addDays, isoDay } from '../days';
import { dateOf } from '../hub';

export interface AgainNote {
  path: string;
  title: string;
  /** The day it is of: its property's, else its name's. */
  day: string;
}
export type Beat = 'day' | 'week' | 'fortnight' | 'month' | 'quarter' | 'year' | 'other';
export interface Run {
  /** The same for every note of it, whatever day it is of. */
  key: string;
  /** What they are, without the day: "Crew meeting". */
  name: string;
  /** Oldest first. */
  notes: AgainNote[];
  beat: Beat;
  /** Days between them. */
  gap: number;
  next: string;
}

const WEEK_NO = /(?<![\w])(\d{4})[-\s]?W(\d{1,2})(?![\w])|\bweek\s+(\d{1,2})(?:\s+(\d{4}))?\b/iu;
const LAST_NO = /(?:#|\bno\.?\s*|\bnumber\s+)?(\d{1,4})\s*$/iu;
const SPARE = /^[\s\-–—,.:_|()[\]]+|[\s\-–—,.:_|()[\]]+$/gu;

/** Monday of a numbered week. */
export function mondayOfWeek(year: number, week: number): string {
  const fourth = new Date(year, 0, 4);
  return isoDay(addDays(fourth, (week - 1) * 7 - ((fourth.getDay() + 6) % 7)));
}
/** The numbered week a day is in. */
export function weekOf(iso: string): { year: number; week: number } {
  const d = dateOf(iso);
  const thursday = addDays(d, 3 - ((d.getDay() + 6) % 7));
  const first = dateOf(mondayOfWeek(thursday.getFullYear(), 1));
  return { year: thursday.getFullYear(), week: Math.round((thursday.getTime() - first.getTime()) / 604_800_000 + 0.5) };
}

/** The day a name says, and the name without it. `ref`: near when it was written, for one that says no year. */
export function dayInTitle(title: string, ref: string): { day: string; from: number; to: number } | null {
  const [said] = daysSaid(title, ref);
  if (said) return { day: said.iso, from: said.from, to: said.to };
  const w = WEEK_NO.exec(title);
  if (w) return { day: mondayOfWeek(Number(w[1] ?? w[4] ?? ref.slice(0, 4)), Number(w[2] ?? w[3])), from: w.index, to: w.index + w[0].length };
  return null;
}

const folderOf = (path: string): string => path.split('/').slice(0, -1).join('/');
/** A folder without the year and month it is kept under: "Meetings/2026/12" is "Meetings". */
export const plainFolder = (folder: string): string => folder.split('/').filter((s) => !/^(?:\d{4}|\d{2}|\d{4}-\d{2}|(?:\d{2}\s*-?\s*)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\p{L}*(?:\s+\d{4})?)$/iu.test(s)).join('/');

/** What a note is one of: its folder and its name without the day or the number. null: nothing left to know it by. */
export function keyOf(n: { path: string; title: string; day: string }): { key: string; name: string } | null {
  const said = dayInTitle(n.title, n.day);
  let name = said ? n.title.slice(0, said.from) + ' ' + n.title.slice(said.to) : n.title.replace(LAST_NO, '');
  // "Crew meeting Tuesday 8 Dec 9am": the weekday and the hour go with the day.
  name = name.replace(/\b(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?\b(?!\s+\p{L})|\b\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm)\b|\b\d{1,2}[:.]\d{2}\b/giu, ' ').replace(/\s+/g, ' ').replace(SPARE, '');
  const folder = plainFolder(folderOf(n.path));
  const shown = name || (folder.split('/').pop() ?? '');
  if (!shown) return null;
  return { key: `${folder.toLowerCase()}|${name.toLowerCase()}`, name: shown };
}

const between = (a: string, b: string): number => Math.round((dateOf(b).getTime() - dateOf(a).getTime()) / 86_400_000);
const BEATS: readonly { beat: Beat; days: number; give: number; lead: number }[] = [
  { beat: 'day', days: 1, give: 0, lead: 0 }, { beat: 'week', days: 7, give: 2, lead: 1 }, { beat: 'fortnight', days: 14, give: 3, lead: 2 }, { beat: 'month', days: 30.4, give: 5, lead: 3 }, { beat: 'quarter', days: 91.3, give: 12, lead: 7 }, { beat: 'year', days: 365.2, give: 21, lead: 21 },
];

/** How they come: every so many days, one missed now and then. null: in no step. */
export function beatOf(days: readonly string[]): { beat: Beat; gap: number } | null {
  const gaps = days.slice(-7).slice(1).map((d, i) => between(days.slice(-7)[i], d));
  if (gaps.length < 2) return null;
  const fits = (n: number, give: number) => gaps.filter((g) => g > 0 && [1, 2].some((k) => Math.abs(g - n * k) <= give)).length;
  // At least half of them one step apart, so one missed isn't read as a longer step.
  for (const b of BEATS) if (fits(b.days, b.give) >= Math.ceil(gaps.length * 0.7) && gaps.filter((g) => Math.abs(g - b.days) <= b.give).length * 2 >= gaps.length) return { beat: b.beat, gap: b.days };
  const mid = gaps.toSorted((a, b) => a - b)[Math.floor(gaps.length / 2)];
  return mid > 2 && mid < 200 && gaps.every((g) => Math.abs(g - mid) <= Math.max(1, mid * 0.2)) ? { beat: 'other', gap: mid } : null;
}

/** The one after `last`, on the weekday or the day of the month they keep to. */
export function stepOn(run: { beat: Beat; gap: number; notes: readonly { day: string }[] }, last: string): string {
  const d = dateOf(last);
  if (run.beat === 'month' || run.beat === 'quarter' || run.beat === 'year') {
    const months = run.beat === 'month' ? 1 : run.beat === 'quarter' ? 3 : 12;
    const days = run.notes.slice(-4).map((n) => dateOf(n.day));
    const first = new Date(d.getFullYear(), d.getMonth() + months, 1);
    const end = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    // Always the first Tuesday, or the last Friday.
    if (days.length > 2 && days.every((x) => x.getDay() === d.getDay())) {
      const nth = Math.ceil(d.getDate() / 7);
      const day = 1 + ((d.getDay() - first.getDay() + 7) % 7) + (nth - 1) * 7;
      return isoDay(new Date(first.getFullYear(), first.getMonth(), day > end ? day - 7 : day));
    }
    // The last of the month stays the last of the month.
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    return isoDay(new Date(first.getFullYear(), first.getMonth(), d.getDate() === last ? end : Math.min(d.getDate(), end)));
  }
  const next = addDays(d, Math.round(run.gap));
  if (run.beat !== 'week' && run.beat !== 'fortnight') return isoDay(next);
  // The weekday most of them are on: one held a day late doesn't move the rest.
  const on = [0, 0, 0, 0, 0, 0, 0];
  for (const n of run.notes.slice(-6)) on[dateOf(n.day).getDay()]++;
  const day = on.indexOf(Math.max(...on));
  if (on[day] < 2) return isoDay(next);
  const off = ((day - next.getDay() + 10) % 7) - 3;
  return isoDay(addDays(next, off));
}

/** Everything written in step, the soonest next one first. Runs nobody has gone on with are left out. */
export function runsOf(notes: readonly AgainNote[], today: string): Run[] {
  const by = new Map<string, { name: string; notes: AgainNote[] }>();
  for (const n of notes) {
    const k = keyOf(n);
    if (!k) continue;
    const of = by.get(k.key) ?? { name: k.name, notes: [] };
    // The name as the last of them says it.
    if (!of.notes.length || n.day >= of.notes.at(-1)!.day) of.name = k.name;
    of.notes.push(n);
    by.set(k.key, of);
  }
  const out: Run[] = [];
  for (const [key, { name, notes: all }] of by) {
    if (all.length < 3) continue;
    const mine = all.toSorted((a, b) => a.day.localeCompare(b.day));
    const days = [...new Set(mine.map((n) => n.day))];
    const beat = beatOf(days);
    if (!beat) continue;
    const last = days.at(-1)!;
    if (between(last, today) > beat.gap * 2.5) continue;
    const run = { key, name, notes: mine, ...beat };
    let next = stepOn(run, last);
    // One that was missed is not caught up on: the next that can still be written in time.
    for (let i = 0; i < 4 && between(next, today) > Math.min(3, beat.gap / 2); i++) next = stepOn(run, next);
    out.push({ ...run, next });
  }
  return out.sort((a, b) => a.next.localeCompare(b.next) || a.name.localeCompare(b.name));
}

/** Whether it is near enough to be offered: a day before a weekly one, a week before a quarter's. */
export function isNear(run: Pick<Run, 'beat' | 'gap' | 'next'>, today: string): boolean {
  const lead = BEATS.find((b) => b.beat === run.beat)?.lead ?? Math.min(7, Math.max(1, Math.round(run.gap / 10)));
  const to = between(today, run.next);
  return run.beat !== 'day' && to <= lead && to >= -Math.min(3, Math.floor(run.gap / 2));
}

const NUMBERS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
/** "every week, on a Tuesday" */
export function beatWords(run: Pick<Run, 'beat' | 'gap'> & { notes: readonly { day: string }[] }): string {
  const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const on = new Set(run.notes.slice(-4).map((n) => dateOf(n.day).getDay()));
  const day = on.size === 1 ? `, on a ${names[[...on][0]]}` : '';
  switch (run.beat) {
    case 'day': return 'every day';
    case 'week': return `every week${day}`;
    case 'fortnight': return `every two weeks${day}`;
    case 'month': return 'every month';
    case 'quarter': return 'every three months';
    case 'year': return 'every year';
    default: { const w = run.gap / 7; return w >= 3 && Math.abs(w - Math.round(w)) < 0.2 ? `about every ${NUMBERS[Math.round(w)] ?? Math.round(w)} weeks` : `about every ${Math.round(run.gap)} days`; }
  }
}
