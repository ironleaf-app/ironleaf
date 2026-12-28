// What is coming in an area of life: the last day of each open project and the key dates before it, for one line.

import { plainText } from './plain-text';
import { isoDay, readDay } from './timeline';

export interface DatedProject {
  path: string;
  name: string;
  due?: string;
  dates?: readonly { what: string; when: string; done: boolean }[];
}
export interface ComingDate {
  id: string;
  path: string;
  iso: string;
  name: string;
  is: 'late' | 'next' | 'end';
}

/** How far ahead a key date is worth drawing, and how long a missed one stays. */
const AHEAD = 56;
const BEHIND = 28;
const soonest = (a: ComingDate, b: ComingDate) => a.iso.localeCompare(b.iso);

export function comingDates(projects: readonly DatedProject[], today: number): ComingDate[] {
  const ends: ComingDate[] = [];
  const keys: ComingDate[] = [];
  for (const p of projects) {
    const due = readDay(p.due, today);
    if (due !== null) ends.push({ id: `${p.path}#due`, path: p.path, iso: isoDay(due), name: p.name, is: due < today ? 'late' : 'end' });
    (p.dates ?? []).forEach((d, i) => {
      const day = readDay(d.when, today);
      // On its last day the project's own mark says it.
      if (d.done || day === null || day === due || day > today + AHEAD || day < today - BEHIND) return;
      keys.push({ id: `${p.path}#${i}`, path: p.path, iso: isoDay(day), name: plainText(d.what), is: day < today ? 'late' : 'next' });
    });
  }
  return [...ends, ...keys].sort(soonest);
}

/** Whether every name has a place of its own on a line this wide: two rows above it and two below, as the line is drawn
 *  (kit/figures.tsx Dates), and none under the word Today. */
function placed(dates: readonly ComingDate[], today: number, width: number): boolean {
  const days = dates.map((d) => readDay(d.iso, today)!);
  const first = Math.min(today, ...days);
  const span = Math.max(14, Math.max(today, ...days) - first);
  const x = (day: number) => ((day - first + Math.ceil(span * 0.02)) / (span * 1.06)) * width;
  const rows = [-Infinity, -Infinity, -Infinity, -Infinity];
  return dates.every((d, i) => {
    const wide = Math.min(250, Math.max(56, d.name.length * 7.3 + 8));
    const left = Math.max(0, Math.min(width - wide, x(days[i]) - 8));
    const row = rows.findIndex((end) => left > end + 10);
    if (row < 0 || (row === 1 && left < x(today) + 32 && left + wide > x(today) - 32)) return false;
    rows[row] = left + wide;
    return true;
  });
}

/** As many of the days as can be read on a line this wide: what is late, then each last day, then the key dates. */
export function fitOnLine(all: readonly ComingDate[], today: number, width: number): ComingDate[] {
  const rank = { late: 0, end: 1, next: 2 };
  let kept: ComingDate[] = [];
  for (const d of all.toSorted((a, b) => rank[a.is] - rank[b.is] || soonest(a, b))) {
    const next = [...kept, d].sort(soonest);
    if (placed(next, today, width)) kept = next;
  }
  return kept;
}
