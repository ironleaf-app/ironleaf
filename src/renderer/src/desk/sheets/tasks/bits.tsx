// The facts of a task as they stand on its row, its ticket and the look beside it: each is pressed to change it there.

import type { MouseEvent, ReactNode } from 'react';
import { minutesWords } from '../../../../../shared/task-plan';
import type { Priority } from '../../../../../shared/tasks';
import { openMenu, type MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { Bricks, Who } from '../../kit/figures';
import { noteWords, whereWords } from '../../work/JobRows';
import { clock, type Job, type JobsApi } from '../../work/jobs';
import { PRESSING, pressingOf, repeatWords } from '../../work/marks';
import { shortDay } from '../meeting/say';

const press = (menu: () => MenuItem[]) => ({ 'aria-haspopup': 'menu' as const, onClick: (e: MouseEvent<HTMLElement>) => (e.stopPropagation(), openMenu(e.currentTarget, menu())) });
export const isLateJob = (j: Job): boolean => !j.t.done && (j.info.group === 'late' || j.info.group === 'stale');
export const nameOf = (j: Job): string => j.info.title || j.t.words;

/** Who has it: a face, or an empty place for one. Pressed, it is given to somebody else. */
export function Whose({ job, api, words }: { job: Job; api: JobsApi; words?: boolean }) {
  if (!job.who && !words && (job.t.done || !api.canEdit)) return null;
  const face = job.who ? <Who name={job.who} size="small" /> : <i className="tk-nobody" />;
  const says = job.who || (words ? 'You' : '');
  const said = job.who ? `${job.who} has it` : 'You have it';
  const inside = <>{face}{says && <span>{says}</span>}</>;
  return api.canEdit && !job.t.done ? <button type="button" className="g-press tk-whose" data-none={!job.who || undefined} title={`${said}. Give it to someone else`} aria-label={`${said}. Give it to someone else`} {...press(() => api.whoMenu([job]))}>{inside}</button> : <span className="tk-whose" title={said}>{inside}</span>;
}

const STROKES: Partial<Record<Priority, number>> = { highest: 3, high: 2, medium: 1 };
/** How pressing, in strokes: three for the most, a dash for what can wait. */
export function Strokes({ of }: { of: Priority | null }) {
  const n = of ? STROKES[of] ?? 0 : 1;
  return <svg className="tk-strokes" data-none={of === null || undefined} width="16" height="14" viewBox="0 0 16 14" aria-hidden="true">{n ? Array.from({ length: n }, (_, i) => <path key={i} d={`M${2.5 + i * 5} 1.5v6.6M${2.5 + i * 5} 11.4v1.2`} />) : <path d="M2 7h8" />}</svg>;
}
export const pressingWords = (p: Priority | null): string => PRESSING.find(([x]) => x === p)![1];
export function Pressing({ job, api }: { job: Job; api: JobsApi }) {
  const p = pressingOf(job.t);
  const inside = <><Strokes of={p} /><span>{p ? pressingWords(p) : 'Mark it'}</span></>;
  if (!api.canEdit || job.t.done) return p ? <span className="tk-pressing">{inside}</span> : null;
  return <button type="button" className="g-press tk-pressing" data-none={p === null || undefined} title="How pressing it is" aria-label={p ? `${pressingWords(p)}. Change how pressing it is` : 'Mark how pressing it is'} {...press(() => api.pressingMenu([job]))}>{inside}</button>;
}

/** The day it is due, its time or how late it is. `held`: a day it is being moved to. */
export function When({ job, api, held, done }: { job: Job; api: JobsApi; held?: string; done?: string }) {
  const { t, info } = job;
  const due = held ?? t.due;
  const late = !held && isLateJob(job) && info.offset !== null ? -info.offset : 0;
  const small = late ? `${late} ${late === 1 ? 'day' : 'days'} late` : t.time && !t.done ? clock(t.time) : '';
  const day = due && shortDay(due, api.today);
  // With no day of its own but one in its words, that one is offered where the day would stand: one press gives it.
  const said = !due && api.canEdit ? api.sayDay(t) : null;
  if (said)
    return <button type="button" className="g-press tk-when" data-said="" title="The day its words give. Press to make it the task’s day" aria-label={`Its words say ${shortDay(said, api.today)}. Make it due then`} onClick={(e) => (e.stopPropagation(), api.giveSaid([t]))} onContextMenu={(e) => (e.preventDefault(), e.stopPropagation(), openMenu(e, api.whenMenu(job)))}><b>{shortDay(said, api.today)}?</b></button>;
  const words = t.done ? (done ? <b>{shortDay(done, api.today)}</b> : null) : due ? <><b>{day}</b>{small && <small data-late={late > 0 || undefined}>{small}</small>}</> : <span>Give it a day</span>;
  if (!words) return null;
  return api.canEdit && !t.done ? <button type="button" className="g-press tk-when" data-held={held ? '' : undefined} data-none={!due || undefined} title={t.reminder ? 'A reminder keeps its own time' : 'Change the day'} aria-label={`${day || 'No day'}${small ? `, ${small}` : ''}. Change the day`} {...press(() => api.whenMenu(job))}>{words}</button> : <span className="tk-when">{words}</span>;
}

/** Its parts, done and still to do. */
export function PartsDone({ job }: { job: Job }) {
  const p = job.t.parts;
  return p ? <span className="tk-parts"><Bricks done={p.done} open={p.total - p.done} most={8} /><span>{p.done} of {p.total}</span></span> : null;
}

/** Where it belongs: its project, else the note it is written in. */
export function Place({ job }: { job: Job }) {
  const { t } = job;
  const words = whereWords(job);
  return <button type="button" className="g-press tk-place" data-note={!t.project || undefined} title={t.project ? 'Open the project' : 'Open the note'} onClick={(e) => (e.stopPropagation(), t.project ? A.openPath(t.project, { where: A.whereOf(e) }) : A.openAtLine(t.path, t.line, A.whereOf(e)))}>{words}</button>;
}

/** What else is on its line, under its words: the task it is a part of, the note it is in when that isn't its project's page,
 *  that it repeats or waits, how long it takes. `folded` are the facts whose columns there is no room for, and `where` what is
 *  said for its place there: nothing, when the heading over it says so already. */
export function underWords(job: Job, { waiting = 0, partOf, folded = true, where = whereWords(job) }: { waiting?: number; partOf?: Job; folded?: boolean; where?: string }): ReactNode[] {
  const { t } = job;
  const p = pressingOf(t);
  const note = noteWords(job);
  return [
    folded && where && <span key="place" data-below="l">{where}</span>,
    partOf && <span key="part">Part of “{nameOf(partOf)}”</span>,
    t.projectName && note !== t.projectName && <span key="note">{note}</span>,
    folded && job.who && <span key="who" data-below="m">{job.who}</span>,
    folded && p && <span key="pressing" data-below="m">{pressingWords(p)}</span>,
    folded && t.parts && <span key="parts" data-below="xl">{t.parts.done} of {t.parts.total} parts</span>,
    ...repeatWords(t).filter((w) => w !== (p && pressingWords(p))).map((w) => <span key={w} data-tone={w.startsWith('Waits') ? 'warn' : undefined}>{w}</span>),
    job.waitsFor && <span key="for" data-tone="warn">Waits on {job.waitsFor}</span>,
    waiting > 0 && <span key="waited" className="tk-waited">{waiting === 1 ? '1 waits on this' : `${waiting} wait on this`}</span>,
    t.length && <span key="long">About {minutesWords(t.length)}</span>,
    t.sources && t.sources.length > 1 && <span key="twice">Written in {t.sources.length} notes</span>,
  ].filter(Boolean);
}
