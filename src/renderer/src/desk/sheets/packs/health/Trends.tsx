// Any figure over time: the one looked at drawn large beside its days, and under it all the others, each a press away.

import { useState } from 'react';
import { addDays, dayWords, seriesOf, summarise, todayIso, valueWords, type HealthDb, type Measure } from '../../../../../../shared/health';
import { useApp } from '../../../../state/store';
import { Curve } from '../../../kit/figures';
import { None, Part, Pick } from '../../../kit/parts';
import { keep, kept as was } from '../../view/book';
import { listed } from '../self/words';
import { Card, Cards } from '../card';
import { Ledger } from '../ledger';
import { Change } from '../pw/parts';
import { dayShort } from '../self/days';
import { figure } from './aims';
import { changed } from './Body';
import { HealthSheet, type HealthProps } from './Sheet';
import { H } from './useHealth';

const SPANS = [{ id: '7', label: '7 days' }, { id: '30', label: '30 days' }, { id: '90', label: '90 days' }, { id: '365', label: 'A year' }];
const aimOf = (m: Measure, db: HealthDb) => m.target ?? m.daily ?? (m.id === 'sleep' ? db.targets.sleep : undefined);

export function TrendsPage(p: HealthProps) {
  const { db, act } = p;
  const canEdit = useApp((s) => s.canEdit);
  const today = todayIso();
  const [chosen, setChosen] = useState('');
  const [span, setSpan] = useState(() => was('nv-health-span', '30'));
  const from = addDays(today, 1 - Number(span));
  const all = db.measures
    .filter((m) => !m.archived && (m.kind === 'number' || m.kind === 'scale'))
    .map((m) => {
      const points = seriesOf(db, m.id, from, today);
      return { m, points, sum: summarise(points, m.better) };
    });
  const drawn = all.filter((x) => x.points.length > 1);
  const it = all.find((x) => x.m.id === chosen) ?? drawn[0] ?? all[0];
  const few = all.filter((x) => x.points.length < 2 && x !== it);
  const curve = (x: (typeof all)[number], height: number) => <Curve name={x.m.name} of={x.points.map((q) => ({ iso: q.day, n: q.n }))} say={(n) => valueWords(x.m, { n })} axis={figure} today={today} aim={aimOf(x.m, db)} from={x.points.length > 8 ? from : undefined} to={x.points.length > 8 ? today : undefined} height={height} />;
  const rows = it ? db.entries.filter((e) => e.measure === it.m.id && e.day >= from).sort((a, b) => b.day.localeCompare(a.day)) : [];
  const says = !it ? 'Nothing with figures is kept yet.' : !it.sum.count ? `${it.m.name} has nothing written down for these days.` : `${it.m.name} is ${valueWords(it.m, { n: it.sum.latest!.n })}, ${figure(it.sum.average!)} on average, between ${it.sum.min} and ${it.sum.max}.${it.sum.change ? ` That is ${changed(it.sum.change, it.m.kind === 'scale' ? '' : it.m.unit)} than on ${dayShort(it.sum.first!.day, today)}.` : ''}`;
  return (
    <HealthSheet
      tab={p.tab}
      here="trends"
      lede={says}
      acts={<Pick name="Over how long" menu={() => SPANS.map((x) => ({ label: x.label, checked: x.id === span, run: () => (setSpan(x.id), keep('nv-health-span', x.id)) }))}>{SPANS.find((x) => x.id === span)!.label}</Pick>}
      top={
        it && (
          <div className="d-spread ps-two" data-lead>
            <Part name={it.m.name} acts={all.length > 1 && <Pick name="Which figure" menu={() => all.map((x) => ({ label: x.m.name, hint: String(x.points.length || ''), checked: x === it, run: () => setChosen(x.m.id) }))}>Another figure</Pick>}>
              {curve(it, 300)}
              {it.points.length < 2 && <p className="d-said">Two days with a figure draw a line. {it.points.length ? 'There is one so far.' : 'There are none in these days.'}</p>}
            </Part>
            {rows.length > 0 && (
              <Part name="Day by day" count={rows.length}>
                <Ledger
                  name="Days of one figure"
                  first="Day"
                  of={rows}
                  id={(e) => e.id}
                  title={(e) => dayWords(e.day)}
                  by={(e) => e.day}
                  say={(e) => (e.text && e.text !== String(e.n) ? e.text : e.by === 'imported' ? 'From a log note' : e.by && e.by !== 'you' ? `Logged by ${e.by}` : undefined)}
                  short
                  cap={6}
                  cols={[{ name: 'How much', n: true, by: (e) => e.n, cell: (e) => <Change name={`${it.m.name}, ${dayWords(e.day)}`} kind="number" value={e.n === undefined ? '' : String(Math.round(e.n * 100) / 100)} shown={valueWords(it.m, { n: e.n })} save={(v) => act(H().entry(it.m.id, e.day, v || null))} /> }]}
                  menu={(e) => [{ label: 'Take it out', icon: 'close', disabled: !canEdit, run: () => void act(H().entry(it.m.id, e.day, null), `${dayWords(e.day)} is taken out.`, () => H().entry(it.m.id, e.day, e.text ?? e.n ?? null)) }]}
                />
              </Part>
            )}
          </div>
        )
      }
    >
      {drawn.length > 1 && (
        <Part name="Everything else you keep">
          <Cards name="Everything else you keep" wide>
            {drawn.filter((x) => x !== it).map((x) => (
              <Card key={x.m.id} name={x.m.name} stand={<p className="gl-count">{valueWords(x.m, { n: x.sum.latest!.n })}<span>{figure(x.sum.average!)} on average</span></p>} onOpen={() => setChosen(x.m.id)}>
                {curve(x, 120)}
              </Card>
            ))}
          </Cards>
        </Part>
      )}
      {few.length > 0 && it && <p className="d-said ps-foot">Too few days for a line yet: {listed(few.map((x) => x.m.name.toLowerCase()), 12)}.</p>}
      {!it && <None title="Nothing with figures yet">Add something to keep under Settings, in the menu.</None>}
    </HealthSheet>
  );
}
