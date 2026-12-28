// A project, read and changed. Changes go one at a time, each on the file as the last one left it, each with Undo; the
// tabs follow a new name.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isFinished } from '../../../../../shared/finished';
import { openProjectTasks, wantsDone } from '../../../../../shared/project-close';
import type { ProjectEdit } from '../../../../../shared/project-file';
import { hubModel, type ConnectedAction } from '../../../../../shared/project-hub';
import { todayDay } from '../../../../../shared/timeline';
import type { ProjectEditResult, ProjectFiles, ProjectView } from '../../../../../shared/types';
import { errorMessage } from '../../../lib/errors';
import { useAgents } from '../../../state/agents';
import { bookmarksRenamed } from '../../../state/bookmarks';
import { docs } from '../../../state/docs';
import { setWorkspace } from '../../../state/layout';
import { noteMoved } from '../../../state/noteEvents';
import { runEditBatch } from '../../../state/projectWorkspace';
import { loadFiles, loadNotes, showError, toast, useApp } from '../../../state/store';
import * as W from '../../../state/workspace';

export type Edit = (change: ProjectEdit | ProjectEdit[], words?: string) => Promise<boolean>;

/** `ask` takes a change that would finish a project with tasks still open. */
export function useProject(path: string, ask: (path: string, finish: ProjectEdit[]) => void) {
  const revision = useApp((s) => s.revision);
  const canEdit = useApp((s) => s.canEdit);
  const agents = useAgents();
  const [view, setView] = useState<ProjectView | null>(null);
  const [files, setFiles] = useState<ProjectFiles | null | undefined>(undefined);
  const [near, setNear] = useState<{ me: string | null; elsewhere: ConnectedAction[] } | null>(null);
  const [error, setError] = useState('');
  const at = useRef(path);
  const version = useRef('');
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const shown = useRef(false);
  at.current = path;

  const take = (v: ProjectView) => {
    version.current = v.version;
    shown.current = true;
    setView(v);
    setError('');
  };
  const load = useCallback(() => {
    const asked = at.current;
    // A page already showing keeps showing while its file moves to a new name.
    return window.nv.projects.view(asked).then((v) => asked === at.current && take(v), (e) => !shown.current && setError(errorMessage(e)));
  }, []);
  const readFiles = useCallback((again = false) => {
    const asked = at.current;
    if (!again) setFiles(undefined);
    return window.nv.projects.files(asked, again).then((f) => asked === at.current && setFiles(f), () => asked === at.current && setFiles(null));
  }, []);
  useEffect(() => void load(), [path, revision, load]);
  useEffect(() => void readFiles(), [path, view?.project.folder, view?.project.key, view?.place?.state, readFiles]);
  useEffect(() => {
    let live = true;
    window.nv.records.attention(path).then((a) => live && setNear({ me: a?.me ?? null, elsewhere: a?.elsewhere ?? [] }), () => live && setNear({ me: null, elsewhere: [] }));
    return () => void (live = false);
  }, [path, revision]);
  const newest = agents?.delivered.find((f) => f.project?.path === path)?.id;
  const seen = useRef(newest);
  useEffect(() => {
    if (newest && newest !== seen.current) void readFiles(true);
    seen.current = newest;
  }, [newest, readFiles]);

  const apply = async (r: ProjectEditResult) => {
    version.current = r.view.version;
    if (r.moves.length) {
      for (const [from, to] of r.moves) {
        await docs.renamed(from, to);
        setWorkspace((ws) => W.renamed(ws, from, to));
        bookmarksRenamed(from, to);
        noteMoved(from, to);
      }
      at.current = r.view.path;
      void Promise.all([loadNotes(), loadFiles()]);
    }
    setView(r.view);
    return r;
  };
  const queued = <T,>(job: () => Promise<T>): Promise<T> => {
    const run = line.current.then(job, job);
    line.current = run.catch(() => undefined);
    return run;
  };
  const back = async (n: number) => {
    for (let i = 0; i < n; i++) await apply(await window.nv.projects.undo(at.current));
  };
  const step = (redo: boolean): void =>
    void queued(async () => {
      try {
        const r = await apply(await window.nv.projects[redo ? 'redo' : 'undo'](at.current));
        toast(r.words, redo ? (r.undo ? { label: 'Undo', run: () => step(false) } : undefined) : r.redo ? { label: 'Redo', run: () => step(true) } : undefined);
      } catch (err) {
        showError(err);
        void load();
      }
    });

  const edit: Edit = (change, words) => {
    const edits = Array.isArray(change) ? change : [change];
    if (!canEdit || !edits.length) return Promise.resolve(false);
    if (view && wantsDone(edits) && !isFinished(view.project.status) && openProjectTasks(view.project).length) {
      ask(at.current, edits);
      return Promise.resolve(false);
    }
    return queued(async () => {
      if (edits.some((e) => e.kind === 'set' && e.field === 'name')) await docs.settle();
      const send = async (e: ProjectEdit) => (await apply(await window.nv.projects.edit(at.current, e, version.current))).words;
      const ok = await runEditBatch({
        edits,
        words,
        apply: send,
        rollbackOne: () => back(1),
        undoAll: () => (edits.length === 1 ? step(false) : void queued(() => back(edits.length).then(() => toast('Put back as it was.'), showError))),
      });
      if (!ok) void load();
      return ok;
    });
  };

  const today = todayDay();
  const hub = useMemo(() => (view ? hubModel({ project: view.project, props: view.props, today, ...(near?.me ? { me: near.me } : {}), connected: near?.elsewhere ?? [] }) : null), [view, today, near]);
  return { view, files, error, canEdit, hub, today, edit, step, take, load, readFiles, agents };
}

export type ProjectApi = ReturnType<typeof useProject>;
