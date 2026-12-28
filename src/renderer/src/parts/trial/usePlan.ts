// A project as its own page reads it, with what everyone has on in the other projects: read again when a note changes.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Project, ProjectEdit } from '../../../../shared/project-file';
import { todayDay } from '../../../../shared/timeline';
import type { ProjectEditResult } from '../../../../shared/types';
import { readTrialPlan, type TrialPlan } from '../../../../shared/trial';
import { jobsElsewhere, type Job } from '../../../../shared/trial-effects';
import { errorMessage } from '../../lib/errors';
import { docs } from '../../state/docs';
import { useApp } from '../../state/store';

export interface Read { path: string; version: string; project: Project; plan: TrialPlan; elsewhere: Job[] }

export function usePlan(path: string): { read: Read | null; error: string; edit(edits: ProjectEdit[]): Promise<ProjectEditResult>; undo(): Promise<void> } {
  const revision = useApp((s) => s.revision);
  const [read, setRead] = useState<Read | null>(null);
  const [error, setError] = useState('');
  const asked = useRef(0);
  const load = useCallback(async () => {
    const n = ++asked.current;
    try {
      const [view, near, all] = await Promise.all([window.nv.projects.view(path), window.nv.records.attention(path).catch(() => null), window.nv.projects.all()]);
      if (n !== asked.current) return;
      const today = todayDay();
      const me = near?.me ?? '';
      setRead({ path, version: view.version, project: view.project, plan: readTrialPlan(view.project, today, me, near?.elsewhere ?? [], view.props), elsewhere: jobsElsewhere(all, path, me, today) });
      setError('');
    } catch (e) {
      if (n === asked.current) setError(errorMessage(e));
    }
  }, [path]);
  useEffect(() => void load(), [load, revision]);
  const edit = async (edits: ProjectEdit[]) => {
    // Words still being typed in the note are saved first, so the change is made on what is really there.
    await docs.settle();
    const { version } = await window.nv.projects.view(path);
    if (version !== read?.version) {
      await load();
      throw new Error('The plan changed just now. This is how it is; look again, then keep it.');
    }
    const done = await window.nv.projects.edit(path, edits, version);
    await load();
    return done;
  };
  const undo = async () => {
    await window.nv.projects.undo(path);
    await load();
  };
  return { read: read?.path === path ? read : null, error, edit, undo };
}
