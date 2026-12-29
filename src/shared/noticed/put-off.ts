// How often a task's day has been put off, wherever it is written. The days are looked at each time the notes change, and a
// task found with a later day than it had was put off. It follows a task into another note and through a change of words. Pure.

import { rootsOf } from '../usual';
import { likeness, putOffTo, stepKey, type PutOff } from './plan-story';

export interface Dated {
  path: string;
  words: string;
  day: string;
}
export interface DayKept {
  day: string;
  off?: PutOff[];
}
/** By note, then by the task's words. */
export type DaysKept = Record<string, Record<string, DayKept>>;

export function followDays(was: DaysKept, now: readonly Dated[], today: string): { days: DaysKept; same: boolean } {
  const days: DaysKept = {};
  const fresh: { path: string; key: string; d: Dated }[] = [];
  const left = new Map<string, Map<string, DayKept>>(Object.entries(was).map(([p, of]) => [p, new Map(Object.entries(of))]));
  let same = true;
  const take = (path: string, key: string, d: Dated, had: DayKept | undefined) => {
    const off = had && had.day !== d.day ? putOffTo(had.off ?? [], had.day, d.day, today) : had?.off ?? [];
    if (!had || had.day !== d.day) same = false;
    (days[path] ??= {})[key] = { day: d.day, ...(off.length && { off }) };
  };
  for (const d of now) {
    const key = stepKey(d.words);
    if (!key || days[d.path]?.[key]) continue;
    const had = left.get(d.path)?.get(key);
    if (!had) { fresh.push({ path: d.path, key, d }); continue; }
    left.get(d.path)!.delete(key);
    take(d.path, key, d, had);
  }
  const gone = [...left].flatMap(([path, of]) => [...of].map(([key, kept]) => ({ path, key, kept })));
  if (gone.length) same = false;
  for (const { path, key, d } of fresh) {
    const mine = rootsOf(d.words);
    // The same words in another note, or the same note in other words.
    const from = gone.findIndex((g) => g.key === key) >= 0 ? gone.findIndex((g) => g.key === key) : gone.findIndex((g) => g.path === path && likeness(rootsOf(g.key), mine) >= 0.6);
    const [had] = from >= 0 ? gone.splice(from, 1) : [];
    take(path, key, d, had?.kept);
  }
  return { days, same };
}
