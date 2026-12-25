// What is due on the vehicles, their fill-ups, services and trips, each fact changed where it stands.

import type { Due, Fill, Service, Trip, Vehicle } from '../../../../../../shared/vehicles';
import type { MenuItem } from '../../../../components/Menu';
import { useApp } from '../../../../state/store';
import * as A from '../../../../state/actions';
import { Btn } from '../../../kit/parts';
import { Goes, Ledger } from '../ledger';
import { InPlace, money, setField, shortDay, takeOut } from '../ph';
import { State } from '../pw/parts';
import { dueOn, dueTone, km, openCar, setCar, settle, type VehiclesView } from './cars';

const text = (n: number | null) => (n === null ? '' : String(n));
const IN_PLACE = { rego: 'rego_due', insurance: 'insurance_due', service: 'service_due' } as const;

/** What each is known by: the plate, who insures it, the kilometres it is due at. */
const withIt = (v: Vehicle) => ({
  rego: { name: 'Plate', field: 'rego', value: v.rego, shown: v.rego },
  insurance: { name: 'Insurer', field: 'insurer', value: v.insurer, shown: v.insurer },
  service: { name: 'Next service at', field: 'service_km', value: text(v.serviceKm), shown: v.serviceKm === null ? '' : `at ${km(v.serviceKm)}` },
});

/** What runs out or comes round on them, the late first. `alone`: on the vehicle's own page. */
export function DueTable({ m, of, alone }: { m: VehiclesView; of: readonly (Due & { vehicle: Vehicle })[]; alone?: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <Ledger
      name="What is due"
      first="What"
      of={of}
      id={(d) => `${d.vehicle.path}${d.what}`}
      title={(d) => (alone ? d.label : `${d.label}, ${d.vehicle.name}`)}
      near={alone ? undefined : (d) => d.vehicle.path}
      open={alone ? undefined : (d, e) => openCar(d.vehicle.path, A.whereOf(e))}
      menu={(d) => [
        { label: d.what === 'service' ? 'Service done' : `${d.label} renewed`, icon: 'check', disabled: !canEdit, run: () => settle(m, d.vehicle, d.what) },
        ...(alone ? [] : [{ label: `Show ${d.vehicle.name}`, icon: 'car' as const, run: () => openCar(d.vehicle.path) }]),
      ]}
      cols={[
        { name: 'With', from: 'm', by: (d) => withIt(d.vehicle)[d.what].value, cell: (d) => { const at = withIt(d.vehicle)[d.what]; return <InPlace name={at.name} as={d.what === 'service' ? 'number' : 'words'} value={at.value} shown={at.shown} empty={`Add ${at.name.toLowerCase()}`} save={(v) => setCar(d.vehicle, at.field, v)} />; } },
        { name: 'Day', w: 'minmax(110px, max-content)', by: (d) => d.date, cell: (d) => <InPlace name={d.what === 'service' ? 'Next service' : `${d.label} runs to`} as="day" value={d.date ?? ''} shown={shortDay(d.date, m.today)} save={(v) => setCar(d.vehicle, IN_PLACE[d.what], v)} /> },
        { name: 'How far off', w: 'minmax(110px, max-content)', by: (d) => d.days ?? 9999, cell: (d) => <State tone={dueTone(d)} words={dueOn(d)} /> },
        ...(canEdit ? [{ name: 'Once it is done', head: <span />, w: 'max-content', cell: (d: Due & { vehicle: Vehicle }) => <Btn kind="quiet" onClick={() => settle(m, d.vehicle, d.what)}>{d.what === 'service' ? 'Service done' : 'Renewed'}</Btn> }] : []),
      ]}
    />
  );
}

/** One line of a vehicle's log, with the vehicle it is of. */
export interface Of<T> {
  v: Vehicle;
  x: T;
}
const title = (x: { date: string | null; dateWords: string }) => x.date ?? x.dateWords;
const lineMenu = (o: Of<{ row: number; date: string | null; dateWords: string; what?: string }>, table: string, canEdit: boolean, alone?: boolean): MenuItem[] => [
  ...(alone ? [] : [{ label: `Show ${o.v.name}`, icon: 'car' as const, run: () => openCar(o.v.path) }, { separator: true as const }]),
  { label: 'Take it out', icon: 'close', disabled: !canEdit, run: () => takeOut('vehicles', o.v.path, table, { row: o.x.row, title: table === 'service' ? (o.x.what ?? '') : title(o.x) }) },
];
/** The column that says whose line it is, when there is more than one vehicle. */
const whose = <T,>(alone: boolean | undefined, of: readonly Of<T>[]) =>
  alone || new Set(of.map((o) => o.v.path)).size < 2 ? [] : [{ name: 'Vehicle', by: (o: Of<T>) => o.v.name, cell: (o: Of<T>) => <Goes className="g-press" onClick={(e) => openCar(o.v.path, A.whereOf(e))}>{o.v.name}</Goes> }];

