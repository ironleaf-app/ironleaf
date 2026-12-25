// Training: what is next on the plan, the sessions done, the plans, and the best of each exercise.

import { useState } from 'react';
import { dayWords, newId, personalBests, planDayFor, planWeek, SESSION_KINDS, sessionsInWeek, todayIso, volumeByMuscle, weekdayName, type HealthDb, type Plan, type PlanDay, type Session, type SessionKind } from '../../../../../../shared/health';
import type { MenuItem } from '../../../../components/Menu';
import { openModule } from '../../../../state/modules';
import { useApp } from '../../../../state/store';
import { openRecordForm, valueNumber, valueWords } from '../../../../views/modules/RecordForm';
import { Btn, None, Part, Row, Rows } from '../../../kit/parts';
import { cap } from '../../today/Line';
import { many } from '../../today/say';
import { whenSaid } from '../self/days';
import { Exercises } from './Exercises';
import { HealthSheet, type HealthProps } from './Sheet';
import { H, type Act } from './useHealth';

const openSession = (id: string) => openModule('health', `session:${id}`);
export const openPlan = (id: string) => openModule('health', `plan:${id}`);
export const workingSets = (s: Pick<Session, 'exercises'>) => s.exercises.reduce((n, e) => n + e.sets.filter((x) => x.kind !== 'warm-up').length, 0);
export const some = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString('en-AU')} ${n === 1 ? one : more}`;
const kindSaid = (k: SessionKind) => SESSION_KINDS.find((x) => x.id === k)?.label ?? '';
const planDayName = (d: PlanDay) => [d.label, d.title].filter(Boolean).join(': ');

/** A session begun from a plan's day, its sets laid out ready; the page keeps each change as it is made. */
export function startDay(act: Act, plan: Plan, d: PlanDay): void {
  const id = newId();
  const first = (reps?: string) => Number(String(reps ?? '').split(/[-–]/)[0]) || undefined;
  void act(
    H().put('sessions', { id, day: todayIso(), title: planDayName(d), kind: 'strength', plan: plan.id, planDay: d.id, exercises: d.exercises.map((e) => ({ name: e.name, exercise: e.exercise, sets: Array.from({ length: e.sets ?? 3 }, () => ({ reps: first(e.reps) })) })) }),
    `${d.label} is started. It is kept as you go.`,
    () => H().remove('sessions', id),
  ).then((ok) => ok && openSession(id));
}

export function logSession(act: Act): void {
  openRecordForm({
    title: 'Log a session',
    icon: 'bolt',
    line: 'What it was and how it felt. Exercises and sets go in on its page.',
    ok: 'Log it',
    fields: [
      { key: 'title', label: 'What it was', kind: 'text', required: true, wide: true, placeholder: 'Upper body, 5 km run, yoga' },
      { key: 'day', label: 'Day', kind: 'date', required: true, value: todayIso() },
      { key: 'kind', label: 'Kind', kind: 'choice', options: SESSION_KINDS.map((k) => k.id), optionLabels: Object.fromEntries(SESSION_KINDS.map((k) => [k.id, k.label])) },
      { key: 'minutes', label: 'Minutes', kind: 'number' },
      { key: 'effort', label: 'How hard, 1 to 10', kind: 'number' },
    ],
    submit: async (v) => {
      const id = newId();
      const kept = H().put('sessions', { id, title: valueWords(v, 'title'), day: valueWords(v, 'day'), kind: valueWords(v, 'kind'), minutes: valueNumber(v, 'minutes'), effort: valueNumber(v, 'effort'), exercises: [] });
      await kept;
      void act(kept);
      openSession(id);
    },
  });
}

function newPlan(act: Act): void {
  const id = newId();
  void act(H().put('plans', { id, name: 'A new plan', days: [{ id: newId(), label: 'Day A', title: '', exercises: [] }] }), 'A plan is started. Name it, and say what each day holds.', () => H().put('plans', { id, archived: true })).then((ok) => ok && openPlan(id));
}

export const planMenu = (act: Act, p: Plan): MenuItem[] => [
  { label: 'Put it away', icon: 'folder', run: () => void act(H().put('plans', { ...p, archived: true }), `${p.name} is put away. Its sessions stay.`, () => H().put('plans', { ...p, archived: false })) },
];
export const planSays = (p: Plan): string => {
  const week = planWeek(p, todayIso());
  return [week ? (week.week ? `Week ${week.week} of ${week.of}` : `Starts ${whenSaid(p.start!)}`) : p.weeks ? `${p.weeks} weeks` : '', some(p.days.length, 'day')].filter(Boolean).join(', ');
};

const SessionRow = ({ s, act }: { s: Session; act: Act }) => (
  <Row
    name={s.title}
    facts={[kindSaid(s.kind), s.exercises.length > 0 && some(s.exercises.length, 'exercise'), workingSets(s) > 0 && some(workingSets(s), 'set'), s.minutes && `${s.minutes} min`, s.effort && `Effort ${s.effort} of 10`, s.by && s.by !== 'you' && `Logged by ${s.by}`].filter(Boolean).map((f) => <span key={String(f)}>{f}</span>)}
    aside={cap(whenSaid(s.day))}
    onOpen={() => openSession(s.id)}
    menu={() => [{ label: 'Delete', icon: 'trash', danger: true, run: () => removeSession(act, s) }]}
  />
);
export const removeSession = (act: Act, s: Session) => void act(H().remove('sessions', s.id), `${s.title} is deleted.`, () => H().put('sessions', { ...s }));

function Bests({ db }: { db: HealthDb }) {
  const bests = personalBests(db);
  if (!bests.length) return null;
  return (
    <Part name="Personal bests" count={bests.length}>
      <div className="d-table-box">
        <table className="d-table ps-table">
          <thead><tr><th>Exercise</th><th>Best set</th><th data-n>One rep, about</th><th data-n>When</th></tr></thead>
          <tbody>
            {bests.map((b) => (
              <tr key={b.exercise}>
                <td>{b.exercise}</td>
                <td>{b.weight ? `${b.weight} kg for ${b.reps}` : some(b.bodyweightReps ?? 0, 'rep')}</td>
                <td data-n>{b.estimate ? `${b.estimate} kg` : ''}</td>
                <td data-n>{dayWords(b.day)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="d-said ps-under">What you could lift once is worked out from the best set by Epley’s formula, weight × (1 + reps ÷ 30). It is a guide, not something to test.</p>
    </Part>
  );
}

/** How the week stands: what is aimed for while none is done, then how many are. */
export const weekSaid = (done: number, target?: number) => (done ? `${cap(many(done))} ${target ? `of ${many(target)} sessions done` : done === 1 ? 'session' : 'sessions'} this week` : `${cap(many(target ?? 0))} ${target === 1 ? 'session' : 'sessions'} to do this week`);

export function TrainingPage(p: HealthProps) {
  const { db, act } = p;
  const canEdit = useApp((s) => s.canEdit);
  const [all, setAll] = useState(false);
  const [library, setLibrary] = useState(false);
  const today = todayIso();
  const week = sessionsInWeek(db, today);
  const plans = db.plans.filter((x) => !x.archived);
  const recent = db.sessions.toSorted((a, b) => b.day.localeCompare(a.day) || b.at - a.at);
  const next = plans.flatMap((plan) => { const d = planDayFor(db, plan, today); return d ? [{ plan, d }] : []; })[0];
  const minutes = week.reduce((n, s) => n + (s.minutes ?? 0), 0);
  const target = db.targets.sessionsPerWeek;
  const muscles = volumeByMuscle(db, today).slice(0, 3);
  const says = [
    week.length || target ? `${weekSaid(week.length, target)}${minutes ? `, ${some(minutes, 'minute')}` : ''}.` : 'No session yet this week.',
    muscles.length > 0 && `Most sets went to ${muscles.map((m) => `${m.muscle} (${m.sets})`).join(', ')}.`,
    next && `Next is ${planDayName(next.d)}.`,
  ].filter(Boolean);
  return (
    <HealthSheet
      tab={p.tab}
      here="training"
      lede={says.join(' ')}
      acts={
        <>
          {next && <Btn kind="main" disabled={!canEdit} onClick={() => startDay(act, next.plan, next.d)}>Start {next.d.label}</Btn>}
          <Btn kind={next ? undefined : 'main'} disabled={!canEdit} onClick={() => logSession(act)}>Log a session</Btn>
        </>
      }
      menu={() => [{ label: 'New plan', icon: 'calendar', disabled: !canEdit, run: () => newPlan(act) }, { label: 'Your exercises', icon: 'list', run: () => setLibrary(true) }]}
    >
      {!recent.length && !plans.length && <None title="Nothing logged yet" act={<Btn disabled={!canEdit} onClick={() => newPlan(act)}>Make a plan</Btn>}>Log a session when you have done one, or make a plan and start its first day.</None>}
      <div className="d-spread ps-two" data-lead>
        {recent.length > 0 && (
          <Part name="Sessions" count={recent.length}>
            <Rows name="Sessions">{(all ? recent : recent.slice(0, 8)).map((s) => <SessionRow key={s.id} s={s} act={act} />)}</Rows>
            {!all && recent.length > 8 && <Btn kind="quiet" className="d-rows-more" onClick={() => setAll(true)}>All {recent.length}</Btn>}
          </Part>
        )}
        {(plans.length > 0 || recent.length > 0) && (
          <Part name="Plans" count={plans.length || undefined} acts={<Btn kind="quiet" disabled={!canEdit} onClick={() => newPlan(act)}>New plan</Btn>}>
            {plans.length > 0 ? (
              <Rows name="Plans">
                {plans.map((x) => {
                  const d = planDayFor(db, x, today);
                  return <Row key={x.id} name={x.name} say={x.days.map((y) => (y.weekday === undefined ? planDayName(y) : `${weekdayName(y.weekday)}, ${y.title || y.label}`)).join('. ')} facts={<span>{planSays(x)}</span>} onOpen={() => openPlan(x.id)} acts={d && <Btn kind="quiet" disabled={!canEdit} onClick={() => startDay(act, x, d)}>Start {d.label}</Btn>} menu={() => planMenu(act, x)} />;
                })}
              </Rows>
            ) : (
              <p className="d-said">A plan says what each day holds, on set weekdays or one after another, and lays the sets out ready.</p>
            )}
          </Part>
        )}
      </div>
      <Bests db={db} />
      {library && <Exercises db={db} act={act} onClose={() => setLibrary(false)} />}
    </HealthSheet>
  );
}
