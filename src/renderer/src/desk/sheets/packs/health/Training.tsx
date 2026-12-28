// Training: what is next on the plan, the sessions done, the plans, and the best of each exercise.

import { useState } from 'react';
import { dayWords, newId, personalBests, planDayFor, planWeek, SESSION_KINDS, sessionsInWeek, todayIso, weekdayName, weekStart, type HealthDb, type Plan, type PlanDay, type Session, type SessionKind } from '../../../../../../shared/health';
import { lifts, musclesAgainstLast, sessionWeeks } from '../../../../../../shared/health-sums';
import type { MenuItem } from '../../../../components/Menu';
import { openModule } from '../../../../state/modules';
import { useApp } from '../../../../state/store';
import { openRecordForm, valueNumber, valueWords } from '../../../../views/modules/RecordForm';
import { Bars, Curve, dayShort, Lines, Ring, Trail } from '../../../kit/figures';
import { LIST_KEYS, Numbers } from '../../../kit/pack';
import { Btn, None, Part, Row, Rows } from '../../../kit/parts';
import { cap } from '../../today/Line';
import { many } from '../../today/say';
import { Ledger } from '../ledger';
import { Change } from '../pw/parts';
import { whenSaid } from '../self/days';
import { numberIn } from '../self/Put';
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

export const removeSession = (act: Act, s: Session) => void act(H().remove('sessions', s.id), `${s.title} is deleted.`, () => H().put('sessions', { ...s }));

/** How the week stands: what is aimed for while none is done, then how many are. */
export const weekSaid = (done: number, target?: number) => (done ? `${cap(many(done))} ${target ? `of ${many(target)} sessions done` : done === 1 ? 'session' : 'sessions'} this week` : `${cap(many(target ?? 0))} ${target === 1 ? 'session' : 'sessions'} to do this week`);

const FELT = Array.from({ length: 10 }, (_, i) => String(i + 1));
/** How many weeks the bars go back. */
const BACK = 12;

/** Every session, or one week's, with its facts changed where they stand. */
function Sessions({ of, act, change }: { of: readonly Session[] } & Pick<HealthProps, 'act' | 'change'>) {
  const put = (s: Session, next: Record<string, unknown>) => change('sessions', s, next);
  return (
    <Ledger
      name="Sessions"
      first="What it was"
      of={of}
      id={(s) => s.id}
      title={(s) => s.title}
      cap={10}
      open={(s) => openSession(s.id)}
      cols={[
        { name: 'Kind', from: 'l', w: 'max-content', by: (s) => kindSaid(s.kind), cell: (s) => <Change name="Kind" value={kindSaid(s.kind)} of={SESSION_KINDS.map((k) => k.label)} save={(v) => put(s, { kind: SESSION_KINDS.find((k) => k.label === v)!.id })} /> },
        { name: 'Sets', n: true, from: 'l', under: false, by: (s) => workingSets(s) || null, cell: (s) => workingSets(s) || '' },
        { name: 'How long', n: true, from: 'm', by: (s) => s.minutes, cell: (s) => <Change name="Minutes" kind="number" value={s.minutes?.toString() ?? ''} shown={`${s.minutes} min`} save={(v) => put(s, { minutes: numberIn(v) ?? null })} /> },
        { name: 'How hard', n: true, from: 'm', under: 'Effort', by: (s) => s.effort, cell: (s) => <Change name="How hard, 1 to 10" value={s.effort?.toString() ?? ''} of={FELT} save={(v) => put(s, { effort: Number(v) || null })} /> },
        { name: 'Day', n: true, by: (s) => s.day, cell: (s) => <Change name="Day" kind="date" value={s.day} shown={dayWords(s.day)} save={(day) => (day ? put(s, { day }) : Promise.resolve(false))} /> },
      ]}
      say={(s) => s.by && s.by !== 'you' && `Logged by ${s.by}`}
      short
      menu={(s) => [{ label: 'Delete', icon: 'trash', danger: true, run: () => removeSession(act, s) }]}
    />
  );
}

