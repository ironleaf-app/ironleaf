// A to-do as it reads on paper: its box, its words, and when it is due, with none of the marks the line carries for the
// app. Every copy that leaves Ironleaf writes one this way: a printed or designed page, formatted text, a web page.

import { MONTHS } from './days';
import { parseTaskLine } from './tasks';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "Fri 6 Nov", with its time when there is one, and the year only when it is not this one. */
export function dueWords(d: Date, time: string | null, now: Date): string {
  const year = d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : '';
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}${year}${time ? `, ${time}` : ''}`;
}

/** "2 pm", or "2:30 pm" when it is not on the hour. */
export function shortTime(due: number | Date): string {
  const d = new Date(due);
  const h = d.getHours();
  return `${h % 12 || 12}${d.getMinutes() ? `:${String(d.getMinutes()).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`;
}

export interface SaidTask {
  box: '☐' | '☑';
  /** Its words as written, links and emphasis included. One let go of is struck out. */
  words: string;
  /** What else is true of it, ready to follow its words: ", under way, Fri 18 Dec, 9 am". '' when there is nothing. */
  rest: string;
}

/** A line's to-do, or null when the line is not one. */
export function saidTask(line: string, now = new Date()): SaidTask | null {
  const t = parseTaskLine(line, now);
  if (!t) return null;
  const dropped = t.mark === '-';
  const at = t.due ? new Date(`${t.due}T${t.time ?? '00:00'}`) : null;
  const rest = [t.mark === '/' ? 'under way' : '', at && !Number.isNaN(+at) ? dueWords(at, t.time ? shortTime(at) : null, now) : '', t.done ? '' : (t.repeat ?? '')].filter(Boolean).join(', ');
  return { box: t.done && !dropped ? '☑' : '☐', words: dropped ? `~~${t.words}~~` : t.words, rest: rest && `${/[.,;:!?]$/.test(t.words) ? ' ' : ', '}${rest}` };
}
