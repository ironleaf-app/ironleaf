// Goals and habits: what is kept, and the ways of changing it.

import type { Goal, GoalsModel, Habit, Milestone } from '../../../../../../shared/goals';
import { daysBetween } from '../../../../../../shared/health';
import { GOAL_CATEGORIES } from '../../../../../../shared/life-records';
import { openModule } from '../../../../state/modules';
import { useWork, workCall, workDid } from '../../../../state/workModules';
import { openRecordForm, valueWords } from '../../../../views/modules/RecordForm';
import { changeRow, inTurn } from '../self/turns';

export type GoalsState = GoalsModel & { folder: string };
export const useGoals = (on = true) => useWork<GoalsState>('goals', 'model', [], on);
export const activeHabits = (m: GoalsState) => [...m.habits.filter((h) => h.status === 'Active'), ...m.healthHabits];
/** Still to do today: a daily habit until it is done, and one for a few days a week once it has none to spare. */
export const leftToday = (m: GoalsState) => activeHabits(m).filter((h) => !h.today && (h.perWeek >= 7 || h.perWeek - h.thisWeek >= daysBetween(m.today, m.week.end) + 1));
/** The week's ticks so far, or how many it is meant to have while there are none. */
export const ticksDone = (done: number, of: number) => ({ id: 'week' as const, n: done ? `${done} of ${of}` : of, label: done ? 'ticks done this week' : 'ticks to do this week' });

const call = (name: string, ...args: unknown[]) => inTurn(() => workDid(workCall('goals', name, ...args)));
export const openGoal = (path: string) => openModule('goals', `goal:${encodeURIComponent(path)}`);
export const setGoal = (g: { path: string }, field: string, value: string) => void call('set-goal', g.path, field, value);
export const setHabit = (h: { path: string }, field: string, value: string) => void call('set-habit', h.path, field, value);
export const setMilestone = (m: Milestone, values: Record<string, unknown>) => void changeRow('goals', 'set-milestone', m.goal, m, values);
export const addMilestone = (g: Goal, values: { title: string; due?: string }) => void call('add-milestone', g.path, values);
export const removeMilestone = (m: Milestone) => void changeRow('goals', 'remove-milestone', m.goal, m);
export const tick = (h: Habit, day: string, done: boolean) => void call('tick', h.path, day, done);
export const refreshReview = (path: string) => void inTurn(() => workDid(workCall('goals', 'refresh-review', path), ''));
/** The first word makes the week's note. */
export const saveReview = (week: string, key: string, words: string, first: boolean) => void inTurn(() => workDid(workCall('goals', 'save-review', { week, [key]: words }), first ? 'The week’s review is kept as a note.' : ''));

export function goalForm(): void {
  openRecordForm({
    title: 'New goal',
    icon: 'target',
    line: 'A number to reach by a day, or a few milestones to pass.',
    ok: 'Set the goal',
    fields: [
      { key: 'name', label: 'Goal', kind: 'text', required: true, wide: true, placeholder: 'Run a half marathon' },
      { key: 'category', label: 'Kind', kind: 'choice', options: ['', ...GOAL_CATEGORIES] },
      { key: 'by', label: 'By', kind: 'date', hint: 'The day you mean to get there.' },
      { key: 'unit', label: 'What you count', kind: 'text', placeholder: 'km, kg, $, books', hint: 'Leave empty to follow milestones only.' },
      { key: 'start_value', label: 'Starting at', kind: 'number' },
      { key: 'target_value', label: 'Target', kind: 'number' },
      { key: 'why', label: 'Why it matters', kind: 'text', wide: true },
      { key: 'milestones', label: 'Milestones', kind: 'text', wide: true, placeholder: 'First 5 km; 10 km; 21 km', hint: 'Put ; between them. Their days go on the goal’s page.' },
    ],
    submit: async (v) => {
      const said = Object.fromEntries(['name', 'category', 'by', 'unit', 'start_value', 'target_value', 'why'].map((k) => [k, valueWords(v, k)]));
      const milestones = valueWords(v, 'milestones').split(/\s*[;\n]\s*/).filter(Boolean).map((title) => ({ title }));
      const path = await workCall<string>('goals', 'add-goal', { ...said, milestones });
      await workDid(Promise.resolve(path), `${said.name} is set.`, { label: 'Open', run: () => openGoal(path) });
    },
  });
}

export function habitForm(goals: readonly Goal[], goal = ''): void {
  openRecordForm({
    title: 'New habit',
    icon: 'check',
    line: 'Something small, done most days, and ticked when it is.',
    ok: 'Add the habit',
    fields: [
      { key: 'name', label: 'Habit', kind: 'text', required: true, wide: true, placeholder: 'Read for 20 minutes' },
      { key: 'days_a_week', label: 'Days a week', kind: 'segment', options: ['7', '6', '5', '4', '3', '2', '1'], value: '7' },
      { key: 'goal', label: 'For the goal', kind: 'choice', options: ['', ...goals.filter((g) => !g.closed).map((g) => g.name)], value: goal },
    ],
    submit: async (v) => {
      await workCall('goals', 'add-habit', { name: valueWords(v, 'name'), days_a_week: valueWords(v, 'days_a_week'), goal: valueWords(v, 'goal') });
      await workDid(Promise.resolve(null), `${valueWords(v, 'name')} is ready to tick.`);
    },
  });
}

export function remindersForm(m: GoalsModel): void {
  openRecordForm({
    title: 'When to remind you',
    icon: 'clock',
    ok: 'Save',
    fields: [
      { key: 'reviewDay', label: 'Look back on the week on', kind: 'choice', options: ['Friday', 'Saturday', 'Sunday', 'Monday'], value: m.reviewDay, hint: 'Today says so that day until it is written.' },
      { key: 'remindDays', label: 'Say a milestone is coming this many days ahead', kind: 'number', value: String(m.remindDays) },
    ],
    submit: async (v) => {
      await workCall('goals', 'options', { remindDays: Math.max(0, Math.min(90, Math.round(Number(valueWords(v, 'remindDays')) || 0))), reviewDay: valueWords(v, 'reviewDay') });
      await workDid(Promise.resolve(null), '');
    },
  });
}