/** Each exercise's best, and the one looked at from its first day to its last. */
function Lifts({ db }: { db: HealthDb }) {
  const all = lifts(db);
  const bests = new Map(personalBests(db).map((b) => [b.exercise.toLowerCase(), b]));
  const [chosen, setChosen] = useState('');
  const it = all.find((l) => l.name === chosen) ?? all.find((l) => l.days.length > 1);
  if (!all.length) return null;
  const said = (kg: boolean) => (n: number) => (kg ? `${n} kg` : some(n, 'rep'));
  return (
    <div className="d-spread ps-two" data-lead>
      <Part name="Your best" count={all.length}>
        <Ledger
          name="Your best"
          first="Exercise"
          of={all}
          id={(l) => l.name}
          title={(l) => l.name}
          short
          cap={12}
          open={(l) => setChosen(l.name)}
          data={(l) => ({ 'data-on': l === it ? '' : undefined })}
          cols={[
            { name: 'Best set', by: (l) => bests.get(l.name.toLowerCase())?.weight, cell: (l) => { const b = bests.get(l.name.toLowerCase()); return b && (b.weight ? `${b.weight} kg for ${b.reps}` : some(b.bodyweightReps ?? 0, 'rep')); } },
            { name: 'One rep, about', n: true, from: 'm', under: false, by: (l) => bests.get(l.name.toLowerCase())?.estimate || null, cell: (l) => { const b = bests.get(l.name.toLowerCase()); return b?.estimate ? `${b.estimate} kg` : ''; } },
            { name: 'Lately', from: 'l', w: 'max-content', under: false, cell: (l) => <Trail width={96} name={`${l.name}, ${some(l.days.length, 'day')}`} of={l.days.map((d) => d.n)} /> },
            { name: 'When', n: true, by: (l) => bests.get(l.name.toLowerCase())?.day, cell: (l) => dayWords(bests.get(l.name.toLowerCase())!.day) },
          ]}
        />
      </Part>
      {it && it.days.length > 1 && (
        <Part name={it.name}>
          <Curve name={it.name} of={it.days} say={said(it.kg)} axis={(n) => String(n)} today={todayIso()} height={230} />
          <p className="d-said ps-under">{it.kg ? 'What you could lift once, worked out from the best set by Epley’s formula, weight × (1 + reps ÷ 30). It is a guide, not something to test.' : 'The most reps in one set each day.'}</p>
        </Part>
      )}
    </div>
  );
}