export function FillTable({ m, of, alone }: { m: VehiclesView; of: readonly Of<Fill>[]; alone?: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const set = (o: Of<Fill>, field: string) => (v: string) => setField('vehicles', 'fuel', o.v.path, field, v, { row: o.x.row, title: title(o.x) });
  const cost = of.reduce((n, o) => n + (o.x.cost ?? 0), 0);
  return (
    <Ledger
      name="Fill-ups"
      first="Day"
      w="minmax(120px, 1.2fr)"
      of={of}
      cap={12}
      id={(o) => `${o.v.path}${o.x.row}`}
      by={(o) => o.x.date}
      title={(o) => <InPlace name="Day" as="day" value={title(o.x)} shown={shortDay(o.x.date, m.today) || o.x.dateWords} save={set(o, 'date')} />}
      near={alone ? undefined : (o) => o.v.path}
      menu={(o) => lineMenu(o, 'fuel', canEdit, alone)}
      foot={of.length > 1 && `${of.length} in all`}
      cols={[
        ...whose(alone, of),
        { name: 'Where', from: 'm', by: (o) => o.x.station, cell: (o) => <InPlace name="Where" value={o.x.station} save={set(o, 'station')} /> },
        { name: 'Tank', from: 'l', w: 'minmax(84px, max-content)', by: (o) => (o.x.full ? 'Full' : 'Part fill'), cell: (o) => <InPlace name="Tank" value={o.x.full ? 'Yes' : 'No'} shown={o.x.full ? 'Full' : 'Part fill'} of={['Yes', 'No']} save={set(o, 'full')} /> },
        { name: 'On the clock', n: true, from: 'm', by: (o) => o.x.odometer, cell: (o) => <InPlace name="On the clock" as="number" value={text(o.x.odometer)} shown={km(o.x.odometer)} save={set(o, 'odometer')} /> },
        { name: 'How much', n: true, by: (o) => o.x.litres, cell: (o) => <InPlace name="How much" as="number" value={text(o.x.litres)} shown={o.x.litres === null ? '' : `${o.x.litres} ${o.v.unit}`} save={set(o, 'litres')} /> },
        { name: 'It used', n: true, from: 'l', by: (o) => o.x.per100, cell: (o) => o.x.per100 !== null && `${o.x.per100} ${o.v.unit}/100 km` },
        { name: 'Cost', n: true, by: (o) => o.x.cost, sum: money(cost, m.currency), cell: (o) => <InPlace name="Cost" as="number" value={text(o.x.cost)} shown={money(o.x.cost, m.currency)} save={set(o, 'cost')} /> },
      ]}
    />
  );
}

export function ServiceTable({ m, of, alone }: { m: VehiclesView; of: readonly Of<Service>[]; alone?: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const set = (o: Of<Service>, field: string) => (v: string) => setField('vehicles', 'servicing', o.v.path, field, v, { row: o.x.row, title: o.x.what });
  return (
    <Ledger
      name="Services"
      first="What was done"
      of={of}
      cap={12}
      id={(o) => `${o.v.path}${o.x.row}`}
      by={(o) => o.x.what}
      title={(o) => <InPlace name="What was done" value={o.x.what || 'Service'} save={set(o, 'what')} />}
      near={alone ? undefined : (o) => o.v.path}
      menu={(o) => lineMenu(o, 'service', canEdit, alone)}
      foot={of.length > 1 && `${of.length} in all`}
      cols={[
        ...whose(alone, of),
        { name: 'Where', from: 'm', by: (o) => o.x.where, cell: (o) => <InPlace name="Where" value={o.x.where} save={set(o, 'garage')} /> },
        { name: 'On the clock', n: true, from: 'm', by: (o) => o.x.odometer, cell: (o) => <InPlace name="On the clock" as="number" value={text(o.x.odometer)} shown={km(o.x.odometer)} save={set(o, 'odometer')} /> },
        { name: 'Day', w: 'minmax(110px, max-content)', by: (o) => o.x.date, cell: (o) => <InPlace name="Day" as="day" value={title(o.x)} shown={shortDay(o.x.date, m.today) || o.x.dateWords} save={set(o, 'date')} /> },
        { name: 'Cost', n: true, by: (o) => o.x.cost, sum: money(of.reduce((n, o) => n + (o.x.cost ?? 0), 0), m.currency), cell: (o) => <InPlace name="Cost" as="number" value={text(o.x.cost)} shown={money(o.x.cost, m.currency)} save={set(o, 'cost')} /> },
      ]}
    />
  );
}

export function TripTable({ m, of, alone }: { m: VehiclesView; of: readonly Of<Trip>[]; alone?: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const set = (o: Of<Trip>, field: string) => (v: string) => setField('vehicles', 'trip', o.v.path, field, v, { row: o.x.row, title: title(o.x) });
  return (
    <Ledger
      name="Trips"
      first="What for"
      of={of}
      cap={12}
      id={(o) => `${o.v.path}${o.x.row}`}
      by={(o) => o.x.reason}
      title={(o) => <InPlace name="What for" value={o.x.reason} empty="Say what for" save={set(o, 'reason')} />}
      near={alone ? undefined : (o) => o.v.path}
      menu={(o) => lineMenu(o, 'trips', canEdit, alone)}
      foot={of.length > 1 && `${of.length} in all`}
      cols={[
        ...whose(alone, of),
        { name: 'From', from: 'm', by: (o) => o.x.from, cell: (o) => <InPlace name="From" value={o.x.from} save={set(o, 'from')} /> },
        { name: 'To', from: 'm', under: 'to', by: (o) => o.x.to, cell: (o) => <InPlace name="To" value={o.x.to} save={set(o, 'to')} /> },
        { name: 'Day', w: 'minmax(110px, max-content)', by: (o) => o.x.date, cell: (o) => <InPlace name="Day" as="day" value={title(o.x)} shown={shortDay(o.x.date, m.today) || o.x.dateWords} save={set(o, 'date')} /> },
        { name: 'Distance', n: true, by: (o) => o.x.km, sum: km(Math.round(of.reduce((n, o) => n + (o.x.km ?? 0), 0) * 10) / 10), cell: (o) => <InPlace name="Distance" as="number" value={text(o.x.km)} shown={km(o.x.km)} save={set(o, 'km')} /> },
      ]}
    />
  );
}
