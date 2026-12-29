// Cars: what is due on each vehicle and when, then fuel, services and the kilometres driven for work, across all of them.

import { useMemo, useState } from 'react';
import { carCosts, kmByReason, taxYear } from '../../../../../shared/pack-sums';
import { vehicleRecords, vehicleSectionViews, VEHICLE_EDITABLE, type DueItem } from '../../../../../shared/vehicles';
import { plural } from '../../../../../shared/words';
import { openMenu, type MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { openModule, usePartOn } from '../../../state/modules';
import { useApp } from '../../../state/store';
import { useWork } from '../../../state/workModules';
import { Lines } from '../../kit/figures';
import { Numbers, PackSheet, PackStart } from '../../kit/pack';
import { Btn, None, Part, Row, Rows } from '../../kit/parts';
import type { SheetProps } from '../../sheet';
import { DayLine } from './dayline';
import { Diary } from './Diary';
import { lower, money, placeIn, Reading, RecordTables, shortDay, useAsTable } from './ph';
import { CarPage } from './vehicles/Car';
import { CarCards } from './vehicles/Cards';
import { carOptions, dueOn, km, latest, live, logFill, logTrip, newCar, openCar, serviceDone, setCar, thereBy, type VehiclesView } from './vehicles/cars';
import { Costs, FuelMonths, fuelMonths, KmYears, ServiceRun, taxWords, UseCurve, used } from './vehicles/parts';
import { DueTable, FillTable, ServiceTable, TripTable } from './vehicles/tables';

export function VehiclesPack({ tab }: SheetProps) {
  const canEdit = useApp((s) => s.canEdit);
  const fuel = usePartOn('vehicles', 'fuel');
  const reminders = usePartOn('vehicles', 'reminders');
  const { data: m, error, reload } = useWork<VehiclesView>('vehicles');
  const parts = [{ id: 'overview', label: 'Due' }, ...(fuel ? [{ id: 'fuel', label: 'Fuel' }] : []), { id: 'service', label: 'Service' }, { id: 'distance', label: 'Distance' }];
  const place = placeIn(tab);
  const part = parts.some((p) => p.id === place.part) ? place.part : 'overview';
  const [asTable, ways] = useAsTable(`vehicles-${part}`);
  const records = useMemo(() => (m && asTable ? vehicleRecords(m) : []), [m, asTable]);
  if (!m) return <PackSheet tab={tab} parts={parts} here={part}><Reading error={error} again={reload} /></PackSheet>;
  if (place.key !== undefined) {
    const v = m.vehicles.find((x) => x.path === place.key);
    return v ? <CarPage key={v.path} tab={tab} m={m} v={v} /> : (
      <PackSheet tab={tab} record={{ title: 'Not here any more', from: 'overview' }}>
        <None title="That vehicle isn’t here any more" act={<Btn onClick={() => openModule('vehicles')}>Every vehicle</Btn>}>It may have been renamed, moved or deleted.</None>
      </PackSheet>
    );
  }
  const some = live(m).length > 0;
  const menu = (): MenuItem[] => [
    { label: 'Add a vehicle', icon: 'car', disabled: !canEdit, run: () => newCar() },
    { label: 'When it tells you', icon: 'settings', disabled: !canEdit, run: () => carOptions(m) },
    { label: 'Show the folder', icon: 'folder', run: () => A.revealInExplorer(m.folder) },
  ];
  const main = !some ? <Btn kind="main" onClick={() => newCar()}>Add a vehicle</Btn>
    : part === 'distance' ? <Btn kind="main" onClick={() => logTrip(m)}>Log a trip</Btn>
      : part === 'service' ? <Btn kind="main" aria-haspopup={live(m).length > 1 ? 'menu' : undefined} onClick={(e) => (live(m).length === 1 ? void serviceDone(m, live(m)[0]) : openMenu(e.currentTarget, live(m).map((v) => ({ label: v.name, icon: 'car', run: () => void serviceDone(m, v) }))))}>Record a service</Btn>
        : fuel ? <Btn kind="main" onClick={() => logFill(m)}>Log a fill-up</Btn> : <Btn kind="main" onClick={() => newCar()}>Add a vehicle</Btn>;
  const tables = (section: string) => <RecordTables module="vehicles" part={section} made={vehicleSectionViews(section)} records={records} editable={VEHICLE_EDITABLE} open={(r) => r.path && openCar(r.path)} />;
  return (
    <PackSheet tab={tab} parts={m.vehicles.length ? parts : []} here={part} menu={menu} ways={m.vehicles.length > 0 && ways} acts={canEdit && m.vehicles.length > 0 && main} lede={m.vehicles.length > 0 ? <Say m={m} part={part} reminders={reminders} /> : undefined}>
      {!m.vehicles.length ? <>
        <PackStart
          id="vehicles"
          title="Every car, bike and trailer, and what is due on it"
          line="Rego, insurance and the next service come to Today in time. Fill-ups show what it uses, and trips add up for tax."
          starters={[
            { title: 'Add a car', line: 'Its make, plate and the days things are due.', run: () => newCar() },
            { title: 'Add a motorbike', line: 'The same reminders, for two wheels.', run: () => newCar('Motorbike') },
            { title: 'Add a trailer or caravan', line: 'Its rego and insurance.', run: () => newCar('Trailer') },
          ]}
        />
        <Diary of="vehicles" today={m.today} />
      </> : asTable ? <>{part === 'overview' ? <>{tables('vehicles')}{reminders && tables('reminders')}</> : tables(part)}</>
        : part === 'fuel' ? <Fuel m={m} />
          : part === 'service' ? <Services m={m} />
            : part === 'distance' ? <Trips m={m} />
              : <Every m={m} fuel={fuel} reminders={reminders} />}
    </PackSheet>
  );
}

const thing = (d: DueItem) => `${d.vehicle.name}: ${d.label === 'Service' ? 'its service' : lower(d.label)}`;
function Say({ m, part, reminders }: { m: VehiclesView; part: string; reminders: boolean }) {
  const late = m.due.filter((d) => d.late);
  const soon = m.due.filter((d) => !d.late);
  if (part === 'fuel') {
    const last = latest(m.vehicles.flatMap((v) => v.fills.map((f) => ({ ...f, v })))).find((f) => f.price !== null);
    return last ? <>The last fill was {money(last.price, m.currency)} a {last.v.unit === 'kWh' ? 'kWh' : 'litre'}{last.station && ` at ${last.station}`}.</> : null;
  }
  if (part === 'service') {
    const next = live(m).flatMap((v) => v.dues.filter((d) => d.what === 'service').map((d) => ({ ...d, v }))).sort((a, b) => (a.days ?? 9999) - (b.days ?? 9999))[0];
    return next ? <>{next.v.name}: its next service is {next.late ? <span className="d-late">{dueOn(next)}</span> : `due ${dueOn(next)}`}.</> : null;
  }
  if (part === 'distance') return <>Trips for work, July to June, the way tax counts them.</>;
  if (!reminders) return null;
  return (
    <>
      {late.length === 1 && <span className="d-late">{thing(late[0])} is {dueOn(late[0])}. </span>}
      {late.length > 1 && <span className="d-late">{late.length} things are late, first {thing(late[0])}. </span>}
      {soon.length === 1 && `${thing(soon[0])} is due ${dueOn(soon[0])}.`}
      {soon.length > 1 && `${soon.length} things are due in the next ${plural(m.remindDays, 'day')}.`}
      {!m.due.length && `Nothing is due in the next ${plural(m.remindDays, 'day')}.`}
    </>
  );
}

type Which = '' | 'late' | 'soon' | 'cars' | 'cost';
function Every({ m, fuel, reminders }: { m: VehiclesView; fuel: boolean; reminders: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const [which, setWhich] = useState<Which>('');
  const cars = live(m);
  const late = reminders ? m.due.filter((d) => d.late) : [];
  const soon = reminders ? m.due.filter((d) => !d.late) : [];
  const kinds = carCosts(m.vehicles, m.today);
  const cost = kinds.reduce((n, k) => n + k.n, 0);
  const has = { late: late.length, soon: soon.length, cars: cars.length, cost };
  const at = which && has[which] ? which : '';
  const due = at === 'late' ? late : at === 'soon' ? soon : at ? [] : m.due;
  const days = reminders ? cars.flatMap((v) => v.dues.filter((d) => d.date).map((d) => ({ id: `${d.what} ${v.path}`, iso: d.date!, name: `${d.label}, ${v.name}`, is: d.late ? ('late' as const) : ('next' as const) }))) : [];
  const FIELD = { rego: 'rego_due', insurance: 'insurance_due', service: 'service_due' };
  const of = (id: string) => ({ field: FIELD[id.split(' ')[0] as keyof typeof FIELD], v: cars.find((v) => v.path === id.slice(id.indexOf(' ') + 1))! });
  return (
    <>
      <div className="pk-top">
        <Numbers<Which>
          name="What needs doing, and what they cost"
          value={at || undefined}
          onChange={(id) => setWhich(id === which ? '' : id)}
          of={[
            late.length > 0 && { id: 'late', n: late.length, label: 'late', tone: 'late' },
            soon.length > 0 && { id: 'soon', n: soon.length, label: `due within ${plural(m.remindDays, 'day')}`, tone: 'soon' },
            cars.length > 1 && { id: 'cars', n: cars.length, label: 'vehicles' },
            cost > 0 && { id: 'cost', n: money(cost, m.currency, false), label: 'to run, the last 12 months' },
          ]}
        />
        {!at && days.length > 1 && <DayLine name="What is due on them" today={m.today} of={days} onOpen={(id) => openCar(of(id).v.path)} onMove={canEdit ? (id, to) => void setCar(of(id).v, of(id).field, to) : undefined} />}
      </div>
      <div>
        {due.length > 0 && <Part name="Due" count={due.length}><DueTable m={m} of={due} /></Part>}
        {(!at || at === 'cars') && <Part name="Vehicles" count={cars.length || undefined} acts={canEdit && <Btn kind="quiet" onClick={() => newCar()}>Add</Btn>}><CarCards m={m} fuel={fuel} of={at ? cars : [...cars, ...m.vehicles.filter((v) => v.status === 'Sold')]} /></Part>}
        {(!at || at === 'cost') && kinds.length > 0 && <Part name="What they cost, the last 12 months"><Costs cars={m.vehicles} m={m} onPick={(kind) => openModule('vehicles', kind === 'Fuel' && fuel ? 'fuel' : 'service')} /></Part>}
        {!at && <Diary of="vehicles" today={m.today} />}
      </div>
    </>
  );
}

function Fuel({ m }: { m: VehiclesView }) {
  const [path, setPath] = useState('');
  const [month, setMonth] = useState('');
  const cars = m.vehicles.filter((v) => v.fills.length);
  const only = cars.find((v) => v.path === path);
  const shown = only ? [only] : cars;
  const spent = shown.reduce((n, v) => n + v.spend12, 0);
  const curves = shown.filter((v) => used(v).length > 1);
  if (!cars.length) return <None title="No fill-ups yet">Log each one with the kilometres on the clock and you see what each vehicle uses, and what it costs.</None>;
  const months = fuelMonths(shown).length > 1 && <Part name="Each month"><FuelMonths cars={shown} m={m} value={month || undefined} onPick={(id) => setMonth(id === month ? '' : id)} /></Part>;
  const fills = latest(shown.flatMap((v) => v.fills.map((x) => ({ v, x, date: x.date, row: x.row })))).filter((o) => !month || o.x.date?.startsWith(month));
  return (
    <>
      <div className="pk-top">
        <Numbers
          name="What each uses"
          value={only ? only.path : undefined}
          onChange={(id) => (setMonth(''), setPath(id === path || id === 'all' ? '' : id))}
          of={[
            spent > 0 && { id: 'all', n: money(spent, m.currency, false), label: 'on fuel, the last 12 months' },
            ...cars.filter((v) => v.per100 !== null).slice(0, 5).map((v) => ({ id: v.path, n: String(v.per100), label: `${v.unit}/100 km, ${v.name}${v.trend === 'better' ? ', less than it did' : v.trend === 'worse' ? ', more than it did' : ''}`, tone: v.trend === 'worse' ? ('soon' as const) : undefined })),
          ]}
        />
      </div>
      <div>
        {curves.length % 2 === 0 && months}
        <div className="d-spread ps-two">
          {curves.length % 2 === 1 && months}
          {curves.map((v) => <Part key={v.path} name={cars.length > 1 ? v.name : 'From tank to tank'}><UseCurve v={v} m={m} /></Part>)}
        </div>
        <Part name="Fill-ups" count={fills.length}><FillTable m={m} of={fills} /></Part>
      </div>
    </>
  );
}

function Services({ m }: { m: VehiclesView }) {
  const [kind, setKind] = useState('');
  const all = latest(m.vehicles.flatMap((v) => v.services.map((x) => ({ v, x, date: x.date, row: x.row }))));
  const kinds = [...new Set(carCosts(m.vehicles.map((v) => ({ fills: [], services: v.services })), m.today).map((k) => k.kind))];
  const next = live(m).filter((v) => v.dues.some((d) => d.what === 'service'));
  const at = kinds.includes(kind) ? kind : '';
  const of = all.filter((o) => !at || (o.x.what || 'Service').toLowerCase() === at.toLowerCase());
  return (
    <div>
      <div className="d-spread ps-two">
        {next.length > 0 && (
          <Part name="Next services" count={next.length}>
            <Rows name="The next services">
              {next.map((v) => { const d = v.dues.find((x) => x.what === 'service')!; const there = thereBy(v); return <Row key={v.path} name={v.name} facts={<>{d.date && <span>{shortDay(d.date, m.today)}</span>}{v.serviceKm !== null && <span>at {km(v.serviceKm)}</span>}{there && <span>there about {shortDay(there.day, m.today)}, at {km(there.pace)} a month</span>}</>} aside={<ServiceRun v={v} m={m} />} onOpen={(e) => openCar(v.path, A.whereOf(e))} />; })}
            </Rows>
          </Part>
        )}
        {kinds.length > 1 && <Part name="What they cost, the last 12 months"><Costs cars={m.vehicles.map((v) => ({ ...v, fills: [] }))} m={m} value={at || undefined} onPick={(k) => setKind(k === at ? '' : k)} /></Part>}
      </div>
      {all.length ? <Part name={at || 'Services'} count={of.length}><ServiceTable m={m} of={of} /></Part> : <None title="No services recorded yet">Record one and the next is worked out from it.</None>}
    </div>
  );
}

function Trips({ m }: { m: VehiclesView }) {
  const [year, setYear] = useState('');
  const [why, setWhy] = useState('');
  const all = latest(m.vehicles.flatMap((v) => v.trips.map((x) => ({ v, x, date: x.date, row: x.row }))));
  if (!all.length) return <None title="No trips logged yet">Log each work trip with its kilometres and the financial year adds itself up, ready for tax.</None>;
  const within = all.filter((o) => !year || (o.x.date && taxYear(o.x.date) === year));
  const reasons = kmByReason(within.map((o) => o.x)).slice(0, 8);
  const of = within.filter((o) => !why || o.x.reason.toLowerCase() === why.toLowerCase());
  return (
    <div>
      <div className="d-spread ps-two">
        <Part name="Each financial year"><KmYears of={all.map((o) => o.x)} m={m} value={year || undefined} onPick={(y) => (setWhy(''), setYear(y === year ? '' : y))} /></Part>
        {reasons.length > 1 && <Part name={year ? `What for in ${taxWords(year)}` : 'What for'}><Lines name="What the kilometres were for" of={reasons.map((r) => ({ id: r.reason, name: r.reason, n: r.km, say: km(r.km), title: plural(r.trips, 'trip') }))} value={why || undefined} onPick={(r) => setWhy(r === why ? '' : r)} /></Part>}
      </div>
      <Part name={year ? `Trips in ${taxWords(year)}` : 'Trips'} count={of.length}><TripTable m={m} of={of} /></Part>
    </div>
  );
}
