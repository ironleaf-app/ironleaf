// Every habit by the fortnight, and the look back on a week.

import { useEffect, useRef, useState } from 'react';
import { habitTarget, weekDays, weekSummary } from '../../../../../../shared/goals';
import { addDays, daysBetween } from '../../../../../../shared/health';
import { moduleOn } from '../../../../../../shared/life-modules';
import { HABIT_STATUSES, REVIEW_MOODS } from '../../../../../../shared/life-records';
import { plainText } from '../../../../../../shared/plain-text';
import * as A from '../../../../state/actions';
import { useModules } from '../../../../state/modules';
import { useApp } from '../../../../state/store';
import { Facts } from '../../../kit/pack';
import { Btn, None, Part, Row, Rows, Tool } from '../../../kit/parts';
import { cap } from '../../today/Line';
import { many } from '../../today/say';
import { dayShort } from '../self/days';
import { asRead, Put, PutOne } from '../self/Put';
import { listed } from '../self/words';
import { GoalsSheet, Habits, leftSaid, part, type GoalsProps } from './Sheet';
import { activeHabits, habitForm, leftToday, openGoal, refreshReview, saveReview, setHabit } from './useGoals';

export function HabitsPage({ tab, m }: GoalsProps) {
  const canEdit = useApp((s) => s.canEdit);
  const [back, setBack] = useState(0);
  const end = addDays(m.today, -14 * back);
  const active = activeHabits(m);
  const best = active.toSorted((a, b) => b.streak - a.streak)[0];
  const lede = !active.length
    ? 'Something small, done most days, and ticked when it is.'
    : `${leftSaid(leftToday(m).map((h) => h.name))}${best.streak > 1 ? ` ${best.name} has been kept ${many(best.streak)} ${best.unit}s in a row.` : ''}`;
  return (
    <GoalsSheet tab={tab} m={m} here="habits" lede={lede} acts={<Btn kind="main" disabled={!canEdit} onClick={() => habitForm(m.goals)}>New habit</Btn>}>
      {active.length > 0 && (
        <Part
          name={back ? `The fortnight to ${dayShort(end)}` : 'The last fortnight'}
          acts={
            <>
              <Tool icon="back" name="The fortnight before" onClick={() => setBack(back + 1)} />
              <Tool icon="forward" name="The fortnight after" disabled={!back} onClick={() => setBack(back - 1)} />
            </>
          }
        >
          <Habits habits={active} days={Array.from({ length: 14 }, (_, i) => addDays(end, i - 13))} goals={m.goals} />
        </Part>
      )}
      {m.habits.length > 0 && (
        <Part name="How each is going">
          <div className="d-table-box">
            <table className="d-table ps-table" aria-label="How each is going">
              <thead><tr><th>Habit</th><th>How often</th><th>For the goal</th><th data-n>Best run</th><th data-n>Times done</th><th>It is</th></tr></thead>
              <tbody>
                {m.habits.map((h) => (
                  <tr key={h.path}>
                    <td>{h.name}</td>
                    <td><PutOne name={`How often ${h.name} is done`} value={String(h.perWeek)} of={[7, 6, 5, 4, 3, 2, 1].map((n) => ({ id: String(n), label: cap(habitTarget({ perWeek: n })) }))} onSave={(v) => setHabit(h, 'days_a_week', v)} /></td>
                    <td><PutOne name={`The goal ${h.name} is for`} value={h.goal} add="None" of={[{ id: '', label: 'None' }, ...m.goals.filter((g) => !g.closed).map((g) => g.name)]} onSave={(v) => setHabit(h, 'goal', v)} /></td>
                    <td data-n>{h.best ? `${h.best} ${h.unit}${h.best === 1 ? '' : 's'}` : 'None yet'}</td>
                    <td data-n>{h.total}</td>
                    <td><PutOne name={`${h.name} is`} value={h.status} of={HABIT_STATUSES} onSave={(v) => setHabit(h, 'status', v)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Part>
      )}
      {!active.length && !m.habits.length && <None title="No habits yet">Add one and tick it here. Today says which are left.</None>}
    </GoalsSheet>
  );
}

export function ReviewPage({ tab, m }: GoalsProps) {
  const canEdit = useApp((s) => s.canEdit);
  const sw = useModules();
  const [week, setWeek] = useState(m.week.start);
  const now = week === m.week.start;
  const past = week < m.week.start;
  const s = now ? m.week : weekSummary(m.goals, [...m.habits, ...m.healthHabits], week);
  const r = m.reviews.find((x) => x.week === week);
  // This week's note, once written, gets its numbers as they stand on opening the page. A week gone keeps what it said.
  const fresh = useRef(false);
  useEffect(() => {
    if (!now || !r || !canEdit || fresh.current) return;
    fresh.current = true;
    refreshReview(r.path);
  }, [now, r, canEdit]);
  const done = s.habits.reduce((n, h) => n + Math.min(h.done, h.target), 0);
  const of = s.habits.reduce((n, h) => n + h.target, 0);
  const reached = s.goals.flatMap((g) => g.reached);
  const lede = [reached.length > 0 && `${listed(reached)} reached.`, of > 0 && `${done ? cap(many(done)) : 'None'} of the week’s ${of} ticks ${past ? (done > 1 ? 'were' : 'was') : done > 1 ? 'are' : 'is'} done${done || past ? '' : ' yet'}.`, !reached.length && !of && 'What went well, what got in the way, and what matters next.'].filter(Boolean).join(' ');
  const habits = [...m.habits, ...m.healthHabits].filter((h) => s.habits.some((x) => x.path === h.path));
  const says = (key: 'wins' | 'blockers' | 'focus', name: string) => [name, <Put key={week} name={name} kind="long" value={r?.[key] ?? ''} shown={asRead(r?.[key])} add="Write it" onSave={(v) => saveReview(week, key, v, !r)} />] as [string, React.ReactNode];
  const earlier = m.reviews.filter((x) => x.week !== week).sort((a, b) => b.week.localeCompare(a.week));
  return (
    <GoalsSheet tab={tab} m={m} here="review" lede={cap(lede)}>
      <Part
        name={now ? 'This week' : `The week of ${dayShort(week, m.today)}`}
        acts={
          <>
            {r && <Btn kind="quiet" onClick={() => void A.openPath(r.path, { where: 'beside' })}>Its note</Btn>}
            <Tool icon="back" name="The week before" onClick={() => setWeek(addDays(week, -7))} />
            <Tool icon="forward" name="The week after" disabled={daysBetween(m.week.start, week) >= 7} onClick={() => setWeek(addDays(week, 7))} />
          </>
        }
      >
        <Facts of={[['It felt', <PutOne name="It felt" value={r?.mood ?? ''} of={[...REVIEW_MOODS, ...(r?.mood ? [{ id: '', label: 'Take it out' }] : [])]} onSave={(v) => saveReview(week, 'mood', v, !r)} />], says('wins', 'What went well'), says('blockers', 'What got in the way'), says('focus', 'What matters next week')]} />
        {!r && <p className="d-said ps-under">Kept as a note once there is a word in it.{moduleOn(sw, 'weekly') && ' This one is about you: work has its own, under Weekly.'}</p>}
      </Part>
      {now && s.goals.length > 0 && (
        <Part name="Your goals">
          <Rows name="Your goals">
            {s.goals.map((g) => <Row key={g.path} name={g.name} say={[g.reached.length && `Reached ${listed(g.reached)}.`, g.dueNext.length && `Next week: ${listed(g.dueNext)}.`].filter(Boolean).join(' ') || undefined} facts={<span className={g.status === 'At risk' ? 'd-state' : undefined} data-tone="warn">{g.status}</span>} aside={part(g.progress) || undefined} onOpen={() => openGoal(g.path)} />)}
          </Rows>
        </Part>
      )}
      {habits.length > 0 && <Part name="Your habits"><Habits habits={habits} days={weekDays(week)} goals={m.goals} /></Part>}
      {earlier.length > 0 && (
        <Part name="Other weeks" count={earlier.length}>
          <Rows name="Other weeks">
            {earlier.map((x) => <Row key={x.path} name={`The week of ${dayShort(x.week, m.today)}`} say={plainText(x.wins || x.focus) || undefined} aside={x.mood || undefined} onOpen={() => setWeek(x.week)} menu={() => [{ label: 'Open its note', icon: 'notes', run: () => void A.openPath(x.path, { where: 'beside' }) }, { separator: true }, { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(x.path) }]} />)}
          </Rows>
        </Part>
      )}
    </GoalsSheet>
  );
}
