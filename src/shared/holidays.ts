// Days off that the whole of Australia keeps: weekends, and the public holidays no state leaves out. A state's own
// (Labour Day, a show day, Easter Saturday) are not known here, and what shows these says so. Pure sums, any year.

import { dayFrom, ymd } from './timeline';

/** Easter Sunday (the Gregorian reckoning, Meeus/Jones/Butcher). */
function easter(y: number): number {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return dayFrom(y, Math.floor(n / 31) - 1, (n % 31) + 1);
}

const years = new Map<number, Map<number, string>>();
function holidaysOf(y: number): Map<number, string> {
  const had = years.get(y);
  if (had) return had;
  const out = new Map<number, string>();
  /** One that falls on a weekend is kept on the next weekday that isn't one already. */
  const add = (day: number, name: string) => {
    out.set(day, name);
    if (!isWeekend(day)) return;
    let on = day;
    while (isWeekend(on) || out.has(on)) on++;
    out.set(on, `the ${name} holiday`);
  };
  add(dayFrom(y, 0, 1), 'New Year’s Day');
  add(dayFrom(y, 0, 26), 'Australia Day');
  out.set(easter(y) - 2, 'Good Friday');
  out.set(easter(y) + 1, 'Easter Monday');
  out.set(dayFrom(y, 3, 25), 'Anzac Day');
  // Christmas Day's own weekday off is found once Boxing Day has its place, so the two never share one.
  out.set(dayFrom(y, 11, 26), 'Boxing Day');
  add(dayFrom(y, 11, 25), 'Christmas Day');
  add(dayFrom(y, 11, 26), 'Boxing Day');
  years.set(y, out);
  return out;
}

export const isWeekend = (day: number): boolean => ymd(day).weekday % 6 === 0;
export const holidayOn = (day: number): string | null => holidaysOf(ymd(day).y).get(day) ?? null;
export const isDayOff = (day: number): boolean => isWeekend(day) || !!holidayOn(day);
/** That day, or the first working day after it. */
export function workingDay(day: number): number {
  let on = day;
  while (isDayOff(on)) on++;
  return on;
}
