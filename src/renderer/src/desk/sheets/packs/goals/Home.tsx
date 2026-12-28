// Goals opens on the numbers, then each goal as far as it has got, this week's habits and the milestones coming.

import { useState } from 'react';
import { GOAL_STATUSES } from '../../../../../../shared/life-records';
import { weekDays, type Goal, type Milestone } from '../../../../../../shared/goals';
import { ticksByWeek } from '../../../../../../shared/pack-sums';
import * as A from '../../../../state/actions';
import { openModule, usePartOn } from '../../../../state/modules';
import { useApp } from '../../../../state/store';
import { State, type Sum } from '../../../kit/figures';
import { Numbers, PackStart } from '../../../kit/pack';
import { Btn, Part, Row, Rows, Tick } from '../../../kit/parts';
import { DayLine } from '../dayline';
import { cap } from '../../today/Line';
import { many } from '../../today/say';
import { Card, Cards } from '../card';
import { dayShort, whenSaid } from '../self/days';
import { renameItem } from '../self/rename';
import { listed } from '../self/words';
import { countOf, GoalRing, leftWords, paceWords, standsAt } from './Far';
import { TicksDone } from './Keep';
import { GoalsSheet, Habits, leftSaid, type GoalsProps } from './Sheet';
import { activeHabits, goalForm, habitForm, leftToday, openGoal, setGoal, setMilestone, ticksDone } from './useGoals';

type Which = 'all' | 'behind' | 'pace' | 'left' | 'due';
const behindOf = (g: Goal) => g.pace === 'Behind' || g.status === 'At risk';

const MilestoneDue = ({ x, named }: { x: Milestone; named?: boolean }) => {
  const canEdit = useApp((s) => s.canEdit);
  const late = x.days !== null && x.days < 0;
  return <Row name={x.title} facts={named && <span>{x.goalName}</span>} aside={x.due ? cap(whenSaid(x.due)) : undefined} late={late} tick={<Tick on={x.done} name={`${x.title} is reached`} disabled={!canEdit} onChange={(done) => setMilestone(x, { done })} />} onOpen={() => openGoal(x.goal)} />;
};

