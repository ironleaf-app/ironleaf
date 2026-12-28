// Habits: which are left today, the fortnight a box a day, and each one's last weeks as squares.

import { useState } from 'react';
import { addDays, daysBetween, entryOn, measureStreak, todayIso, weekStart, type Measure } from '../../../../../../shared/health';
import { answeredDays } from '../../../../../../shared/health-sums';
import { plural } from '../../../../../../shared/words';
import { prompt } from '../../../../components/Dialogs';
import type { MenuItem } from '../../../../components/Menu';
import { useApp } from '../../../../state/store';
import { Numbers } from '../../../kit/pack';
import { Btn, None, Part, Tool } from '../../../kit/parts';
import { cap } from '../../today/Line';
import { many } from '../../today/say';
import { Cards } from '../card';
import { KeptCard, WEEKS } from '../kept';
import { dayShort } from '../self/days';
import { Ledger } from '../self/Ledger';
import { Put } from '../self/Put';
import { HealthSheet, type HealthProps } from './Sheet';
import { askIn, keep, putAway } from './Track';
import { H } from './useHealth';

export function HabitsPage(p: HealthProps) {
  const { db, act } = p;
  const canEdit = useApp((s) => s.canEdit);
  const today = todayIso();
  const [back, setBack] = useState(0);
  const [which, setWhich] = useState<'all' | 'left'>('all');
  const end = addDays(today, -14 * back);
  const days = Array.from({ length: 14 }, (_, i) => addDays(end, i - 13));
  const habits = db.measures.filter((m) => m.kind === 'yesno' && !m.archived).map((m) => ({ m, run: measureStreak(db, m.id, today), total: db.entries.filter((e) => e.measure === m.id && e.yes).length }));
  const left = habits.filter((h) => h.run.today === null);
  const best = habits.toSorted((a, b) => b.run.current - a.run.current)[0];
  const monday = weekStart(today);
  const gone = daysBetween(monday, today) + 1;
  const thisWeek = habits.reduce((n, h) => n + Array.from({ length: gone }, (_, i) => addDays(monday, i)).filter((d) => entryOn(db, h.m.id, d)?.yes).length, 0);
  // Not answered, then done, then not done, then nothing again.
  const press = (m: Measure) => (day: string) => {
    const was = entryOn(db, m.id, day)?.yes;
    void act(H().entry(m.id, day, was === undefined ? true : was ? false : null));
  };
  const menu = (m: Measure) => (): MenuItem[] => [
    { label: db.checkin.measures.includes(m.id) ? 'Leave it out of the daily questions' : 'Ask it in the daily questions', icon: 'check', disabled: !canEdit, run: () => askIn(db, act, m, !db.checkin.measures.includes(m.id)) },
    { separator: true },
    { label: 'Put it away', icon: 'folder', disabled: !canEdit, run: () => putAway(act, m) },
  ];
  const add = async () => {
    const name = (await prompt('A new habit', { message: 'Something you do, or don’t do, each day.', placeholder: 'Stretch', ok: 'Add it' }))?.trim();
    if (name) void keep(db, act, name, { kind: 'yesno', group: 'habit', better: 'up' });
  };
  const named = (m: Measure) => <Put name="The habit" value={m.name} onSave={(name) => name && void act(H().put('measures', { ...m, name }))} />;
  const numbers = [
    { id: 'left', n: left.length, label: 'left to answer today' },
    { id: 'week', n: thisWeek, label: `of ${plural(habits.length * 7, 'day')} done this week` },
    best?.run.current > 1 && { id: 'run', n: `${best.run.current} days`, label: `in a row: ${best.m.name}` },
    habits.length > 1 && { id: 'total', n: habits.reduce((n, h) => n + h.total, 0), label: 'days done in all' },
  ];
  const shown = which === 'left' ? left : habits;
  return (
    <HealthSheet
      tab={p.tab}
      here="habits"
      lede={!habits.length ? 'Any yes or no you want to keep each day.' : left.length ? `${cap(many(left.length))} left today.` : 'All answered today.'}
      acts={<Btn kind="main" disabled={!canEdit} onClick={() => void add()}>Add a habit</Btn>}
      top={
        habits.length > 0 && (
          <>
            <Numbers name="Habits in numbers" of={numbers} value={which === 'left' ? 'left' : undefined} onChange={(id) => setWhich(id === 'left' && which !== 'left' ? 'left' : 'all')} />
            <Part
              name={back ? `Day by day to ${dayShort(end)}` : 'Day by day'}
              acts={
                <>
                  <Tool icon="back" name="The fortnight before" onClick={() => setBack(back + 1)} />
                  <Tool icon="forward" name="The fortnight after" disabled={!back} onClick={() => setBack(back - 1)} />
                </>
              }
            >
              <Ledger
                name="Habit"
                days={days}
                rows={shown.map(({ m, run }) => ({
                  key: m.id,
                  called: m.name,
                  name: named(m),
                  say: run.next && `${run.next.left} more to reach ${run.next.at}`,
                  days: days.map((d) => entryOn(db, m.id, d)?.yes ?? null),
                  run: run.current,
                  onDay: press(m),
                  menu: menu(m),
                }))}
              />
              <p className="d-said ps-under">Press a day once for done, again for not done, again for nothing said. Today only breaks a run once it has passed.</p>
            </Part>
            <Part name="How each is going">
              <Cards name="How each is going">
                {shown.map(({ m, run, total }) => (
                  <KeptCard
                    key={m.id}
                    name={named(m)}
                    called={m.name}
                    stand={<p className="gl-count">{db.checkin.measures.includes(m.id) ? 'One of the daily questions' : `Every day${run.next ? `, ${plural(run.next.left, 'day')} to ${run.next.at} in a row` : ''}`}</p>}
                    days={answeredDays(db, m.id, today, WEEKS)}
                    today={today}
                    run={run.current}
                    best={run.best}
                    total={total}
                    onDay={canEdit ? press(m) : undefined}
                    menu={menu(m)}
                  />
                ))}
              </Cards>
            </Part>
          </>
        )
      }
    >
      {!habits.length && <None title="No habits yet">Add one and tick it here. Today says which are left.</None>}
    </HealthSheet>
  );
}
