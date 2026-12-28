// The groups a list of tasks stands in: by day, by project, by who has them, by how pressing they are, or, once they are
// done, by the week they were finished. Each open group says what a task written at its foot is given.

import { addDays, longDay, weekOf } from '../../../../../shared/hub';
import { dayGiven, partOf, type TaskAt, type TaskPart } from '../../../../../shared/task-days';
import { groupNoDate } from '../../../components/plan/plan';
import * as A from '../../../state/actions';
import { columnsFor, NO_ONE, NO_PROJECT } from '../../work/columns';
import type { Facts, Job } from '../../work/jobs';
import { saidTitle } from '../../work/notes';
import { datedOf } from './along';
import type { TaskGroup } from './List';

export type GroupBy = 'when' | 'project' | 'person' | 'priority';
export const GROUPED: Record<GroupBy, string> = { when: 'By day', project: 'By project', person: 'By person', priority: 'By how pressing' };
export const PARTS: readonly (readonly [Exclude<TaskPart, 'done'>, string])[] = [
  ['late', 'Late'],
  ['today', 'Today'],
  ['week', 'The next seven days'],
  ['later', 'Later'],
  ['none', 'No day'],
  ['stale', 'From a while back'],
];
/** What the page is narrowed to, as a heading. */
export const atWords = (at: TaskAt, today: string): string => PARTS.find(([id]) => id === at)?.[1] ?? (at === 'far' ? 'Further off' : longDay(at, today));

export interface Asked {
  jobs: readonly Job[];
  at: TaskAt;
  by: GroupBy;
  today: string;
  /** The project a new one goes in: the one the page is narrowed to. */
  project?: string;
}

function split<K>(jobs: readonly Job[], of: (j: Job) => K): Map<K, Job[]> {
  const by = new Map<K, Job[]>();
  for (const j of jobs) ((k) => (by.has(k) ? by.get(k)!.push(j) : by.set(k, [j])))(of(j));
  return by;
}

const dayAdd = (due: string | null | undefined, today: string): string =>
  due === null ? 'Add something with no day yet' : `Add something for ${due === today ? 'today' : due === addDays(today, 1) ? 'tomorrow' : longDay(due!, today)}`;

/** Where each is written, the fullest place first. What stands alone in its note is kept together at the end: a heading
 *  over one line says nothing. */
function byPlace(list: Job[]): NonNullable<TaskGroup['inside']> {
  const places = groupNoDate(list.map((j) => ({ ...j, projectName: j.t.projectName, title: j.t.title })));
  const alone = places.filter((x) => x.items.length === 1).flatMap((x) => x.items);
  const full = places.filter((x) => x.items.length > 1).map((x) => ({ name: saidTitle(x.name), items: x.items as Job[], limit: 5 }));
  return alone.length ? [...full, { name: full.length ? 'One in a note' : '', items: alone, limit: 20 }] : full;
}

export function openGroups({ jobs, at, by, today, project }: Asked): TaskGroup[] {
  const due = dayGiven(at, today);
  if (by !== 'when') {
    const say: Record<Exclude<GroupBy, 'when'>, (label: string) => string> = {
      project: (label) => (label === NO_PROJECT ? 'Add something in no project' : `Add something to ${label}`),
      person: (label) => (label === NO_ONE ? 'Add something of your own' : `Add something for ${label}`),
      priority: (label) => (label === 'Not marked' ? 'Add something, not marked yet' : `Add something under “${label}”`),
    };
    return columnsFor(by, jobs, today).filter((c) => c.jobs.length).map((c) => ({
      id: c.key || 'no',
      label: c.label === NO_ONE ? 'You' : c.label,
      ...(by === 'person' && c.label !== NO_ONE && { who: c.label }),
      jobs: c.jobs,
      ...(due !== undefined && { under: { say: say[by](c.label), facts: { ...c.facts, due } as Facts, project: by === 'project' ? c.note : project } }),
    }));
  }
  const group = (id: string, label: string, list: Job[]): TaskGroup => {
    const to = dayGiven(id, today);
    // Work with no day reads by where it is written, once there is enough of it.
    const inside = id === 'none' && list.length > 8 ? byPlace(list) : undefined;
    return { id, label, jobs: list, inside, limit: id === 'stale' ? 5 : 40, ...(to !== undefined && { under: { say: dayAdd(to, today), facts: { due: to }, project } }) };
  };
  if (at && !PARTS.some(([id]) => id === at)) return [group(at, atWords(at, today), [...jobs])];
  const parts = split(jobs, (j) => partOf(datedOf(j), today));
  // Today is always there: it is where the next thing is written.
  return PARTS.filter(([id]) => (at ? id === at : parts.has(id) || id === 'today')).map(([id, label]) => group(id, label, parts.get(id) ?? []));
}

/** What was done, by the week it was finished: this one first. What nobody saw being ticked stands last. */
export function doneGroups(jobs: readonly Job[], doneOn: (j: Job) => string | undefined, today: string, all: boolean): TaskGroup[] {
  const monday = weekOf(today)[0];
  const week = (j: Job) => ((d) => (!d ? 'unknown' : d >= monday ? 'this' : d >= addDays(monday, -7) ? 'last' : 'before'))(doneOn(j));
  const by = split(jobs, week);
  const newest = (list: Job[]) => list.toSorted((a, b) => (doneOn(b) ?? '').localeCompare(doneOn(a) ?? ''));
  const of = [['this', 'Done this week'], ['last', 'Last week'], ['before', 'Before that'], ['unknown', 'Ticked before Ironleaf kept count']] as const;
  return of.filter(([id]) => (id === 'this' ? true : all) && by.has(id)).map(([id, label]) => ({ id, label, jobs: newest(by.get(id)!), limit: 60 }));
}

/** What a page narrowed to a project, a person or a tag is called. */
export function withinWords(narrow: { project?: string; person?: string; tag?: string }, projects: readonly { path: string; name: string }[]): string {
  if (narrow.project !== undefined) return narrow.project ? (projects.find((p) => p.path === narrow.project)?.name ?? A.titleOf(narrow.project)) : 'No project';
  return narrow.person ? A.titleOf(narrow.person) : narrow.tag ? `#${narrow.tag}` : '';
}
