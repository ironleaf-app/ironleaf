// SPDX-License-Identifier: AGPL-3.0-or-later
// Back at your desk: after days away, the five things that matter, each with its reason, and who is waiting. Pure.

import { addDays, daysApart } from './hub';

/** Workdays missed before it counts as having been away: a long weekend is not. */
export const MISSED = 2;
/** The days between the last one here and today, when enough of them were workdays; else null. */
export function awayBetween(last: string | null, today: string, works: readonly number[], holiday: (iso: string) => boolean = () => false): { from: string; to: string } | null {
  if (!last || last >= today || daysApart(last, today) > 400) return null;
  let missed = 0;
  for (let d = addDays(last, 1); d < today; d = addDays(d, 1)) if (works.includes(new Date(`${d}T12:00:00`).getDay()) && !holiday(d)) missed++;
  return missed >= MISSED ? { from: addDays(last, 1), to: addDays(today, -1) } : null;
}

export interface BackTask { key: string; words: string; due: string | null; /** Whom it is for. */ who: string | null; /** How many wait on it. */ holds: number; /** 0 to 3. */ pressing: number; /** The last day to start it. */ startBy?: string | null; project?: string | null }
export interface BackMeet { id: string; name: string; from: number | null; people: readonly string[]; /** Something is written for it already. */ ready: boolean }
export interface BackPromise { key: string; words: string; to: string | null; by: string | null; day: string }
export type BackWhy =
  | { is: 'waits'; who: string; since: string }
  | { is: 'holds'; n: number }
  | { is: 'fell'; day: string }
  | { is: 'today' }
  | { is: 'last' }
  | { is: 'late'; day: string }
  | { is: 'meet'; from: number | null; ready: boolean };
export interface Matters { id: string; is: 'task' | 'meet' | 'promise'; why: BackWhy; score: number }

export function whatMatters({ today, from, tasks, meets, promises, minute }: { today: string; from: string; tasks: readonly BackTask[]; meets: readonly BackMeet[]; promises: readonly BackPromise[]; minute: number }, most = 5): Matters[] {
  const out: (Matters & { due: string; who: string | null; project: string | null })[] = [];
  for (const m of meets) if (m.from === null || m.from >= minute) out.push({ id: m.id, is: 'meet', why: { is: 'meet', from: m.from, ready: m.ready }, score: (m.ready ? 62 : 84) + Math.min(4, m.people.length), due: today, who: null, project: null });
  for (const t of tasks) {
    const fell = !!t.due && t.due >= from && t.due < today;
    const late = !!t.due && t.due < today;
    const extra = Math.min(12, t.holds * 4) + t.pressing * 3;
    const why: [BackWhy, number] | null =
      late && t.who ? [{ is: 'waits', who: t.who, since: t.due! }, fell ? 82 : 58]
      : t.holds > 0 && (late || t.due === today) ? [{ is: 'holds', n: t.holds }, 66]
      : t.due === today ? [{ is: 'today' }, 64]
      : fell ? [{ is: 'fell', day: t.due! }, 56]
      : t.due && t.startBy && t.startBy <= today && !late ? [{ is: 'last' }, 54]
      : late ? [{ is: 'late', day: t.due! }, 24] : null;
    if (why) out.push({ id: t.key, is: 'task', why: why[0], score: why[1] + extra, due: t.due!, who: t.who, project: t.project ?? null });
  }
  for (const p of promises) if (p.to && p.by && p.by <= today) out.push({ id: p.key, is: 'promise', why: { is: 'waits', who: p.to, since: p.by }, score: p.by >= from ? 80 : 50, due: p.by, who: p.to, project: null });
  out.sort((a, b) => b.score - a.score || a.due.localeCompare(b.due) || a.id.localeCompare(b.id));
  // Not five for one person, nor all out of one project, while something else matters too.
  const got: typeof out = [];
  const spare: typeof out = [];
  for (const x of out) {
    const same = got.filter((g) => (x.who && g.who === x.who) || (x.project && g.project === x.project)).length;
    if (got.length < most && same < 2) got.push(x); else spare.push(x);
  }
  return [...got, ...spare.slice(0, most - got.length)].sort((a, b) => b.score - a.score || a.due.localeCompare(b.due) || a.id.localeCompare(b.id)).map(({ id, is, why, score }) => ({ id, is, why, score }));
}

export interface Waiter { who: string; owed: { words: string; since: string; key: string; is: 'task' | 'promise' }[]; wrote: { path: string; title: string; day: string }[] }
/** Everybody waiting: for something of yours whose day has gone, or for an answer to what they wrote. Longest first. */
export function whoWaits({ today, tasks, promises, wrote }: { today: string; tasks: readonly BackTask[]; promises: readonly BackPromise[]; wrote: readonly { who: string; path: string; title: string; day: string }[] }): Waiter[] {
  const by = new Map<string, Waiter>();
  const at = (who: string) => by.get(who.toLowerCase()) ?? by.set(who.toLowerCase(), { who, owed: [], wrote: [] }).get(who.toLowerCase())!;
  for (const t of tasks) if (t.who && t.due && t.due < today) at(t.who).owed.push({ words: t.words, since: t.due, key: t.key, is: 'task' });
  for (const p of promises) if (p.to && p.by && p.by < today) at(p.to).owed.push({ words: p.words, since: p.by, key: p.key, is: 'promise' });
  for (const w of wrote) at(w.who).wrote.push({ path: w.path, title: w.title, day: w.day });
  const first = (w: Waiter) => [...w.owed.map((o) => o.since), ...w.wrote.map((o) => o.day)].sort()[0];
  for (const w of by.values()) (w.owed.sort((a, b) => a.since.localeCompare(b.since)), w.wrote.sort((a, b) => a.day.localeCompare(b.day)));
  return [...by.values()].sort((a, b) => first(a).localeCompare(first(b)) || a.who.localeCompare(b.who));
}
