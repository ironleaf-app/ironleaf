// A note's lines as somebody would go back to them: each with its day (the one it says, or its heading's, or the note's own),
// the heading over it and the paragraph or list it stands in. Read again only when the note changes. Pure.

import { daysSaid } from '../../carry/written';
import { readDay, isoDay } from '../../days';
import { dateOf } from '../../hub';
import { bareWords } from '../../plain-text';
import type { All, SeenNote } from '../types';

export interface DayLine {
  line: number;
  words: string;
  day: string;
  /** The day is said by the line, its heading or a note that is of one day: not only when the file was made. */
  sure: boolean;
  /** The day it was written, where that is said: not a day it only speaks of. */
  on: string | null;
  /** Its heading, clean; '' above the first. */
  head: string;
  /** The same for lines of one paragraph or one list. */
  block: number;
  indent: number;
  /** A task still to do. */
  open: boolean;
  done: boolean;
}
const MARKS = /[📅✅⏳🛫➕❌🔁⏫🔼🔽]️?\s*(?:\d{4}-\d{2}-\d{2}|every [\p{L}\d ]+)?/gu;

export function dayLines(n: SeenNote, today: string): DayLine[] {
  const ofDay = n.is === 'day' || n.is === 'letter' || n.is === 'meeting';
  const out: DayLine[] = [];
  let front = /^---\r?\n/.test(n.text);
  let code = false;
  let head = '';
  let under: string | null = null;
  let block = 0;
  let within: string | null = null;
  n.text.split(/\r?\n/).forEach((raw, line) => {
    if (front) { if (line && /^---\s*$/.test(raw)) front = false; return; }
    if (/^\s*(?:```|~~~)/.test(raw)) { code = !code; return; }
    if (code) return;
    if (!raw.trim()) { block++; within = null; return; }
    const h = /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(raw);
    if (h) {
      head = bareWords(h[1]).trim();
      const day = daysSaid(head, n.day)[0]?.iso ?? null;
      under = day && day <= today ? day : /^#\s/.test(raw) ? null : under;
      block++;
      within = null;
      return;
    }
    if (/^\s*(?:<!--|!\[|:?-{3,}:?\s*$)/.test(raw) || /^\s*\|[\s:|-]+\|?\s*$/.test(raw)) return;
    const item = /^(\s*)(?:>\s*)*(?:[-*+]|\d+[.)])\s+(?:\[(.)\]\s+)?/.exec(raw);
    const box = item?.[2];
    const words = bareWords(raw.slice(item ? item[0].length : 0).replace(MARKS, ' ').replace(/^\s*(?:>\s*)+/, '').replace(/^\s*\||\|\s*$/g, '').replace(/\s*\|\s*/g, ', ')).replace(/\s+/g, ' ').trim();
    if (!/\p{L}{2}/u.test(words)) return;
    const ticked = /✅️?\s*(\d{4}-\d{2}-\d{2})/u.exec(raw)?.[1];
    const said = daysSaid(words, n.day).filter((d) => d.iso <= today);
    // "3 Oct: the pump failed" and "On 3 Oct the pump failed" say their own day, and the lines hanging from them are of it.
    const own = ticked ?? (said[0] && said[0].from < 14 ? said[0].iso : undefined) ?? leading(words, n.day, today);
    const indent = item ? item[1].replace(/\t/g, '    ').length : 0;
    if (own && !ticked && indent === 0) within = own;
    else if (indent === 0 && item) within = null;
    const day = own ?? (indent ? within : null) ?? under ?? (said.length === 1 ? said[0].iso : null);
    out.push({ line, words, day: day ?? n.day, sure: !!day || ofDay, on: (ticked ? null : own) ?? (indent ? within : null) ?? under ?? (ofDay ? n.day : null), head, block, indent, open: box !== undefined && !/[xX-]/.test(box), done: !!box && /[xX]/.test(box) });
  });
  return out;
}
/** "Tues 3 Oct - rang the plumber": a day with no year, at the very start. */
function leading(words: string, ref: string, today: string): string | undefined {
  const m = /^(?:[a-z]+day,?\s+|(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+)?(\d{1,2}(?:st|nd|rd|th)?\s+[a-z]{3,9}\.?|[a-z]{3,9}\.?\s+\d{1,2}(?:st|nd|rd|th)?)(?=\s*[:,–—-]|\s)/i.exec(words);
  const d = m && readDay(m[1].replace(/\.$/, ''), dateOf(ref));
  return d && isoDay(d) <= today ? isoDay(d) : undefined;
}
/** The day a line begins with, where its day stands beside it anyway. */
const DAY = /^(?:\p{L}+day,?\s+)?(?:\d{1,2}(?:st|nd|rd|th)?\s+\p{L}{3,9}|\p{L}{3,9}\s+\d{1,2}(?:st|nd|rd|th)?|\d{4}-\d{2}-\d{2})\.?,?(?:\s+\d{4})?\s*[:,–—-]\s*(?=\S)/u;
export const undated = (words: string): string => words.replace(DAY, '');
export const linesOf = (all: All, n: SeenNote): DayLine[] => all.kept(n, (x) => dayLines(x, all.today), 'lines');
