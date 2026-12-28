// What a meeting changes past its own notes: its project moved along, and the follow-up email, all in pencil under one
// Keep. Each change stands on the words that were said, with the moment they were said to press.

import { useEffect, useMemo, useState } from 'react';
import { keepWords, letterFor, newToIt, type JobChange } from '../../../../../shared/meeting-job';
import { openingWithout } from '../../../../../shared/meeting-opening';
import { splitLineIdentity } from '../../../../../shared/one-task';
import { along, type Along } from '../../../../../shared/pace';
import { plainText } from '../../../../../shared/plain-text';
import { HEALTHS, parseProject } from '../../../../../shared/project-file';
import { stamp } from '../../../../../shared/recorder';
import { DEFAULT_FILTER, type TaskFilter } from '../../../../../shared/tasks';
import { openMenu, type MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { changeJob, workOut, type JobNow } from '../../../state/meetingJob';
import { usePerson } from '../../../state/person';
import { useApp } from '../../../state/store';
import { Run } from '../../kit/figures';
import { Btn, Tick, Word } from '../../kit/parts';
import { useJobs } from '../../work/jobs';
import { dayMenu } from '../projects/edit';
import { CheckThese, type Looks } from './Checks';
import type { MeetingNote } from './note';
import { shortDay } from './say';
import { play } from './sound';

const EVERY: TaskFilter = { ...DEFAULT_FILTER, status: 'all' };
const cap = (s: string) => s.charAt(0).toLocaleUpperCase('en-AU') + s.slice(1);
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const LEVELS = ['low', 'medium', 'high'];

/** The email as it stands: the person's own words, or what the notes say now. */
export function useLetter(m: MeetingNote, job: JobNow['job']): { subject: string; text: string } {
  const me = usePerson();
  const { rec, today } = m;
  // Left out of what is kept, left out of the email.
  const opening = openingWithout(job?.opening ?? '', job?.changes.filter((c) => !c.on) ?? []);
  const drafted = useMemo(() => letterFor({ rec, opening, me: m.about?.me ?? me, today }), [rec, opening, m.about?.me, me, today]);
  return job?.kept?.letter ?? job?.letter ?? drafted;
}

/** Words changed where they stand, kept when the person goes on to something else. */
function Written({ value, name, className, onKeep }: { value: string; name: string; className?: string; onKeep(next: string): void }) {
  const [words, setWords] = useState(value);
  useEffect(() => setWords(value), [value]);
  return (
    <textarea
      className={`pa-words ${className ?? ''}`}
      rows={1}
      value={words}
      aria-label={name}
      onChange={(e) => setWords(e.target.value)}
      onBlur={() => (words.trim() ? words !== value && onKeep(words) : setWords(value))}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') (setWords(value), e.currentTarget.blur());
      }}
    />
  );
}

/** How far along the project was before this meeting, and is once it is kept. The same sums as its own page. */
function useAlong(m: MeetingNote, project: string | null, changes: readonly JobChange[]): { before: Along | null; after: Along | null; done: number; more: number } | null {
  const { jobs } = useJobs(EVERY);
  const revision = useApp((s) => s.revision);
  const [written, setWritten] = useState<{ path: string; progress?: number } | null>(null);
  useEffect(() => {
    if (!project) return;
    let live = true;
    window.nv.notes.read(project).then((text) => live && setWritten({ path: project, progress: parseProject(text, project).progress }), () => undefined);
    return () => void (live = false);
  }, [project, revision]);
  return useMemo(() => {
    if (!project || !jobs || written?.path !== project) return null;
    const others = jobs.filter((j) => j.t.project === project && j.t.path !== m.path);
    const had = { done: others.filter((j) => j.t.done).length, open: others.filter((j) => !j.t.done).length };
    const done = changes.filter((c) => c.on && c.kind === 'done').length;
    // One it had already, given out again, is still the one task.
    const fresh = newToIt(m.rec.actions, others.filter((j) => !j.t.done).map((j) => { const { title, owner } = splitLineIdentity(j.t.words); return { title: plainText(title), who: plainText(owner) }; }));
    const more = fresh.length;
    const mine = fresh.filter((a) => a.done).length;
    const said = changes.find((c) => c.on && c.kind === 'progress');
    return {
      before: along({ progress: written.progress, ...had }),
      after: along({ progress: said ? Number(said.to) : written.progress, done: had.done + done + mine, open: had.open - done + more - mine }),
      done,
      more,
    };
  }, [project, jobs, written, changes, m.path, m.rec.actions]);
}

