// One goal: how far along it is, its milestones, and the habits and projects that get it there.

import { GOAL_CATEGORIES, GOAL_STATUSES } from '../../../../../../shared/life-records';
import { amountIn, smallerNextStep, type Goal } from '../../../../../../shared/goals';
import * as A from '../../../../state/actions';
import { usePartOn } from '../../../../state/modules';
import { useApp } from '../../../../state/store';
import { Facts } from '../../../kit/pack';
import { Btn, None, Part, Pick, Row, Rows, Tick, Tool } from '../../../kit/parts';
import { DayLine } from '../dayline';
import { cap } from '../../today/Line';
import { Cards } from '../card';
import { dayLong, dayShort, whenSaid } from '../self/days';
import { useGoalProjects } from '../self/links';
import { asRead, Cell, NewLine, Put, PutOne } from '../self/Put';
import { renameItem } from '../self/rename';
import { countOf, GoalFar } from './Far';
import { GoalsSheet, type GoalsProps } from './Sheet';
import { HabitCard } from './Keep';
import { addMilestone, habitForm, openGoal, removeMilestone, setGoal, setMilestone } from './useGoals';

function saidOf(g: Goal, today: string): string {
  if (g.closed) return `${g.status}.${g.progress === null ? '' : ` ${countOf(g)}.`}`;
  if (g.progress === null) return 'Give it a number to reach, or a milestone.';
  if (!g.by) return 'Choose a day it is for, and it says here whether it is on pace.';
  return g.daysLeft! < 0 ? `It was for ${dayShort(g.by, today)}.` : `It is for ${dayLong(g.by, today)}.`;
}

const update = async (g: Goal) => {
  const { prompt } = await import('../../../../components/Dialogs');
  const now = await prompt(`Where is ${g.name} now?`, { message: `It is working towards ${amountIn(g.targetValue, g.unit)}.`, value: g.current === null ? '' : String(g.current), ok: 'Keep it' });
  if (now?.trim()) setGoal(g, 'current', now.trim());
};

