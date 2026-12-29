// Every project as a card, its tasks counted the way its own page and Tasks count them, so no two places disagree; and
// how it is going, for the figures: how far along, where it should be by now, what was finished each week.

import { useEffect, useMemo, useState } from 'react';
import { isFinished } from '../../../../../shared/finished';
import { along, byWeek, type Along, type Finished, type WeekSum, timeGone } from '../../../../../shared/pace';
import { isoDay, readDay, todayDay } from '../../../../../shared/timeline';
import { isLive } from '../../../../../shared/today-count';
import type { ProjectCard } from '../../../../../shared/types';
import { showError, useApp } from '../../../state/store';
import { type Job, useJobs } from '../../work/jobs';
import { usePast } from '../../work/past';

export interface Card extends ProjectCard {
  /** Tasks past their day, whoever's they are; `lateMine` is the person's own. */
  late: number;
  /** Its open tasks, soonest first. */
  steps: readonly Job[];
  /** How far along, and the part of its time that has gone (null: it has no start or no end). */
  far: Along | null;
  gone: number | null;
  /** What was finished on it, and how much each week. */
  finished: readonly Finished[];
  weeks: readonly WeekSum[];
}

/** Its own line, without what its ring and its standing beside it say already: "65% · at risk" is neither news nor a line. */
export function lineOf(c: ProjectCard): ProjectCard['line'] {
  if (!c.line || isFinished(c.status)) return undefined;
  const health = c.health?.trim().toLowerCase();
  const words = c.line.words.split(' · ').filter((x) => !/^\d+%$/.test(x) && x.toLowerCase() !== health).join(' · ');
  return words ? { ...c.line, words } : undefined;
}

export const isLate = (j: Job) => j.info.group === 'late' || j.info.group === 'stale';
export const isMine = (j: Job) => j.info.ownership !== 'others';
export const soonest = (a: Job, b: Job) => (a.t.due ?? '9999').localeCompare(b.t.due ?? '9999') || a.t.path.localeCompare(b.t.path) || a.t.line - b.t.line;
/** How many weeks a row draws. */
export const WEEKS = 8;
const NONE: readonly never[] = [];

/** A day as a project writes it, as 2026-12-25. */
export const isoAs = (text: string | undefined, today: number): string | null => {
  const day = readDay(text, today);
  return day === null ? null : isoDay(day);
};

export function useCards(): Card[] | null {
  const revision = useApp((s) => s.revision);
  const { jobs, data } = useJobs();
  const past = usePast();
  const [cards, setCards] = useState<ProjectCard[] | null>(null);
  useEffect(() => void window.nv.projects.list().then(setCards, (e) => (showError(e), setCards((c) => c ?? []))), [revision]);
  return useMemo(() => {
    if (!cards) return null;
    const now = todayDay();
    const today = isoDay(now);
    const open = new Map<string, Job[]>();
    for (const j of (jobs ?? []).toSorted(soonest)) if (j.t.project) open.set(j.t.project, [...(open.get(j.t.project) ?? []), j]);
    const ticked = new Map<string, number>();
    for (const t of data?.tasks ?? []) if (t.done && t.project) ticked.set(t.project, (ticked.get(t.project) ?? 0) + 1);
    const done = new Map<string, Finished[]>();
    for (const f of past?.finished ?? []) if (f.project) done.set(f.project, [...(done.get(f.project) ?? []), f]);
    return cards.map((c) => {
      const finished = done.get(c.path) ?? NONE;
      const weeks = past ? byWeek(finished, today, WEEKS, [past.since ?? today, isoAs(c.started, now) ?? ''].sort()[1]) : NONE;
      const gone = timeGone(isoAs(c.started, now), isoAs(c.due, now), today);
      const far = (steps: number) => along({ progress: isFinished(c.status) ? 100 : c.progress, done: ticked.get(c.path) ?? 0, open: steps });
      // On hold, an idea or finished: its tasks are on no list, and none of them is late.
      if (!jobs || !isLive(c.status)) return { ...c, openNext: 0, late: 0, ...(jobs && { lateMine: 0 }), steps: NONE, finished, weeks, far: far(0), gone: isLive(c.status) ? gone : null };
      const steps = open.get(c.path) ?? [];
      const mine = steps.filter(isMine);
      return { ...c, openNext: steps.length, late: steps.filter(isLate).length, lateMine: mine.filter(isLate).length, nextMine: mine[0] && (mine[0].info.title || mine[0].t.words), nextMineWhen: mine[0]?.t.due ?? undefined, steps, finished, weeks, far: far(steps.length), gone };
    });
  }, [cards, jobs, data, past]);
}