export function TrainingPage(p: HealthProps) {
  const { db, act } = p;
  const canEdit = useApp((s) => s.canEdit);
  const [week, setWeek] = useState('');
  const [library, setLibrary] = useState(false);
  const today = todayIso();
  const monday = weekStart(today);
  const now = sessionsInWeek(db, today);
  const plans = db.plans.filter((x) => !x.archived);
  const recent = db.sessions.filter((s) => !week || weekStart(s.day) === week).sort((a, b) => b.day.localeCompare(a.day) || b.at - a.at);
  const next = plans.flatMap((plan) => { const d = planDayFor(db, plan, today); return d ? [{ plan, d }] : []; })[0];
  const minutes = now.reduce((n, s) => n + (s.minutes ?? 0), 0);
  const target = db.targets.sessionsPerWeek;
  const weeks = sessionWeeks(db, today, BACK);
  const muscles = musclesAgainstLast(db, week || today);
  const sets = now.reduce((n, s) => n + workingSets(s), 0);
  const numbers = [
    (now.length || target) && { id: 'week', n: now.length || target, label: now.length ? `${target ? `of ${target} ` : ''}${(target ?? now.length) === 1 ? 'session' : 'sessions'} this week` : 'to do this week' },
    minutes > 0 && { id: 'minutes', n: minutes, label: 'minutes this week' },
    sets > 0 && { id: 'sets', n: sets, label: 'sets this week' },
    db.sessions.length > 0 && { id: 'all', n: db.sessions.length, label: db.sessions.length === 1 ? 'session in all' : 'sessions in all' },
  ];
  return (
    <HealthSheet
      tab={p.tab}
      here="training"
      lede={next ? `Next is ${planDayName(next.d)}.` : now.length || target ? `${weekSaid(now.length, target)}.` : 'No session yet this week.'}
      acts={
        <>
          {next && <Btn kind="main" disabled={!canEdit} onClick={() => startDay(act, next.plan, next.d)}>Start {next.d.label}</Btn>}
          <Btn kind={next ? undefined : 'main'} disabled={!canEdit} onClick={() => logSession(act)}>Log a session</Btn>
        </>
      }
      menu={() => [{ label: 'New plan', icon: 'calendar', disabled: !canEdit, run: () => newPlan(act) }, { label: 'Your exercises', icon: 'list', run: () => setLibrary(true) }]}
      keys={recent.length > 1 ? LIST_KEYS : undefined}
      top={
        db.sessions.length > 0 && (
          <>
            <Numbers name="Training in numbers" of={numbers} value={week === monday ? 'week' : week ? undefined : 'all'} onChange={(id) => setWeek(id === 'all' || week === monday ? '' : monday)} />
            {weeks.length > 1 && (
              <Part name="Sessions each week">
                <Bars name="Sessions each week" of={weeks.map((w) => ({ id: w.week, label: dayShort(w.week), n: w.n, part: w.week === monday, tone: target && w.n >= target ? 'ok' : undefined }))} say={(n) => some(n, 'session')} short={String} aim={target} value={week} onPick={(id) => setWeek(id === week ? '' : id)} height={110} />
              </Part>
            )}
          </>
        )
      }
    >
      {!db.sessions.length && !plans.length && <None title="Nothing logged yet" act={<Btn disabled={!canEdit} onClick={() => newPlan(act)}>Make a plan</Btn>}>Log a session when you have done one, or make a plan and start its first day.</None>}
      <div className="d-spread ps-two" data-lead>
        {db.sessions.length > 0 && (
          <Part name={!week ? 'Sessions' : week === monday ? 'This week' : `The week of ${dayShort(week)}`} count={recent.length || undefined} acts={week && <Btn kind="quiet" onClick={() => setWeek('')}>All of them</Btn>}>
            {recent.length ? <Sessions of={recent} act={act} change={p.change} /> : <p className="d-said">None that week.</p>}
          </Part>
        )}
        <div>
          {muscles.length > 0 && (
            <Part name={week && week !== monday ? 'Sets that week' : 'Sets this week'}>
              <Lines name="Sets for each muscle" of={muscles.slice(0, 7).map((m) => ({ id: m.muscle, name: cap(m.muscle), n: m.sets, mark: m.last, say: m.sets || 'none yet', title: `${some(m.sets, 'set')}, ${m.last || 'none'} the week before` }))} marks="The week before" />
            </Part>
          )}
          {(plans.length > 0 || db.sessions.length > 0) && (
            <Part name="Plans" count={plans.length || undefined} acts={<Btn kind="quiet" disabled={!canEdit} onClick={() => newPlan(act)}>New plan</Btn>}>
              {plans.length > 0 ? (
                <Rows name="Plans">
                  {plans.map((x) => {
                    const d = planDayFor(db, x, today);
                    const at = planWeek(x, today);
                    return (
                      <Row
                        key={x.id}
                        name={x.name}
                        say={x.days.map((y) => (y.weekday === undefined ? planDayName(y) : `${weekdayName(y.weekday)}, ${y.title || y.label}`)).join('. ')}
                        facts={<span>{planSays(x)}</span>}
                        lead={at && at.week > 0 ? <Ring part={at.week / at.of} size={40} name={planSays(x)} /> : undefined}
                        onOpen={() => openPlan(x.id)}
                        acts={d && <Btn kind="quiet" disabled={!canEdit} onClick={() => startDay(act, x, d)}>Start {d.label}</Btn>}
                        menu={() => planMenu(act, x)}
                      />
                    );
                  })}
                </Rows>
              ) : (
                <p className="d-said">A plan says what each day holds, on set weekdays or one after another, and lays the sets out ready.</p>
              )}
            </Part>
          )}
        </div>
      </div>
      <Lifts db={db} />
      {library && <Exercises db={db} act={act} onClose={() => setLibrary(false)} />}
    </HealthSheet>
  );
}
