// The facts of a project as they stand on its row, its ticket and its card: each is pressed to change it there.

import type { ReactNode } from 'react';
import { longDay } from '../../../../../shared/hub';
import { plainText } from '../../../../../shared/plain-text';
import type { ProjectEdit } from '../../../../../shared/project-file';
import { isoDay, readDay } from '../../../../../shared/timeline';
import type { ProjectCard } from '../../../../../shared/types';
import { openMenu, type MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { Bricks, dayShort, farWords, Ring, State, type Stands } from '../../kit/figures';
import { Tick } from '../../kit/parts';
import { bared, briefly } from '../../kit/words';
import type { Job, JobsApi } from '../../work/jobs';
import { whenWords } from '../../work/jobs';
import { standingMenu } from './acts';
import { type Card, isMine } from './cards';
import { dayMenu } from './edit';
import { away, cardStanding } from './say';

export type Change = (c: ProjectCard, edits: ProjectEdit[], says?: string) => void;

/** Its own day, and how far off: "6 days late", "Friday 5 March". */
export function dayOfCard(c: ProjectCard, today: number): { words: string; late: boolean } | null {
  const day = readDay(c.due, today);
  if (day === null) return c.due?.trim() ? { words: c.due.trim(), late: false } : null;
  const n = today - day;
  if (n > 0) return { words: `${n} ${n === 1 ? 'day' : 'days'} late`, late: true };
  return { words: day - today < 7 ? `Due ${away(day, today)}` : longDay(isoDay(day), isoDay(today)).replace(/^\S+ /, ''), late: false };
}
export const nextOf = (c: ProjectCard) => plainText(c.nextMine ?? c.next ?? '');

/** The shape and the word a project stands under. */
export function standOf(c: ProjectCard, today: number): { is: Stands; words: string; open: boolean } {
  const s = cardStanding(c, today);
  return { is: s.words === 'Finished' ? 'done' : !s.open ? 'hold' : s.tone === 'none' ? 'ok' : s.tone, words: s.words, open: s.open };
}

export function Far({ c, today, size }: { c: Card; today: number; size?: number }) {
  const s = standOf(c, today);
  const part = c.far?.part ?? null;
  const counted = c.far && !c.far.said ? ` (${c.far.done} of its ${c.far.of} tasks)` : '';
  return <Ring part={part} due={s.open ? c.gone : null} tone={s.is === 'done' ? 'ok' : s.is === 'hold' ? 'none' : s.is} size={size} name={`${c.name}: ${farWords(part, s.open ? c.gone : null)}${counted}`} />;
}

export function Stand({ c, today, change, canEdit }: { c: Card; today: number; change: Change; canEdit: boolean }) {
  const s = standOf(c, today);
  return <State of={s.is} name="Change how it stands" menu={canEdit ? () => standingMenu(c, (edits) => change(c, edits), canEdit) : undefined}>{s.words}</State>;
}

/** The step to do next: the person's own before anybody else's. */
export const stepOf = (c: Card): Job | undefined => c.steps.find(isMine) ?? c.steps[0];

/** Its next step, ticked where it stands. */
export function NextStep({ c, api, day = true }: { c: Card; api: JobsApi; day?: boolean }) {
  const job = stepOf(c);
  if (!job) return c.next && c.steps.length ? <span className="pj-step">{briefly(plainText(c.next), 90)}</span> : <span className="pj-step" data-none>Nothing next is written down</span>;
  return <StepLine job={job} api={api} day={day} brief />;
}
export function StepLine({ job, api, day = true, who, brief }: { job: Job; api: JobsApi; day?: boolean; /** Whose it is, when it isn't the person's own. */ who?: boolean; /** In a column, where a long one is said by its first thought. */ brief?: boolean }) {
  const words = job.info.title || job.t.words;
  const done = api.ticked.get(job.t.key) ?? job.t.done;
  const when = [who ? job.who : '', day ? whenWords(job, api.today) : ''].filter(Boolean).join(', ');
  return (
    <span className="pj-step" data-done={done || undefined}>
      <Tick on={done} name={`${done ? 'Not done' : 'Done'}: ${words}`} disabled={!api.canEdit} onChange={(on) => api.tick(job.t, on)} />
      <span>
        <button type="button" className="g-press" title={brief && words.length > 90 ? words : 'Open it where it is written'} onClick={(e) => A.openAtLine(job.t.path, job.t.line, A.whereOf(e))}>{brief ? briefly(words, 90) : bared(words)}</button>
        {when && <small data-late={job.info.group === 'late' || job.info.group === 'stale' || undefined}>{when}</small>}
      </span>
    </span>
  );
}

/** What is left on it, late first; pressed, Tasks opens on just those. */
export function ToDo({ c }: { c: Card }) {
  // On hold, its tasks are on no list; finished, what was done is the thing to say.
  if (!c.openNext) return /hold|pause/i.test(c.status ?? '') ? null : <span className="pj-none">{c.far?.of ? `All ${c.far.of} done` : 'No tasks'}</span>;
  return (
    <button type="button" className="g-press pj-todo" title="Open its tasks" onClick={(e) => A.openTasks(A.whereOf(e), { project: c.path })}>
      <Bricks late={c.late} open={c.openNext - c.late} most={12} />
      <span>{c.openNext} to do{c.late > 0 && <>, <b>{c.late} late</b></>}</span>
    </button>
  );
}

/** The day it is due and how far off, pressed to give it another. */
export function DueDay({ c, today, change, canEdit }: { c: Card; today: number; change: Change; canEdit: boolean }) {
  const day = readDay(c.due, today);
  const open = standOf(c, today).open;
  const late = open && day !== null && day < today;
  const words: ReactNode = day === null ? c.due?.trim() || (open ? <span className="pj-none">No day yet</span> : null) : <><b>{dayShort(isoDay(day))}{isoDay(day).slice(0, 4) !== isoDay(today).slice(0, 4) && ` ${isoDay(day).slice(0, 4)}`}</b>{open && <small data-late={late || undefined}>{late ? `${today - day} ${today - day === 1 ? 'day' : 'days'} late` : day - today < 2 ? away(day, today) : `${day - today} days left`}</small>}</>;
  const menu = (): MenuItem[] => dayMenu({ today: isoDay(today), had: c.due ?? '', set: (iso) => change(c, [{ kind: 'set', field: 'due', value: iso }]), canEdit });
  return canEdit ? <button type="button" className="g-press pj-due" title="Change the day it is due" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, menu())}>{words}</button> : <span className="pj-due">{words}</span>;
}

/** Who is on it, whoever leads it first. */
export const peopleOf = (c: ProjectCard): string[] => {
  const lead = c.owner?.trim();
  const all = [...(lead ? [lead] : []), ...(c.people ?? [])].map(plainText);
  return all.filter((n, i) => n && all.findIndex((x) => x.toLowerCase() === n.toLowerCase()) === i);
};
