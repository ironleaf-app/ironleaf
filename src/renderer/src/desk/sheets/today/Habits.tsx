// Habits on Today, where the pack is on: today's tick, and the last fortnight as a square a day.

import { addDays, longDay } from '../../../../../shared/hub';
import { moduleOn, partOn } from '../../../../../shared/life-modules';
import type { Habit } from '../../../../../shared/goals';
import * as A from '../../../state/actions';
import { openModule, useModules } from '../../../state/modules';
import { useApp } from '../../../state/store';
import { Btn, Cell, type Col, Ledger, Part, Row, Tick } from '../../kit/parts';
import { activeHabits, tick, useGoals } from '../packs/goals/useGoals';

const COLS: Col[] = [{ id: 'tick', w: '18px' }, { id: 'name', w: 'minmax(0, 1fr)' }, { id: 'days', w: 'auto', end: true }];
const DAYS = 14;

const run = (h: Habit) => (h.perWeek < 7 ? `${h.thisWeek} of ${h.perWeek} this week` : h.streak > 1 ? `${h.streak} in a row` : '');

export function Habits({ day, today }: { day: string; today: string }) {
  const sw = useModules();
  const canEdit = useApp((s) => s.canEdit);
  const on = moduleOn(sw, 'goals') && partOn(sw, 'goals', 'habits');
  const { data } = useGoals(on);
  const habits = on && data ? activeHabits(data) : [];
  if (!habits.length) return null;
  const days = Array.from({ length: DAYS }, (_, i) => addDays(day, i - DAYS + 1));
  return (
    <Part name="Habits" acts={<Btn kind="quiet" onClick={() => openModule('goals', 'habits')}>All habits</Btn>}>
      <Ledger name="Habits" cols={COLS} bare short>
        {habits.map((h) => {
          const mine = canEdit && h.source === 'note';
          const did = h.days.includes(day);
          return (
            <Row
              key={h.path}
              name={h.name}
              facts={run(h) && <span>{run(h)}</span>}
              tick={<Tick on={did} name={`${h.name}, ${longDay(day, today)}`} disabled={!mine} onChange={(next) => tick(h, day, next)} />}
              onOpen={(e) => (h.source === 'note' ? A.openPath(h.path, { where: A.whereOf(e) }) : openModule('health', 'habits'))}
              cells={
                <Cell end>
                  <span className="t-fortnight" role="img" aria-label={`Done on ${days.filter((d) => h.days.includes(d)).length} of the last ${DAYS} days`}>
                    {days.map((d) => <i key={d} data-is={h.days.includes(d) ? 'yes' : h.started && d < h.started ? 'before' : undefined} data-week={new Date(`${d}T12:00:00`).getDay() === 1 || undefined} title={`${longDay(d, today)}${h.days.includes(d) ? ', done' : ''}`} />)}
                  </span>
                </Cell>
              }
            />
          );
        })}
      </Ledger>
    </Part>
  );
}
