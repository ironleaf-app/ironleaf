// What is done to a line once its day is known: it happened, it is still to come on another day, or it is something to do.
// Each gives the whole note back with only that line changed, or null when the line is no longer there. Pure;
// tests/day-acts.test.mjs.

import { dateOfIso, sayDay } from './day-count';
import type { GoneLine } from './gone-by';
import { TASK_LINE } from './markdown';
import { setTaskBox } from './tasks';
import { pastMarks, type LeaningWord } from './written-on';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** The line where it stands now: where it was, or else the only one with the same words. */
function lineAt(lines: readonly string[], line: number, text: string): number {
  if (lines[line] === text) return line;
  const same = lines.flatMap((l, i) => (l === text ? [i] : []));
  return same.length === 1 ? same[0] : -1;
}

function change(note: string, line: number, text: string, how: (l: string) => string): string | null {
  const eol = note.includes('\r\n') ? '\r\n' : '\n';
  const lines = note.split(eol);
  const at = lineAt(lines, line, text.replace(/\r$/, ''));
  if (at < 0) return null;
  lines[at] = how(lines[at]);
  return lines.join(eol);
}

/** Where the sentence a day stands in ends, before its full stop and what closes it. */
function endOfSentence(line: string, from: number): number {
  const stop = line.slice(from).search(/[.!?](?:[*_"”)]{0,3})(?:\s|$)/);
  if (stop >= 0) return from + stop;
  return line.replace(/(?:\s+\^[\w-]+)?\s*$/, '').length;
}

/** "The awning goes up tomorrow, done Fri 20 Nov". The day is left out when the line says it, or it was a run of days. */
export function itHappened(note: string, g: GoneLine, today: string): string | null {
  return change(note, g.line, g.text, (l) => {
    if (g.task) return setTaskBox(l, true);
    const at = Math.max(endOfSentence(l, g.at!.to), g.at!.to);
    const day = g.leans && !g.long ? ` ${sayDay(g.day, today)}` : '';
    return `${l.slice(0, at)}, ${g.kind === 'until' ? 'ended' : 'done'}${day}${l.slice(at)}`;
  });
}

/** A day written as the one before it was: "Friday 4 December" becomes "Friday 11 December", "4/12/2026" "11/12/2026". */
export function dayLike(was: string, iso: string, today: string): string {
  const d = dateOfIso(iso);
  const [y, m, date] = [d.getFullYear(), d.getMonth(), d.getDate()];
  if (/^\d{4}-/.test(was)) return iso;
  if (/\d\/\d/.test(was)) return `${date}/${m + 1}/${y}`;
  const month = /(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*/i.exec(was);
  if (!month) return sayDay(iso, today);
  const name = month[0].length > 4 || /^(?:may|june|july)$/i.test(month[0]) ? MONTHS[m] : MONTHS[m].slice(0, 3);
  const week = /^(mon|tue|wed|thu|fri|sat|sun)([a-z]*)/i.exec(was);
  const day = week ? `${week[2] ? DAYS[d.getDay()] : DAYS[d.getDay()].slice(0, 3)} ` : '';
  const year = /\d{4}/.test(was) || y !== Number(today.slice(0, 4)) ? ` ${y}` : '';
  return month.index < was.search(/\d/) ? `${day}${name} ${date}${year}` : `${day}${date} ${name}${year}`;
}

/** The same line, for another day. */
export function onAnotherDay(note: string, g: GoneLine, iso: string, today: string): string | null {
  return change(note, g.line, g.text, (l) => {
    const { from, day, to } = g.at!;
    const said = dayLike(l.slice(day, to), iso, today);
    // "Goes up tomorrow" wants its "on"; "by Friday" has its word already.
    const on = g.leans && from === day && !/(?:on|by|before|until|till|from)\s$/i.test(l.slice(0, day)) ? 'on ' : '';
    return `${l.slice(0, day)}${on}${said}${l.slice(to)}`;
  });
}

/** A line with a day still to come, made a task for it: the line itself when it is one thing, or else a line of its own
 *  under its paragraph. `mark` is the day as tasks or reminders write it ("📅 2026-12-11"). */
export function asTask(note: string, w: LeaningWord, mark: string): string {
  const eol = note.includes('\r\n') ? '\r\n' : '\n';
  const lines = note.split(eol);
  const l = lines[w.line];
  if (TASK_LINE.test(l)) lines[w.line] = `${l.trimEnd()} ${mark}`;
  else {
    const item = /^(\s*)(?:([-*+]|\d{1,9}[.)])\s+)?/.exec(l)!;
    const start = Math.max(item[0].length, ...[...l.slice(0, w.from).matchAll(/[.!?]\s+/g)].map((m) => m.index + m[0].length));
    const end = endOfSentence(l, w.to);
    // At the end of what is said the day is in the mark; in the middle the words need it to read as they did.
    const said = `${end <= pastMarks(l, w.to) ? l.slice(start, w.from).trimEnd() : l.slice(start, end)} ${mark}`;
    const alone = !l.slice(end).replace(/[.!?"”)\s*_]/g, '') && start === item[0].length;
    const ends = lines.findIndex((x, i) => i > w.line && !x.trim());
    if (alone && (item[2] || (!lines[w.line - 1]?.trim() && !lines[w.line + 1]?.trim()))) lines[w.line] = `${item[1]}${item[2] ?? '-'} [ ] ${said}`;
    else if (item[2]) lines.splice(w.line + 1, 0, `${item[1]}${item[2]} [ ] ${said}`);
    else lines.splice(ends < 0 ? lines.length : ends, 0, ...(ends < 0 && !lines.at(-1)?.trim() ? [] : ['']), `- [ ] ${said}`);
  }
  return lines.join(eol);
}
