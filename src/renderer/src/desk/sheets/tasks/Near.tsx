// A task as a thing, beside the list, board or month it is on: its words, how far along it is, its day, who has it, how
// pressing it is and when it is planned, each changed there; its parts to tick, what it waits on and what waits on it, and
// the lines round it in its note.

import { useEffect, useMemo, useRef, useState } from 'react';
import { finishedDays, waitersBy, waitersOf } from '../../../../../shared/task-days';
import { waitingOn } from '../../../../../shared/task-deps';
import { roundTask, type Round } from '../../../../../shared/task-near';
import { boardStatus, DEFAULT_FILTER, type VaultTask } from '../../../../../shared/tasks';
import { TaskWords } from '../../../components/LinkParts';
import { openMenu } from '../../../components/Menu';
import { isEnterKey } from '../../../lib/enterKey';
import { renderMarkdown } from '../../../lib/markdownRender';
import * as A from '../../../state/actions';
import { openPersonByName } from '../../../state/openRef';
import { showError, useApp } from '../../../state/store';
import { Bricks } from '../../kit/figures';
import { Btn, PickOne, Tick, Tool, Word } from '../../kit/parts';
import { dayLine } from '../../words';
import { noteWords, Words } from '../../work/JobRows';
import { useJobs, type Job, type JobsApi } from '../../work/jobs';
import { itsWords, pressingOf, repeatWords, STEPS } from '../../work/marks';
import { saidTitle } from '../../work/notes';
import { usePast } from '../../work/past';
import { planMenu } from '../../work/plan';
import { shortDay } from '../meeting/say';
import { spotOf } from './along';
import { isLateJob, nameOf, Place, Pressing, pressingWords, When, Whose } from './bits';

const ALL = { ...DEFAULT_FILTER, status: 'all' as const };

/** The task on a line, followed when lines written above it have moved it. */
function useFound(jobs: readonly Job[] | null, path: string, line: number): Job | null {
  const had = useRef({ spot: '', text: '' });
  return useMemo(() => {
    const spot = `${path}:${line}`;
    const at = jobs?.find((j) => spotOf(j) === spot);
    const was = had.current.spot === spot ? had.current.text : '';
    const now = was && at?.t.text !== was ? (jobs?.find((j) => j.t.path === path && j.t.text === was) ?? at) : at;
    had.current = { spot, text: now?.t.text ?? was };
    return now ?? null;
  }, [jobs, path, line]);
}

/** One of the tasks that hang on this one: ticked here, or pressed to see it instead. */
function One({ job, api, onShow }: { job: Job; api: JobsApi; onShow(j: Job): void }) {
  const done = api.ticked.get(job.t.key) ?? job.t.done;
  return (
    <li data-done={done || undefined}>
      <Tick on={done} name={`${done ? 'Not done' : 'Done'}: ${nameOf(job)}`} disabled={!api.canEdit} onChange={(on) => api.tick(job.t, on)} />
      <button type="button" onClick={() => onShow(job)}>{nameOf(job)}</button>
      {!done && job.t.due && <time dateTime={job.t.due} data-late={isLateJob(job) || undefined}>{shortDay(job.t.due, api.today)}</time>}
    </li>
  );
}

function AddPart({ of, api }: { of: VaultTask; api: JobsApi }) {
  const [typed, setTyped] = useState('');
  const add = () => {
    setTyped('');
    void window.nv.tasks.addPart(of.path, of.line, of.text, typed).then(api.reload, (e) => (setTyped(typed), showError(e)));
  };
  return <input className="tk-part-add" value={typed} placeholder="Add a part" aria-label={`A new part of ${of.words}`} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => (e.key === 'Escape' && typed ? (e.stopPropagation(), setTyped('')) : isEnterKey(e) && typed.trim() && (e.preventDefault(), add()))} />;
}

