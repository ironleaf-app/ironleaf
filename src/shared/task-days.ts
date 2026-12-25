// Where each task stands among the days, as sums the Tasks page draws. An open task is in exactly one part, so the numbers
// at the top, the fortnight under them and the list can't disagree. Also the day a task gets when it is moved or written in
// a group, the day each one was finished, and what waits on what. Pure; tests/task-days-72.test.mjs.

import { parseDue } from './capture';
import { taskWords } from './day-story';
import { addDays, dateOf, daysApart, isIsoDay, weekOf } from './hub';
import type { Finished } from './pace';
import { taskIdsOf, waitsOnIds } from './task-deps';
import { nextRepeatDay, plannedBy, readTaskPlan, repeatFromWords } from './task-plan';

export type TaskPart = 'late' | 'today' | 'week' | 'later' | 'none' | 'stale' | 'done';
/** What a page of tasks can be narrowed to: a part, one day, or `far`, what falls past the fortnight. '' is everything open. */
export type TaskAt = '' | TaskPart | 'far' | (string & {});

export interface Dated {
  done: boolean;
  due: string | null;
  text: string;
  /** The group its day puts it in, its plan read (desk/work/plan.ts planInfo). */
  group: string;
}

/** How many days the fortnight has, today being the first. */
export const FORTNIGHT = 14;

/** The one part a task is in. One held back (it waits on another task, or starts later) keeps its day while that is still to
 *  come; past its day, or on it, it is for later until it can be started. */
export function partOf(t: Dated, today: string): TaskPart {
  if (t.done) return 'done';
  if (t.group === 'late' || t.group === 'stale') return t.group;
  if (t.group === 'today' || plannedBy(t.text, today)) return 'today';
  if (t.due && t.due > today && t.due <= addDays(today, 7) && !readTaskPlan(t.text).someday) return 'week';
  return t.group === 'none' ? 'none' : 'later';
}

/** Where it is drawn in the fortnight: a day, `late` before them, `far` or `none` after, or '' for what isn't drawn. */
export function columnOf(t: Dated, today: string): string {
  const part = partOf(t, today);
  if (part === 'today') return today;
  if (part === 'week') return t.due!;
  if (part === 'later') return t.due && t.due > today && daysApart(today, t.due) < FORTNIGHT && !readTaskPlan(t.text).someday ? t.due : 'far';
  return part === 'late' || part === 'none' ? part : '';
}

/** Whether a task is in what the page is narrowed to. */
export function isAt(at: TaskAt, t: Dated, today: string): boolean {
  if (!at) return !t.done;
  if (at === 'far' || isIsoDay(at)) return !t.done && columnOf(t, today) === at;
  return partOf(t, today) === at;
}

/** A day along from where it stands: what is late or has no day comes to today first, and nothing goes back past today. */
export function dayAlong(column: string, due: string | null, by: number, today: string): string {
  const from = isIsoDay(column) ? column : due;
  if (!from || from < today) return today;
  const to = addDays(from, by);
  return to < today ? today : to;
}

/** The day a task gets when it is written under a part: the next seven days start tomorrow, and what is later starts on the
 *  Monday after them. Undefined where nothing new belongs. */
export function dayGiven(at: TaskAt, today: string): string | null | undefined {
  const mondayAfter = (iso: string) => addDays(weekOf(iso)[0], 7);
  if (at === 'today') return today;
  if (at === 'week') return addDays(today, 1);
  if (at === 'later') return mondayAfter(addDays(today, 7));
  if (at === 'far') return mondayAfter(addDays(today, FORTNIGHT - 1));
  if (at === 'none' || at === '') return null;
  return isIsoDay(at) && at >= today ? at : undefined;
}

/** A task written in plain words, read as New task reads it: how often it repeats, then its day, then the words left. One
 *  that repeats and says no day starts on the first day it falls on. */
export function readTyped(typed: string, today: string): { words: string; due: string | null } {
  const said = typed.replace(/\s+/g, ' ').trim();
  const { text, repeat } = repeatFromWords(said);
  const at = repeat ? text.lastIndexOf(' 🔁 ') : -1;
  const plain = at < 0 ? said : text.slice(0, at);
  const day = parseDue(plain, dateOf(today));
  return { words: `${day?.rest ?? plain}${at < 0 ? '' : text.slice(at)}`, due: day?.iso ?? (repeat && at >= 0 ? nextRepeatDay(repeat, addDays(today, -1)) : null) };
}

/** The day each ticked task was finished, by its key: the "✅ day" on its line, else the day its tick was seen. Two that say
 *  the same in one note take the days in turn, the latest first. */
export function finishedDays(tasks: readonly { key: string; path: string; text: string; done: boolean }[], finished: readonly Finished[]): Map<string, string> {
  const seen = new Map<string, string[]>();
  for (const f of finished) seen.set(`${f.path}\n${f.words}`, [f.iso, ...(seen.get(`${f.path}\n${f.words}`) ?? [])]);
  const out = new Map<string, string>();
  for (const t of tasks) {
    if (!t.done) continue;
    const days = seen.get(`${t.path}\n${taskWords(t.text)}`);
    const iso = /✅\uFE0F?\s*(\d{4}-\d{2}-\d{2})/u.exec(t.text)?.[1] ?? days?.[0];
    if (!iso) continue;
    if (days?.includes(iso)) days.splice(days.indexOf(iso), 1);
    out.set(t.key, iso);
  }
  return out;
}

/** What is done, the last first: in the past week, and before it. */
export function doneLately<T>(done: readonly T[], dayOf: (t: T) => string, today: string): { lately: T[]; before: T[] } {
  const since = addDays(today, -7);
  const by = done.toSorted((a, b) => dayOf(b).localeCompare(dayOf(a)));
  return { lately: by.filter((t) => dayOf(t) >= since), before: by.filter((t) => dayOf(t) < since) };
}

/** Who has a task and whom it waits for, from what stands where a person does: "Mia Tran, waiting on Leo Marsh". */
export function whoAndWait(said = ''): { who: string; waitsFor: string } {
  const m = /,\s*waiting on\s+(\[\[[^\]]+\]\]|[\p{L}\p{N}][\p{L}\p{N} .'’-]*)/iu.exec(said);
  return m ? { who: said.slice(0, m.index).trim(), waitsFor: m[1].trim() } : { who: said, waitsFor: '' };
}

/** The open tasks that wait until another is done, by that one's ids. */
export function waitersBy<T extends { text: string; done: boolean }>(tasks: readonly T[]): ReadonlyMap<string, T[]> {
  const by = new Map<string, T[]>();
  for (const t of tasks) if (!t.done) for (const id of waitsOnIds(t.text)) by.set(id, [...(by.get(id) ?? []), t]);
  return by;
}
/** Those that wait on this one. */
export const waitersOf = <T>(text: string, by: ReadonlyMap<string, T[]>): T[] => [...new Set(taskIdsOf(text).flatMap((id) => by.get(id) ?? []))];
