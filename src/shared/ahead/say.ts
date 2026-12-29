// SPDX-License-Identifier: AGPL-3.0-or-later
// What looking ahead says: why a task is where it is, and how the weeks look, as somebody would say it. Pure.

import { addDays, midDay, plainDay } from '../hub';
import type { Laid, Why, Work } from './lay';

const ONES = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
const some = (n: number, one: string, more = `${one}s`, start = false): string => `${n > 9 ? n.toLocaleString('en-AU') : start ? ONES[n] : ONES[n].toLowerCase()} ${n === 1 ? one : more}`;
/** A day in the weeks to come: no year, as there is only one it could be. */
export const soonDay = (iso: string, today: string): string => plainDay(iso, today).replace(/ \d{4}$/, '');
const on = (iso: string, today: string): string => midDay(soonDay(iso, today));

/** Why this one, on this day. */
export function whyWords(why: Why, today: string): string {
  switch (why.is) {
    case 'holds': return why.n === 1 ? 'Something else waits on it' : `${some(why.n, 'other thing', 'other things', true)} wait on it`;
    case 'pressing': return 'You marked it as pressing';
    case 'planned': return 'You put it on this day';
    case 'late': return why.days === 1 ? '1 day late' : `${why.days} days late`;
    case 'last': return why.due === today ? 'Due today' : `The last day to start it and be done by ${on(why.due, today)}`;
    case 'due': return `Due ${on(why.due, today)}`;
    default: return 'It has no day, and there is room for it';
  }
}

/** The one that has to be started soonest or it is late: not late yet, and not already on today's list to be finished. */
export function firstToStart(laid: Laid, by: ReadonlyMap<string, Work>, today: string, within = 6): { key: string; day: string } | null {
  const missed = new Set(laid.misses.map((m) => m.key));
  return [...laid.startBy]
    .filter(([key, day]) => by.has(key) && !missed.has(key) && !!by.get(key)!.due && by.get(key)!.due! > day && day >= today && day <= addDays(today, within))
    .map(([key, day]) => ({ key, day }))
    .sort((a, b) => a.day.localeCompare(b.day) || (laid.holds.get(b.key) ?? 0) - (laid.holds.get(a.key) ?? 0) || by.get(b.key)!.min - by.get(a.key)!.min)[0] ?? null;
}

export function aheadSays({ laid, by, today }: { laid: Laid; by: ReadonlyMap<string, Work>; today: string }): string {
  const dated = [...by.values()].filter((w) => w.due || w.planned).length;
  if (!dated) return 'Nothing you have to do has a day on it yet. Give something a day, and the weeks are laid out around it.';
  const n = laid.misses.length;
  const first = firstToStart(laid, by, today);
  const start = first ? ` Start “${by.get(first.key)!.words}” ${first.day === today ? 'today' : `by ${on(first.day, today)}`}, or it will be late.` : '';
  if (n) return `${some(n, 'thing', 'things', true)} won’t be done by ${n === 1 ? 'its' : 'their'} day at this pace. ${n === 1 ? 'It needs' : 'They need'} a later day, less to do, or somebody else.${start}`;
  // What is late already has no day left to miss, so the good news is when it will be behind them.
  const late = [...by.values()].filter((w) => w.due && w.due < today);
  const last = late.map((w) => laid.lands.get(w.key) ?? '');
  const caught = late.length > 1 && last.every(Boolean) ? last.sort().at(-1)! : '';
  return `${late.length === dated ? 'All of it is late' : 'Everything still to come fits'}${caught ? `, and at this pace the ${late.length} late things are ${caught === today ? 'all done today' : `behind you by ${on(caught, today)}`}` : ''}.${start}`;
}
