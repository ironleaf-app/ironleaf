// Every habit by the fortnight and by its last weeks, and the look back on a week.

import { useEffect, useRef, useState } from 'react';
import { habitTarget, weekDays, weekSummary, type Habit } from '../../../../../../shared/goals';
import { addDays, daysBetween } from '../../../../../../shared/health';
import { moduleOn } from '../../../../../../shared/life-modules';
import { REVIEW_MOODS } from '../../../../../../shared/life-records';
import { daysKept, ticksByWeek } from '../../../../../../shared/pack-sums';
import { plainText } from '../../../../../../shared/plain-text';
import { plural } from '../../../../../../shared/words';
import * as A from '../../../../state/actions';
import { openModule, useModules } from '../../../../state/modules';
import { useApp } from '../../../../state/store';
import { Bars, dayShort as dayOf, Ring, type Sum } from '../../../kit/figures';
import { Facts, Numbers } from '../../../kit/pack';
import { Btn, None, Part, Row, Rows, Tool } from '../../../kit/parts';
import { cap } from '../../today/Line';
import { many } from '../../today/say';
import { Cards } from '../card';
import { KeptCard, WEEKS } from '../kept';
import { dayShort } from '../self/days';
import { asRead, Put, PutOne } from '../self/Put';
import { listed } from '../self/words';
import { GoalsSheet, habitMenu, Habits, leftSaid, type GoalsProps } from './Sheet';
import { activeHabits, habitForm, leftToday, openGoal, refreshReview, saveReview, setHabit, tick, ticksDone, type GoalsState } from './useGoals';

