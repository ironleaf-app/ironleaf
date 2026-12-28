// Body: what each measurement was the last time, the one looked at over its last months towards what you are after, the
// day's own figures, and what can be worked out from them.

import { useState } from 'react';
import { addDays, bodyEstimates, dayWords, ESTIMATE_WORDS, seriesOf, summarise, todayIso, valueWords, type Measure } from '../../../../../../shared/health';
import { Curve, Trail } from '../../../kit/figures';
import { Facts, Numbers } from '../../../kit/pack';
import { Part, Pick } from '../../../kit/parts';
import { DayStep, dayLong, dayShort, whenSaid } from '../self/days';
import { numberIn, Put, PutOne } from '../self/Put';
import { Asks } from './Answer';
import { HealthSheet, NOT_ADVICE, type HealthProps } from './Sheet';
import { H, type Act } from './useHealth';

export const changed = (n: number | undefined, unit = '') => (n === undefined ? '' : !n ? 'No change' : `${Math.abs(n)}${unit && ` ${unit}`} ${n > 0 ? 'more' : 'less'}`);
export const Target = ({ m, act }: { m: Measure; act: Act }) => <Put name={`What you are after: ${m.name}`} kind="number" add="Set one" value={m.target?.toString() ?? ''} shown={valueWords(m, { n: m.target })} onSave={(v) => void act(H().put('measures', { ...m, target: numberIn(v) ?? null }))} />;
const SPANS = [{ id: '90', label: 'Three months' }, { id: '182', label: 'Six months' }, { id: '365', label: 'A year' }];

export function BodyPage(p: HealthProps) {
  const { db, act } = p;
  const today = todayIso();
  const [day, setDay] = useState(today);
  const [chosen, setChosen] = useState('');
  const [span, setSpan] = useState('182');
  const kept = db.measures.filter((m) => m.group === 'body' && !m.archived);
  const known = kept.map((m) => ({ m, all: seriesOf(db, m.id) })).filter((x) => x.all.length);
  const m = kept.find((x) => x.id === chosen) ?? known[0]?.m ?? kept[0];
  const points = m ? seriesOf(db, m.id, addDays(today, -Number(span)), today) : [];
  const sum = summarise(points, m?.better);
  const guess = bodyEstimates(db);
  const last = known.map((x) => x.all.at(-1)!.day).sort().at(-1);
  return (
    <HealthSheet
      tab={p.tab}
      here="body"
      lede={last ? `Last measured ${whenSaid(last, today)}.` : 'Nothing is measured yet.'}
      acts={<DayStep day={day} onDay={setDay} />}
      top={
        known.length > 0 && m && (
          <>
            <Numbers
              name="Each measurement, the last time"
              value={m.id}
              onChange={setChosen}
              of={known.slice(0, 6).map(({ m: x, all }) => {
                const change = summarise(all.slice(-2)).change;
                return { id: x.id, n: valueWords(x, { n: all.at(-1)!.n }), label: `${x.name}${all.length > 1 ? `, ${changed(change, x.unit).toLowerCase()} than ${dayWords(all.at(-2)!.day)}` : ''}`, draw: <span className="ps-under"><Trail width={150} name={`${x.name}, the last ${all.length}`} of={all.slice(-12).map((q) => q.n)} /></span> };
              })}
            />
            {points.length > 1 && (
              <Part name={m.name} acts={<Pick name="Over how long" menu={() => SPANS.map((x) => ({ label: x.label, checked: x.id === span, run: () => setSpan(x.id) }))}>{SPANS.find((x) => x.id === span)!.label}</Pick>}>
                <Curve name={m.name} of={points.map((q) => ({ iso: q.day, n: q.n }))} say={(n) => valueWords(m, { n })} today={today} aim={m.target} height={220} />
              </Part>
            )}
          </>
        )
      }
    >
      <div className="d-spread ps-two">
        <Part name={day === today ? 'Measured today' : `Measured ${dayLong(day, today)}`}>
          <Asks last name="Measurements" of={kept} day={day} db={db} act={act} />
        </Part>
        <div>
          {m && (
            <Part name={known.length ? `${m.name}, how it goes` : m.name}>
              <Facts
                of={[
                  sum.count > 1 && !!sum.change && [`Since ${dayShort(sum.first!.day, today)}`, changed(sum.change, m.unit)],
                  sum.count > 1 && ['Seven days, on average', valueWords(m, { n: sum.recent })],
                  !!sum.perWeek && ['A week, about', changed(sum.perWeek, m.unit)],
                  ['What you are after', <Target m={m} act={act} />],
                  m.target !== undefined && !!sum.latest && ['Still to go', sum.latest.n === m.target ? 'You are there' : valueWords(m, { n: Math.abs(sum.latest.n - m.target) })],
                ]}
              />
            </Part>
          )}
          <Part name="Profile">
            <Facts
              of={[
                ['Height', <Put name="Height in centimetres" kind="number" value={db.profile.height?.toString() ?? ''} shown={`${db.profile.height} cm`} onSave={(v) => numberIn(v) && void act(H().settings({ profile: { height: numberIn(v) } }))} />],
                ['Body fat formula', <PutOne name="Body fat formula" value={db.profile.sex ?? ''} of={[{ id: 'female', label: 'Female: waist, hips and neck' }, { id: 'male', label: 'Male: waist and neck' }]} onSave={(sex) => void act(H().settings({ profile: { sex: sex as 'female' | 'male' } }))} />],
              ]}
            />
          </Part>
        </div>
      </div>
      <Part name="Worked out from these">
        {guess.estimates.length > 0 && (
          <div className="d-table-box">
            <table className="d-table ps-table">
              <thead><tr><th>Estimate</th><th data-n>About</th><th>How</th><th>From</th></tr></thead>
              <tbody>{guess.estimates.map((e) => <tr key={e.id}><td>{e.label}</td><td data-n>{e.value}{e.unit && (e.unit === '%' ? '%' : ` ${e.unit}`)}</td><td>{e.method}</td><td>{e.inputs.join(', ')}</td></tr>)}</tbody>
            </table>
          </div>
        )}
        {guess.missing.length > 0 && <p className="d-said ps-over">To work out more, Ironleaf needs {guess.missing.join(', and ')}.</p>}
        <p className="d-said ps-under">{ESTIMATE_WORDS}</p>
      </Part>
      <p className="d-said ps-foot">{NOT_ADVICE}</p>
    </HealthSheet>
  );
}
