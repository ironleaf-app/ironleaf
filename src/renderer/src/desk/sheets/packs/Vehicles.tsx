// Cars: what is due on each vehicle and when, then fuel, services and the kilometres driven for work, across all of them.

import { useMemo, useState, type ReactNode } from 'react';
import { distanceByYear, vehicleRecords, vehicleSectionViews, VEHICLE_EDITABLE, type DueItem } from '../../../../../shared/vehicles';
import { monthWords } from '../../../../../shared/personal-records';
import { plural } from '../../../../../shared/words';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { fileUrl } from '../../../lib/resolve';
import * as A from '../../../state/actions';
import { openModule, usePartOn } from '../../../state/modules';
import { useApp } from '../../../state/store';
import { useWork } from '../../../state/workModules';
import { PackSheet, PackStart } from '../../kit/pack';
import { Btn, None, Part, Row, Rows } from '../../kit/parts';
import type { SheetProps } from '../../sheet';
import { lower, money, placeIn, Reading, RecordTables, shortDay, Trend, useAsTable } from './ph';
import { CarPage } from './vehicles/Car';
import { carMenu, carOptions, dueOn, km, latest, live, logFill, logTrip, newCar, openCar, serviceDone, settle, use, type VehiclesView } from './vehicles/cars';

export function VehiclesPack({ tab }: SheetProps) {
  const canEdit = useApp((s) => s.canEdit);
  const fuel = usePartOn('vehicles', 'fuel');
  const reminders = usePartOn('vehicles', 'reminders');
  const { data: m, error, reload } = useWork<VehiclesView>('vehicles');
  const parts = [{ id: 'overview', label: 'Due' }, ...(fuel ? [{ id: 'fuel', label: 'Fuel' }] : []), { id: 'service', label: 'Service' }, { id: 'distance', label: 'Distance' }];
  const place = placeIn(tab);
  const part = parts.some((p) => p.id === place.part) ? place.part : 'overview';
  const [asTable, tableTool] = useAsTable(`vehicles-${part}`);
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
    <PackSheet tab={tab} parts={m.vehicles.length ? parts : []} here={part} menu={menu} tools={m.vehicles.length > 0 && tableTool} acts={canEdit && m.vehicles.length > 0 && main} lede={m.vehicles.length > 0 && part === 'overview' && reminders ? <Say m={m} /> : undefined}>
      {!m.vehicles.length ? (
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
      ) : asTable ? <>{part === 'overview' ? <>{tables('vehicles')}{reminders && tables('reminders')}</> : tables(part)}</>
        : part === 'fuel' ? <Fuel m={m} />
          : part === 'service' ? <Services m={m} />
            : part === 'distance' ? <Trips m={m} />
              : <Every m={m} fuel={fuel} reminders={reminders} />}
    </PackSheet>
  );
}

