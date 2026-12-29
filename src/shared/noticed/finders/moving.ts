// The thing you keep moving: a job whose day has been put off again and again is not waiting for a better day. It is asked
// about once: smaller, somebody else's, a day that holds, or let go.

import { isOverdue, setTaskDue, setTaskRest, splitTaskRest, taskEditableRest } from '../../tasks';
import { keepDepMarks } from '../../task-deps';
import { addDays } from '../../hub';
import { inWords, plainDay, quote } from '../say';
import { stepKey } from '../plan-story';
import type { Finder, Noticed } from '../types';

/** What its slip is given. */
export interface MovingJob {
  path: string;
  line: number;
  raw: string;
  words: string;
  who: string;
  due: string | null;
  time: string | null;
  times: number;
}
const OFTEN = 5;
const LATE = 3;

export const moving: Finder = {
  id: 'moving',
  name: 'Things you keep putting off',
  find(all) {
    const { today } = all;
    return all.jobs.flatMap((j): Noticed[] => {
      if (j.done || j.repeats || j.reminder || j.someday || /\[\/\]/.test(j.raw.slice(0, 16))) return [];
      const p = all.project(j.project);
      if (p && (p.over || p.resting)) return [];
      const off = all.putOff(j);
      const times = off.length;
      const late = isOverdue(j, today);
      if (times < LATE || (times < OFTEN && !late)) return [];
      const day = j.due ?? j.planned;
      const near = !!day && day <= addDays(today, 3);
      const given: MovingJob = { path: j.path, line: j.line, raw: j.raw, words: j.words, who: j.who, due: j.due, time: j.time, times };
      return [{
        key: `${j.path}\n${stepKey(j.words)}`,
        words: `${quote(j.words)} has been put off ${inWords(times)} times`,
        say: `It was first for ${plainDay(off[0].from, today)}${day ? `, and is now ${late ? 'late' : `for ${plainDay(day, today)}`}` : ''}.`,
        rank: late ? 0.6 : 0.5,
        on: near ? ['today', 'project', 'note'] : ['project', 'note'],
        about: [...new Set([...(j.project ? [j.project] : []), j.path])],
        from: [{ path: j.path, line: j.line, title: p?.name ?? all.note(j.path)?.title ?? '', words: j.words }],
        acts: [{ is: 'slip', label: 'Settle it', slip: 'moving', with: given }, { is: 'open', label: 'Open it', path: j.path, line: j.line }],
      }];
    });
  },
};

/** One line as two or three smaller ones: whoever had it has them all, the first keeps the day, and what waited on the
 *  whole waits on the last. */
export function smaller(raw: string, parts: readonly string[], day: string | null, time: string | null = null): string {
  const was = taskEditableRest(raw) ?? '';
  const { tail } = splitTaskRest(was);
  const own = parts.map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean);
  return own.map((words, i) => {
    const rest = `${words}${tail}`;
    return setTaskDue(setTaskRest(setTaskDue(raw, null), i === own.length - 1 ? keepDepMarks(rest, was) : rest), i ? null : day, i ? null : time);
  }).join('\n');
}
