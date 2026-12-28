// The columns tasks can stand in: how far along they are, when they are due, where they are written, who does them, how
// pressing they are. Each says what putting a task in it changes on the task's line.

import { isoOf } from '../../../../shared/hub';
import { dayGiven, doneLately, partOf, type TaskPart } from '../../../../shared/task-days';
import { boardStatus, setTaskDue, setTaskMark, setTaskPriority } from '../../../../shared/tasks';
import { BOX, type Facts, type Job } from './jobs';
import { PRESSING, pressingOf, STEPS } from './marks';

export type By = 'status' | 'when' | 'project' | 'person' | 'priority';
export type RowsBy = '' | 'person' | 'project';
export const BYS: Record<By, string> = { status: 'How far along', when: 'When it is due', project: 'Project', person: 'Who does it', priority: 'How pressing' };

export interface Column {
  key: string;
  label: string;
  jobs: Job[];
  /** Done more than a week ago: kept back until asked for. */
  older?: Job[];
  /** What a task put here becomes; null where work only ends up by itself. */
  facts: Facts | null;
  /** The note a new one is written in, when it isn't today's. */
  note?: string;
}

export const NO_ONE = 'No one named';
export const NO_PROJECT = 'No project';
export const whoOf = (j: Job): string => j.info.owner?.trim() || NO_ONE;
export const projectOf = (j: Job): string => j.t.projectName?.trim() || NO_PROJECT;

/** Names with their jobs, the most first and those with none last. */
function named(jobs: readonly Job[], nameOf: (j: Job) => string, none: string): [string, Job[]][] {
  const by = new Map<string, Job[]>([[none, []]]);
  for (const j of jobs) by.set(nameOf(j), [...(by.get(nameOf(j)) ?? []), j]);
  return [...by].sort(([a, x], [b, y]) => Number(a === none) - Number(b === none) || y.length - x.length || a.localeCompare(b));
}

/** `doneOn`: the day each finished one was, by its key. Where nobody knows it, the day its note last changed serves. */
export function columnsFor(by: By, jobs: readonly Job[], today: string, doneOn?: ReadonlyMap<string, string>): Column[] {
  const open = jobs.filter((j) => !j.t.done);
  if (by === 'when') {
    const days: [TaskPart, string][] = [['late', 'Late'], ['today', 'Today'], ['week', 'The next seven days'], ['later', 'Later'], ['none', 'No day']];
    // What is long past stands with the late.
    const at = (j: Job) => ((p) => (p === 'stale' ? 'late' : p))(partOf({ done: j.t.done, due: j.t.due, text: j.t.text, group: j.info.group }, today));
    return days.map(([key, label]) => {
      const due = dayGiven(key, today);
      return { key, label, jobs: open.filter((j) => at(j) === key), facts: due === undefined ? null : { due } };
    });
  }
  if (by === 'person') return named(open, whoOf, NO_ONE).map(([label, own]) => ({ key: label.toLowerCase(), label, jobs: own, facts: { who: label === NO_ONE ? '' : label } }));
  if (by === 'project') return named(open, projectOf, NO_PROJECT).filter(([, own]) => own.length).map(([label, own]) => ({ key: own[0].t.project ?? '', label, jobs: own, facts: {}, note: own[0].t.project ?? undefined }));
  if (by === 'priority') return PRESSING.map(([pressing, label]) => ({ key: pressing ?? 'none', label, jobs: open.filter((j) => pressingOf(j.t) === pressing), facts: { pressing } }));
  const { lately, before } = doneLately(jobs.filter((j) => j.t.done), (j) => doneOn?.get(j.t.key) ?? (j.t.mtime ? isoOf(j.t.mtime) : today), today);
  return STEPS.map(([step, label]) => (step === 'done' ? { key: step, label, jobs: lately, older: before, facts: { step } } : { key: step, label, jobs: open.filter((j) => boardStatus(j.t) === step), facts: { step } }));
}

/** What a task becomes in a column, and in a row of one person's: nothing when it is there already. */
export function becomes(job: Job, column: Column | null, who?: string): Facts {
  const { due, ...facts } = column && !column.jobs.includes(job) && !column.older?.includes(job) ? (column.facts ?? {}) : {};
  return { ...facts, ...(due !== undefined && !job.t.reminder && { due }), ...(who !== undefined && whoOf(job) !== who && { who: who === NO_ONE ? '' : who }) };
}

/** A new task's line with those facts already on it. */
export function lineFor(words: string, { step, due, who, pressing }: Facts): string {
  let line = `- [ ] ${words}${who ? ` @${who}` : ''}`;
  if (pressing) line = setTaskPriority(line, pressing);
  if (due) line = setTaskDue(line, due);
  return setTaskMark(line, BOX[step ?? 'todo']);
}

/** What a task is known by in a column's order: its day, its person and its marks may change as it is moved. */
export const spotOf = (j: Job): string => `${j.t.path}\n${j.info.title || j.t.words}`;

/** A column's jobs in the order they were put in; what has come since keeps its own place after them. */
export function inOrder(jobs: readonly Job[], order: readonly string[] | undefined): Job[] {
  if (!order?.length) return [...jobs];
  const at = new Map(order.map((k, i) => [k, i]));
  return jobs.toSorted((a, b) => (at.get(spotOf(a)) ?? order.length) - (at.get(spotOf(b)) ?? order.length));
}
