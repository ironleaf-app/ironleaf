// The figures of Cars: what each uses from tank to tank, what fuel costs by the month, what running them cost by kind,
// how far each is from one service to the next, and the kilometres of each financial year.

import { shortMonth } from '../../../../../../shared/pack-dates';
import { carCosts, kmByYear, towardsService } from '../../../../../../shared/pack-sums';
import type { Vehicle } from '../../../../../../shared/vehicles';
import { plural } from '../../../../../../shared/words';
import { Bars, Curve, Lines, Run, Trail } from '../../../kit/figures';
import { money } from '../ph';
import { dueTone, km, type VehiclesView } from './cars';

/** What it used at each full tank it was worked out at, the oldest first. */
export const used = (v: Vehicle) => v.fills.filter((f) => f.per100 !== null && f.date).map((f) => ({ iso: f.date!, n: f.per100! })).sort((a, b) => a.iso.localeCompare(b.iso));

export const UseCurve = ({ v, m }: { v: Vehicle; m: VehiclesView }) => <Curve name={`What ${v.name} uses from tank to tank`} of={used(v).slice(-24)} today={m.today} say={(n) => `${Math.round(n * 10) / 10} ${v.unit}/100 km`} axis={(n) => String(Math.round(n * 10) / 10)} />;
export const UseTrail = ({ v }: { v: Vehicle }) => <Trail name={`What ${v.name} used lately`} of={used(v).slice(-12).map((p) => p.n)} width={96} />;

/** What fuel cost each of the last twelve months, from the first with any. */
export const fuelMonths = (cars: readonly Vehicle[]) => {
  const all = (cars[0]?.months ?? []).map((x, i) => ({ month: x.month, cost: cars.reduce((n, v) => n + (v.months[i]?.cost ?? 0), 0) }));
  return all.slice(Math.max(0, all.findIndex((x) => x.cost > 0)));
};
export const FuelMonths = ({ cars, m, value, onPick }: { cars: readonly Vehicle[]; m: VehiclesView; value?: string; onPick?(month: string): void }) => (
  <Bars name="What fuel cost each month" of={fuelMonths(cars).map((x) => ({ id: x.month, label: shortMonth(x.month), n: x.cost, part: m.today.startsWith(x.month) }))} say={(n) => money(n, m.currency)} short={(n) => (n ? money(n, m.currency, false) : '')} value={value} onPick={onPick} />
);

/** What running them cost by kind over a year, against the year before. */
export function Costs({ cars, m, value, onPick }: { cars: readonly Vehicle[]; m: VehiclesView; value?: string; onPick?(kind: string): void }) {
  const all = carCosts(cars, m.today);
  const shown = all.length > 8 ? [...all.slice(0, 7), { kind: 'Everything else', n: all.slice(7).reduce((n, k) => n + k.n, 0), was: all.slice(7).reduce((n, k) => n + k.was, 0) }] : all;
  return <Lines name="What they cost by kind" of={shown.map((k) => ({ id: k.kind, name: k.kind, n: k.n, say: money(k.n, m.currency, false), mark: k.was || undefined }))} marks="The twelve months before" value={value} onPick={onPick} />;
}

/** From its last service to the next, by the clock when it is known, else by the days. `said`: what is said beside it
 *  already, so it isn't said twice. */
export function ServiceRun({ v, m, said }: { v: Vehicle; m: VehiclesView; said?: string }) {
  const at = towardsService(v, m.today);
  const due = v.dues.find((d) => d.what === 'service');
  if (!at || !due) return null;
  const left = at.all - at.gone;
  const words = at.by === 'km' ? (left < 0 ? `${km(-left)} past it` : `${km(left)} to go`) : left < 0 ? `${plural(-left, 'day')} past it` : `${plural(left, 'day')} to go`;
  return <span className="ca-run"><Run part={Math.min(1, Math.max(0, at.part))} tone={dueTone(due)} name={`From its last service to the next: ${words}`} />{said !== `in ${km(left)}` && <small>{words}</small>}</span>;
}

export const taxWords = (year: string) => year.replace('-', '–');
export const KmYears = ({ of, m, value, onPick }: { of: Parameters<typeof kmByYear>[0]; m: VehiclesView; value?: string; onPick?(year: string): void }) => (
  <Bars name="Kilometres for work each financial year" of={kmByYear(of, m.today).map((y) => ({ id: y.id, label: taxWords(y.id), n: y.n, part: y.part, note: y.part ? 'so far' : undefined }))} say={(n) => km(n)} short={(n) => (n ? km(n) : '')} value={value} onPick={onPick} />
);
