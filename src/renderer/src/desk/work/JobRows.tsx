// Tasks as a list: tick, words, where it is written, when it is due. The keys do the rest: x ticks, S puts it off to
// tomorrow, M to Monday, T brings it to today, D offers the days, F2 changes the words, Enter opens the note.

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { minutesWords } from '../../../../shared/task-plan';
import { taskKeyAction, triageDay } from '../../../../shared/task-keys';
import { TaskWords } from '../../components/LinkParts';
import { openMenu } from '../../components/Menu';
import { repeatWords } from './marks';
import * as A from '../../state/actions';
import { dailyPageTitle } from '../../../../shared/notes-list';
import { keysFree } from '../kit/keys';
import { Row, Rows, Tick } from '../kit/parts';
import { setGlance } from '../glance';
import { whenWords, type Job, type JobsApi } from './jobs';

/** The note a task is written in, and where that is, as a person says it. */
export const noteWords = (job: Job): string => dailyPageTitle(job.t.title) || job.t.title.replace(/^\d{4}-\d{2}-\d{2}[ _-]+/, '');
export const whereWords = (job: Job): string => job.t.projectName ?? noteWords(job);

/** What is known about a task besides its words and its day. */
export function jobFacts({ t, info, who }: Job, where: string): ReactNode[] {
  return [
    where && <span key="where">{where}</span>,
    who && <button key="who" type="button" className="d-who" onClick={(e) => (e.stopPropagation(), void import('../../state/openRef').then((m) => m.openPersonByName(info.owner!)))}>{who}</button>,
    ...repeatWords(t).map((m) => <span key={m} data-tone={m.startsWith('Waits') ? 'warn' : undefined}>{m}</span>),
    t.parts && <span key="parts">{t.parts.done} of {t.parts.total} parts</span>,
    t.length && <span key="long">About {minutesWords(t.length)}</span>,
    t.sources && t.sources.length > 1 && <span key="twice">Written in {t.sources.length} notes</span>,
  ].filter(Boolean);
}

/** The keys of the task that has them: X done, S tomorrow, M Monday, T today, D the days, F2 its words. Whether it was
 *  one of them, and which. */
export function jobKey(e: KeyboardEvent, job: Job, api: JobsApi, change: () => void): string | null {
  const at = e.target as HTMLElement;
  if (at.closest('input, textarea, select, [contenteditable]')) return null;
  const act = e.key === 'F2' ? 'words' : taskKeyAction(e.key, { ctrl: e.ctrlKey, meta: e.metaKey, alt: e.altKey });
  if (!act || act === 'down' || act === 'up' || (act === 'tick' && at.closest('.d-tick'))) return null;
  e.preventDefault();
  if (!api.canEdit) return null;
  if (act === 'words') change();
  else if (act === 'day') openMenu(at, api.days([job.t]));
  else if (act === 'tick') api.tick(job.t, !(api.ticked.get(job.t.key) ?? job.t.done));
  else api.setDue([job.t], triageDay(act, api.today));
  return act;
}

export function JobRow({ job, api, where = true, more, picked, editing, onEdit, glance }: { job: Job; api: JobsApi; where?: boolean; more?: ReactNode; picked?: { on: boolean; press(shift: boolean): void }; editing?: boolean; onEdit(on: boolean): void; glance?: string }) {
  const { t, info } = job;
  const done = api.ticked.get(t.key) ?? t.done;
  const facts = [...(more && !done ? [more] : []), ...jobFacts(job, where ? whereWords(job) : '')];
  return (
    <Row
      name={editing ? <Words job={job} api={api} done={() => onEdit(false)} /> : <TaskWords shown={info.title || t.words} written={t.words} from={t.path} />}
      facts={facts.length ? facts : undefined}
      aside={whenWords(job, api.today) || undefined}
      late={!done && (info.group === 'late' || info.group === 'stale')}
      done={done}
      on={picked?.on}
      tick={<Tick on={done} name={`${done ? 'Not done' : 'Done'}: ${info.title || t.words}`} disabled={!api.canEdit} onChange={(on) => api.tick(t, on)} />}
      onOpen={(e) => {
        if (editing) return;
        if (picked && (e.shiftKey || e.ctrlKey)) return picked.press(e.shiftKey);
        A.openAtLine(t.path, t.line, e.button === 1 || e.ctrlKey || e.metaKey ? 'beside' : 'current');
      }}
      onNear={glance ? () => setGlance(glance, { path: t.path, line: t.line }) : undefined}
      menu={() => [...(picked ? [{ label: picked.on ? 'Take off the pile' : 'Choose', icon: 'check' as const, hint: 'Ctrl+click', run: () => picked.press(false) }, { separator: true as const }] : []), ...api.menu(job, { change: () => onEdit(true) })]}
      data={{ 'data-key': t.key }}
    />
  );
}

