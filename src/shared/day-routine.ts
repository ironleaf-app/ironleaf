// The day's plan and shutdown (3.1, 9 Dec 2026): which open tasks Plan my day offers (late, due today, planned,
// Someday, a few with no date), what Shut down asks about (today's planned and due work still open), what got done
// today, and the day laid out as time blocks from a start time with each task's rough length. Pure: the dialog
// (src/renderer/src/components/tasks/TaskDialogs.tsx) and the tests (tests/day-routine.test.mjs) use it.

import { heldBack, readLength } from './task-plan';
import { STALE_AFTER_DAYS } from './today-count';

const dayAt = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12).getTime();
};
const daysBefore = (iso: string, today: string) => Math.round((dayAt(today) - dayAt(iso)) / 86_400_000);

export interface RoutineTask {
  key: string;
  path: string;
  line: number;
  text: string;
  words: string;
  due: string | null;
  done: boolean;
  reminder?: boolean;
  someday?: true;
  scheduled?: string;
  start?: string;
  length?: number;
  mtime?: number;
}

export interface PlanGroups<T extends RoutineTask = RoutineTask> {
  late: T[];
  due: T[];
  planned: T[];
  someday: T[];
  undated: T[];
}

/** The open tasks Plan my day offers, each once: late (newest day first), due today, planned for today or before,
 *  Someday, and the newest few with no day. A task that starts later is left out. */
export function planGroups<T extends RoutineTask>(tasks: readonly T[], today: string, undatedMax = 8, lateDays = STALE_AFTER_DAYS): PlanGroups<T> {
  const g: PlanGroups<T> = { late: [], due: [], planned: [], someday: [], undated: [] };
  const undated: T[] = [];
  for (const t of tasks) {
    if (t.done || t.reminder) continue;
    if (t.someday) {
      g.someday.push(t);
      continue;
    }
    if (heldBack(t.text, today)) continue;
    if (t.scheduled && t.scheduled <= today) g.planned.push(t);
    else if (t.due && t.due < today) {
      // Lately late only: older lines are the quiet "from a while back" pile, never a day's plan.
      if (daysBefore(t.due, today) <= lateDays) g.late.push(t);
    }
    else if (t.due === today) g.due.push(t);
    else if (!t.due) undated.push(t);
  }
  g.late = g.late.sort((a, b) => (a.due! < b.due! ? 1 : a.due! > b.due! ? -1 : 0)).slice(0, 12);
  g.undated = undated.sort((a, b) => (b.mtime ?? 0) - (a.mtime ?? 0)).slice(0, undatedMax);
  g.someday = g.someday.slice(0, undatedMax);
  return g;
}

/** Whether Plan my day ticks a task to start with: due today or planned for today. */
export const plannedAlready = (t: RoutineTask, today: string) => !t.done && ((!!t.scheduled && t.scheduled <= today && !t.someday) || t.due === today);

/** What Shut down asks about: today's work still open (planned for today or before, due today, late). */
export function shutdownRows<T extends RoutineTask>(tasks: readonly T[], today: string): T[] {
  return tasks.filter((t) => !t.done && !t.reminder && !t.someday && !heldBack(t.text, today) && ((t.scheduled && t.scheduled <= today) || t.due === today));
}

/** Tasks ticked today (their ✅ day is today). */
export function doneToday<T extends RoutineTask>(tasks: readonly T[], today: string): T[] {
  return tasks.filter((t) => t.done && new RegExp(`✅\\uFE0F?\\s*${today}`, 'u').test(t.text));
}

/** Minutes since midnight a day plan starts at: the next quarter hour from now, never before 9:00. */
export function planStart(now: Date, dayStarts = 9 * 60): number {
  const m = now.getHours() * 60 + now.getMinutes();
  return Math.max(dayStarts, Math.ceil(m / 15) * 15);
}

/** "9:30", "14:05". */
export const clockAt = (min: number) => `${Math.floor(min / 60) % 24}:${String(Math.round(min) % 60).padStart(2, '0')}`;

/** The day as blocks, one after another from `start` (minutes since midnight); a task with no length takes `guess`. */
export function timeBlocks(items: readonly { key: string; text: string; minutes?: number | null }[], start: number, guess = 30): { key: string; from: number; to: number; guessed: boolean }[] {
  let at = start;
  return items.map((i) => {
    const len = i.minutes ?? readLength(i.text);
    const m = len && len > 0 ? len : guess;
    const block = { key: i.key, from: at, to: at + m, guessed: !(len && len > 0) };
    at += m;
    return block;
  });
}
