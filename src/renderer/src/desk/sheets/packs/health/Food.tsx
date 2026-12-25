// Food and water, a day at a time: how far the day has got towards what you are after, the fortnight behind it, and one
// table of what was eaten, its figures given or left blank.

import { useState } from 'react';
import { addDays, entryOn, foodOn, MEAL_KINDS, todayIso, type Meal } from '../../../../../../shared/health';
import { aimByDay, dayAims, daysSum, type Aim } from '../../../../../../shared/health-sums';
import { openModule } from '../../../../state/modules';
import { useApp } from '../../../../state/store';
import { Bars, dayShort, Lines } from '../../../kit/figures';
import { Numbers } from '../../../kit/pack';
import { Btn, Part, Tool } from '../../../kit/parts';
import { cap } from '../../today/Line';
import { many } from '../../today/say';
import { dayLong, DayStep } from '../self/days';
import { Cell, NewLine, numberIn } from '../self/Put';
import { AIMS, aimSum, figure } from './aims';
import { Answer } from './Answer';
import { HealthSheet, type HealthProps } from './Sheet';
import { H } from './useHealth';

const FIGURES = [['kcal', 'kcal'], ['protein', 'Protein g'], ['carbs', 'Carbs g'], ['fat', 'Fat g']] as const;
/** What a gram of each comes to in kcal. */
const KCAL = { protein: 4, carbs: 4, fat: 9 };

/** The fortnight up to today, or up to the day being looked at when that is further back. */
function Fortnight({ id, day, onDay, ...p }: HealthProps & { id: Aim['id']; day: string; onDay(day: string): void }) {
  const today = todayIso();
  const end = day < addDays(today, -13) ? day : today;
  const { of: aim, unit } = dayAims(p.db, end).find((a) => a.id === id) ?? { of: null, unit: '' };
  const days = aimByDay(p.db, id, end, 14);
  const sum = daysSum(days.filter((d) => d.day !== today), aim);
  if (sum.days < 2) return null;
  return (
    <Part
      name={`${AIMS[id].name}, ${end === today ? 'the last 14 days' : `14 days to ${dayShort(end)}`}`}
      acts={<p className="d-said">{figure(id === 'kcal' ? Math.round(sum.average) : sum.average)} {unit} a day on average{aim && id !== 'kcal' ? `, and ${sum.reached ? many(sum.reached) : 'none'} of ${many(sum.days)} days reached it` : ''}</p>}
    >
      <Bars
        name={`${AIMS[id].name} each day`}
        of={days.map((d) => ({ id: d.day, label: dayShort(d.day), n: d.n ?? 0, part: d.day === today, tone: aim && id !== 'kcal' && (d.n ?? 0) >= aim ? 'ok' : undefined }))}
        say={(n) => (n ? `${figure(n)} ${unit}` : 'nothing written down')}
        short={(n) => (n ? figure(n) : '')}
        aim={aim ?? undefined}
        value={day}
        onPick={onDay}
      />
    </Part>
  );
}

