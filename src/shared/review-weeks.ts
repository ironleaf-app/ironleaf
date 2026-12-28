// The weekly review's own sums: weeks that end on the day it is done, what was finished in each against what came in,
// what was changed by hand laid over the draft, and the days it sets up. Pure.

import { addDays, daysApart, weekOf } from './hub';
import type { WeekSum } from './pace';
import type { ReviewDraft, ReviewProposal } from './weekly-review';

/** How much fell in each of the weeks that end on `to`, oldest first, named by their last day. A week that `since` falls
 *  in is known only in part, so it is left out with the ones before it; this one is always there. */
export function weeksTo(of: Iterable<{ iso: string }>, to: string, weeks: number, since?: string | null): WeekSum[] {
  const out = Array.from({ length: weeks }, (_, i): WeekSum => ({ week: addDays(to, -7 * (weeks - 1 - i)), n: 0 }));
  for (const { iso } of of) {
    const at = weeks - 1 - Math.floor(daysApart(iso, to) / 7);
    if (iso <= to && at >= 0) out[at].n++;
  }
  return since ? out.filter((w) => w.week === to || addDays(w.week, -6) >= since) : out;
}

/** Whether a day is in the week that ends on `to`. */
export const inWeekTo = (iso: string, to: string): boolean => iso <= to && iso > addDays(to, -7);

/** Each week's finished beside what came in, where that was noted all week long (else null), from the first week either
 *  happened. Nothing at all until there are two weeks to look at and one of them has both. */
export function doneAgainstAdded(finished: readonly WeekSum[], added: Iterable<{ iso: string }>, to: string, since?: string | null): { week: string; done: number; came: number | null }[] {
  const came = new Map(since ? weeksTo(added, to, finished.length, since).map((w) => [w.week, w.n]) : []);
  const pairs = finished.map((w) => ({ week: w.week, done: w.n, came: since && addDays(w.week, -6) >= since ? (came.get(w.week) ?? 0) : null }));
  const first = pairs.findIndex((p) => p.done || p.came);
  const told = first < 0 ? [] : pairs.slice(first);
  return told.length > 1 && told.some((p) => p.came !== null) ? told : [];
}

/** The days to set up: from today to the end of next week. */
export function daysToSetUp(today: string): string[] {
  const end = addDays(weekOf(today)[0], 13);
  return Array.from({ length: daysApart(today, end) + 1 }, (_, i) => addDays(today, i));
}

/** What a change is known by from one draft to the next: a project has one health, one update and one state to set, and
 *  each step moves once. */
export const changeKey = (path: string, x: Pick<ReviewProposal, 'kind' | 'step'>): string => `${path}\n${x.kind}\n${x.step ?? ''}`;

/** The changes a person made to the draft, and the ones they or the assistant added to it. */
export interface Mine {
  changed: Record<string, Partial<ReviewProposal>>;
  added: Record<string, ReviewProposal[]>;
}

/** The draft as the person has it. Drafted again after a note changed, it still has their ticks and words. */
export function withMine<T extends ReviewDraft>(draft: T, mine: Mine): T {
  return {
    ...draft,
    projects: draft.projects.map((p) => ({
      ...p,
      proposals: [
        ...p.proposals.map((x) => ({ ...x, ...mine.changed[changeKey(p.path, x)] })),
        // The assistant's word on a project's health gives way to one the draft has itself.
        ...(mine.added[p.path] ?? []).filter((x) => x.kind !== 'health' || !p.proposals.some((y) => y.kind === 'health')),
      ],
    })),
  };
}
