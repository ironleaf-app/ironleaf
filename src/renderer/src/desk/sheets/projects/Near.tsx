// A project under the pointer in a list, read for its figures.

import { useEffect, useMemo, useState } from 'react';
import { hubModel } from '../../../../../shared/project-hub';
import { DEFAULT_FILTER, type TaskFilter } from '../../../../../shared/tasks';
import { readDay, todayDay } from '../../../../../shared/timeline';
import type { ProjectView } from '../../../../../shared/types';
import { useApp } from '../../../state/store';
import { useJobs } from '../../work/jobs';
import { ProjectLook } from './Band';
import { isLate, isMine } from './cards';
import { stands } from './say';

export function NearProject({ path }: { path: string }) {
  const revision = useApp((s) => s.revision);
  const [view, setView] = useState<ProjectView | null>(null);
  useEffect(() => {
    let live = true;
    window.nv.projects.view(path).then((v) => live && setView(v), () => live && setView(null));
    return () => void (live = false);
  }, [path, revision]);
  const { jobs } = useJobs(useMemo<TaskFilter>(() => ({ ...DEFAULT_FILTER, project: path, status: 'all' }), [path]));
  const today = todayDay();
  const hub = useMemo(() => (view ? hubModel({ project: view.project, props: view.props, today }) : null), [view, today]);
  if (!view || !hub || view.path !== path) return null;
  const day = readDay(view.project.due, today);
  const s = stands(view.project, { overdue: day !== null && day < today, lateMine: (jobs ?? []).filter((j) => !j.t.done && isMine(j) && isLate(j)).length });
  return <ProjectLook path={path} view={view} hub={hub} jobs={jobs} today={today} tone={s.open ? s.tone : 'none'} says={s.words} />;
}
