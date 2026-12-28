// A note marked as right: when it was checked, who by, and the day to look at it again. All of it is in the note's own
// details (`checked`, `checked by`, `check again`, `out of date`), so any app shows it. Pure; tests/checked.test.mjs.

import { calendarDayOf } from './days';
import { daysFrom, plusDays, plusMonths, sayDay } from './day-count';
import { changeProps, frontMatterRange } from './frontmatter';

export interface Checked {
  on: string;
  by?: string;
  /** The day to look again. Left out: it is right for good. */
  again?: string;
  /** The day somebody said it was out of date. */
  wrong?: string;
}

export const CHECK_KEYS = ['checked', 'checked by', 'check again', 'out of date'] as const;

/** What a note says of itself, or null when it was never checked. */
export function checkedOf(props: Record<string, unknown> | undefined): Checked | null {
  if (!props) return null;
  const on = calendarDayOf(props.checked);
  const wrong = calendarDayOf(props['out of date']);
  if (!on && !wrong) return null;
  const by = typeof props['checked by'] === 'string' ? props['checked by'].replace(/^\[\[|\]\]$/g, '').trim().slice(0, 60) : '';
  const again = calendarDayOf(props['check again']);
  return { on: on ?? wrong!, ...(by && { by }), ...(again && { again }), ...(wrong && { wrong }) };
}

/** How long a check is good for: months, a day of one's own, or for good. */
export type HowLong = { months: number } | { until: string } | 'always';
export const LENGTHS: readonly { id: string; label: string; long: HowLong }[] = [
  { id: '1', label: 'A month', long: { months: 1 } },
  { id: '3', label: 'Three months', long: { months: 3 } },
  { id: '6', label: 'Six months', long: { months: 6 } },
  { id: '12', label: 'A year', long: { months: 12 } },
];
export const againOn = (today: string, long: HowLong): string | null => (long === 'always' ? null : 'months' in long ? plusMonths(today, long.months) : long.until);

/** As long again as last time: the same months, or else the same number of days. */
export function sameAgain(c: Checked, today: string): HowLong {
  if (!c.again) return 'always';
  const months = LENGTHS.find((l) => l.long !== 'always' && 'months' in l.long && plusMonths(c.on, l.long.months) === c.again);
  return months ? months.long : { until: plusDays(today, Math.max(1, daysFrom(c.on, c.again))) };
}

const put = (text: string, of: Partial<Record<(typeof CHECK_KEYS)[number], string | null>>): string =>
  changeProps(text, (doc) => {
    for (const key of CHECK_KEYS) if (of[key]) doc.set(key, of[key]);
    else if (key in of) doc.delete(key);
  });

/** The note marked as right today. */
export const markChecked = (text: string, today: string, long: HowLong, by?: string | null): string => put(text, { checked: today, ...(by && { 'checked by': by }), 'check again': againOn(today, long), 'out of date': null });
export const markWrong = (text: string, today: string): string => put(text, { 'out of date': today });
export const unmark = (text: string): string => put(text, { checked: null, 'checked by': null, 'check again': null, 'out of date': null });

/** The note's words as one short number, its details left out: whether they changed since it was checked. */
export function wordsMark(text: string): string {
  const front = frontMatterRange(text);
  const words = (front ? text.slice(front.to) : text).replace(/\s+/g, ' ').trim();
  let a = 0x811c9dc5;
  let b = 5381;
  for (let i = 0; i < words.length; i++) {
    const c = words.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = (Math.imul(b, 33) + c) >>> 0;
  }
  return `${a.toString(36)}${b.toString(36)}${words.length.toString(36)}`;
}

const byWhom = (by: string | undefined, me: string | null) => (!by ? '' : me && by.toLowerCase() === me.toLowerCase() ? ' by you' : ` by ${by}`);
/** "Checked by you on 10 Dec, good until 10 Mar 2027". */
export function sayChecked(c: Checked, today: string, me: string | null): string {
  if (c.wrong) return `Out of date since ${sayDay(c.wrong, today)}`;
  return `Checked${byWhom(c.by, me)} on ${sayDay(c.on, today)}${c.again ? `, good until ${sayDay(c.again, today)}` : ''}`;
}
