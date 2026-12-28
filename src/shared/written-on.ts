// What a line's day words meant, from what is known of when the line was written: the day it says itself, its daily note's
// or its meeting's day, or the first day a kept copy has it. Where only "between these two days" is known, a meaning is
// given if it is the same from both; otherwise nothing is said. Pure; tests/day-words.test.mjs.

import { saySpan, sayDay, type Span } from './day-count';
import { dayWordsIn, mayLean, type DayWord, type Meant } from './day-words';
import { ownLines, type OwnLine } from './own-lines';

/** How the day is known: the line or its heading says so, the note is that day's, the meeting was held then, or it was seen
 *  to be written then. */
export type How = 'said' | 'daily' | 'meeting' | 'seen';

export interface Written extends Span {
  how: How;
}

/** What is known of a note: one day for all of it, or a day for each line that leans on one (by its words, `lineKey`). */
export interface NoteDays {
  all?: Written;
  lines?: Record<string, Written>;
}

/** A line by its words alone, so ticking it, moving it in or marking it bold leaves it the same line. */
export const lineKey = (line: string): string =>
  line
    .slice(0, 400)
    .replace(/^\s*(?:>\s*)*(?:[-*+]|\d{1,9}[.)])?\s*(?:\[.\]\s+)?/, '')
    .replace(/[*_=~`|]+/g, ' ')
    .replace(/\s\^[\w-]+\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

export function writtenOf(line: OwnLine, known: NoteDays | null): Written | null {
  if (line.said) return { from: line.said, to: line.said, how: 'said' };
  return known?.all ?? known?.lines?.[lineKey(line.text)] ?? null;
}

const same = (a: Span, b: Span) => a.from === b.from && a.to === b.to;
/** What a word meant, when every day the line may have been written on gives the same answer. */
export function meantIn(word: DayWord, written: Span): Meant | null {
  const first = word.meant(written.from);
  if (written.from === written.to || !first) return first;
  const last = word.meant(written.to);
  return last && same(first, last) ? { ...first, ...(first.or ?? last.or ? { or: first.or ?? last.or } : {}) } : null;
}

export interface LeaningWord extends DayWord {
  line: number;
  written: Written;
  means: Meant;
}

/** Every word in a note that leans on a day before today, with what it meant. Nothing for a line written today, or one
 *  whose day isn't known. */
export function leaningWords(text: string, known: NoteDays | null, today: string): LeaningWord[] {
  return ownLines(text, mayLean).flatMap((line) => {
    const written = writtenOf(line, known);
    if (!written || written.to >= today) return [];
    return dayWordsIn(line.text).flatMap((w) => {
      const means = meantIn(w, written);
      return means ? [{ ...w, line: line.line, written, means }] : [];
    });
  });
}

// ── In words ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const capital = (s: string) => s.replace(/^\p{Ll}/u, (c) => c.toLocaleUpperCase('en-AU'));
const HOW: Record<How, (day: string, between: boolean) => string> = {
  said: (day) => `this was written on ${day}`,
  daily: (day) => `this was written on ${day}`,
  meeting: (day) => `this was said on ${day}`,
  seen: (day, between) => `this was written ${between ? 'between' : 'on'} ${day}`,
};
const between = ({ from, to }: Span, near: string) => (from === to ? sayDay(from, near) : saySpan({ from, to }, near).replace(' to ', ' and '));

/** "Tomorrow was Fri 20 Nov: this was written on Thu 19 Nov." */
export function sayMeant(w: LeaningWord, today: string): string {
  const { means, written } = w;
  const is = means.to < today ? 'was' : 'is';
  const now = means.from === today && means.to === today && !means.about ? 'today, ' : '';
  // "By Friday was Fri 20 Nov" reads badly; "Friday was" is what is meant.
  const name = w.lead ? w.words.slice(w.words.length - (w.to - w.day)).trim() || w.words : w.words.replace(/^(?:by|at|before|in|over|during|for)\s(?=the\s|end)/i, '');
  return `${capital(name)} ${is} ${now}${means.or ? 'most likely ' : means.about ? 'about ' : ''}${saySpan(means, today)}${means.or ? `, or ${saySpan(means.or, today)}` : ''}: ${HOW[written.how](between(written, today), written.from !== written.to)}.`;
}

/** What goes in brackets after the words: "tomorrow (Fri 20 Nov)", "last week (Mon 9 to Sun 15 Nov)", and "Monday (23 Nov)",
 *  which has its weekday already. */
export function inBrackets({ words, means }: Pick<LeaningWord, 'words' | 'means'>, today: string, other = false): string {
  const span = other && means.or ? means.or : means;
  const day = saySpan(span, today);
  return ` (${means.about ? 'about ' : ''}${span.from === span.to && /\b(?:mon|tue|wed|thu|fri|sat|sun)/i.test(words) ? day.replace(/^\p{L}{3} /u, '') : day})`;
}

/** Past the marks that close bold or italics, so the brackets stand outside them. */
export const pastMarks = (line: string, at: number): number => at + /^[*_=~]{0,4}/.exec(line.slice(at, at + 4))![0].length;

/** The note with the day written after each word that leans, but for those that could be either of two days. */
export function writeDaysIn(text: string, words: readonly LeaningWord[], today: string): { text: string; written: number; left: number } {
  const sure = words.filter((w) => !w.means.or);
  const lines = text.split('\n');
  for (const w of sure.toSorted((a, b) => b.line - a.line || b.to - a.to)) {
    const at = pastMarks(lines[w.line], w.to);
    lines[w.line] = lines[w.line].slice(0, at) + inBrackets(w, today) + lines[w.line].slice(at);
  }
  return { text: lines.join('\n'), written: sure.length, left: words.length - sure.length };
}
