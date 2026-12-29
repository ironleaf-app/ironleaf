// How a noticed line says things: somebody's own words quoted short, days as a person says them, numbers in words.

import { DAY_NAMES, dateOf, daysApart, dueDayWords, midDay, plainDay } from '../hub';
import { soonDay } from '../ahead/say';
import { bareWords } from '../plain-text';
import { briefly, joinNames, plural } from '../words';

/** A step or a line in its own words, short enough to read in passing: “Order the plants”. */
export const quote = (words: string, most = 64): string => `“${briefly(bareWords(words), most).replace(/[.\s]+$/, '')}”`;
/** "on Friday 8 January", "tomorrow", "2 days ago" inside a sentence. */
export const onDay = (iso: string, today: string): string => midDay(dueDayWords(iso, today)).replace(/^(?=\p{Lu})/u, 'on ');
/** The same without "on", and only the weekday in the week ahead: "tomorrow", "Thursday", "Fri 8 Jan". For after "by". */
export const byDay = (iso: string, today: string): string => { const n = daysApart(today, iso); return n > 1 && n < 7 ? DAY_NAMES[dateOf(iso).getDay()] : midDay(dueDayWords(iso, today)); };
export { briefly, joinNames, midDay, plainDay, plural };
const SMALL = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
/** "three", "14". */
export const inWords = (n: number): string => SMALL[n] ?? String(n);
/** "one step", "three steps", "14 steps": a count in words with its noun. */
export const counted = (n: number, one: string, many = `${one}s`): string => `${inWords(n)} ${n === 1 ? one : many}`;
export const upper = (s: string): string => s.replace(/^\p{Ll}/u, (c) => c.toLocaleUpperCase('en-AU'));
/** "$1,250", "$12.50". */
export const money = (n: number): string => `$${n.toLocaleString('en-AU', Number.isInteger(n) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** "March", or "March 2024" of another year. */
export const inMonth = (iso: string, today: string): string => dateOf(iso).toLocaleDateString('en-AU', { month: 'long', ...(iso.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) });
/** "18 October", with its year when that isn't this one. */
export const fullDay = (iso: string, today: string): string => `${dateOf(iso).getDate()} ${inMonth(iso, today)}`;
/** "10 minutes", "half an hour", "an hour and a half", "four hours": as near as somebody would say it. */
export function aboutTime(min: number): string {
  if (min < 25) return `${Math.max(5, Math.round(min / 5) * 5)} minutes`;
  if (min < 53) return min < 38 ? 'half an hour' : '45 minutes';
  const halves = Math.round(min / 30);
  const [h, half] = [Math.floor(halves / 2), halves % 2];
  return h === 1 ? (half ? 'an hour and a half' : 'an hour') : `${inWords(h)}${half ? ' and a half' : ''} hours`;
}
/** "9:30 am", "3 pm", from minutes past midnight. */
export const clockAt = (min: number): string => `${Math.floor(min / 60) % 12 || 12}${min % 60 ? `:${String(min % 60).padStart(2, '0')}` : ''} ${min < 720 ? 'am' : 'pm'}`;
/** A day in the weeks to come, inside a sentence and with no year: "tomorrow", "Mon 4 Jan". `soonOn` is when something is: "on Mon 4 Jan". */
export const soonIn = (iso: string, today: string): string => midDay(soonDay(iso, today));
export const soonOn = (iso: string, today: string): string => soonIn(iso, today).replace(/^(?=\p{Lu})/u, 'on ');
/** "Fri 8 Jan" in the year ahead, with its year when that is further off or gone by long since. */
export const shortDay = (iso: string, today: string): string => (Math.abs(daysApart(today, iso)) < 300 ? plainDay(iso, today).replace(/ \d{4}$/, '') : plainDay(iso, today));
