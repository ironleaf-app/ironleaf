// Every Goals page on its sheet, and the habits' ledger they share.

import type { ComponentProps } from 'react';
import type { Goal, Habit } from '../../../../../../shared/goals';
import { habitTarget } from '../../../../../../shared/goals';
import { HABIT_STATUSES } from '../../../../../../shared/life-records';
import { partOn } from '../../../../../../shared/life-modules';
import type { MenuItem } from '../../../../components/Menu';
import * as A from '../../../../state/actions';
import { openModule, useModules } from '../../../../state/modules';
import { getState, useApp } from '../../../../state/store';
import type { TabState } from '../../../../state/workspace';
import { PackSheet } from '../../../kit/pack';
import { cap } from '../../today/Line';
import { many } from '../../today/say';
import { Ledger } from '../self/Ledger';
import { renameItem } from '../self/rename';
import { listed } from '../self/words';
import { habitForm, remindersForm, setHabit, tick, type GoalsState } from './useGoals';

export interface GoalsProps {
  tab: TabState;
  m: GoalsState;
}

const PARTS = [
  { id: 'overview', label: 'Goals' },
  { id: 'habits', label: 'Habits' },
  { id: 'review', label: 'Weekly review' },
];
export const leftSaid = (names: string[]) => (!names.length ? 'Nothing is left to tick today.' : names.length > 2 ? `${cap(many(names.length))} habits are left to tick today.` : `${listed(names)} ${names.length === 1 ? 'is' : 'are'} left to tick today.`);
export const part = (n: number | null) => (n === null ? '' : `${Math.round(n * 100)}%`);

export function habitMenu(h: Habit, goals: readonly Goal[]): MenuItem[] {
  const canEdit = getState().canEdit;
  if (h.source === 'health') return [{ label: 'Open Health’s habits', icon: 'heart', run: () => openModule('health', 'habits') }];
  return [
    { label: 'Days a week', icon: 'calendar', disabled: !canEdit, submenu: ['7', '6', '5', '4', '3', '2', '1'].map((n) => ({ label: n === '7' ? 'Every day' : n, checked: String(h.perWeek) === n, run: () => setHabit(h, 'days_a_week', n) })) },
    { label: 'For the goal', icon: 'target', disabled: !canEdit, submenu: [{ label: 'None', checked: !h.goal, run: () => setHabit(h, 'goal', '') }, ...goals.filter((g) => !g.closed).map((g) => ({ label: g.name, checked: g.path === h.goalPath, run: () => setHabit(h, 'goal', g.name) }))] },
    { label: 'It is', icon: 'flag', disabled: !canEdit, submenu: HABIT_STATUSES.map((s) => ({ label: s, checked: h.status === s, run: () => setHabit(h, 'status', s) })) },
    { separator: true },
    renameItem(h.path, h.name, () => undefined),
    { label: 'Open its note', icon: 'notes', run: () => void A.openPath(h.path, { where: 'beside' }) },
    { separator: true },
    { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(h.path) },
  ];
}

/** Habits by day. Over one week the last column says how many of its days are done; over longer, the run. */
export function Habits({ habits, days, goals, alone }: { habits: Habit[]; days: string[]; goals: readonly Goal[]; alone?: boolean }) {
  const week = days.length === 7;
  return (
    <Ledger
      name="Habit"
      days={days}
      runs={week ? 'Done' : undefined}
      rows={habits.map((h) => ({
        key: h.path,
        name: h.name,
        say: [week ? h.streak > 1 && `${h.streak} ${h.unit}s in a row` : h.perWeek < 7 && habitTarget(h), !alone && h.goal && `for ${h.goal}`, h.source === 'health' && 'kept in Health'].filter(Boolean).join(', '),
        days: days.map((d) => h.days.includes(d) || null),
        run: week ? `${days.filter((d) => h.days.includes(d)).length} of ${h.perWeek}` : h.unit === 'week' && h.streak ? `${h.streak} ${h.streak === 1 ? 'week' : 'weeks'}` : h.streak,
        onDay: h.source === 'health' ? undefined : (day, was) => tick(h, day, !was),
        menu: () => habitMenu(h, goals),
      }))}
    />
  );
}

export function GoalsSheet({ m, menu, ...rest }: Omit<ComponentProps<typeof PackSheet>, 'parts'> & { m: GoalsState }) {
  const sw = useModules();
  const canEdit = useApp((s) => s.canEdit);
  return (
    <PackSheet
      {...rest}
      parts={PARTS.filter((p) => p.id === 'overview' || partOn(sw, 'goals', p.id))}
      menu={() => [
        ...(menu?.() ?? []),
        ...(rest.record
          ? []
          : [
              { label: 'New habit', icon: 'check' as const, disabled: !canEdit, run: () => habitForm(m.goals) },
              { label: 'When to remind you', icon: 'clock' as const, disabled: !canEdit, run: () => remindersForm(m) },
              { label: 'Show the folder', icon: 'folder' as const, run: () => void A.revealInExplorer(m.folder) },
            ]),
      ]}
    />
  );
}