export function NearTask({ path, line, onShow, onClose }: { path: string; line: number; onShow(at: { path: string; line: number }): void; onClose?(): void }) {
  const api = useJobs(ALL);
  const job = useFound(api.jobs, path, line);
  const [writing, setWriting] = useState('');
  const mtime = useApp((s) => s.byPath.get(path)?.mtime);
  const [round, setRound] = useState<Round & { spot?: string }>({ under: '', lines: [] });
  const at = job?.t.line;
  useEffect(() => {
    if (at === undefined) return;
    let live = true;
    void window.nv.notes.read(path).then((text) => live && setRound({ ...roundTask(text, at), spot: `${path}:${at}` }), () => undefined);
    return () => void (live = false);
  }, [path, at, mtime]);
  const past = usePast();
  const waiters = useMemo(() => waitersBy(api.data?.tasks ?? []), [api.data]);
  if (!job) return null;

  const { t } = job;
  const spot = spotOf(job);
  const done = api.ticked.get(t.key) ?? t.done;
  const all = api.jobs!;
  const show = (j: Job) => onShow({ path: j.t.path, line: j.t.line });
  const parts = all.filter((j) => j.t.path === path && j.t.parentLine === t.line);
  const doneOn = done ? finishedDays([t], past?.finished ?? []).get(t.key) : undefined;
  const above = t.parentLine === undefined ? undefined : all.find((j) => j.t.path === path && j.t.line === t.parentLine);
  const on = done ? [] : waitingOn(t.text);
  const held = waitersOf(t.text, waiters).flatMap((w) => all.find((j) => j.t.key === w.key) ?? []);
  const pressing = pressingOf(t);
  const plan = repeatWords(t).filter((w) => w !== (pressing && pressingWords(pressing)) && !w.startsWith('Waits'));
  const note = noteWords(job);
  const also = [...new Set((t.sources ?? []).map((s) => s.path))].filter((p) => p !== path);
  return (
    <div className="tk-look">
      <header>
        <Tick on={done} name={`${done ? 'Not done' : 'Done'}: ${nameOf(job)}`} disabled={!api.canEdit} onChange={(to) => api.tick(t, to)} />
        {writing === spot ? <Words job={job} api={api} done={() => setWriting('')} /> : <button type="button" className="d-look-name" data-long={nameOf(job).length > 90 || undefined} title="Change the words" disabled={!api.canEdit} onClick={() => setWriting(spot)}><TaskWords shown={nameOf(job)} written={t.words} from={path} /></button>}
        {onClose && <Tool icon="close" name="Close" onClick={onClose} />}
      </header>
      {above && <p>Part of <Word onClick={() => show(above)}>{nameOf(above)}</Word></p>}
      {api.canEdit && !t.reminder && <PickOne name="How far along" of={STEPS.map(([id, label]) => ({ id, label }))} value={done ? 'done' : boardStatus(t)} onChange={(step) => (step === 'done' ? !done && api.tick(t, true) : api.setStep([job], step))} />}
      <dl>
        {(!done || doneOn) && <><dt>{done ? 'Done' : 'When'}</dt><dd><When job={job} api={api} done={doneOn} /></dd></>}
        <dt>Who</dt>
        <dd><Whose job={job} api={api} words /></dd>
        {job.waitsFor && <><dt>Waits on</dt><dd><button type="button" className="g-press" title={`Everything about ${job.waitsFor}`} onClick={() => void openPersonByName(job.waitsFor!)}>{job.waitsFor}</button></dd></>}
        {(!done || pressing) && <><dt>How pressing</dt><dd><Pressing job={job} api={api} /></dd></>}
        {!done && !t.reminder && api.canEdit && (
          <><dt>Planned</dt><dd><button type="button" className="g-press" data-none={!plan.length || undefined} title="Repeat it, put it off, say how long it takes" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, planMenu(t, api))}>{plan.join(', ') || 'Nothing set'}</button></dd></>
        )}
        <dt>{t.project ? 'Project' : 'Note'}</dt>
        <dd><Place job={job} /></dd>
      </dl>
      {(parts.length > 0 || (!done && !above && !t.reminder && api.canEdit)) && (
        <section>
          <h3>Parts{parts.length > 0 && <><Bricks done={parts.filter((p) => p.t.done).length} open={parts.filter((p) => !p.t.done).length} most={10} /><span>{t.parts?.done ?? 0} of {t.parts?.total ?? parts.length} done</span></>}</h3>
          {parts.length > 0 && <ul>{parts.map((p) => <One key={p.t.key} job={p} api={api} onShow={show} />)}</ul>}
          {!done && api.canEdit && <AddPart key={spot} of={t} api={api} />}
        </section>
      )}
      {on.length > 0 && (
        <section>
          <h3>It waits on</h3>
          <ul>{on.map((w) => ((j) => (j ? <One key={w.id} job={j} api={api} onShow={show} /> : <li key={w.id}><button type="button" onClick={() => A.openAtLine(w.path, w.line)}>{itsWords(w.words)}</button></li>))(all.find((x) => x.t.path === w.path && x.t.line === w.line)))}</ul>
        </section>
      )}
      {held.length > 0 && (
        <section>
          <h3>{held.length === 1 ? 'This waits on it' : `These ${held.length} wait on it`}</h3>
          <ul>{held.slice(0, 6).map((j) => <One key={j.t.key} job={j} api={api} onShow={show} />)}</ul>
        </section>
      )}
      {round.lines.length > 0 && round.spot === spot && (
        <section>
          <h3>In {note}{round.under && `, under “${round.under}”`}</h3>
          <div className="markdown" inert dangerouslySetInnerHTML={{ __html: renderMarkdown(round.lines.map(dayLine).join('\n'), { from: path, interactive: false }) }} />
        </section>
      )}
      {also.length > 0 && <p>Also written in {also.map((s, i) => <span key={s}>{i > 0 && (i === also.length - 1 ? ' and ' : ', ')}<button type="button" className="d-link" onClick={(e) => A.openPath(s, { where: A.whereOf(e) })}>{saidTitle(A.titleOf(s))}</button></span>)}.</p>}
      <footer>
        <Btn onClick={(e) => A.openAtLine(path, t.line, A.whereOf(e))}>Open its note</Btn>
        <Btn kind="quiet" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, api.menu(job, { change: () => setWriting(spot) }))}>More</Btn>
      </footer>
    </div>
  );
}
