// Days, as your own packs say them and step through them.

import { addDays, daysBetween, todayIso } from '../../../../../../shared/health';
import { Tool } from '../../../kit/parts';

/** "Thursday 24 December", with the year when it is another one. */
export const dayLong = (iso: string, today = todayIso()): string =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', ...(iso.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}) }).replace(/,/g, '');

/** "24 December", with the year when it is another one. */
export const dayShort = (iso: string, today = todayIso()) => dayLong(iso, today).replace(/^\S+ /, '');

/** "today", "tomorrow", "in 12 days", "8 March"; behind: "yesterday", "3 days ago", "9 November". */
export function whenSaid(iso: string, today = todayIso()): string {
  const n = daysBetween(today, iso);
  if (n === 0) return 'today';
  if (Math.abs(n) === 1) return n > 0 ? 'tomorrow' : 'yesterday';
  if (n > 0 && n <= 21) return `in ${n} days`;
  if (n < 0 && n >= -7) return `${-n} days ago`;
  return dayShort(iso, today);
}

/** A day with the one before and the one after; pressing its name comes back to today. */
export function DayStep({ day, onDay, ahead }: { day: string; onDay(next: string): void; ahead?: boolean }) {
  const today = todayIso();
  return (
    <span className="ps-step" role="group" aria-label="Which day">
      <Tool icon="back" name="The day before" onClick={() => onDay(addDays(day, -1))} />
      <button type="button" disabled={day === today} title="Back to today" onClick={() => onDay(today)}>{day === today ? 'Today' : day === addDays(today, -1) ? 'Yesterday' : dayLong(day, today)}</button>
      <Tool icon="forward" name="The day after" disabled={!ahead && day >= today} onClick={() => onDay(addDays(day, 1))} />
    </span>
  );
}