/** Its words, changed where they stand: Enter keeps them, Escape puts them back. */
export function Words({ job, api, done }: { job: Job; api: JobsApi; done(): void }) {
  const [words, setWords] = useState(() => api.wordsOf(job.t));
  const kept = useRef(false);
  const end = (keep: boolean) => {
    if (kept.current) return;
    kept.current = true;
    if (keep) api.setWords(job.t, words);
    done();
  };
  return (
    <input
      className="d-inplace"
      value={words}
      autoFocus
      aria-label="The task’s words"
      onChange={(e) => setWords(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onBlur={() => end(true)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) end(true);
        else if (e.key === 'Escape') end(false);
      }}
    />
  );
}

/** A run of tasks. `limit` shows that many and offers the rest. */
export function Jobs({ jobs, api, name, where, more, limit, picked, onPick, glance }: { jobs: readonly Job[]; api: JobsApi; name: string; /** Whether to say the note each is written in. */ where?: boolean | ((job: Job) => boolean); /** One thing more to say of one, before the rest. */ more?(job: Job): ReactNode; limit?: number; picked?: ReadonlySet<string>; onPick?(key: string, shift: boolean): void; glance?: string }) {
  const [all, setAll] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const next = useRef<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const shown = all || !limit || jobs.length <= limit + 1 ? jobs : jobs.slice(0, limit);
  const rows = () => [...(root.current?.querySelectorAll<HTMLElement>('.d-row[data-key]') ?? [])];
  const focus = (row?: HTMLElement) => row?.querySelector<HTMLElement>('.d-row-main')?.focus();
  // After a row moves or goes, the one below takes its place, so a pile is worked through without the mouse.
  useEffect(() => {
    const key = next.current;
    if (!key) return;
    next.current = null;
    if (keysFree(root.current)) focus(rows().find((r) => r.dataset.key === key));
  }, [jobs]);
  const onKeyDown = (e: KeyboardEvent) => {
    const list = rows();
    const at = list.findIndex((r) => r.contains(document.activeElement));
    const job = shown.find((j) => j.t.key === list[at]?.dataset.key);
    if (!job) return;
    if ((e.key === 'j' || e.key === 'k') && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target as HTMLElement).closest('input')) return e.preventDefault(), focus(list[at + (e.key === 'j' ? 1 : -1)]);
    const did = jobKey(e, job, api, () => setEditing(job.t.key));
    if (!did || did === 'words' || did === 'day') return;
    next.current = list[at + 1]?.dataset.key ?? list[at - 1]?.dataset.key ?? null;
    if (did === 'tick') focus(list[at + 1]);
  };
  return (
    <div ref={root} onKeyDown={onKeyDown}>
      <Rows name={name}>
        {shown.map((job) => (
          <JobRow
            key={job.t.key}
            job={job}
            api={api}
            where={typeof where === 'function' ? where(job) : where}
            more={more?.(job)}
            glance={glance}
            editing={editing === job.t.key}
            onEdit={(on) => setEditing(on ? job.t.key : null)}
            picked={onPick ? { on: !!picked?.has(job.t.key), press: (shift) => onPick(job.t.key, shift) } : undefined}
          />
        ))}
      </Rows>
      {shown.length < jobs.length && <button type="button" className="d-btn d-rows-more" data-kind="quiet" onClick={() => setAll(true)}>All {jobs.length}</button>}
    </div>
  );
}