const thing = (d: DueItem) => `${d.vehicle.name}: ${d.label === 'Service' ? 'its service' : lower(d.label)}`;
function Say({ m }: { m: VehiclesView }) {
  const late = m.due.filter((d) => d.late);
  const soon = m.due.filter((d) => !d.late);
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

function Every({ m, fuel, reminders }: { m: VehiclesView; fuel: boolean; reminders: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const kept = [...live(m), ...m.vehicles.filter((v) => v.status === 'Sold')];
  return (
    <>
      {reminders && m.due.length > 0 && (
        <Part name="Due" count={m.due.length}>
          <Rows name="Due">
            {m.due.map((d) => (
              <Row
                key={`${d.vehicle.path}${d.what}`}
                name={`${d.label}, ${d.vehicle.name}`}
                facts={<>{d.what === 'insurance' && d.vehicle.insurer && <span>{d.vehicle.insurer}</span>}{d.what === 'rego' && d.vehicle.rego && <span>{d.vehicle.rego}</span>}{d.date && <span>{shortDay(d.date, m.today)}</span>}</>}
                aside={dueOn(d)}
                late={d.late}
                onOpen={(e) => openCar(d.vehicle.path, A.whereOf(e))}
                acts={canEdit && <Btn kind="quiet" onClick={() => settle(m, d.vehicle, d.what)}>{d.what === 'service' ? 'Service done' : 'Renewed'}</Btn>}
              />
            ))}
          </Rows>
        </Part>
      )}
      <Part name="Vehicles" count={live(m).length} acts={canEdit && <Btn kind="quiet" onClick={() => newCar()}>Add</Btn>}>
        <Rows name="Vehicles">
          {kept.map((v) => {
            const next = v.dues.filter((d) => d.date || d.kmLeft !== null).sort((a, b) => (a.days ?? 9999) - (b.days ?? 9999))[0];
            const what = [v.year, v.make, v.model].filter(Boolean).join(' ');
            return (
              <Row
                key={v.path}
                lead={v.photos[0] && <img className="ph-thumb" src={fileUrl(v.photos[0])} alt="" loading="lazy" />}
                name={v.name}
                facts={<>{what && what !== v.name && <span>{what}</span>}{v.rego && <span>{v.rego}</span>}{v.odometer !== null && <span>{km(v.odometer)}</span>}{fuel && v.per100 !== null && <span>{use(v)}</span>}{v.status !== 'Active' && <span>{v.status}</span>}</>}
                aside={v.status === 'Sold' || !next ? undefined : `${next.label} ${dueOn(next)}`}
                late={v.status !== 'Sold' && next?.late}
                done={v.status === 'Sold'}
                onOpen={(e) => openCar(v.path, A.whereOf(e))}
                menu={() => [
                  ...(v.status === 'Sold' ? [] : carMenu(m, v, fuel, canEdit)),
                  { separator: true },
                  { label: 'Open its note', icon: 'notes', run: () => A.openPath(v.path, { where: 'tab' }) },
                  { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(v.path) },
                ]}
              />
            );
          })}
        </Rows>
      </Part>
    </>
  );
}

/** The first few of a long list, and the rest at a press. */
function Some<T>({ of, name, row }: { of: T[]; name: string; row(x: T): ReactNode }) {
  const [all, setAll] = useState(false);
  return (
    <Part name={name} count={of.length}>
      <Rows name={name}>{(all ? of : of.slice(0, 20)).map(row)}</Rows>
      {!all && of.length > 20 && <Btn kind="quiet" className="d-rows-more" onClick={() => setAll(true)}>Show all {of.length}</Btn>}
    </Part>
  );
}

function Fuel({ m }: { m: VehiclesView }) {
  const cars = m.vehicles.filter((v) => v.fills.length);
  if (!cars.length) return <None title="No fill-ups yet">Log each one with the kilometres on the clock and you see what each vehicle uses, and what it costs.</None>;
  const fills = latest(cars.flatMap((v) => v.fills.map((f) => ({ ...f, v }))));
  const year = cars[0].months.map((x, i) => ({ at: monthWords(x.month), value: cars.reduce((n, v) => n + (v.months[i]?.cost ?? 0), 0) }));
  const months = year.slice(year.findIndex((x) => x.value > 0));
  return (
    <>
      <div className="ph-trends">
        {months.length > 1 && <Trend name="This month" points={months} say={(n) => money(n, m.currency, false)} also={<span>{money(months.reduce((n, x) => n + x.value, 0), m.currency, false)} over 12 months</span>} />}
        {cars.map((v) => {
          const points = latest(v.fills).reverse().filter((f) => f.per100 !== null).slice(-24).map((f) => ({ at: shortDay(f.date, m.today) || f.dateWords, value: f.per100! }));
          return points.length > 1 && <Trend key={v.path} name={v.name} points={points} say={(n) => `${n} ${v.unit}/100 km`} also={v.trend === 'better' ? <span>Using less</span> : v.trend === 'worse' ? <span>Using more</span> : undefined} />;
        })}
      </div>
      <Some
        of={fills}
        name="Fill-ups"
        row={(f) => (
          <Row
            key={`${f.v.path}${f.row}`}
            name={f.station || (f.full ? 'Full tank' : 'Part fill')}
            facts={<>{cars.length > 1 && <span>{f.v.name}</span>}{f.litres !== null && <span>{f.litres} {f.v.unit}</span>}{f.price !== null && <span>{money(f.price, m.currency)} a {f.v.unit === 'kWh' ? 'kWh' : 'litre'}</span>}{f.odometer !== null && <span>{km(f.odometer)}</span>}<span>{shortDay(f.date, m.today) || f.dateWords}</span></>}
            aside={money(f.cost, m.currency)}
            onOpen={(e) => openCar(f.v.path, A.whereOf(e))}
          />
        )}
      />
    </>
  );
}

function Services({ m }: { m: VehiclesView }) {
  const all = latest(m.vehicles.flatMap((v) => v.services.map((s) => ({ ...s, v }))));
  if (!all.length) return <None title="No services recorded yet">Record one and the next is worked out from it.</None>;
  return (
    <Some
      of={all}
      name="Services"
      row={(s) => (
        <Row
          key={`${s.v.path}${s.row}`}
          name={s.what || 'Service'}
          facts={<><span>{s.v.name}</span>{s.where && <span>{s.where}</span>}{s.odometer !== null && <span>{km(s.odometer)}</span>}<span>{shortDay(s.date, m.today) || s.dateWords}</span></>}
          aside={money(s.cost, m.currency)}
          onOpen={(e) => openCar(s.v.path, A.whereOf(e))}
        />
      )}
    />
  );
}

function Trips({ m }: { m: VehiclesView }) {
  const all = latest(m.vehicles.flatMap((v) => v.trips.map((t) => ({ ...t, v }))));
  if (!all.length) return <None title="No trips logged yet">Log each work trip with its kilometres and the financial year adds itself up, ready for tax.</None>;
  const years = distanceByYear(all);
  return (
    <>
      <Part name="By financial year">
        <Rows name="By financial year">
          {years.map((y) => <Row key={y.year} name={y.year.replace('-', '–')} facts={<><span>{plural(y.trips, 'trip')}</span>{m.vehicles.length > 1 && m.vehicles.map((v) => ({ v, mine: distanceByYear(v.trips).find((x) => x.year === y.year) })).filter((x) => x.mine).map((x) => <span key={x.v.path}>{x.v.name} {km(x.mine!.km)}</span>)}</>} aside={km(y.km)} />)}
        </Rows>
      </Part>
      <Some
        of={all}
        name="Trips"
        row={(t) => (
          <Row
            key={`${t.v.path}${t.row}`}
            name={t.reason || 'A trip'}
            facts={<><span>{t.v.name}</span>{(t.from || t.to) && <span>{[t.from, t.to].filter(Boolean).join(' to ')}</span>}<span>{shortDay(t.date, m.today) || t.dateWords}</span></>}
            aside={km(t.km)}
            onOpen={(e) => openCar(t.v.path, A.whereOf(e))}
          />
        )}
      />
    </>
  );
}
