// The tasks of a project that is on hold, only an idea, or finished. Today and Tasks leave them out, so its page reads
// them from its own note and shows them the same way. Nothing is expected of it, so no task of its is late.

import { useEffect, useState } from 'react';
import { isoOf } from '../../../../../shared/hub';
import { whoAndWait } from '../../../../../shared/task-days';
import { gatherTasks } from '../../../../../shared/tasks';
import { taskInfos, visibleWho } from '../../../components/plan/plan';
import { planInfo } from '../../work/plan';
import { todayData } from '../../../lib/todayData';
import * as A from '../../../state/actions';
import { getState, showError, useApp } from '../../../state/store';
import type { Job } from '../../work/jobs';

export function useRestingJobs(path: string, resting: boolean): Job[] | null {
  const revision = useApp((s) => s.revision);
  const [jobs, setJobs] = useState<Job[] | null>(null);
  useEffect(() => {
    if (!resting) return setJobs(null);
    let live = true;
    const read = async () => {
      const meta = getState().byPath.get(path);
      const [content, { me }] = await Promise.all([window.nv.notes.read(path), todayData()]);
      const today = isoOf(Date.now());
      const list = gatherTasks([{ path, title: A.titleOf(path), content, mtime: meta?.mtime ?? 0, tags: meta?.tags ?? [], props: meta?.props ?? {} }], { resolve: () => null, projectOf: () => path, projectName: A.titleOf, isPerson: () => false });
      const infos = taskInfos(list, me, today);
      if (live) setJobs(list.map((t, i) => ({ t, info: { ...planInfo(t, infos[i], today), offset: null, group: 'none' }, who: visibleWho(whoAndWait(infos[i].owner).who, me), waitsFor: whoAndWait(infos[i].owner).waitsFor })));
    };
    read().catch((e) => live && (showError(e), setJobs([])));
    return () => void (live = false);
  }, [path, resting, revision]);
  return jobs;
}