function GoalCard({ g, goals, today }: { g: Goal; goals: Goal[]; today: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const statuses = () => GOAL_STATUSES.map((s) => ({ label: s, checked: g.status === s, run: () => setGoal(g, 'status', s) }));
  const pace = paceWords(g, today);
  return (
    <Card
      figure={<GoalRing g={g} today={today} size={92} />}
      name={g.name}
      near={g.path}
      onOpen={() => openGoal(g.path)}
      stand={
        <>
          <State of={standsAt(g)} menu={canEdit ? statuses : undefined} name="How it is">{g.status}</State>
          <p className="gl-count">{countOf(g)}</p>
        </>
      }
      foot={(g.by || pace) && <><span>{pace}</span>{g.by && <span className="gl-by"><b>{dayShort(g.by, today)}</b><small data-late={(!g.closed && g.daysLeft! < 0) || undefined}>{leftWords(g)}</small></span>}</>}
      menu={() => [
        ...(g.next && !g.closed ? [{ label: `Tick off ${g.next.title}`, icon: 'check' as const, disabled: !canEdit, run: () => setMilestone(g.next!, { done: true }) }] : []),
        { label: 'It is', icon: 'flag', disabled: !canEdit, submenu: statuses() },
        { label: 'Add a habit for it', icon: 'plus', disabled: !canEdit, run: () => habitForm(goals, g.name) },
        { separator: true },
        renameItem(g.path, g.name, () => undefined),
        { label: 'Open its note', icon: 'notes', run: () => void A.openPath(g.path, { where: 'beside' }) },
        { separator: true },
        { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(g.path) },
      ]}
    >
      {g.next && !g.closed && <Rows name={`Next for ${g.name}`} className="gl-next"><MilestoneDue x={g.next} /></Rows>}
    </Card>
  );
}

export function GoalsHome({ tab, m }: GoalsProps) {
  const canEdit = useApp((s) => s.canEdit);
  const habitsOn = usePartOn('goals', 'habits');
  const reviewOn = usePartOn('goals', 'review');
  const [which, setWhich] = useState<Which>('all');
  const open = m.goals.filter((g) => !g.closed);
  const closed = m.goals.filter((g) => g.closed);
  const habits = habitsOn ? activeHabits(m) : [];
  const toTick = habitsOn ? leftToday(m) : [];
  const late = m.milestonesDue.filter((x) => x.days !== null && x.days < 0);
  const behind = open.filter(behindOf);
  const onPace = open.filter((g) => g.pace && !behindOf(g));
  if (!m.goals.length && !habits.length)
    return (
      <GoalsSheet tab={tab} m={m}>
        <PackStart
          id="goals"
          title="What you are working towards"
          line="A goal with a number to reach or a few milestones, the small habits that get you there, and a look back each week."
          starters={[
            { title: 'Set a goal', line: 'A number to reach by a day, or milestones to pass.', run: goalForm },
            ...(habitsOn ? [{ title: 'Add a habit', line: 'Ticked here each day. Today says which are left.', run: () => habitForm(m.goals) }] : []),
            ...(reviewOn ? [{ title: 'Look back on this week', line: `Your day for it is ${m.reviewDay}. Any day will do.`, run: () => openModule('goals', 'review') }] : []),
          ]}
        />
      </GoalsSheet>
    );
  const lede = [
    habits.length > 0 && leftSaid(toTick.map((h) => h.name)),
    late.length > 0 && `${late[0].title} was due ${whenSaid(late[0].due!)}${late.length > 1 ? `, and ${many(late.length - 1)} more ${late.length === 2 ? 'is' : 'are'} late` : ''}.`,
    behind.length ? `${listed(behind.map((g) => g.name))} ${behind.length === 1 ? 'is' : 'are'} behind.` : !late.length && open.some((g) => g.progress !== null) && 'Every goal is where it should be.',
  ].filter(Boolean).join(' ');
  const done = m.week.habits.reduce((n, h) => n + Math.min(h.done, h.target), 0);
  const of = m.week.habits.reduce((n, h) => n + h.target, 0);
  const sums: (Sum<Which | 'week'> | false)[] = [
    onPace.length > 0 && { id: 'pace', n: onPace.length, label: onPace.length === 1 ? 'goal on pace or ahead' : 'goals on pace or ahead' },
    behind.length > 0 && { id: 'behind', n: behind.length, label: behind.length === 1 ? 'goal behind' : 'goals behind', tone: 'soon' },
    late.length + m.milestonesDue.length > 0 && { id: 'due', n: m.milestonesDue.length, label: late.length ? `${m.milestonesDue.length === 1 ? 'milestone' : 'milestones'} coming, ${late.length} late` : `${m.milestonesDue.length === 1 ? 'milestone' : 'milestones'} in the next ${m.remindDays} days`, tone: late.length ? 'late' : undefined },
    habits.length > 0 && { id: 'left', n: toTick.length, label: 'left to tick today' },
    habitsOn && of > 0 && ticksDone(done, of),
  ];
  const goals = which === 'behind' ? behind : which === 'pace' ? onPace : open;
  const showGoals = which === 'all' || which === 'behind' || which === 'pace';
  const showHabits = habitsOn && (which === 'all' || which === 'left');
  const showDue = m.milestonesDue.length > 0 && (which === 'all' || which === 'due');
  const weeks = which === 'all' && ticksByWeek(habits, m.today, 8).length > 1;
  const beside = showDue || weeks;
  const days = weekDays(m.week.start);
  const dates = open.flatMap((g) => [
    ...g.milestones.filter((x) => !x.done && x.due && x.due !== g.by).map((x) => ({ id: `${g.path}#${x.row}`, iso: x.due!, name: x.title, is: x.days! < 0 ? ('late' as const) : ('next' as const) })),
    ...(g.by ? [{ id: g.path, iso: g.by, name: g.name, is: g.daysLeft! < 0 ? ('late' as const) : ('end' as const) }] : []),
  ]);
  const move = (id: string, due: string) => {
    const [path, row] = id.split('#');
    const g = open.find((x) => x.path === path)!;
    if (row === undefined) setGoal(g, 'by', due);
    else setMilestone(g.milestones.find((x) => String(x.row) === row)!, { due });
  };
  return (
    <GoalsSheet
      tab={tab}
      m={m}
      lede={lede || undefined}
      acts={<Btn kind="main" disabled={!canEdit} onClick={goalForm}>New goal</Btn>}
      top={
        <>
          <Numbers name="Goals and habits in numbers" of={sums} value={which === 'all' ? undefined : which} onChange={(id) => (id === 'week' ? openModule('goals', 'habits') : setWhich(id === which ? 'all' : id))} />
          {showGoals && (goals.length ? <Cards name="Goals" wide={goals.length < 3}>{goals.map((g) => <GoalCard key={g.path} g={g} goals={m.goals} today={m.today} />)}</Cards> : <p className="d-said">No goal is under way. Set one with a number to reach, or a few milestones.</p>)}
        </>
      }
    >
      <div className={showHabits && beside ? 'd-spread pw-two' : undefined} data-lead>
        {showHabits && (
          <Part name={which === 'left' ? 'Left to tick today' : 'This week'} acts={<><Btn kind="quiet" onClick={() => openModule('goals', 'habits')}>How each is going</Btn><Btn kind="quiet" disabled={!canEdit} onClick={() => habitForm(m.goals)}>New habit</Btn></>}>
            {habits.length ? <Habits habits={which === 'left' ? toTick : habits} days={days} goals={m.goals} /> : <p className="d-said">Add a habit and tick it here. Today says which are left.</p>}
          </Part>
        )}
        {beside && (
          <div>
            {showDue && <Part name="Coming up" count={m.milestonesDue.length}><Rows name="Coming up">{m.milestonesDue.map((x) => <MilestoneDue key={`${x.goal}${x.row}`} x={x} named />)}</Rows></Part>}
            {weeks && <Part name="Week by week" acts={reviewOn && <Btn kind="quiet" onClick={() => openModule('goals', 'review')}>Look back</Btn>}><TicksDone m={m} weeks={8} /></Part>}
          </div>
        )}
      </div>
      {which === 'all' && dates.length > 1 && (
        <Part name="The days ahead">
          <DayLine name="Milestones and the days goals are for" of={dates} today={m.today} onOpen={(id) => openGoal(id.split('#')[0])} onMove={canEdit ? (id, due) => move(id, due) : undefined} />
        </Part>
      )}
      {closed.length > 0 && which === 'all' && <Part name="Put away" count={closed.length}><Cards name="Put away">{closed.map((g) => <GoalCard key={g.path} g={g} goals={m.goals} today={m.today} />)}</Cards></Part>}
    </GoalsSheet>
  );
}