export function GoalPage({ tab, m, path }: GoalsProps & { path: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const habitsOn = usePartOn('goals', 'habits');
  const { projects, others, add } = useGoalProjects(path);
  const g = m.goals.find((x) => x.path === path);
  if (!g) return <GoalsSheet tab={tab} m={m} record={{ title: 'It isn’t here any more', from: 'overview' }}><None title="The goal is gone">It may have been moved, or deleted.</None></GoalsSheet>;
  const set = (field: string) => (v: string) => setGoal(g, field, v);
  const habits = m.habits.filter((h) => h.goalPath === g.path && h.status === 'Active');
  const step = smallerNextStep(g);
  const counts = g.targetValue !== null;
  const dated = g.milestones.filter((x) => x.due || x.doneOn).map((x) => ({ id: String(x.row), iso: x.doneOn ?? x.due!, name: x.title, is: x.done ? ('done' as const) : x.days! < 0 ? ('late' as const) : ('next' as const) }));
  return (
    <GoalsSheet
      tab={tab}
      m={m}
      record={{ title: g.name, from: 'overview', path }}
      lede={saidOf(g, m.today)}
      top={<GoalFar g={g} today={m.today} />}
      acts={counts && !g.closed && <Btn kind="main" disabled={!canEdit} onClick={() => void update(g)}>Update the number</Btn>}
      menu={() => [
        ...(g.closed
          ? [{ label: 'Take it up again', icon: 'refresh' as const, disabled: !canEdit, run: () => setGoal(g, 'status', 'On track') }]
          : [
              { label: 'Put away as achieved', icon: 'check' as const, disabled: !canEdit, run: () => setGoal(g, 'status', 'Achieved') },
              { label: 'Put away as dropped', icon: 'folder' as const, disabled: !canEdit, run: () => setGoal(g, 'status', 'Dropped') },
            ]),
        renameItem(g.path, g.name, openGoal),
      ]}
    >
      {step && <p className="ps-words ps-step-first">{step}</p>}
      <Facts
        of={[
          counts && ['Now', <Put name="Now" kind="number" value={g.current === null ? '' : String(g.current)} shown={amountIn(g.current, g.unit)} onSave={set('current')} />],
          ['Target', <Put name="Target" kind="number" value={g.targetValue === null ? '' : String(g.targetValue)} shown={amountIn(g.targetValue, g.unit)} add="Give it a number" onSave={set('target_value')} />],
          counts && ['Started at', <Put name="Started at" kind="number" value={g.startValue === null ? '' : String(g.startValue)} shown={amountIn(g.startValue, g.unit)} onSave={set('start_value')} />],
          counts && ['Counted in', <Put name="Counted in" value={g.unit} onSave={set('unit')} />],
          ['By', <Put name="By" kind="date" value={g.by ?? ''} shown={g.by && dayShort(g.by)} add="Choose a day" onSave={set('by')} />],
          ['Started', <Put name="Started" kind="date" value={g.started ?? ''} shown={g.started && dayShort(g.started)} add="Choose a day" onSave={set('started')} />],
          ['It is', <PutOne name="It is" value={g.status} of={GOAL_STATUSES} onSave={set('status')} />],
          ['Kind', <PutOne name="Kind" value={g.category} of={GOAL_CATEGORIES} onSave={set('category')} />],
          ['Why', <Put name="Why" kind="long" value={g.why} shown={asRead(g.why)} add="Say why it matters" onSave={set('why')} />],
        ]}
      />
      <Part name="Milestones" count={g.milestones.length || undefined}>
        {dated.length > 1 && <DayLine name="Its milestones" of={dated} today={m.today} start={g.started ?? undefined} onOpen={(_, at) => at.closest('.d-part')?.querySelector<HTMLElement>('.ps-cell')?.focus()} onMove={canEdit ? (id, due) => setMilestone(g.milestones.find((x) => String(x.row) === id)!, { due }) : undefined} />}
        <div className="d-table-box">
          <table className="d-table ps-table" aria-label="Milestones">
            <thead><tr><th aria-label="Reached" /><th>Milestone</th><th>Due</th><th>Reached</th><th aria-label="Take out" /></tr></thead>
            <tbody>
              {g.milestones.map((x) => (
                <tr key={x.row}>
                  <td><Tick on={x.done} name={`${x.title} is reached`} disabled={!canEdit} onChange={(done) => setMilestone(x, { done })} /></td>
                  <td><Cell name="Milestone" value={x.title} onSave={(title) => title && setMilestone(x, { title })} /></td>
                  <td data-short className={!x.done && x.days !== null && x.days < 0 ? 'd-late' : undefined}><Put name={`When ${x.title} is due`} kind="date" value={x.due ?? ''} shown={x.due && (x.done ? dayShort(x.due) : cap(whenSaid(x.due)))} add="Choose a day" onSave={(due) => setMilestone(x, { due })} /></td>
                  <td>{x.doneOn ? dayShort(x.doneOn) : x.done ? 'Yes' : ''}</td>
                  <td><Tool icon="close" name={`Take out ${x.title}`} disabled={!canEdit} onClick={() => removeMilestone(x)} /></td>
                </tr>
              ))}
              {canEdit && <NewLine before={<td />} cells={[{ key: 'title', name: 'A new milestone', hint: g.milestones.length ? 'Add another' : 'Add the first' }]} after={<td colSpan={3} />} onAdd={({ title }) => !!title && (addMilestone(g, { title }), true)} />}
            </tbody>
          </table>
        </div>
      </Part>
      {habitsOn && (
        <Part name="Habits for it" acts={<Btn kind="quiet" disabled={!canEdit} onClick={() => habitForm(m.goals, g.name)}>Add one</Btn>}>
          {habits.length ? <Cards name="Habits for it">{habits.map((h) => <HabitCard key={h.path} h={h} m={m} alone />)}</Cards> : <p className="d-said">Something small, done most days, that gets it there.</p>}
        </Part>
      )}
      {(projects.length > 0 || others.length > 0) && (
        <Part name="Projects" count={projects.length || undefined} acts={others.length > 0 && canEdit && <Pick name="Add a project" menu={() => others.map((p) => ({ label: p.title, run: () => add(p.path) }))}>Add a project</Pick>}>
          {projects.length ? <Rows name="Projects">{projects.map((p) => <Row key={p.path} name={p.title} onOpen={(e) => void A.openPath(p.path, { where: A.whereOf(e) })} />)}</Rows> : <p className="d-said">Work that gets it there can be named here.</p>}
        </Part>
      )}
    </GoalsSheet>
  );
}
