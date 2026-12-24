// Every project as a card, its tasks counted the way its own page and Tasks count them, so no two places disagree.

import { useEffect, useMemo, useState } from 'react';
import { isLive } from '../../../../../shared/today-count';
import type { ProjectCard } from '../../../../../shared/types';
import { showError, useApp } from '../../../state/store';
import { type Job, useJobs } from '../../work/jobs';

export interface Card extends ProjectCard {
  /** Tasks past their day, whoever's they are; `lateMine` is the person's own. */
  late: number;
}

export const isLate = (j: Job) => j.info.group === 'late' || j.info.group === 'stale';
export const isMine = (j: Job) => j.info.ownership !== 'others';
export const soonest = (a: Job, b: Job) => (a.t.due ?? '9999').localeCompare(b.t.due ?? '9999') || a.t.path.localeCompare(b.t.path) || a.t.line - b.t.line;

/** The open tasks of each project, soonest first; null until they are read. */
export function useOpenJobs(): ReadonlyMap<string, Job[]> | null {
  const { jobs } = useJobs();
  return useMemo(() => {
    if (!jobs) return null;
    const by = new Map<string, Job[]>();
    for (const j of jobs.toSorted(soonest)) if (j.t.project) by.set(j.t.project, [...(by.get(j.t.project) ?? []), j]);
    return by;
  }, [jobs]);
}

export function useCards(): Card[] | null {
  const revision = useApp((s) => s.revision);
  const open = useOpenJobs();
  const [cards, setCards] = useState<ProjectCard[] | null>(null);
  useEffect(() => void window.nv.projects.list().then(setCards, (e) => (showError(e), setCards((c) => c ?? []))), [revision]);
  return useMemo(() => {
    if (!cards) return null;
    if (!open) return cards.map((c) => ({ ...c, openNext: 0, late: 0 }));
    return cards.map((c) => {
      // On hold, an idea or finished: its tasks are on no list, and none of them is late.
      if (!isLive(c.status)) return { ...c, openNext: 0, late: 0, lateMine: 0 };
      const jobs = open.get(c.path) ?? [];
      const mine = jobs.filter(isMine);
      return { ...c, openNext: jobs.length, late: jobs.filter(isLate).length, lateMine: mine.filter(isLate).length, nextMine: mine[0] && (mine[0].info.title || mine[0].t.words), nextMineWhen: mine[0]?.t.due ?? undefined };
    });
  }, [cards, open]);
}