export function FoodPage(p: HealthProps) {
  const { db, act } = p;
  const canEdit = useApp((s) => s.canEdit);
  const today = todayIso();
  const [day, setDay] = useState(today);
  const [which, setWhich] = useState<Aim['id']>('kcal');
  const food = foodOn(db, day);
  const water = db.measures.find((m) => m.id === 'water' && !m.archived);
  const { kcal, protein } = db.targets;
  const when = day === today ? 'so far today' : `on ${dayLong(day, today)}`;
  const says = [
    !food.meals.length && `Nothing eaten is written down ${when}.`,
    food.unknown > 0 && `${cap(many(food.unknown))} ${food.unknown === 1 ? 'meal has' : 'meals have'} no figures, so ${food.unknown === 1 ? 'it isn’t' : 'they aren’t'} in the sum.`,
    food.meals.length > 0 && !food.unknown && `${cap(many(food.meals.length))} ${food.meals.length === 1 ? 'thing' : 'things'} eaten ${when}.`,
  ].filter(Boolean);
  const put = (m: Meal, next: Record<string, unknown>) => void p.change('meals', m, next);
  const settings = () => openModule('health', 'settings');
  const byMeal = MEAL_KINDS.map((k) => ({ id: k.id, name: k.label, n: food.meals.filter((m) => m.meal === k.id).reduce((n, m) => n + (m.kcal ?? 0), 0) })).filter((x) => x.n);
  const madeOf = (['protein', 'carbs', 'fat'] as const).map((k) => ({ id: k, name: cap(k), n: food[k] * KCAL[k], g: food[k] })).filter((x) => x.n);
  const all = madeOf.reduce((n, x) => n + x.n, 0);
  return (
    <HealthSheet
      tab={p.tab}
      here="food"
      lede={says.join(' ')}
      acts={<DayStep day={day} onDay={setDay} />}
      menu={() => [{ label: 'Change what you are after', icon: 'target', run: settings }]}
      top={
        <>
          <Numbers name="The day against what you are after" of={dayAims(db, day).filter((a) => a.id !== 'sleep').map(aimSum)} value={which} onChange={(id) => setWhich(id)} />
          <Fortnight {...p} id={which} day={day} onDay={setDay} />
        </>
      }
    >
      <div className="d-spread ps-two" data-lead>
        <Part name="Meals">
          <div className="d-table-box">
            <table className="d-table ps-table">
              <thead><tr><th>What</th>{FIGURES.map(([k, l]) => <th key={k} data-n>{l}</th>)}<th aria-label="Take out" /></tr></thead>
              {MEAL_KINDS.map((k) => (
                <tbody key={k.id}>
                  <tr className="ps-group"><th colSpan={6} scope="rowgroup">{k.label}</th></tr>
                  {food.meals.filter((m) => m.meal === k.id).map((m) => (
                    <tr key={m.id}>
                      <td><Cell name="What" value={m.what} onSave={(what) => what && put(m, { what })} /></td>
                      {FIGURES.map(([f, l]) => <td key={f} data-n><Cell number name={`${m.what}, ${l}`} value={m[f]?.toString() ?? ''} onSave={(v) => put(m, { [f]: numberIn(v) ?? null })} /></td>)}
                      <td><Tool icon="close" name={`Take out ${m.what}`} disabled={!canEdit} onClick={() => void act(H().remove('meals', m.id), `${m.what} is taken out.`, () => H().put('meals', { ...m }))} /></td>
                    </tr>
                  ))}
                  <NewLine
                    cells={[{ key: 'what', name: `Add to ${k.label.toLowerCase()}`, hint: 'Add' }, ...FIGURES.map(([f, l]) => ({ key: f, name: l, number: true }))]}
                    after={<td />}
                    onAdd={(v) => {
                      if (!v.what) return false;
                      void act(H().put('meals', { day, meal: k.id, what: v.what, ...Object.fromEntries(FIGURES.map(([f]) => [f, numberIn(v[f])])) }));
                      return true;
                    }}
                  />
                </tbody>
              ))}
              <tfoot>
                <tr><th scope="row">The day</th>{FIGURES.map(([f]) => <td key={f} data-n>{food[f].toLocaleString('en-AU')}</td>)}<td /></tr>
                {(kcal || protein) && <tr><th scope="row">What you are after</th><td data-n>{kcal?.toLocaleString('en-AU')}</td><td data-n>{protein}</td><td colSpan={3} /></tr>}
              </tfoot>
            </table>
          </div>
        </Part>
        <div>
          {water && <Part name="Water" acts={<Answer m={water} entry={entryOn(db, water.id, day)} onSay={(v) => void act(H().entry(water.id, day, v))} />}>{null}</Part>}
          {byMeal.length > 1 && <Part name="Energy by meal"><Lines name="Energy by meal" of={byMeal.map((x) => ({ ...x, say: `${figure(x.n)} kcal` }))} /></Part>}
          {madeOf.length > 1 && <Part name="What it was made of"><Lines name="What the energy was made of" of={madeOf.map((x) => ({ id: x.id, name: x.name, n: x.n, say: `${figure(x.g)} g, ${Math.round((x.n / all) * 100)}%` }))} /></Part>}
          {!kcal && !protein && <Part name="What you are after"><p className="d-said">Say how much energy and protein you are after, and each day is drawn against it.</p><Btn kind="quiet" disabled={!canEdit} onClick={settings}>Set them</Btn></Part>}
        </div>
      </div>
    </HealthSheet>
  );
}
