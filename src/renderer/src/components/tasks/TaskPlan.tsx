// Planning on a task row (3.1, 9 Dec 2026; src/shared/task-plan.ts says what the marks mean): the small marks a row
// shows (repeats, starts later, Someday, its length and time spent), the menu items that set them (plan for today,
// Someday, start day, repeat, length, focus) and the Tasks filters for Someday, Starts later and priority. Kept in
// its own file so the Tasks and Today rows take it with one line each.

import { addDays, dueDayWords, isIsoDay } from '../../../../shared/hub';
import { readDay } from '../../../../shared/today';
import { heldBack, minutesWords, plannedBy, readMinutes, readTaskPlan, readTaskRepeat, repeatBadge } from '../../../../shared/task-plan';
import type { TaskInfo } from '../plan/plan';
import { FOCUS_DEFAULT, FOCUS_LENGTHS } from '../../../../shared/focus-timer';
import type { Priority, TaskFacets, TaskFilter } from '../../../../shared/tasks';
import { prompt } from '../Dialogs';
import { Icon } from '../Icon';
import type { MenuItem } from '../Menu';
import { showError, toast } from '../../state/store';
import { startTaskFocus } from '../../state/focus';

/** The least a row needs to be planned: where its line is and its words. */
export interface PlanTask {
  path: string;
  line: number;
  text: string;
  words: string;
  done?: boolean;
  reminder?: boolean;
}

