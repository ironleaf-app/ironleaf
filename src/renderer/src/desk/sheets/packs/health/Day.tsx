// Health opens on the day: its few questions, a line each, the habits to tick and what is coming up. Under them the
// week, a line for each thing kept, so any earlier day can be read and filled in.

import { useState } from 'react';
import { addDays, checkinState, dayWords, entryOn, measureStreak, planDayFor, sessionsInWeek, todayIso, upcoming, weekStart, weekdayOf, type HealthDb, type Measure } from '../../../../../../shared/health';
import { partOn } from '../../../../../../shared/life-modules';
import { Icon } from '../../../../components/Icon';
import { openModule, useModules } from '../../../../state/modules';
import { useApp } from '../../../../state/store';
import { Btn, Part, Row, Rows, Tick, Tool } from '../../../kit/parts';
import { cap } from '../../today/Line';
import { many } from '../../today/say';
import { DayStep, dayLong, dayShort, whenSaid } from '../self/days';
import { Asks } from './Answer';
import { HealthSheet, NOT_ADVICE, type HealthProps } from './Sheet';
import { logSession, startDay, weekSaid } from './Training';
import { H } from './useHealth';
import { bookVisit, Happened, visitWhen, VisitRow } from './Visits';

/** A day's answer as it stands in the week. */
function Said({ m, db, day }: { m: Measure; db: HealthDb; day: string }) {
  const e = entryOn(db, m.id, day);
  if (!e) return null;
  if (m.kind === 'yesno') return e.yes ? <Icon name="check" size={15} /> : <>No</>;
  return <>{Math.round((e.n ?? 0) * 100) / 100}</>;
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

  const done = sessionsInWeek(db, today).length;
  const target = db.targets.sessionsPerWeek;
  const says = [
    asked.length > 0 && day === today && (left === asked.length ? `${cap(many(left))} ${left === 1 ? 'question' : 'questions'} for today.` : left ? `${cap(many(left))} of today’s questions ${left === 1 ? 'is' : 'are'} left.` : `Today’s questions are answered${now.streak.current > 1 ? `, ${many(now.streak.current)} days in a row` : ''}.`),
    asked.length > 0 && day !== today && `Looking back at ${dayLong(day, today)}.`,
    on('training') && db.sessions.length > 0 && (done || target) && `${weekSaid(done, target)}.`,
    soon[0] && `${soon[0].who} ${visitWhen(soon[0])}.`,
  ].filter(Boolean);

  // The first of these stands beside the questions, the others follow the week.
  const [beside, ...after] = [
    habits.length > 0 && (
      <Part key="habits" name="Habits" acts={<Btn kind="quiet" onClick={() => openModule('health', 'habits')}>Two weeks</Btn>}>
        <Rows name="Habits">
          {habits.map((m) => {
            const yes = entryOn(db, m.id, day)?.yes === true;
            const run = measureStreak(db, m.id, today).current;
            return <Row key={m.id} name={m.name} aside={run > 1 ? `${run} in a row` : undefined} tick={<Tick on={yes} name={m.name} disabled={!canEdit} onChange={(v) => void act(H().entry(m.id, day, v || null))} />} />;
          })}
        </Rows>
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
    <HealthSheet tab={p.tab} here="overview" lede={says.join(' ') || 'What you log stays on this PC, encrypted.'}>
      <Happened db={db} act={act} />
      <div className="d-spread ps-two" data-lead>
        <Part name="Questions" count={asked.length > 0 ? (left ? `${asked.length - left} of ${asked.length}` : 'All answered') : undefined} acts={<DayStep day={day} onDay={setDay} />}>
          {asked.length > 0 ? <Asks name="Today’s questions" of={asked} day={day} db={db} act={act} /> : <p className="d-said">Nothing is asked each day yet. <button type="button" className="d-link" onClick={() => openModule('health', 'settings')}>Choose the questions</button></p>}
          {day === today && now.streak.best > 1 && <p className="d-said ps-under">The longest run of days answered is {now.streak.best}.</p>}
        </Part>
        {beside}
      </div>
      {(kept.length > 0 || on('training')) && (
        <Part
          name={monday === weekStart(today) ? 'This week' : `The week of ${dayShort(monday, today)}`}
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
                </tr>
              </thead>
              <tbody>
                {kept.map((m) => (
                  <tr key={m.id}>
                    <th scope="row">{m.name}{m.unit && <small>{m.unit}</small>}</th>
                    {week.map((d) => <td key={d} data-here={d === day || undefined}><Said m={m} db={db} day={d} /></td>)}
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
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Part>
      )}
      {after}
      <p className="d-said ps-foot">{NOT_ADVICE}</p>
    </HealthSheet>
  );
}
