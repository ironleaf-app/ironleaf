// A training plan: its days, each on a weekday or in turn, and what each day holds.

import { useState } from 'react';
import { newId, weekdayName, type Plan, type PlanDay, type PlanExercise } from '../../../../../../shared/health';
import { useApp } from '../../../../state/store';
import { Facts } from '../../../kit/pack';
import { Btn, None, Part, Tool } from '../../../kit/parts';
import { dayLong } from '../self/days';
import { Cell, numberIn, Put, PutOne } from '../self/Put';
import { Exercises } from './Exercises';
import { HealthSheet, type HealthProps } from './Sheet';
import { planMenu, planSays, startDay } from './Training';

const ON = [{ id: '', label: 'In turn, after the day before' }, ...[1, 2, 3, 4, 5, 6, 0].map((w) => ({ id: String(w), label: weekdayName(w) }))];

export function PlanPage({ plan, ...p }: HealthProps & { plan: Plan }) {
  const { db, act } = p;
  const canEdit = useApp((s) => s.canEdit);
  const [picking, setPicking] = useState<number | null>(null);
  const put = (next: Record<string, unknown>, said?: string) => void p.change('plans', plan, next, said);
  const day = (i: number, next: Partial<PlanDay>, said?: string) => put({ days: plan.days.with(i, { ...plan.days[i], ...next }) }, said);
  return (
    <HealthSheet
      tab={p.tab}
      record={{ title: <Put name="The plan’s name" value={plan.name} onSave={(name) => name && put({ name })} />, from: 'training' }}
      lede={plan.archived ? 'Put away.' : `${planSays(plan)}.`}
      acts={plan.archived && <Btn disabled={!canEdit} onClick={() => put({ archived: false })}>Bring it back</Btn>}
      menu={() => (plan.archived ? [] : planMenu(act, plan))}
    >
      <Facts
        of={[
          ['Runs for', <Put name="Weeks it runs for" kind="number" value={plan.weeks ? String(plan.weeks) : ''} shown={`${plan.weeks} ${plan.weeks === 1 ? 'week' : 'weeks'}`} add="As long as you like" onSave={(v) => put({ weeks: numberIn(v) ?? null })} />],
          ['Starts', <Put name="Starts" kind="date" value={plan.start ?? ''} shown={plan.start && dayLong(plan.start)} add="Choose a day" onSave={(v) => put({ start: v || null })} />],
        ]}
      />
      {plan.days.map((d, i) => {
        const set = (j: number, next: Partial<PlanExercise>) => day(i, { exercises: d.exercises.with(j, { ...d.exercises[j], ...next }) });
        return (
          <Part
            key={d.id}
            name={<Put name="The day’s name" value={d.label} onSave={(label) => label && day(i, { label })} />}
            acts={
              <>
                {d.exercises.length > 0 && <Btn kind="quiet" disabled={!canEdit} onClick={() => startDay(act, plan, d)}>Start it</Btn>}
                <Tool icon="close" name={`Take out ${d.label}`} disabled={!canEdit} onClick={() => put({ days: plan.days.toSpliced(i, 1) }, `${d.label} is taken out.`)} />
              </>
            }
          >
            <Facts
              of={[
                ['For', <Put name="What it is for" value={d.title} add="Legs, push, an easy run" onSave={(title) => day(i, { title })} />],
                ['On', <PutOne name="On" value={d.weekday === undefined ? '' : String(d.weekday)} of={ON} onSave={(w) => day(i, { weekday: w === '' ? undefined : Number(w) })} />],
              ]}
            />
            {d.exercises.length > 0 && (
              <div className="d-table-box ps-over">
                <table className="d-table ps-table">
                  <thead><tr><th>Exercise</th><th data-n>Sets</th><th data-n>Reps</th><th data-n>Rest, seconds</th><th aria-label="Take out" /></tr></thead>
                  <tbody>
                    {d.exercises.map((e, j) => (
                      <tr key={`${e.name}${j}`}>
                        <td>{e.name}</td>
                        <td data-n><Cell number name={`${e.name}, sets`} value={e.sets?.toString() ?? ''} onSave={(v) => set(j, { sets: numberIn(v) })} /></td>
                        <td data-n><Cell name={`${e.name}, reps`} number value={e.reps ?? ''} onSave={(reps) => set(j, { reps: reps || undefined })} /></td>
                        <td data-n><Cell number name={`${e.name}, rest in seconds`} value={e.rest?.toString() ?? ''} onSave={(v) => set(j, { rest: numberIn(v) })} /></td>
                        <td><Tool icon="close" name={`Take out ${e.name}`} disabled={!canEdit} onClick={() => day(i, { exercises: d.exercises.toSpliced(j, 1) }, `${e.name} is taken out.`)} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Btn kind="quiet" className="ps-under" disabled={!canEdit} onClick={() => setPicking(i)}>Add an exercise</Btn>
          </Part>
        );
      })}
      {!plan.days.length && <None title="No days in it yet">Add the first, then say what it holds.</None>}
      <div className="d-bar ps-next"><Btn disabled={!canEdit} onClick={() => put({ days: [...plan.days, { id: newId(), label: `Day ${'ABCDEFGHIJKLMN'[plan.days.length] ?? plan.days.length + 1}`, title: '', exercises: [] }] })}>Add a day</Btn></div>
      {picking !== null && <Exercises db={db} act={act} onClose={() => setPicking(null)} onPick={(e) => { setPicking(null); day(picking, { exercises: [...plan.days[picking].exercises, { ...e, sets: 3, reps: '8-10' }] }); }} />}
    </HealthSheet>
  );
}
