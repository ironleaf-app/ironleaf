// Today's lines for Health: a visit coming up or gone by, what the plan has for today, and the questions and habits
// left.

import { checkinState, daysBetween, entryOn, pastBooked, remindersDue, sessionsInWeek, timeWords, todayIso, weekdayOf } from '../../../../../../shared/health';
import { moduleOn, partOn } from '../../../../../../shared/life-modules';
import { openModule, useModules } from '../../../../state/modules';
import { cap, Line } from '../../today/Line';
import { many } from '../../today/say';
import { useHealth } from '../health/useHealth';
import { dayLong } from '../self/days';

/** Nothing is asked of a pack that is off. */
export const HealthLine = () => (moduleOn(useModules(), 'health') ? <Lines /> : null);

function Lines() {
  const sw = useModules();
  const { db } = useHealth();
  if (!db) return null;
  const on = (part: string) => partOn(sw, 'health', part);
  const today = todayIso();
  const when = (day: string) => ['today', 'tomorrow'][daysBetween(today, day)] ?? `on ${dayLong(day, today)}`;
  const visits = on('appointments') ? remindersDue(db, today) : [];
  const past = on('appointments') ? pastBooked(db, today) : [];
  const planned = on('training') && !sessionsInWeek(db, today).some((s) => s.day === today) ? db.plans.flatMap((p) => (p.archived ? [] : p.days.filter((d) => d.weekday === weekdayOf(today)).map((d) => ({ p, d })))) : [];
  const now = checkinState(db);
  const asks = on('checkin') && now.due ? now.measures.filter((m) => !entryOn(db, m.id, today)) : [];
  const habits = on('habits') ? db.measures.filter((m) => m.kind === 'yesno' && !m.archived && !asks.includes(m) && !entryOn(db, m.id, today)) : [];
  const left = [asks.length && `${many(asks.length)} ${asks.length === 1 ? 'question' : 'questions'}`, habits.length && `${many(habits.length)} ${habits.length === 1 ? 'habit' : 'habits'}`].filter(Boolean).join(' and ');
  return (
    <>
      {visits.map((a) => <Line key={a.id} say={`${a.who} ${when(a.day)}${a.time ? ` at ${timeWords(a.time)}` : ''}.`} more={[a.why, a.where].filter(Boolean).join(', ') || undefined} open={() => openModule('health', `visit:${a.id}`)} />)}
      {past.length > 0 && <Line say={past.length === 1 ? `Did ${past[0].who} happen?` : `Did these ${many(past.length)} visits happen?`} more={past.map((a) => `${past.length === 1 ? '' : `${a.who}, `}${dayLong(a.day, today)}`).join('; ')} open={() => openModule('health', 'appointments')} />}
      {planned.map(({ p, d }) => <Line key={d.id} say={`${d.title || d.label} is on the plan today.`} more={d.exercises.map((e) => e.name).join(', ') || p.name} open={() => openModule('health', 'training')} />)}
      {left && <Line say={`${cap(left)} left today.`} more={[...asks, ...habits].map((m) => m.name).join(', ')} open={() => openModule('health', asks.length ? 'overview' : 'habits')} />}
    </>
  );
}
