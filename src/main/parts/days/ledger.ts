// When each line that leans on a day was written, as far as it can be known: kept beside Ironleaf's own files, never in the
// notes. A line that is there now and wasn't at the last look was written in between; the first time a note is seen, its
// kept copies and the day it was made say the same thing. What can't be known stays unknown, and nothing is said of it.

import { daysFrom } from '../../../shared/day-count';
import { dayWordsIn, mayLean } from '../../../shared/day-words';
import { isoDay } from '../../../shared/days';
import { ownLines } from '../../../shared/own-lines';
import { saidDates } from '../../../shared/said-dates';
import { lineKey, type NoteDays } from '../../../shared/written-on';

/** Between which two days, or null: not known. */
type Between = [from: string, to: string] | null;

export interface Entry {
  /** When the note was changed, as it was last read. */
  m: number;
  /** Its lines that lean on a day, by their words. */
  l?: Record<string, Between>;
  /** Lines lately gone from it, with the day they went: one brought back (Undo, say) is as old as it was. */
  g?: Record<string, [Between, string]>;
  /** It has a date written in it. */
  d?: 1;
}

/** A kept copy of a note: when, and its words when they are asked for. */
export interface Copy {
  day: string;
  text(): Promise<string>;
}

const HAS_DATE = /\d.{0,12}\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s{1,3}\d|\d{4}-\d{2}-\d{2}|\d\/\d{1,2}\/\d{4}|\b(?:until|till|through|thru)\s/i;
const ANY_DAY = { from: '2020-01-01', to: '2020-01-01' };

/** The lines in a note that lean, by their words, and whether a date is written in it. */
export function readLines(text: string): { leans: string[]; dates: boolean } {
  const leans: string[] = [];
  let dates = false;
  for (const l of ownLines(text, (x) => mayLean(x) || (!dates && HAS_DATE.test(x)))) {
    if (!dates && HAS_DATE.test(l.text) && saidDates(l.text, ANY_DAY).length) dates = true;
    if (!l.said && mayLean(l.text) && dayWordsIn(l.text).length) leans.push(lineKey(l.text));
  }
  return { leans, dates };
}

export const dayOf = (ms: number, today: string): string => {
  const day = isoDay(new Date(ms));
  return day > today ? today : day;
};

/** A day written in after a word that leaned doesn't make it another line. */
const bare = (line: string) => line.replace(/\s?\([^()]{0,40}\)/g, '');
const wordsOf = (line: string) => new Set(bare(line).match(/[\p{L}\p{N}'’]+/gu) ?? []);
const leansOn = (line: string) => dayWordsIn(line).map((w) => w.words.toLowerCase());
/** The line it was before a word or two was put right, so mending a typo in March doesn't make it a line of March's. */
function before(line: string, gone: ReadonlyMap<string, Between>): string | null {
  const now = wordsOf(line);
  const lean = leansOn(line);
  for (const was of gone.keys()) {
    const then = wordsOf(was);
    let both = 0;
    for (const w of now) if (then.has(w)) both++;
    if (both / Math.max(now.size, then.size, 1) < 0.6) continue;
    const leant = leansOn(was);
    if (lean.every((w) => leant.includes(w))) return was;
  }
  return null;
}

const KEEP_GONE = 30;
/** A note looked at again: what was known stays known, and what is new came since `since`. */
export function lookAgain(was: Entry, m: number, text: string, since: string, today: string): Entry {
  const { leans, dates } = readLines(text);
  const old = was.l ?? {};
  const here = new Set(leans);
  const left = Object.entries(old).filter(([k]) => !here.has(k));
  const gone = new Map<string, Between>([...left, ...Object.entries(was.g ?? {}).map(([k, [d]]): [string, Between] => [k, d])]);
  const to = dayOf(m, today);
  const l: Record<string, Between> = {};
  for (const key of leans) {
    const from = gone.has(key) ? key : !(key in old) && gone.size ? before(key, gone) : null;
    l[key] = key in old ? old[key] : from ? gone.get(from)! : since <= to ? [since, to] : null;
  }
  const lately = [...left.map(([k, d]): [string, [Between, string]] => [k, [d, today]]), ...Object.entries(was.g ?? {}).filter(([k, [, day]]) => !here.has(k) && daysFrom(day, today) <= KEEP_GONE)].slice(0, KEEP_GONE);
  return { ...entry(m, l, dates), ...(lately.length && { g: Object.fromEntries(lately) }) };
}

/** A note never looked at before. `made` is the day it was made, when that is sure. */
export async function firstLook(m: number, text: string, made: string | null, copies: readonly Copy[], today: string): Promise<Entry> {
  const { leans, dates } = readLines(text);
  if (!leans.length) return entry(m, {}, dates);
  const kept = new Map<number, Set<string>>();
  const has = async (i: number, key: string) => {
    let set = kept.get(i);
    if (!set) kept.set(i, (set = new Set(readLines(await copies[i].text().catch(() => '')).leans)));
    return set.has(key);
  };
  const l: Record<string, Between> = {};
  for (const key of leans) {
    // The first copy with the line, looked for by halves: a line once written mostly stays.
    let lo = 0;
    let hi = copies.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (await has(mid, key)) hi = mid;
      else lo = mid + 1;
    }
    const to = lo < copies.length ? copies[lo].day : dayOf(m, today);
    const from = lo > 0 ? copies[lo - 1].day : made;
    l[key] = from && from <= to ? [from, to] : null;
  }
  return entry(m, l, dates);
}

const entry = (m: number, l: Record<string, Between>, dates: boolean): Entry => ({ m, ...(Object.keys(l).length && { l }), ...(dates && { d: 1 as const }) });

/** Whether two notes, one gone and one new, are the same one under another name. */
export function sameNote(was: Entry, m: number, leans: readonly string[]): boolean {
  if (was.m === m) return true;
  const old = Object.keys(was.l ?? {});
  return old.length > 1 && old.every((k) => leans.includes(k));
}

export function daysOf(e: Entry | undefined): NoteDays | null {
  if (!e?.l) return null;
  return { lines: Object.fromEntries(Object.entries(e.l).flatMap(([k, d]) => (d ? [[k, { from: d[0], to: d[1], how: 'seen' as const }]] : []))) };
}
