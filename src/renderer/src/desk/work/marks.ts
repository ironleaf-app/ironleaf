// What is marked on a task, in words: how far along it is, that it repeats, how pressing it is, what it waits on, when
// it may start.

import { dueDayWords, isoOf, midDay, plainDay } from '../../../../shared/hub';
import { waitingOn } from '../../../../shared/task-deps';
import { readTaskRepeat, repeatBadge } from '../../../../shared/task-plan';
import { itsWords, type Priority, type VaultTask } from '../../../../shared/tasks';
import { plural } from '../../../../shared/words';

export type Step = 'todo' | 'doing' | 'done';
export const STEPS: readonly [Step, string][] = [['todo', 'To do'], ['doing', 'Doing'], ['done', 'Done']];
export const PRESSING: readonly [Priority | null, string][] = [['highest', 'Most pressing'], ['high', 'Pressing'], ['medium', 'In between'], ['low', 'Can wait'], [null, 'Not marked']];
/** The one of those a task is under. */
export const pressingOf = (t: VaultTask): Priority | null => (t.priority === 'lowest' ? 'low' : t.priority ?? null);
const cap = (s: string) => s.charAt(0).toLocaleUpperCase('en-AU') + s.slice(1);

export { itsWords };

export function repeatWords(t: VaultTask): string[] {
  const today = isoOf(Date.now());
  const repeat = readTaskRepeat(t.text);
  const on = t.done ? [] : waitingOn(t.text);
  return [
    t.priority && t.priority !== 'medium' ? PRESSING.find(([p]) => p === pressingOf(t))![1] : '',
    repeat ? cap(repeatBadge(repeat)) : t.repeats ? 'Repeats' : '',
    on.length ? `Waits on ${on.length === 1 ? `“${itsWords(on[0].words)}”` : plural(on.length, 'task')}` : '',
    t.someday ? 'Some day' : '',
    t.start && t.start > today ? `Starts ${midDay(dueDayWords(t.start, today))}` : '',
    t.scheduled && t.scheduled !== t.due ? `Planned ${midDay(plainDay(t.scheduled, today))}` : '',
  ].filter(Boolean);
}
