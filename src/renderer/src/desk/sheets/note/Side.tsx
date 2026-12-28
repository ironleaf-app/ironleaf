// What a note holds, on a slip beside it: its own tasks, ticked there; the people and meetings in it; links still to be
// written; the canvases it is on. A part with nothing in it is not there, nor is the slip when none is. A project's page
// (`whole`) has its tasks, people and meetings from every note on it, so its slip doesn't count its own over again.

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { partsOf } from '../../../../../shared/note-side';
import { DEFAULT_FILTER, type TaskFilter } from '../../../../../shared/tasks';
import type { OutgoingLink } from '../../../../../shared/types';
import { Icon } from '../../../components/Icon';
import { openMenu } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { useApp } from '../../../state/store';
import { Run, Who } from '../../kit/figures';
import { type Job, useJobs } from '../../work/jobs';
import { saidTitle } from '../../work/notes';
import { dayWords } from '../../words';
import { StepLine } from '../projects/bits';

const EVERY: TaskFilter = { ...DEFAULT_FILTER, status: 'all' };
const MOST = 6;
const DAY = /^(\d{4}-\d{2}-\d{2})/;

function Held({ name, say, children }: { name: string; say?: string; children: ReactNode }) {
  return (
    <section aria-label={name}>
      <h3>{name}{say && <span>{say}</span>}</h3>
      {children}
    </section>
  );
}

/** The first few of a list, and the rest a press away. */
function Few<T>({ of, children }: { of: readonly T[]; children(one: T): ReactNode }) {
  const [all, setAll] = useState(false);
  return (
    <>
      {of.slice(0, all || of.length <= MOST + 1 ? undefined : MOST).map(children)}
      {!all && of.length > MOST + 1 && <button type="button" className="n-side-more" onClick={() => setAll(true)}>All {of.length}</button>}
    </>
  );
}

function Tasks({ path }: { path: string }) {
  const api = useJobs(EVERY);
  const jobs = useMemo(() => (api.jobs ?? []).filter((j) => j.t.path === path), [api.jobs, path]);
  if (!jobs.length) return null;
  const isDone = (j: Job) => api.ticked.get(j.t.key) ?? j.t.done;
  const done = jobs.filter(isDone).length;
  const said = done === jobs.length ? `all ${done} done` : done ? `${done} of ${jobs.length} done` : `${jobs.length}`;
  return (
    <Held name="To do" say={said}>
      {jobs.length > 1 && done > 0 && <Run part={done / jobs.length} tone="ok" name="Its tasks done" />}
      <Few of={jobs.filter((j) => !j.t.done)}>
        {(j) => (
          <div key={j.t.key} className="n-side-task" onContextMenu={(e) => { e.preventDefault(); openMenu(e, api.menu(j)); }}>
            <StepLine job={j} api={api} />
            {j.who && <Who name={j.who} size="small" />}
          </div>
        )}
      </Few>
    </Held>
  );
}

export function Side({ path, whole }: { path: string; whole?: boolean }) {
  const revision = useApp((s) => s.revision);
  const byPath = useApp((s) => s.byPath);
  const canEdit = useApp((s) => s.canEdit);
  const [found, setFound] = useState<{ path: string; links: OutgoingLink[]; on: { path: string; title: string }[] } | null>(null);
  useEffect(() => {
    let live = true;
    const timer = setTimeout(async () => {
      const [links, on] = await Promise.all([window.nv.index.outgoing(path).catch(() => []), window.nv.omni.canvasesHolding(path).catch(() => [])]);
      if (live) setFound({ path, links, on });
    }, 120);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [path, revision]);
  const at = found?.path === path ? found : null;
  const { people, meetings, unwritten } = useMemo(() => partsOf(at?.links ?? [], (p) => byPath.get(p)?.props), [at, byPath]);
  const open = (p: string) => (e: React.MouseEvent) => A.openPath(p, { where: A.whereOf(e) });
  const role = (p: string) => {
    const said = byPath.get(p)?.props?.role;
    return typeof said === 'string' ? said : '';
  };
  const met = (p: string) => {
    const note = byPath.get(p);
    const day = DAY.exec(String(note?.props?.date ?? ''))?.[1] ?? DAY.exec(note?.title ?? '')?.[1];
    return day ? dayWords(day) : '';
  };
  const said = (p: string) => saidTitle(byPath.get(p)?.title ?? A.titleOf(p));
  return (
    <section className="n-side" aria-label="In this note">
      {!whole && <Tasks path={path} />}
      {!whole && people.length > 0 && (
        <Held name="People">
          <Few of={people}>{(p) => <button key={p} type="button" className="n-side-row" onClick={open(p)}><Who name={said(p)} size="small" /><span>{said(p)}{role(p) && <small>{role(p)}</small>}</span></button>}</Few>
        </Held>
      )}
      {!whole && meetings.length > 0 && (
        <Held name="Meetings">
          <Few of={meetings}>{(p) => <button key={p} type="button" className="n-side-row" onClick={open(p)}><span>{said(p)}</span>{met(p) && <small>{met(p)}</small>}</button>}</Few>
        </Held>
      )}
      {at && at.on.length > 0 && (
        <Held name="On a canvas">
          <Few of={at.on}>{(c) => <button key={c.path} type="button" className="n-side-row" onClick={open(c.path)}><Icon name="canvas" size={14} /><span>{c.title}</span></button>}</Few>
        </Held>
      )}
      {unwritten.length > 0 && (
        <Held name="Not written yet" say={String(unwritten.length)}>
          <Few of={unwritten}>{(name) => <button key={name} type="button" className="n-side-row" data-new disabled={!canEdit} title={`Write “${A.titleOf(name)}”`} onClick={(e) => void A.openLink(name, path, A.whereOf(e))}><Icon name="plus" size={14} /><span>{A.titleOf(name)}</span></button>}</Few>
        </Held>
      )}
    </section>
  );
}
