// One training session: what it was, then each exercise with its sets, beside what was done the last time. Every
// change is kept as it is made.

import { useState } from 'react';
import { dayWords, lastTime, oneRepMax, SESSION_KINDS, setWords, type Session, type SessionExercise, type SetKind, type WorkSet } from '../../../../../../shared/health';
import { openMenu } from '../../../../components/Menu';
import { openModule } from '../../../../state/modules';
import { useApp } from '../../../../state/store';
import { Facts } from '../../../kit/pack';
import { Btn, Part, Tick, Tool } from '../../../kit/parts';
import { dayLong } from '../self/days';
import { Cell, numberIn, Put, PutOne } from '../self/Put';
import { Answer } from './Answer';
import { Exercises } from './Exercises';
import { HealthSheet, type HealthProps } from './Sheet';
import { openPlan, removeSession, some, workingSets } from './Training';

const KINDS = [{ id: 'working', label: 'Working' }, { id: 'warm-up', label: 'Warm-up' }, { id: 'drop', label: 'Drop' }, { id: 'failure', label: 'To failure' }];
const FIGURES = [['weight', 'kg'], ['reps', 'Reps'], ['seconds', 'Seconds'], ['distance', 'km'], ['rir', 'In reserve']] as const;
const score = (id: string, name: string, min: number) => ({ id, name, kind: 'scale' as const, group: 'other' as const, min, max: 10, created: 0 });
const swap = <T,>(all: T[], i: number, by: number): T[] => all.with(i, all[i + by]).with(i + by, all[i]);

export function SessionPage({ s, ...p }: HealthProps & { s: Session }) {
  const { db, act } = p;
  const canEdit = useApp((x) => x.canEdit);
  const [picking, setPicking] = useState(false);
  const put = (next: Record<string, unknown>, said?: string) => void p.change('sessions', s, next, said);
  const exercises = (next: SessionExercise[], said?: string) => put({ exercises: next }, said);
  const plan = db.plans.find((x) => x.id === s.plan);
  const sets = workingSets(s);
  return (
    <HealthSheet
      tab={p.tab}
      record={{ title: <Put name="What it was" value={s.title} onSave={(title) => title && put({ title })} />, from: 'training' }}
      lede={`${dayLong(s.day)}${s.minutes ? `, ${some(s.minutes, 'minute')}` : ''}${sets ? `, ${some(sets, 'set')} of ${some(s.exercises.length, 'exercise')}` : ''}.`}
      menu={() => [{ label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => { removeSession(act, s); openModule('health', 'training'); } }]}
    >
      <Facts
        of={[
          ['Day', <Put name="Day" kind="date" value={s.day} shown={dayLong(s.day)} onSave={(day) => day && put({ day })} />],
          ['Kind', <PutOne name="Kind" value={s.kind} of={SESSION_KINDS} onSave={(kind) => put({ kind })} />],
          ['Minutes', <Put name="Minutes" kind="number" value={s.minutes === undefined ? '' : String(s.minutes)} onSave={(v) => put({ minutes: numberIn(v) ?? null })} />],
          plan && ['Plan', <button type="button" className="d-link" onClick={() => openPlan(plan.id)}>{plan.name}</button>],
          ['How hard', <Answer m={score('effort', 'How hard', 1)} entry={{ n: s.effort } as never} onSay={(effort) => put({ effort })} />],
          ['Pain before', <><Answer m={score('pain', 'Pain before starting, 0 is none', 0)} entry={{ n: s.pain } as never} onSay={(pain) => put({ pain })} />{(s.pain ?? 0) >= 5 && <p className="ps-warn">That’s a lot of pain to train through. Think about the low-impact exercises today, or resting, and see your GP if it keeps up.</p>}</>],
        ]}
      />
      {s.exercises.map((e, i) => {
        const before = lastTime(db, e.name, s.day);
        const mine = (next: Partial<SessionExercise>, said?: string) => exercises(s.exercises.with(i, { ...e, ...next }), said);
        const set = (j: number, next: Partial<WorkSet>) => mine({ sets: e.sets.with(j, { ...e.sets[j], ...next }) });
        const best = Math.max(0, ...e.sets.filter((x) => x.weight && x.reps).map((x) => oneRepMax(x.weight!, x.reps!)));
        // Distance and seconds have their columns only where this exercise uses them, or nothing is written yet.
        const figures = FIGURES.filter(([k]) => (k !== 'distance' && k !== 'seconds') || e.sets.some((x) => x[k]) || s.kind !== 'strength');
        return (
          <Part
            key={`${e.name}${i}`}
            name={e.name}
            acts={
              <Tool
                icon="more"
                name={`More for ${e.name}`}
                onClick={(ev) =>
                  openMenu(ev.currentTarget, [
                    { label: 'Move up', disabled: !i, run: () => exercises(swap(s.exercises, i, -1)) },
                    { label: 'Move down', disabled: i === s.exercises.length - 1, run: () => exercises(swap(s.exercises, i, 1)) },
                    { separator: true },
                    { label: 'Take it out', icon: 'close', run: () => exercises(s.exercises.toSpliced(i, 1), `${e.name} is taken out.`) },
                  ])
                }
              />
            }
          >
            {before && <p className="d-said ps-over">Last time, {dayWords(before.day)}: {before.sets.filter((x) => x.kind !== 'warm-up').map(setWords).join(', ')}.</p>}
            {e.sets.length > 0 && (
              <div className="d-table-box">
                <table className="d-table ps-table">
                  <thead><tr><th>Set</th>{figures.map(([k, l]) => <th key={k} data-n>{l}</th>)}<th>Kind</th><th>Done</th><th aria-label="Take out" /></tr></thead>
                  <tbody>
                    {e.sets.map((x, j) => (
                      <tr key={j}>
                        <td>{j + 1}</td>
                        {figures.map(([k, l]) => <td key={k} data-n><Cell number name={`Set ${j + 1}, ${l}`} hint={before?.sets[j]?.[k]?.toString()} value={x[k]?.toString() ?? ''} onSave={(v) => set(j, { [k]: numberIn(v) })} /></td>)}
                        <td><PutOne name="Kind" value={x.kind ?? 'working'} of={KINDS} onSave={(kind) => set(j, { kind: kind as SetKind })} /></td>
                        <td><Tick on={!!x.done} name={`Set ${j + 1} done`} disabled={!canEdit} onChange={(done) => set(j, { done })} /></td>
                        <td><Tool icon="close" name={`Take out set ${j + 1}`} disabled={!canEdit} onClick={() => mine({ sets: e.sets.toSpliced(j, 1) }, `Set ${j + 1} is taken out.`)} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="d-bar ps-under">
              <Btn kind="quiet" disabled={!canEdit} onClick={() => mine({ sets: [...e.sets, { ...e.sets.at(-1), done: false }] })}>Add a set</Btn>
              {best > 0 && <span className="d-said">The best set works out at about {best} kg for one.</span>}
            </div>
          </Part>
        );
      })}
      <div className="d-bar ps-next"><Btn disabled={!canEdit} onClick={() => setPicking(true)}>Add an exercise</Btn></div>
      <Part name="How it went"><p className="ps-words"><Put name="How it went" kind="long" add="Write a few words" value={s.notes ?? ''} onSave={(notes) => put({ notes: notes || null })} /></p></Part>
      {picking && <Exercises db={db} act={act} onClose={() => setPicking(false)} onPick={(e) => { setPicking(false); exercises([...s.exercises, { ...e, sets: [{}] }]); }} />}
    </HealthSheet>
  );
}
