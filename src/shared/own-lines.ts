// The lines of a note that are its writer's own words: not its details, code, comments, quotations or mail pasted in. Each
// with the heading it is under, and the day it says it was written, when it says so itself ("- 7 Dec 2026: proof is late",
// or everything under a heading that is a day). Pure; tests/day-words.test.mjs.

import { readDay, isoDay } from './days';
import { trackFence, type Fence } from './markdown';

export interface OwnLine {
  /** From 0. */
  line: number;
  text: string;
  /** The headings it is under, the nearest last. */
  under: readonly string[];
  /** The day it says it was written, YYYY-MM-DD. */
  said?: string;
  /** It starts with that day itself: an entry in a log. */
  entry: boolean;
  table: boolean;
}

const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\\.?';
const WEEKDAY = '(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\\.?,?\\s{1,3})?';
const DATE = `(${WEEKDAY}(?:\\d{4}-\\d{1,2}-\\d{1,2}|\\d{1,2}(?:st|nd|rd|th)?\\s{1,3}${MONTH},?\\s{1,3}\\d{4}|${MONTH}\\s{1,3}\\d{1,2}(?:st|nd|rd|th)?,?\\s{1,3}\\d{4}|\\d{1,2}/\\d{1,2}/\\d{4}))`;
const TIME = '(?:,?\\s{1,3}(?:at\\s{1,3})?\\d{1,2}[:.]\\d{2}(?:\\s?[ap]m)?)?';
const ENTRY = new RegExp(`^\\s{0,12}(?:[-*+]\\s{1,3}(?:\\[.\\]\\s{1,3})?)?(?:\\*\\*|\\[|\\()?${DATE}${TIME}(?:\\*\\*|\\]|\\))?\\s{0,3}(?:[:—–-]|\\s\\p{Lu}|$)`, 'iu');
const DAY_HEADING = new RegExp(`^(?:\\[\\[)?${DATE}(?:\\]\\])?${TIME}$`, 'iu');
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
/** Mail pasted in: its heads, or the line a reply puts over what it answers. */
const MAIL = /^\s*(?:\*\*)?(?:From|Sent|To|Subject|Date|Cc):(?:\*\*)?\s+\S/;
const MAIL_STARTS = /^\s*(?:-{2,}\s*(?:Original|Forwarded) message|Begin forwarded message|On .{6,120} wrote:\s*$)/i;
/** A callout is the person's own words in a box, except one that says it is a quotation. */
const CALLOUT = /^\s*>\s*\[!(?!quote|cite|email|mail)([\w-]+)\]/i;

const dayIn = (words: string): string | undefined => {
  const slashed = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(words.trim());
  const d = readDay(slashed ? `${slashed[3]}-${slashed[2]}-${slashed[1]}` : words.replace(/^\p{L}+\.?,?\s+(?=\d{4}-)/u, ''));
  return d ? isoDay(d) : undefined;
};

/** The lines worth reading, in order. `want` is asked first, so a long note costs little. */
export function ownLines(text: string, want: (line: string) => boolean): OwnLine[] {
  const lines = text.split('\n');
  const out: OwnLine[] = [];
  let i = 0;
  if (/^---\s*$/.test(lines[0] ?? '')) {
    const end = lines.findIndex((l, n) => n > 0 && /^(?:---|\.\.\.)\s*$/.test(l));
    if (end > 0) i = end + 1;
  }
  const heads: { level: number; words: string }[] = [];
  let day: string | undefined;
  let dayLevel = 0;
  let fence: Fence | null = null;
  let comment = false;
  let mail = false;
  let box = false;
  for (; i < lines.length; i++) {
    const l = lines[i].endsWith('\r') ? lines[i].slice(0, -1) : lines[i];
    const f = trackFence(l, fence);
    fence = f.fence;
    if (f.skip) continue;
    if (comment || l.includes('<!--')) {
      comment = l.lastIndexOf('-->') < l.lastIndexOf('<!--') || (comment && !l.includes('-->'));
      continue;
    }
    const h = l.length < 400 ? HEADING.exec(l) : null;
    if (h) {
      const level = h[1].length;
      while (heads.length && heads[heads.length - 1].level >= level) heads.pop();
      heads.push({ level, words: h[2] });
      mail = false;
      const said = DAY_HEADING.exec(h[2]);
      if (said) (day = dayIn(said[1])), (dayLevel = level);
      else if (level <= dayLevel) day = undefined;
      continue;
    }
    if (/^\s*>/.test(l)) {
      if (CALLOUT.test(l)) box = true;
      if (!box) continue;
    } else box = false;
    if (MAIL_STARTS.test(l.slice(0, 200)) || (MAIL.test(l) && MAIL.test(lines[i + 1] ?? ''))) mail = true;
    if (mail || !want(l)) continue;
    const entry = ENTRY.exec(l.slice(0, 80));
    const said = (entry && dayIn(entry[1])) || day;
    out.push({ line: i, text: l, under: heads.map((x) => x.words), ...(said && { said }), entry: !!entry, table: /^\s*\|/.test(l) });
  }
  return out;
}
