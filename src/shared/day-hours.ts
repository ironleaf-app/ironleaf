// A day as hours, for the figures that draw one (desk/kit/figures.tsx `Hours`, the week on Meetings): what is on at once,
// what is free between, where each name stands under its place, and the time someone writes at the end of a task. Times
// are minutes past midnight. Pure.

import { readClockTime } from './clock';
import { addDays, daysApart, isoOf } from './hub';

export interface Span {
  from: number;
  to: number;
}
/** How long something is taken to last when nobody has said. */
export const MEETING_LENGTH = 60;
export const TASK_LENGTH = 30;

/** Each with the row it stands in and how many rows there are while others are on: alone it has the whole of it. */
export function sideBySide<T extends Span>(of: readonly T[]): (T & { row: number; deep: number })[] {
  const out: (T & { row: number; deep: number })[] = [];
  let ends: number[] = [];
  let group: (T & { row: number; deep: number })[] = [];
  const close = () => {
    for (const s of group) s.deep = ends.length;
    [ends, group] = [[], []];
  };
  for (const s of of.toSorted((a, b) => a.from - b.from || b.to - a.to)) {
    if (ends.length && ends.every((end) => end <= s.from)) close();
    const free = ends.findIndex((end) => end <= s.from);
    const row = free < 0 ? ends.length : free;
    ends[row] = s.to;
    const placed = { ...s, row, deep: 1 };
    group.push(placed);
    out.push(placed);
  }
  close();
  return out;
}

/** Where each stands across its day, in parts of it. Ones that start well apart (`name` minutes) lie over each other like
 *  cards, and `clear` is how long the first shows whole before the next lies over it; ones that start close together stand
 *  side by side. */
export function across(of: readonly (Span & { row: number; deep: number })[], name = 30): { left: number; wide: number; clear: number }[] {
  type One = (typeof of)[number];
  const meet = (a: One, b: One) => a !== b && a.from < b.to && b.from < a.to;
  const together = (a: One, seen = new Set([a])): Set<One> => {
    for (const b of of) if (!seen.has(b) && meet(a, b)) together(b, seen.add(b));
    return seen;
  };
  return of.map((a) => {
    const group = [...together(a)];
    if (group.some((x) => group.some((y) => meet(x, y) && Math.abs(x.from - y.from) < name))) return { left: a.row / a.deep, wide: 1 / a.deep, clear: a.to - a.from };
    const left = a.row / (a.deep + 1);
    const over = group.filter((b) => meet(a, b) && b.row > a.row && b.from > a.from).map((b) => b.from);
    return { left, wide: 1 - left, clear: Math.min(a.to, ...over) - a.from };
  });
}

/** The stretches with nothing on, from one time to another, none shorter than `least`. */
export function freeTimes(taken: readonly Span[], from: number, to: number, least = 30): Span[] {
  const out: Span[] = [];
  let at = from;
  for (const s of [...taken.toSorted((a, b) => a.from - b.from), { from: to, to }]) {
    const end = Math.min(s.from, to);
    if (end - at >= least) out.push({ from: at, to: end });
    at = Math.max(at, s.to);
  }
  return out;
}

/** How long a day's meetings take: two at once are counted once. */
export function minutesTaken(of: readonly Span[]): number {
  let [n, at] = [0, 0];
  for (const s of of.toSorted((a, b) => a.from - b.from)) {
    n += Math.max(0, s.to - Math.max(at, s.from));
    at = Math.max(at, s.to);
  }
  return n;
}

/** Where names stand under their places on a line, in rows, none over another. They are put down from the last to the
 *  first, and none higher than a later one whose place it lies under, so no line that drops from a place to its name
 *  runs through the name of an earlier one. */
export function namesUnder(of: readonly { at: number; wide: number }[], width: number, gap = 14): { left: number; row: number }[] {
  const rows: { left: number; right: number }[][] = [];
  const out: { left: number; row: number }[] = [];
  for (const i of of.map((_, n) => n).sort((a, b) => of[b].at - of[a].at || b - a)) {
    const left = Math.max(0, Math.min(of[i].at, width - of[i].wide));
    const right = left + of[i].wide;
    let row = of.reduce((least, x, j) => (out[j] && x.at > left && x.at < right ? Math.max(least, out[j].row) : least), 0);
    while (rows[row]?.some((x) => left < x.right + gap && x.left < right + gap)) row++;
    (rows[row] ??= []).push({ left, right });
    out[i] = { left, row };
  }
  return out;
}

/** "45 min", "1 h", "2 h 15". */
export const howLong = (min: number): string => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60}` : ''}`);

/** "09:30", as a task's line keeps it. */
export const timeText = (min: number): string => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

const DAY = 24 * 60;
/** A calendar's start and end as the part of one day they take. Null: none of it. */
export function onDay(start: string, end: string, iso: string): Span | null {
  const at = (when: string): number => {
    const d = new Date(when);
    return Math.max(0, Math.min(DAY, daysApart(iso, isoOf(d)) * DAY + d.getHours() * 60 + d.getMinutes()));
  };
  const [from, to] = [at(start), at(end)];
  return to <= from && (from === 0 || from === DAY) ? null : { from, to: Math.max(from, to) };
}

/** The time at the end of what someone wrote, apart from the words: "Ring Tom at 3 pm" is "Ring Tom", at 900. */
export function timeWritten(words: string): { words: string; at: number | null } {
  const m = /^(.*?\S)\s+(?:at\s+|@\s*)?(\d{1,2}(?:[:.]\d{2})?\s*[ap]\.?m\.?|\d{1,2}:\d{2})$/i.exec(words.trim());
  const t = m && readClockTime(m[2]);
  return t ? { words: m[1], at: t.hours * 60 + t.minutes } : { words: words.trim(), at: null };
}

/** The last so many days with a sum for each, oldest first, the last one being today. Days before `since` are left out. */
export function byDay(days: Iterable<{ iso: string; n?: number }>, today: string, n: number, since?: string | null): { iso: string; n: number }[] {
  const sums = new Map<string, number>();
  for (const d of days) sums.set(d.iso, (sums.get(d.iso) ?? 0) + (d.n ?? 1));
  return Array.from({ length: n }, (_, i) => addDays(today, i - n + 1))
    .filter((iso) => !since || iso >= since || sums.has(iso))
    .map((iso) => ({ iso, n: sums.get(iso) ?? 0 }));
}
