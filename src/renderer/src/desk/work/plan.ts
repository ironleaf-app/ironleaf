// When a task gets done, marked on its own line (shared/task-plan.ts): planned for today, some day, not before a day,
// again and again, about how long. And the focus timer on it.

import { dayLabel, readDay } from '../../../../shared/days';
import { FOCUS_DEFAULT, FOCUS_LENGTHS } from '../../../../shared/focus-timer';
import { addDays, dueDayWords, isIsoDay, isoOf } from '../../../../shared/hub';
import { heldBack, minutesWords, plannedBy, readMinutes, readTaskPlan, readTaskRepeat } from '../../../../shared/task-plan';
import type { VaultTask } from '../../../../shared/tasks';
import { prompt } from '../../components/Dialogs';
import type { MenuItem } from '../../components/Menu';
import type { TaskInfo } from '../../components/plan/plan';
import { startTaskFocus } from '../../state/focus';
import { showError, toast } from '../../state/store';

/** A day as someone types it: "Friday", "24 Oct". */
export function typedDay(typed: string, today: string): string | null {
  if (isIsoDay(typed.trim())) return typed.trim();
  const at = readDay(typed, new Date(`${today}T12:00:00`));
  return at && isoOf(at);
}
/** A day as they would type it. */
export const dayTyped = (iso: string): string => dayLabel(new Date(`${iso}T12:00:00`));

/** Its day group with its plan read: one that starts later or is for some day is never late or for today yet; one
 *  planned for today with no day of its own is for today. */
export function planInfo(t: { text: string; done: boolean; due: string | null }, info: TaskInfo, today: string): TaskInfo {
  if (t.done) return info;
  if (heldBack(t.text, today)) return info.group === 'late' || info.group === 'today' || info.group === 'week' || info.group === 'stale' ? { ...info, group: 'later', offset: null } : info;
  if (!t.due && plannedBy(t.text, today) && info.group === 'none') return { ...info, group: 'today', offset: 0 };
  return info;
}

const REPEATS = { 'every day': 'Every day', 'every weekday': 'Every weekday', 'every week': 'Every week', 'every 2 weeks': 'Every two weeks', 'every month': 'Every month', 'every year': 'Every year' };

export function planMenu(t: VaultTask, { today, canEdit, reload }: { today: string; canEdit: boolean; reload(): void }): MenuItem[] {
  const p = readTaskPlan(t.text);
  const repeat = p.repeat ?? readTaskRepeat(t.text);
  const off = !canEdit || t.done || !!t.reminder;
  type Op = Parameters<typeof window.nv.tasks.plan>[3];
  const write = (op: Op, value: string | number | boolean | null) => void window.nv.tasks.plan(t.path, t.line, t.text, op, value).then((r) => (toast(r.words), reload()), showError);
  const ask = async (op: Op, question: string, o: { value: string; message: string; ok: string }, read: (typed: string) => string | number | null, not = '') => {
    const typed = (await prompt(question, o))?.trim();
    if (!typed) return;
    const value = read(typed);
    if (value) write(op, value);
    else toast(not);
  };
  const focus = (minutes: number) => void startTaskFocus({ path: t.path, line: t.line, text: t.text, words: t.words }, minutes);
  const without = (label: string, op: Op): MenuItem[] => [{ separator: true }, { label, icon: 'close', run: () => write(op, null) }];
  return [
    { heading: 'Plan' },
    p.scheduled && p.scheduled <= today ? { label: 'Take it off today’s plan', icon: 'calendar', disabled: off, run: () => write('scheduled', null) } : { label: 'Plan for today', icon: 'sun', disabled: off, run: () => write('scheduled', today) },
    p.someday ? { label: 'Back from some day', icon: 'sun', disabled: off, run: () => write('someday', false) } : { label: 'Some day', icon: 'sun', hint: 'Kept off Today', disabled: off, run: () => write('someday', true) },
    {
      label: p.start ? `Starts ${dueDayWords(p.start, today)}` : 'Not before',
      icon: 'calendar',
      disabled: off,
      submenu: [
        { label: 'Tomorrow', run: () => write('start', addDays(today, 1)) },
        { label: 'In a week', run: () => write('start', addDays(today, 7)) },
        { label: 'Another day', run: () => void ask('start', 'Not before which day?', { value: p.start ? dayTyped(p.start) : '', message: 'It stays out of Today and Late until then. Friday, 20 Dec.', ok: 'Set the day' }, (typed) => typedDay(typed, today), 'Ironleaf can’t read that as a day. Try 20 Dec.') },
        ...(p.start ? without('Any day', 'start') : []),
      ],
    },
    {
      label: repeat ? `Repeats ${repeat.words}` : 'Repeat',
      icon: 'refresh',
      disabled: off,
      submenu: [
        ...Object.entries(REPEATS).map(([words, label]) => ({ label, checked: repeat?.words === words, run: () => write('repeat', words) })),
        { label: 'Another way', run: () => void ask('repeat', 'How often?', { value: repeat?.words ?? '', message: 'Every Monday, every 2 days, every month on the 1st. Add “when done” to count from the day you tick it.', ok: 'Repeat it' }, (typed) => typed) },
        ...(repeat ? without('Stop repeating', 'repeat') : []),
      ],
    },
    {
      label: p.length ? `About ${minutesWords(p.length)}` : 'How long it takes',
      icon: 'clock',
      disabled: off,
      submenu: [
        ...[15, 30, 45, 60, 90, 120].map((m) => ({ label: minutesWords(m), checked: p.length === m, run: () => write('length', m) })),
        { label: 'Another length', run: () => void ask('length', 'About how long?', { value: p.length ? minutesWords(p.length) : '', message: '20 min, 1 hr, 1h30m. Today adds these up to see if the day is too full.', ok: 'Set the length' }, readMinutes, 'Ironleaf can’t read that as a length. Try 1h30m.') },
        ...(p.length ? without('No length', 'length') : []),
      ],
    },
    {
      label: 'Focus on it for',
      icon: 'target',
      disabled: off,
      submenu: [
        ...FOCUS_LENGTHS.map((m) => ({ label: minutesWords(m), hint: m === FOCUS_DEFAULT ? 'The usual' : undefined, run: () => focus(m) })),
        ...(p.length && !FOCUS_LENGTHS.includes(p.length) ? [{ label: minutesWords(p.length), hint: 'What it takes', run: () => focus(p.length!) }] : []),
      ],
    },
  ];
}
