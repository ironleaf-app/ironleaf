// A view as a chart, titled with what it says. Pressing a bar, a point or a part lists what is behind it.

import { lazy, Suspense, useMemo, useState } from 'react';
import { CHART_TYPES, CHART_WORDS, type ChartData, type ChartSpec } from '../../../../../shared/views';
import type { MenuItem } from '../../../components/Menu';
import { Btn, None, Part, Pick, Wait } from '../../kit/parts';
import type { Book } from './book';
import { List } from './Lines';
import { keyOf, sayChart } from './say';

const Plot = lazy(() => import('./Plot').then((m) => ({ default: m.Plot })));
const plain = (n: number) => n.toLocaleString('en-AU', { maximumFractionDigits: Math.abs(n) >= 1000 ? 0 : 2 });

export function Chart<T>({ book, data, spec, find, cols }: { book: Book<T>; data: ChartData; spec: ChartSpec; find(id: string): T | undefined; cols: string[] }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [table, setTable] = useState(false);
  const time = book.kind(spec.by) === 'date';
  const money = spec.measure !== 'count' && book.kind(spec.measure) === 'money';
  const fmt = useMemo(() => (money && book.money ? book.money : plain), [money, book]);
  const cats = useMemo(() => data.points.map((p) => p.label), [data]);
  const series = useMemo(() => [{ name: data.unit, values: data.points.map((p) => p.value) }], [data]);
  const targets = useMemo(() => (spec.target ? data.points.map((p) => p.target) : undefined), [data, spec.target]);
  if (!data.points.length) return <None title="Nothing to chart yet">{spec.measure === 'count' ? `None of these has a ${book.label(spec.by).toLowerCase()}.` : `None of these has a number for ${book.label(spec.measure).toLowerCase()}.`}</None>;
  const avg = spec.agg === 'avg' && spec.measure !== 'count';
  const point = data.points.find((p) => p.label === picked);
  const share = data.points.some((p) => p.value < 0) || avg || !data.total;
  return (
    <>
      <figure className="rc-chart">
        <figcaption>
          <b className="d-sub">{sayChart({ points: data.points, time, avg, fmt, of: data.unit.toLowerCase(), count: spec.measure === 'count' })}</b>
          <span className="d-said">{data.caption}{avg ? '' : `, ${fmt(data.total)} in all`}</span>
          <Btn kind="quiet" aria-pressed={table} onClick={() => setTable(!table)}>{table ? 'As a chart' : 'As a table'}</Btn>
        </figcaption>
        {/* On a wide page the figures stand beside the chart; on a narrow one it is one or the other. */}
        <div className="rc-chart-in" data-table={table || undefined} data-type={spec.type}>
          <Suspense fallback={<Wait lines={5} name="Drawing the chart" />}>
            <Plot type={spec.type} cats={cats} series={series} targets={targets} time={time} at={keyOf(data.points, time)} fmt={fmt} name={data.caption} onPick={(i) => setPicked(data.points[i].label)} />
          </Suspense>
          <table className="d-table">
            <thead><tr><th scope="col">{book.label(spec.by)}</th><th scope="col" data-n>{spec.measure === 'count' ? 'How many' : book.label(spec.measure)}</th>{spec.target && <th scope="col" data-n>{book.label(spec.target)}</th>}{!share && <th scope="col" data-n>Share</th>}</tr></thead>
            <tbody>
              {data.points.map((p) => (
                <tr key={p.label}>
                  <td><button type="button" className="d-link" onClick={() => setPicked(p.label)}>{p.label}</button></td>
                  <td data-n>{fmt(p.value)}</td>
                  {spec.target && <td data-n>{p.target === undefined ? '' : fmt(p.target)}</td>}
                  {!share && <td data-n>{Math.round((p.value / data.total) * 100)}%</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </figure>
      {point && (
        <Part name={point.label} count={point.ids.length} acts={<Btn kind="quiet" onClick={() => setPicked(null)}>Close</Btn>}>
          <List book={book} groups={[{ key: point.label, label: point.label, rows: point.ids.map(find).filter((t): t is T => !!t) }]} cols={cols.slice(0, 3)} />
        </Part>
      )}
    </>
  );
}

/** The words that choose a chart, for the row above it. */
export function ChartPicks({ chart, by, numbers, label, many, onChange }: { chart: ChartSpec; by: { key: string; label: string }[]; numbers: { key: string; label: string }[]; label(key: string): string; many: string; onChange(next: ChartSpec): void }) {
  const measure = (key: string, agg?: 'sum' | 'avg') => () => onChange({ ...chart, measure: key, agg });
  const against = (): MenuItem[] => [{ separator: true }, { heading: 'Measured against' }, { label: 'Nothing', checked: !chart.target, run: () => onChange({ ...chart, target: undefined }) }, ...numbers.map((f) => ({ label: f.label, checked: chart.target === f.key, run: () => onChange({ ...chart, target: f.key }) }))];
  return (
    <>
      <Pick name="Drawn as" menu={() => CHART_TYPES.map((t) => ({ label: CHART_WORDS[t], checked: chart.type === t, run: () => onChange({ ...chart, type: t }) }))}>{CHART_WORDS[chart.type]}</Pick>
      <Pick name="One for each" menu={() => by.map((f) => ({ label: f.label, checked: chart.by === f.key, run: () => onChange({ ...chart, by: f.key }) }))}>{`By ${label(chart.by).replace(/^./, (c) => c.toLowerCase())}`}</Pick>
      <Pick
        name="What it measures"
        menu={() => [
          { label: `How many ${many}`, checked: chart.measure === 'count', run: measure('count') },
          ...numbers.flatMap((f) => [{ label: `${f.label}, added up`, checked: chart.measure === f.key && chart.agg !== 'avg', run: measure(f.key, 'sum') }, { label: `${f.label}, on average`, checked: chart.measure === f.key && chart.agg === 'avg', run: measure(f.key, 'avg') }]),
          ...(numbers.length && chart.type === 'bar' ? against() : []),
        ]}
      >
        {chart.measure === 'count' ? 'How many' : `${label(chart.measure)}${chart.agg === 'avg' ? ', on average' : ''}`}
      </Pick>
    </>
  );
}