const percent = (a: Along) => `${Math.round(a.part * 100)}%`;
/** "45% done, from 40%: 2 tasks finished, 3 new ones." */
function alongWords({ before, after, done, more }: NonNullable<ReturnType<typeof useAlong>>): string {
  if (!after) return '';
  const moved = before && percent(before) !== percent(after) ? `, from ${percent(before)}` : '';
  const why = [done && `${many(done, 'task')} finished`, more && `${more} new`].filter(Boolean).join(' and ');
  return `${percent(after)} done${moved}${why ? `. ${cap(why)}${done ? '' : more === 1 ? ' task' : ' tasks'} from this meeting` : ''}.`;
}

function Change({ c, m }: { c: JobChange; m: MeetingNote }) {
  const { path, today, canEdit } = m;
  const change = (patch: { on?: boolean; to?: string; what?: string }) => changeJob(path, { id: c.id, ...patch });
  const rel = c.said ? (m.parts[c.said.part]?.rel ?? null) : null;
  const day = c.kind === 'day' || c.kind === 'date';
  const say = (v: string) => (day ? shortDay(v, today) : c.kind === 'progress' ? `${v}%` : cap(v));
  const pick: MenuItem[] | null = day ? dayMenu({ today, had: '', set: (iso) => iso && change({ to: iso }), canEdit })
    : c.kind === 'health' ? HEALTHS.map((h) => ({ label: cap(h), checked: h === c.to, run: () => change({ to: h }) }))
    : c.kind === 'risk' ? LEVELS.map((l) => ({ label: cap(l), checked: l === c.to, run: () => change({ to: l }) }))
    : null;
  const name = c.kind === 'health' ? 'Where it stands' : c.kind === 'progress' ? 'How far along' : c.kind === 'risk' ? 'A new risk' : c.kind === 'update' ? 'For its log' : c.what;
  const words = c.kind === 'risk' ? c.what : c.kind === 'update' ? c.to : null;
  const to = c.kind === 'risk' ? cap(c.to) : c.kind === 'done' ? 'Done' : say(c.to);
  return (
    <li className="pa-change" data-off={!c.on || undefined}>
      <Tick on={c.on} name={`${c.on ? 'Leave out' : 'Put back'}: ${name}`} disabled={!canEdit} onChange={(on) => change({ on })} />
      <div>
        <p className="pa-what">
          <b>{name}</b>
          {c.kind !== 'update' && (
            <span className="pa-to">
              {c.from && <><s>{say(c.from)}</s>{' '}</>}
              {pick && canEdit ? <button type="button" className="g-press" title={day ? 'Another day' : 'Change it'} onClick={(e) => openMenu(e.currentTarget, pick)}>{to}</button> : <span>{to}</span>}
            </span>
          )}
        </p>
        {words !== null && (canEdit ? <Written name={name} value={words} onKeep={(next) => change(c.kind === 'risk' ? { what: next } : { to: next })} /> : <p className="d-pencil">{words}</p>)}
        {(c.kind === 'health' || (c.kind === 'day' && !c.said)) && c.why && <p className="d-pencil">{c.why}</p>}
        {c.said && (
          <p className="pa-said">
            <q>{c.said.quote}</q>
            {c.said.at !== null && (rel ? <>{' '}<button type="button" className="d-link" title="Hear it" onClick={() => play(rel, c.said!.at!)}>{stamp(c.said.at)}</button></> : <>{' '}<span>{stamp(c.said.at)}</span></>)}
          </p>
        )}
      </div>
    </li>
  );
}