/** One habit with what is kept about it: how often, and the goal it is for. */
export function HabitCard({ h, m, alone }: { h: Habit; m: GoalsState; alone?: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const own = h.source !== 'health';
  const kept = new Set(h.days);
  return (
    <KeptCard
      name={h.name}
      called={h.name}
      days={daysKept(h.days, m.today, WEEKS, h.started)}
      today={m.today}
      run={h.streak}
      best={h.best}
      total={h.total}
      unit={h.unit}
      onDay={own && canEdit ? (iso) => tick(h, iso, !kept.has(iso)) : undefined}
      near={own ? h.path : undefined}
      onOpen={() => (own ? A.openPath(h.path, { where: 'beside' }) : openModule('health', 'habits'))}
      stand={
        <p className="gl-count">
          {own && canEdit ? <PutOne name={`How often ${h.name} is done`} value={String(h.perWeek)} of={[7, 6, 5, 4, 3, 2, 1].map((n) => ({ id: String(n), label: cap(habitTarget({ perWeek: n })) }))} onSave={(v) => setHabit(h, 'days_a_week', v)} /> : cap(habitTarget(h))}
          {!alone && own && <span>{h.goal && 'for '}<PutOne name={`The goal ${h.name} is for`} value={h.goal} add="For a goal" of={[...(h.goal ? [{ id: '', label: 'No goal' }] : []), ...m.goals.filter((g) => !g.closed).map((g) => g.name)]} onSave={(v) => setHabit(h, 'goal', v)} /></span>}
          {!own && 'Kept in Health'}
        </p>
      }
      menu={() => habitMenu(h, m.goals)}
    />
  );
}

/** Ticks done in each of the last weeks, against how many there were to do. */
export function TicksDone({ m, weeks = 13, value, onPick }: { m: GoalsState; weeks?: number; value?: string; onPick?(week: string): void }) {
  const all = activeHabits(m);
  return <Bars name="Ticks done each week" of={ticksByWeek(all, m.today, weeks).map((w) => ({ id: w.week, label: dayOf(w.week), n: w.n, part: w.week === m.week.start }))} say={(n) => plural(n, 'tick')} short={String} aim={all.reduce((n, h) => n + h.perWeek, 0)} value={value} onPick={onPick} />;
}

export function HabitsPage({ tab, m }: GoalsProps) {
  const canEdit = useApp((s) => s.canEdit);
  const [back, setBack] = useState(0);
  const [which, setWhich] = useState<'all' | 'left'>('all');
  const end = addDays(m.today, -14 * back);
  const active = activeHabits(m);
  const left = leftToday(m);
  const now = active.toSorted((a, b) => (a.unit === b.unit ? b.streak - a.streak : a.unit === 'day' ? -1 : 1))[0];
  const away = m.habits.filter((h) => h.status !== 'Active');
  const done = m.week.habits.reduce((n, h) => n + Math.min(h.done, h.target), 0);
  const of = m.week.habits.reduce((n, h) => n + h.target, 0);
  const days = Array.from({ length: 14 }, (_, i) => addDays(end, i - 13));
  const sums: (Sum<'left' | 'week' | 'run' | 'total'> | false)[] = [
    { id: 'left', n: left.length, label: 'left to tick today' },
    of > 0 && ticksDone(done, of),
    now?.streak > 1 && { id: 'run', n: `${now.streak} ${now.unit}s`, label: `in a row: ${now.name}` },
    active.length > 1 && { id: 'total', n: active.reduce((n, h) => n + h.total, 0), label: 'ticks in all' },
  ];
  const goes = { left: () => setWhich(which === 'left' ? 'all' : 'left'), week: () => openModule('goals', 'review'), run: () => now && A.openPath(now.path, { where: 'beside' }), total: () => setWhich('all') };
  return (
    <GoalsSheet
      tab={tab}
      m={m}
      here="habits"
      lede={active.length ? leftSaid(left.map((h) => h.name)) : 'Something small, done most days, and ticked when it is.'}
      acts={<Btn kind="main" disabled={!canEdit} onClick={() => habitForm(m.goals)}>New habit</Btn>}
      top={
        active.length > 0 && (
          <>
            <Numbers name="Habits in numbers" of={sums} value={which === 'left' ? 'left' : undefined} onChange={(id) => goes[id]()} />
            <Part
              name={back ? `Day by day to ${dayShort(end)}` : 'Day by day'}
              acts={
                <>
                  <Tool icon="back" name="The fortnight before" onClick={() => setBack(back + 1)} />
                  <Tool icon="forward" name="The fortnight after" disabled={!back} onClick={() => setBack(back - 1)} />
                </>
              }
            >
              <Habits habits={which === 'left' ? left : active} days={days} goals={m.goals} />
            </Part>
            {which === 'all' && (
              <Part name="How each is going">
                <Cards name="How each is going">{active.map((h) => <HabitCard key={h.path} h={h} m={m} />)}</Cards>
              </Part>
            )}
          </>
        )
      }
    >
      {away.length > 0 && which === 'all' && (
        <Part name="Put away" count={away.length}>
          <Rows name="Put away">
            {away.map((h) => <Row key={h.path} name={h.name} facts={<><span>{h.status}</span><span>{h.total} {h.total === 1 ? 'time' : 'times'} done</span>{h.best > 1 && <span>best run {h.best} {h.unit}s</span>}</>} acts={<Btn kind="quiet" disabled={!canEdit} onClick={() => setHabit(h, 'status', 'Active')}>Take it up again</Btn>} onOpen={() => A.openPath(h.path, { where: 'beside' })} menu={() => habitMenu(h, m.goals)} />)}
          </Rows>
        </Part>
      )}
      {!m.habits.length && !active.length && <None title="No habits yet">Add one and tick it here. Today says which are left.</None>}
    </GoalsSheet>
  );
}

export function ReviewPage({ tab, m }: GoalsProps) {
  const canEdit = useApp((s) => s.canEdit);
  const sw = useModules();
  const [week, setWeek] = useState(m.week.start);
  const now = week === m.week.start;
  const past = week < m.week.start;
  const s = now ? m.week : weekSummary(m.goals, [...m.habits, ...m.healthHabits], week);
  const r = m.reviews.find((x) => x.week === week);
  // This week's note, once written, gets its numbers as they stand on opening the page. A week gone keeps what it said.
  const fresh = useRef(false);
  useEffect(() => {
    if (!now || !r || !canEdit || fresh.current) return;
    fresh.current = true;
    refreshReview(r.path);
  }, [now, r, canEdit]);
  const done = s.habits.reduce((n, h) => n + Math.min(h.done, h.target), 0);
  const of = s.habits.reduce((n, h) => n + h.target, 0);
  const reached = s.goals.flatMap((g) => g.reached);
  const lede = [reached.length > 0 && `${listed(reached)} reached.`, of > 0 && `${done ? cap(many(done)) : 'None'} of the week’s ${of} ticks ${past ? (done > 1 ? 'were' : 'was') : done > 1 ? 'are' : 'is'} done${done || past ? '' : ' yet'}.`, !reached.length && !of && 'What went well, what got in the way, and what matters next.'].filter(Boolean).join(' ');
  const habits = [...m.habits, ...m.healthHabits].filter((h) => s.habits.some((x) => x.path === h.path));
  const says = (key: 'wins' | 'blockers' | 'focus', name: string) => [name, <Put key={week} name={name} kind="long" value={r?.[key] ?? ''} shown={asRead(r?.[key])} add="Write it" onSave={(v) => saveReview(week, key, v, !r)} />] as [string, React.ReactNode];
  const weeks = ticksByWeek(activeHabits(m), m.today, 13);
  const earlier = m.reviews.filter((x) => x.week !== week).sort((a, b) => b.week.localeCompare(a.week));
  return (
    <GoalsSheet
      tab={tab}
      m={m}
      here="review"
      lede={cap(lede)}
      top={
        weeks.length > 1 && (
          <Part name="Ticks done each week"><TicksDone m={m} value={week} onPick={setWeek} /></Part>
        )
      }
    >
      <Part
        name={now ? 'This week' : `The week of ${dayShort(week, m.today)}`}
        acts={
          <>
            {r && <Btn kind="quiet" onClick={() => void A.openPath(r.path, { where: 'beside' })}>Its note</Btn>}
            <Tool icon="back" name="The week before" onClick={() => setWeek(addDays(week, -7))} />
            <Tool icon="forward" name="The week after" disabled={daysBetween(m.week.start, week) >= 7} onClick={() => setWeek(addDays(week, 7))} />
          </>
        }
      >
        <Facts of={[['It felt', <PutOne name="It felt" value={r?.mood ?? ''} of={[...REVIEW_MOODS, ...(r?.mood ? [{ id: '', label: 'Take it out' }] : [])]} onSave={(v) => saveReview(week, 'mood', v, !r)} />], says('wins', 'What went well'), says('blockers', 'What got in the way'), says('focus', 'What matters next week')]} />
        {!r && <p className="d-said ps-under">Kept as a note once there is a word in it.{moduleOn(sw, 'weekly') && ' This one is about you: work has its own, under Weekly.'}</p>}
      </Part>
      {now && s.goals.length > 0 && (
        <Part name="Your goals">
          <Rows name="Your goals">
            {s.goals.map((g) => <Row key={g.path} name={g.name} say={[g.reached.length && `Reached ${listed(g.reached)}.`, g.dueNext.length && `Next week: ${listed(g.dueNext)}.`].filter(Boolean).join(' ') || undefined} facts={<span className={g.status === 'At risk' ? 'd-state' : undefined} data-tone="warn">{g.status}</span>} lead={<Ring part={g.progress} size={40} tone={g.status === 'At risk' ? 'warn' : 'ok'} />} onOpen={() => openGoal(g.path)} />)}
          </Rows>
        </Part>
      )}
      {habits.length > 0 && <Part name="Your habits"><Habits habits={habits} days={weekDays(week)} goals={m.goals} /></Part>}
      {earlier.length > 0 && (
        <Part name="Other weeks" count={earlier.length}>
          <Rows name="Other weeks">
            {earlier.map((x) => <Row key={x.path} name={`The week of ${dayShort(x.week, m.today)}`} say={plainText(x.wins || x.focus) || undefined} aside={x.mood || undefined} onOpen={() => setWeek(x.week)} menu={() => [{ label: 'Open its note', icon: 'notes', run: () => void A.openPath(x.path, { where: 'beside' }) }, { separator: true }, { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(x.path) }]} />)}
          </Rows>
        </Part>
      )}
    </GoalsSheet>
  );
}
