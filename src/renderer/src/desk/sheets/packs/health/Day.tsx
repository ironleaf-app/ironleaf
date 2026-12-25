// Health opens on the day: its numbers against what you are after, its few questions, a line each, the habits to tick
// and what is coming up. Under them the week, a line for each thing kept, so any earlier day can be read and filled in.

import { useRef, useState } from 'react';
import { addDays, checkinState, dayWords, entryOn, measureStreak, planDayFor, sessionsInWeek, todayIso, upcoming, weekStart, weekdayOf, type HealthDb, type Measure } from '../../../../../../shared/health';
import { answeredDays, dayAims, sessionWeeks } from '../../../../../../shared/health-sums';
import { partOn } from '../../../../../../shared/life-modules';
import { Icon } from '../../../../components/Icon';
import { openModule, useModules } from '../../../../state/modules';
import { useApp } from '../../../../state/store';
import { Squares, Trail, Weeks } from '../../../kit/figures';
import { Numbers } from '../../../kit/pack';
import { Btn, Part, Row, Rows, Tick, Tool } from '../../../kit/parts';
import { cap } from '../../today/Line';
import { many } from '../../today/say';
import { Ledger } from '../ledger';
import { DayStep, dayLong, dayShort, whenSaid } from '../self/days';
import { aimSum } from './aims';
import { Asks } from './Answer';
import { HealthSheet, NOT_ADVICE, type HealthProps } from './Sheet';
import { logSession, startDay } from './Training';
import { H } from './useHealth';
import { bookVisit, Happened, visitWhen, VisitRow } from './Visits';

/** A day's answer as it stands in the week. */
function Said({ m, db, day }: { m: Measure; db: HealthDb; day: string }) {
  const e = entryOn(db, m.id, day);
  if (!e) return null;
  if (m.kind === 'yesno') return e.yes ? <Icon name="check" size={15} /> : <>No</>;
  return <>{Math.round((e.n ?? 0) * 100) / 100}</>;
}

/** The fortnight up to a day: a line for a figure, a square a day for a yes or no. */
function Lately({ m, db, day }: { m: Measure; db: HealthDb; day: string }) {
  if (m.kind === 'yesno') return <Squares row size={9} name={`${m.name}, two weeks`} of={answeredDays(db, m.id, day, 3).slice(-14)} today={day} />;
  return <Trail width={150} name={`${m.name}, two weeks`} of={Array.from({ length: 14 }, (_, i) => entryOn(db, m.id, addDays(day, i - 13))?.n ?? null)} />;
}