/** A row's planning marks, small, after its words. Nothing when it has none. */
export function TaskMarks({ text, today }: { text: string; today: string }) {
  if (!/[🔁🛫⏳⏱]|#someday|\[spent::/iu.test(text)) return null;
  const p = readTaskPlan(text);
  const marks: { key: string; icon: 'refresh' | 'calendar' | 'clock' | 'target' | 'sun'; words: string; title: string; tone: string }[] = [];
  if (p.repeat) marks.push({ key: 'r', icon: 'refresh', words: repeatBadge(p.repeat), title: `Repeats ${p.repeat.words}`, tone: 'repeat' });
  if (p.someday) marks.push({ key: 's', icon: 'sun', words: 'Someday', title: 'For some day: kept off Today', tone: 'someday' });
  else if (p.start && p.start > today) marks.push({ key: 'st', icon: 'calendar', words: `From ${dueDayWords(p.start, today)}`, title: 'Kept off Today until it starts', tone: 'later' });
  else if (p.scheduled && p.scheduled > today) marks.push({ key: 'sc', icon: 'calendar', words: `Planned ${dueDayWords(p.scheduled, today)}`, title: 'Planned for a later day', tone: 'later' });
  else if (p.scheduled) marks.push({ key: 'sc', icon: 'calendar', words: 'Planned', title: 'Planned for today', tone: 'planned' });
  if (p.length) marks.push({ key: 'l', icon: 'clock', words: minutesWords(p.length), title: 'About how long it takes', tone: 'length' });
  if (p.spent) marks.push({ key: 'sp', icon: 'target', words: `${minutesWords(p.spent)} spent`, title: 'Time spent on it (focus timer)', tone: 'spent' });
  if (!marks.length) return null;
  return (
    <span className="tp-marks">
      {marks.map((m) => (
        <span key={m.key} className={`tp-mark is-${m.tone}`} title={m.title}>
          <Icon name={m.icon} size={11} />
          {m.words}
        </span>
      ))}
    </span>
  );
}

/** A row's day group with its planning marks read (3.1): a task that starts later or is for some day is never Late or
 *  Today yet (it waits under Later); one planned for today with no due day sits under Today. */
export function planInfo(t: { text: string; done: boolean; due: string | null }, info: TaskInfo, today: string): TaskInfo {
  if (t.done) return info;
  if (heldBack(t.text, today)) return info.group === 'late' || info.group === 'today' || info.group === 'week' || info.group === 'stale' ? { ...info, group: 'later', offset: null } : info;
  if (!t.due && plannedBy(t.text, today) && info.group === 'none') return { ...info, group: 'today', offset: 0 };
  return info;
}

const REPEATS = ['every day', 'every weekday', 'every week', 'every 2 weeks', 'every month', 'every year'];

function dayOf(typed: string, today: string): string | null {
  const t = typed.trim();
  if (isIsoDay(t)) return t;
  const [y, m, d] = today.split('-').map(Number);
  const r = readDay(t, new Date(y, m - 1, d));
  return r ? `${r.year}-${String(r.month + 1).padStart(2, '0')}-${String(r.day).padStart(2, '0')}` : null;
}

/** One planning change written, said in a toast, and the list read again. */
export async function planWrite(t: PlanTask, op: Parameters<typeof window.nv.tasks.plan>[3], value: string | number | boolean | null, after?: () => void): Promise<boolean> {
  try {
    const r = await window.nv.tasks.plan(t.path, t.line, t.text, op, value);
    toast(r.words);
    after?.();
    return true;
  } catch (e) {
    showError(e);
    return false;
  }
}

/** The planning part of a task's menu: plan it for today, Someday, a start day, a repeat, a length, and focus. */
export function planMenuItems(t: PlanTask, ctx: { today: string; canEdit: boolean; reload(): void }): MenuItem[] {
  const { today, canEdit, reload } = ctx;
  const p = readTaskPlan(t.text);
  const off = !canEdit || !!t.done || !!t.reminder;
  const repeat = p.repeat ?? readTaskRepeat(t.text);
  return [
    { heading: 'Plan' },
    p.scheduled && p.scheduled <= today
      ? { label: 'Take off today’s plan', icon: 'calendar', disabled: off, run: () => void planWrite(t, 'scheduled', null, reload) }
      : { label: 'Plan for today', icon: 'sun', disabled: off, run: () => void planWrite(t, 'scheduled', today, reload) },
    p.someday
      ? { label: 'Back from Someday', icon: 'sun', disabled: off, run: () => void planWrite(t, 'someday', false, reload) }
      : { label: 'Someday', icon: 'sun', hint: 'kept off Today', disabled: off, run: () => void planWrite(t, 'someday', true, reload) },
    {
      label: p.start ? `Starts ${dueDayWords(p.start, today)}` : 'Starts on…',
      icon: 'calendar',
      disabled: off,
      submenu: [
        { label: 'Tomorrow', run: () => void planWrite(t, 'start', addDays(today, 1), reload) },
        { label: 'In a week', run: () => void planWrite(t, 'start', addDays(today, 7), reload) },
        {
          label: 'Choose a day…',
          run: () =>
            void (async () => {
              const typed = await prompt('Start on which day?', { value: p.start ?? addDays(today, 1), message: 'It stays out of Today and Late until this day. A day like 2026-12-20, 20 Dec or Friday.', ok: 'Set the start' });
              if (!typed) return;
              const iso = dayOf(typed, today);
              if (!iso) return toast('That isn’t a day Ironleaf can read. Try 2026-12-20 or 20 Dec.');
              void planWrite(t, 'start', iso, reload);
            })(),
        },
        ...(p.start ? [{ separator: true as const }, { label: 'Take the start day off', icon: 'close' as const, run: () => void planWrite(t, 'start', null, reload) }] : []),
      ],
    },
    {
      label: repeat ? `Repeats ${repeat.words}` : 'Repeat…',
      icon: 'refresh',
      disabled: off,
      submenu: [
        ...REPEATS.map((w) => ({ label: w[0].toUpperCase() + w.slice(1), checked: repeat?.words === w, run: () => void planWrite(t, 'repeat', w, reload) })),
        {
          label: 'Other…',
          run: () =>
            void (async () => {
              const typed = await prompt('How often?', { value: repeat?.words ?? 'every week', message: 'Like “every Monday”, “every 2 days”, “every month on the 1st”. Add “when done” to count from the day you tick it.', ok: 'Set the repeat' });
              if (!typed) return;
              void planWrite(t, 'repeat', typed.trim(), reload);
            })(),
        },
        ...(repeat ? [{ separator: true as const }, { label: 'Stop repeating', icon: 'close' as const, run: () => void planWrite(t, 'repeat', null, reload) }] : []),
      ],
    },
    {
      label: p.length ? `About ${minutesWords(p.length)}` : 'How long…',
      icon: 'clock',
      disabled: off,
      submenu: [
        ...[15, 30, 45, 60, 90, 120].map((m) => ({ label: minutesWords(m), checked: p.length === m, run: () => void planWrite(t, 'length', m, reload) })),
        {
          label: 'Other…',
          run: () =>
            void (async () => {
              const typed = await prompt('About how long?', { value: p.length ? String(p.length) + 'm' : '30m', message: 'Like 20m, 1h or 1h30m. Today adds these up to see if the day is too full.', ok: 'Set the length' });
              if (!typed) return;
              const m = readMinutes(typed);
              if (!m) return toast('Say a length like 30m, 1h or 1h30m.');
              void planWrite(t, 'length', m, reload);
            })(),
        },
        ...(p.length ? [{ separator: true as const }, { label: 'Take the length off', icon: 'close' as const, run: () => void planWrite(t, 'length', null, reload) }] : []),
      ],
    },
    {
      label: 'Start focus',
      icon: 'target',
      disabled: off,
      submenu: [
        ...FOCUS_LENGTHS.map((m) => ({ label: m === FOCUS_DEFAULT ? `${minutesWords(m)} (usual)` : minutesWords(m), run: () => void startTaskFocus({ path: t.path, line: t.line, text: t.text, words: t.words }, m) })),
        ...(p.length && !FOCUS_LENGTHS.includes(p.length) ? [{ label: `${minutesWords(p.length)} (its length)`, run: () => void startTaskFocus({ path: t.path, line: t.line, text: t.text, words: t.words }, p.length!) }] : []),
      ],
    },
  ];
}

const PRIORITY_WORDS: { id: Priority | 'none'; label: string }[] = [
  { id: 'highest', label: 'Highest' },
  { id: 'high', label: 'High' },
  { id: 'medium', label: 'Medium' },
  { id: 'low', label: 'Low' },
  { id: 'lowest', label: 'Lowest' },
  { id: 'none', label: 'No priority' },
];

/** Tasks' Someday and Starts later chips and the priority choice. */
export function PlanChips({ filter, facets, set }: { filter: TaskFilter; facets: TaskFacets; set(patch: Partial<TaskFilter>): void }) {
  const plan = facets.plan;
  const chip = (when: 'someday' | 'later', label: string, n: number, title: string) => {
    const on = filter.when === when;
    if (!n && !on) return null;
    return (
      <button type="button" aria-pressed={on} className={`chip${on ? ' on' : ''}`} title={on ? `Showing ${label.toLowerCase()}. Press again for every task.` : title} onClick={() => set({ when: on ? 'any' : when, status: 'open' })}>
        {label}
        {n > 0 && <span className="n">{n}</span>}
      </button>
    );
  };
  const counts = plan?.priority ?? {};
  const anyPriority = Object.values(counts).some((n) => (n ?? 0) > 0);
  return (
    <>
      {chip('someday', 'Someday', plan?.someday ?? 0, 'Tasks for some day (#someday), kept off Today')}
      {chip('later', 'Starts later', plan?.later ?? 0, 'Tasks that start or are planned for a later day')}
      {(anyPriority || filter.priority) && (
        <label className="tp-pri" title="Only tasks of this priority (⏫ 🔼 🔽 marks)">
          <select className="select" aria-label="Priority" value={filter.priority ?? ''} onChange={(e) => set({ priority: (e.target.value || undefined) as TaskFilter['priority'] })}>
            <option value="">Any priority</option>
            {PRIORITY_WORDS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
                {p.id !== 'none' && counts[p.id] ? ` (${counts[p.id]})` : ''}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  );
}