/** Everything the meeting leaves behind, under one Keep. */
export function After({ m, now, looks, title, onKeep, onRub, onOldName }: { m: MeetingNote; now: JobNow; looks: Looks; /** The assistant named the note too. */ title: boolean; onKeep(letter: { subject: string; text: string }): void; onRub(): void; onOldName(): void }) {
  const { path, rec, canEdit } = m;
  const job = now.job!;
  const { project, changes } = job;
  const letter = useLetter(m, job);
  const far = useAlong(m, project?.path ?? null, changes);
  const [whole, setWhole] = useState(false);
  const all = m.about?.all ?? [];
  const on = project ? changes.filter((c) => c.on).length : 0;
  const people = letterFor({ rec, opening: '', me: m.about?.me ?? null, today: m.today }).to;
  const choose = (at: HTMLElement) => openMenu(at, [
    ...all.toSorted((a, b) => a.name.localeCompare(b.name)).map((p) => ({ label: p.name, checked: p.path === project?.path, run: () => void (p.path !== project?.path && workOut(path, { project: p.path })) })),
    ...(project ? [{ separator: true as const }, { label: 'No project', run: () => void workOut(path, { project: null }) }] : []),
  ]);
  const left = [job.error && `The assistant couldn’t say what it changes. ${job.error}`, job.left].filter(Boolean).join(' ');
  return (
    <div className="pa" role="region" aria-label="What this meeting changes">
      <div className="n-bar pp-bar pa-bar" data-pencil>
        <p>In pencil until you keep it: {keepWords({ tasks: rec.actions.length, decisions: rec.decisions.length, changes: on, project: project ? 'the project' : null, letter: true, typed: !m.parts.length })}.</p>
        {title && <Btn kind="quiet" onClick={onOldName}>Put the old name back</Btn>}
        {canEdit && <Btn kind="quiet" onClick={onRub}>Rub it out</Btn>}
        {canEdit && <Btn kind="main" onClick={() => onKeep(letter)}>Keep it all</Btn>}
      </div>
      <CheckThese m={m} looks={looks} />
      <section className="pa-part">
        <header>
          <h2 className="d-sub">{project ? <button type="button" className="g-press" title="Open the project" onClick={(e) => A.openPath(project.path, { where: A.whereOf(e) })}>{project.name}</button> : 'For no project'}</h2>
          {canEdit && all.length > 0 && <button type="button" className="pp-change" aria-haspopup="menu" onClick={(e) => choose(e.currentTarget)}>{project ? 'Another project' : 'Choose its project'}</button>}
        </header>
        {project?.guessed && <p className="pa-note">The note doesn’t say which project it is for. This one fits what was said.</p>}
        {far?.after && (
          <div className="pa-far">
            <Run part={far.after.part} was={far.before?.part} name="How far along it is" />
            <p>{alongWords(far)}</p>
          </div>
        )}
        {left && <p className="pa-note">{left} {job.error && canEdit && <button type="button" className="d-link" onClick={() => void workOut(path, { ...(project ? { project: project.path } : {}) })}>Try again</button>}</p>}
        {project && changes.length > 0 && <ul className="pa-changes">{changes.map((c) => <Change key={c.id} c={c} m={m} />)}</ul>}
        {project && !changes.length && <p className="pa-note">Nothing else was said that changes it.</p>}
      </section>
      <section className="pa-part">
        <header>
          <h2 className="d-sub">Follow-up email</h2>
          {canEdit && job.letter && <button type="button" className="pp-change" onClick={() => changeJob(path, { letter: null })}>Write it from the notes again</button>}
        </header>
        <div className="pa-letter" data-whole={whole || undefined} onFocusCapture={() => setWhole(true)}>
          <p><span>To</span>{people.length ? people.map((p) => (job.emails[p] ? `${p} (${job.emails[p]})` : p)).join(', ') : 'Nobody else is named in the note'}</p>
          <div><span>Subject</span><Written name="Subject" value={letter.subject} onKeep={(subject) => changeJob(path, { letter: { ...letter, subject } })} /></div>
          <Written className="pa-body" name="The email" value={letter.text} onKeep={(text) => changeJob(path, { letter: { ...letter, text } })} />
        </div>
        <p className="pa-note">{!whole && <><Word onClick={() => setWhole(true)}>Read all of it</Word>. </>}Nothing is sent. Once you keep it, open it in your mail or copy it.</p>
      </section>
    </div>
  );
}
