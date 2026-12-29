// What every view of a project starts from: its open steps with what each waits on and what stands under it, its key dates,
// and its own notes, read from the gathering. Pure.

import { isDayOff, workingDay } from '../holidays';
import { addDays, isIsoDay } from '../hub';
import { bareWords } from '../plain-text';
import { isoDayOf, parseProject, type Project } from '../project-file';
import { unmarked } from '../step-marks';
import { isoDay, readDay } from '../timeline';
import type { All, SeenJob, SeenProject } from '../noticed/types';

export interface Its {
  p: SeenProject;
  file: Project;
  /** Its open steps, wherever they are written, by their key. */
  open: ReadonlyMap<string, SeenJob>;
  /** The steps each can't begin or finish without: what it says it waits on, and the parts under it. */
  needs: ReadonlyMap<string, readonly string[]>;
  /** The other way round: what waits on each. */
  held: ReadonlyMap<string, { key: string; why: 'waits' | 'part' }[]>;
  dates: { key: string; words: string; day: string; line: number }[];
}
const deep = (raw: string): number => (/^[\s>]*/.exec(raw)?.[0] ?? '').replace(/\t/g, '    ').length;

const kept = new WeakMap<object, Map<string, Its | null>>();
/** Read once for all that ask in one gathering. */
export function itsOf(all: All, path: string): Its | null {
  let had = kept.get(all.jobs);
  if (!had) kept.set(all.jobs, (had = new Map()));
  if (!had.has(path)) had.set(path, read(all, path));
  return had.get(path)!;
}
function read(all: All, path: string): Its | null {
  const p = all.project(path);
  if (!p) return null;
  const file = parseProject(p.text, p.name);
  const jobs = all.jobs.filter((j) => j.project === path && !j.done && !j.reminder && j.words).toSorted((a, b) => Number(b.path === path) - Number(a.path === path) || a.path.localeCompare(b.path) || a.line - b.line);
  const open = new Map(jobs.map((j) => [j.key, j]));
  // What waits may be in another project: the thread runs on into it.
  const every = all.jobs.filter((j) => !j.done && !j.reminder);
  const byId = new Map(every.flatMap((j) => j.ids.map((id) => [id, j] as const)));
  const needs = new Map<string, string[]>();
  const held = new Map<string, { key: string; why: 'waits' | 'part' }[]>();
  const tie = (on: SeenJob, waits: SeenJob, why: 'waits' | 'part') => {
    if (on === waits || needs.get(waits.key)?.includes(on.key)) return;
    needs.set(waits.key, [...(needs.get(waits.key) ?? []), on.key]);
    held.set(on.key, [...(held.get(on.key) ?? []), { key: waits.key, why }]);
  };
  for (const j of every) for (const id of j.waits) { const on = byId.get(id); if (on) tie(on, j, 'waits'); }
  // A step with parts under it is done when they are.
  const above: SeenJob[] = [];
  for (const j of jobs) {
    while (above.length && (above.at(-1)!.path !== j.path || deep(above.at(-1)!.raw) >= deep(j.raw))) above.pop();
    if (above.length) tie(j, above.at(-1)!, 'part');
    above.push(j);
  }
  const lines = p.text.split(/\r?\n/);
  const dates = file.dates.flatMap((d) => {
    const day = isoDayOf(d.when);
    const words = bareWords(unmarked(d.what)).trim();
    if (!day || !words || /^(?:done|finished|passed|held|met|complete[d]?)\b/i.test(d.status ?? '')) return [];
    return [{ key: `date ${words.toLowerCase()} ${day}`, words, day, line: Math.max(0, lines.findIndex((l) => l.includes(d.what))) }];
  }).sort((a, b) => a.day.localeCompare(b.day) || a.words.localeCompare(b.words));
  return { p, file, open, needs, held, dates };
}

/** A step anywhere in the gathering, by its key. */
export const jobAt = (all: All, key: string): SeenJob | undefined => { let by = jobsBy.get(all.jobs); if (!by) jobsBy.set(all.jobs, (by = new Map(all.jobs.map((j) => [j.key, j])))); return by.get(key); };
const jobsBy = new WeakMap<object, Map<string, SeenJob>>();

/** The day a step is down for: due, else planned. */
export const dayOf = (j: SeenJob): string | null => j.due ?? j.planned;
/** That day, or the first working day after. */
export const onWorkday = (iso: string): string => (isIsoDay(iso) ? isoDay(workingDay(readDay(iso)!)) : iso);
export const offWork = (iso: string): boolean => isDayOff(readDay(iso)!);
/** Working days it takes, at least one: a day's work is six hours of it. */
export const daysLong = (j: Pick<SeenJob, 'length'>): number => Math.max(1, Math.ceil((j.length ?? 60) / 360));
/** So many working days after a day. */
export function workdaysOn(iso: string, n: number): string {
  let on = iso;
  for (let i = 0; i < n; i++) on = onWorkday(addDays(on, 1));
  return on;
}
