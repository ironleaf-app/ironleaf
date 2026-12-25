// Goals opens on what each one still needs, then this week's habits and the milestones coming.

import { GOAL_STATUSES } from '../../../../../../shared/life-records';
import { ofTarget, weekDays, type Goal, type Milestone } from '../../../../../../shared/goals';
import { plural } from '../../../../../../shared/words';
import * as A from '../../../../state/actions';
import { openModule, usePartOn } from '../../../../state/modules';
import { useApp } from '../../../../state/store';
import { PackStart } from '../../../kit/pack';
import { Btn, Meter, Part, Row, Rows, Tick } from '../../../kit/parts';
import { cap } from '../../today/Line';
import { many } from '../../today/say';
import { dayShort, whenSaid } from '../self/days';
import { renameItem } from '../self/rename';
import { listed } from '../self/words';
import { GoalsSheet, Habits, leftSaid, part, type GoalsProps } from './Sheet';
import { activeHabits, goalForm, habitForm, leftToday, openGoal, setGoal, setMilestone } from './useGoals';

const MilestoneDue = ({ x }: { x: Milestone }) => {
  const canEdit = useApp((s) => s.canEdit);
  const late = x.days !== null && x.days < 0;
  return <Row name={x.title} facts={<span>{x.goalName}</span>} aside={x.due ? cap(whenSaid(x.due)) : undefined} late={late} tick={<Tick on={x.done} name={`${x.title} is reached`} disabled={!canEdit} onChange={(done) => setMilestone(x, { done })} />} onOpen={() => openGoal(x.goal)} />;
};

function GoalRow({ g, goals }: { g: Goal; goals: Goal[] }) {
  const canEdit = useApp((s) => s.canEdit);
  const passed = g.milestones.filter((x) => x.done).length;
  return (
    <Row
      name={g.name}
      say={g.next && !g.closed ? `Next: ${g.next.title}${g.next.due ? `, ${g.next.days! < 0 ? 'due ' : ''}${whenSaid(g.next.due)}` : ''}` : undefined}
      facts={
        <>
          <span>{ofTarget(g) || (g.milestones.length ? `${passed} of ${plural(g.milestones.length, 'milestone')}` : 'No target yet')}</span>
          {g.by && !g.closed && <span>By {dayShort(g.by)}</span>}
          {(g.pace === 'Behind' || g.status === 'At risk') && !g.closed && <span className="d-state" data-tone="warn">{g.status === 'At risk' ? 'At risk' : 'Behind'}</span>}
          {g.pace === 'Ahead' && !g.closed && <span>Ahead</span>}
        </>
      }
      aside={g.closed ? g.status : g.progress !== null ? <Meter done={g.progress} of={1} say={part(g.progress)} /> : undefined}
      onOpen={() => openGoal(g.path)}
      menu={() => [
        ...(g.next && !g.closed ? [{ label: `Tick off ${g.next.title}`, icon: 'check' as const, disabled: !canEdit, run: () => setMilestone(g.next!, { done: true }) }] : []),
        { label: 'It is', icon: 'flag', disabled: !canEdit, submenu: GOAL_STATUSES.map((s) => ({ label: s, checked: g.status === s, run: () => setGoal(g, 'status', s) })) },
        { label: 'Add a habit for it', icon: 'plus', disabled: !canEdit, run: () => habitForm(goals, g.name) },
        { separator: true },
        renameItem(g.path, g.name, () => undefined),
        { label: 'Open its note', icon: 'notes', run: () => void A.openPath(g.path, { where: 'beside' }) },
        { separator: true },
        { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(g.path) },
      ]}
    />
  );
}

export function GoalsHome({ tab, m }: GoalsProps) {
  const canEdit = useApp((s) => s.canEdit);
  const habitsOn = usePartOn('goals', 'habits');
  const reviewOn = usePartOn('goals', 'review');
  const open = m.goals.filter((g) => !g.closed);
  const closed = m.goals.filter((g) => g.closed);
  const habits = habitsOn ? activeHabits(m) : [];
  const left = habitsOn ? leftToday(m).map((h) => h.name) : [];
  const late = m.milestonesDue.filter((x) => x.days !== null && x.days < 0);
  const behind = open.filter((g) => g.pace === 'Behind' || g.status === 'At risk').map((g) => g.name);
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
    habits.length > 0 && leftSaid(left),
    late.length > 0 && `${late[0].title} was due ${whenSaid(late[0].due!)}${late.length > 1 ? `, and ${many(late.length - 1)} more ${late.length === 2 ? 'is' : 'are'} late` : ''}.`,
    behind.length ? `${listed(behind)} ${behind.length === 1 ? 'is' : 'are'} behind.` : !late.length && open.some((g) => g.progress !== null) && 'Every goal is where it should be.',
  ].filter(Boolean).join(' ');
  return (
    <GoalsSheet tab={tab} m={m} lede={lede || undefined} acts={<Btn kind="main" disabled={!canEdit} onClick={goalForm}>New goal</Btn>}>
      {open.length ? <Rows name="Goals">{open.map((g) => <GoalRow key={g.path} g={g} goals={m.goals} />)}</Rows> : <p className="d-said">No goal is under way. Set one with a number to reach, or a few milestones.</p>}
      {habitsOn && (
        <Part name="This week" acts={<Btn kind="quiet" disabled={!canEdit} onClick={() => habitForm(m.goals)}>New habit</Btn>}>
          {habits.length ? <Habits habits={habits} days={weekDays(m.week.start)} goals={m.goals} /> : <p className="d-said">Add a habit and tick it here. Today says which are left.</p>}
        </Part>
      )}
      {m.milestonesDue.length > 0 && <Part name="Coming up" count={m.milestonesDue.length}><Rows name="Coming up">{m.milestonesDue.map((x) => <MilestoneDue key={`${x.goal}${x.row}`} x={x} />)}</Rows></Part>}
      {closed.length > 0 && <Part name="Put away" count={closed.length}><Rows name="Put away">{closed.map((g) => <GoalRow key={g.path} g={g} goals={m.goals} />)}</Rows></Part>}
    </GoalsSheet>
  );
}
