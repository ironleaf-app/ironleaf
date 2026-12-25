// SPDX-License-Identifier: AGPL-3.0-or-later
// A team's week as its page draws it: who has how much, the notes that changed, and a task that goes from one to another.

import type { TeamsMemberView } from '../main/teams/view';
import { reassignTaskLine, teamTasksByPerson, type TeamTaskItem, type TimelineDayGroup, type TimelineEntry } from './biz-team-helpers';
import { whoAndWait } from './task-days';
import { setTaskWho, splitTaskRest, taskEditableRest } from './tasks';
import { teamMark, teamPerson } from './team-people';

export type LoadPart = 'late' | 'week' | 'later';
/** Late, due in the next seven days, or after that and with no day at all. */
export const partOfLoad = (t: Pick<TeamTaskItem, 'late' | 'dueThisWeek'>): LoadPart => (t.late ? 'late' : t.dueThisWeek ? 'week' : 'later');

export interface TeamLoad {
  /** Their account, or '' for what nobody has yet. */
  id: string;
  member: TeamsMemberView | null;
  /** In the order given: `teamOpenTasks` has the late ones first, then by day. */
  tasks: TeamTaskItem[];
  count: Record<LoadPart, number>;
}
/** Everybody with what they have on, in the team's own order; what nobody has stands last, when there is any. */
export function teamLoad(open: readonly TeamTaskItem[], members: readonly TeamsMemberView[]): TeamLoad[] {
  return teamTasksByPerson(open, members).map(({ member, tasks }) => {
    const count = { late: 0, week: 0, later: 0 };
    for (const t of tasks) count[partOfLoad(t)]++;
    return { id: member?.accountId ?? '', member, tasks, count };
  });
}

export interface ChangedNote extends Omit<TimelineEntry, 'who'> {
  /** Everybody who changed it in that time, the last one first. */
  who: string[];
  times: number;
}
/** Each note once, as it last changed, however many times it did. */
export function changedNotes(days: readonly TimelineDayGroup[], from = 0): ChangedNote[] {
  const by = new Map<string, ChangedNote>();
  for (const { who, ...entry } of days.flatMap((d) => d.items)) {
    if (entry.at < from) continue;
    const key = entry.path.normalize('NFC').toLowerCase();
    const had = by.get(key);
    if (!had) by.set(key, { ...entry, who: who ? [who] : [], times: 1 });
    else {
      had.times++;
      if (who && !had.who.includes(who)) had.who.push(who);
    }
  }
  return [...by.values()];
}

/** A task's line given to somebody, or to nobody (''). In a shared space every mark of whoever had it comes off first:
 *  one left behind would still be read as theirs. Whom it waits for is the same whoever has it. */
export function givenLine(line: string, who: string, team: readonly TeamsMemberView[] = []): string {
  const person = who ? teamPerson(team, who) : undefined;
  const { waitsFor } = whoAndWait(splitTaskRest(taskEditableRest(line) ?? '').tail);
  const waiting = waitsFor ? `, waiting on ${waitsFor}` : '';
  // The mark that says whose it is stands last, so the words before it read as they would without one.
  const named = person ? teamMark(person, 'owner').replace(/(?= <!--)/, () => waiting) : who && `${who}${waiting}`;
  return setTaskWho(team.length ? reassignTaskLine(line, null, team) : line, named);
}
