// Food and water, a day at a time: one table of what was eaten, its figures given or left blank, and the day's sum
// against what you are after.

import { useState } from 'react';
import { foodOn, MEAL_KINDS, todayIso, type Meal } from '../../../../../../shared/health';
import { openModule } from '../../../../state/modules';
import { useApp } from '../../../../state/store';
import { Part, Tool } from '../../../kit/parts';
import { cap } from '../../today/Line';
import { many } from '../../today/say';
import { dayLong, DayStep } from '../self/days';
import { Cell, NewLine, numberIn } from '../self/Put';
import { Asks } from './Answer';
import { HealthSheet, type HealthProps } from './Sheet';
import { H } from './useHealth';

const FIGURES = [['kcal', 'kcal'], ['protein', 'Protein g'], ['carbs', 'Carbs g'], ['fat', 'Fat g']] as const;

export function FoodPage(p: HealthProps) {
  const { db, act } = p;
  const canEdit = useApp((s) => s.canEdit);
  const today = todayIso();
  const [day, setDay] = useState(today);
  const food = foodOn(db, day);
  const water = db.measures.find((m) => m.id === 'water' && !m.archived);
  const { kcal, protein } = db.targets;
  const when = day === today ? 'so far today' : `on ${dayLong(day, today)}`;
  const of = (n: number, target?: number) => `${n.toLocaleString('en-AU')}${target ? ` of ${target.toLocaleString('en-AU')}` : ''}`;
  const says = [
    food.meals.length ? `${of(food.kcal, kcal)} kcal and ${of(food.protein, protein)} g of protein ${when}.` : `Nothing eaten is written down ${when}.`,
    food.unknown > 0 && `${cap(many(food.unknown))} ${food.unknown === 1 ? 'meal has' : 'meals have'} no figures, so ${food.unknown === 1 ? 'it isn’t' : 'they aren’t'} in the sum.`,
  ].filter(Boolean);
  const put = (m: Meal, next: Record<string, unknown>) => void p.change('meals', m, next);
  return (
    <HealthSheet tab={p.tab} here="food" lede={says.join(' ')} acts={<DayStep day={day} onDay={setDay} />} menu={() => [{ label: 'Change what you are after', icon: 'target', run: () => openModule('health', 'settings') }]}>
      {water && (
        <Asks name="Water" of={[water]} day={day} db={db} act={act} />
      )}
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
    </HealthSheet>
  );
}