export function DayPage(p: HealthProps) {
  const { db, act } = p;
  const canEdit = useApp((s) => s.canEdit);
  const sw = useModules();
  const on = (part: string) => partOn(sw, 'health', part);
  const today = todayIso();
  const [day, setDay] = useState(today);
  const now = checkinState(db);
  const asked = on('checkin') ? now.measures : [];
  const left = asked.filter((m) => !entryOn(db, m.id, day)).length;
  const habits = on('habits') ? db.measures.filter((m) => m.kind === 'yesno' && !m.archived && !asked.includes(m)) : [];
  const monday = weekStart(day);
  const thisWeek = monday === weekStart(today);
  const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const sessions = on('training') ? sessionsInWeek(db, day) : [];
  const kept = [...asked, ...habits].filter((m) => m.kind !== 'text');
  const soon = on('appointments') ? upcoming(db, today, 60) : [];
  const next = on('training') && !sessionsInWeek(db, today).some((s) => s.day === today) ? db.plans.filter((x) => !x.archived).flatMap((plan) => { const d = planDayFor(db, plan, today); return d ? [{ plan, d }] : []; }) : [];
  const begin = [
    on('training') && !db.sessions.length && !db.plans.length && { name: 'Log a session', say: 'Weights, a run, a swim: what you did and how it felt.', run: () => logSession(act) },
    on('food') && !db.meals.length && { name: 'Write down a meal', say: 'Energy and protein against what you are after, if you give them.', run: () => openModule('health', 'food') },
    on('appointments') && !db.appointments.length && { name: 'Book a visit', say: 'You are reminded before it, and its results have a place to go.', run: () => bookVisit(act) },
  ].filter((x) => !!x);

  const done = sessions.length;
  const target = thisWeek ? db.targets.sessionsPerWeek : undefined;
  const run = now.streak;
  const numbers = [
    left > 0 && { id: 'left', n: left, label: left === 1 ? 'question left' : 'questions left' },
    asked.length > 0 && !left && run.current > 1 && { id: 'left', n: `${run.current} days`, label: `in a row, ${run.best > run.current ? `the best ${run.best}` : 'the best yet'}`, title: 'Days with every question answered' },
    ...dayAims(db, day)
      .filter((a) => on(a.id === 'sleep' ? 'sleep' : 'food') && (a.n || (a.of && a.id !== 'sleep' && day === today)))
      .map(aimSum),
    on('training') && db.sessions.length > 0 && (done || target) && {
      id: 'training',
      n: done || target,
      label: `${done && target ? `of ${target} ` : ''}${(target ?? done) === 1 ? 'session' : 'sessions'} ${done ? '' : 'to do '}${thisWeek ? 'this' : 'that'} week`,
      draw: <Weeks name="Sessions" of={sessionWeeks(db, day, 8)} />,
    },
  ];
  const questions = useRef<HTMLDivElement>(null);
  const goes = (id: string) => {
    if (id === 'left') questions.current?.querySelector<HTMLElement>(left ? 'li:not([data-done]) :is(input, [tabindex="0"])' : 'input, [tabindex="0"]')?.focus();
    else openModule('health', id === 'sleep' || id === 'training' ? id : 'food');
  };
  const says = [
    day !== today && `Looking back at ${dayLong(day, today)}.`,
    day === today && asked.length > 0 && (left === asked.length ? `${cap(many(left))} ${left === 1 ? 'question' : 'questions'} for today.` : left ? `${cap(many(left))} of today’s questions ${left === 1 ? 'is' : 'are'} left.` : 'Today’s questions are answered.'),
    soon[0] && `${soon[0].who} ${visitWhen(soon[0])}.`,
  ].filter(Boolean);

  const beside = [
    habits.length > 0 && (
      <Part key="habits" name="Habits" acts={<Btn kind="quiet" onClick={() => openModule('health', 'habits')}>All of them</Btn>}>
        <Ledger
          name="Habits"
          first="Habit"
          of={habits}
          id={(m) => m.id}
          title={(m) => m.name}
          tick={(m) => <Tick on={entryOn(db, m.id, day)?.yes === true} name={m.name} disabled={!canEdit} onChange={(v) => void act(H().entry(m.id, day, v || null))} />}
          say={(m) => { const n = measureStreak(db, m.id, today).current; return n > 1 && `${n} days in a row`; }}
          cols={[{ name: 'Two weeks', w: 'max-content', by: (m) => measureStreak(db, m.id, today).current, cell: (m) => <Lately m={m} db={db} day={day} /> }]}
        />
      </Part>
    ),
    (soon.length > 0 || next.length > 0) && (
      <Part key="soon" name="Coming up">
        <Rows name="Coming up">
          {next.map(({ plan, d }) => (
            <Row key={plan.id} name={[d.label, d.title].filter(Boolean).join(': ')} say={d.exercises.map((e) => e.name).join(', ')} facts={<span>{plan.name}</span>} aside={d.weekday === undefined ? 'Next' : 'Today'} acts={<Btn kind="quiet" disabled={!canEdit} onClick={() => startDay(act, plan, d)}>Start it</Btn>} onOpen={() => openModule('health', 'training')} />
          ))}
          {soon.slice(0, 4).map((a) => <VisitRow key={a.id} a={a} act={act} />)}
        </Rows>
      </Part>
    ),
    begin.length > 0 && (
      <Part key="also" name="Also here"><Rows name="Also here">{begin.map((b) => <Row key={b.name} name={b.name} say={b.say} onOpen={canEdit ? b.run : undefined} />)}</Rows></Part>
    ),
  ].filter(Boolean);

  return (
    <HealthSheet
      tab={p.tab}
      here="overview"
      lede={says.join(' ') || 'What you log stays on this PC, encrypted.'}
      acts={<DayStep day={day} onDay={setDay} />}
      top={<Numbers name="The day in numbers" of={numbers} onChange={goes} />}
    >
      <Happened db={db} act={act} />
      <div className="d-spread ps-two" data-lead ref={questions}>
        <Part name="Questions" count={asked.length > 0 && left ? `${asked.length - left} of ${asked.length} answered` : undefined}>
          {asked.length > 0 ? <Asks name="Today’s questions" of={asked} day={day} db={db} act={act} /> : <p className="d-said">Nothing is asked each day yet. <button type="button" className="d-link" onClick={() => openModule('health', 'settings')}>Choose the questions</button></p>}
        </Part>
        {beside.length > 0 && <div>{beside}</div>}
      </div>
      {(kept.length > 0 || on('training')) && (
        <Part
          name={thisWeek ? 'This week' : `The week of ${dayShort(monday, today)}`}
          acts={
            <>
              <Tool icon="back" name="The week before" onClick={() => setDay(addDays(day, -7))} />
              <Tool icon="forward" name="The week after" disabled={addDays(monday, 7) > today} onClick={() => setDay(addDays(day, 7) > today ? today : addDays(day, 7))} />
            </>
          }
        >
          <div className="d-table-box">
            <table className="d-table ps-week">
              <thead>
                <tr>
                  <th aria-label="What" />
                  {week.map((d) => (
                    <th key={d}>
                      <button type="button" disabled={d > today} aria-pressed={d === day} title={dayLong(d, today)} onClick={() => setDay(d)}>{dayWords(d, d).replace(/ \w+$/, '')}</button>
                    </th>
                  ))}
                  <th data-lately>Two weeks</th>
                </tr>
              </thead>
              <tbody>
                {kept.map((m) => (
                  <tr key={m.id}>
                    <th scope="row">{m.name}{m.unit && <small>{m.unit}</small>}</th>
                    {week.map((d) => <td key={d} data-here={d === day || undefined}><Said m={m} db={db} day={d} /></td>)}
                    <td data-lately><Lately m={m} db={db} day={day} /></td>
                  </tr>
                ))}
                {on('training') && (
                  <tr>
                    <th scope="row">Training</th>
                    {week.map((d) => {
                      const did = sessions.filter((s) => s.day === d);
                      const plan = d >= today && !did.length ? db.plans.find((x) => !x.archived && x.days.some((y) => y.weekday === weekdayOf(d))) : undefined;
                      const planned = plan && planDayFor(db, plan, d);
                      return (
                        <td key={d} data-here={d === day || undefined}>
                          {did.map((s) => <button key={s.id} type="button" className="ps-put" title={s.title} aria-label={s.title} onClick={() => openModule('health', `session:${s.id}`)}><Icon name="check" size={15} /><span>{s.title}</span></button>)}
                          {planned && <i title={`Planned ${whenSaid(d)}`}>{planned.title || planned.label}</i>}
                        </td>
                      );
                    })}
                    <td data-lately />
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Part>
      )}
      <p className="d-said ps-foot">{NOT_ADVICE}</p>
    </HealthSheet>
  );
}
