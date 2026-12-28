// One vehicle's page: what is due on it, its fuel, its services, the kilometres driven for work, and its papers.

import { useState } from 'react';
import { carCosts, kmByYear } from '../../../../../../shared/pack-sums';
import { FUEL_TYPES, VEHICLE_KINDS, VEHICLE_STATUSES } from '../../../../../../shared/personal-modules';
import { addToDay } from '../../../../../../shared/personal-records';
import type { Vehicle } from '../../../../../../shared/vehicles';
import { plural } from '../../../../../../shared/words';
import * as A from '../../../../state/actions';
import { usePartOn } from '../../../../state/modules';
import { openRef } from '../../../../state/openRef';
import { useApp } from '../../../../state/store';
import type { OnLine } from '../../../kit/figures';
import { Numbers, PackSheet } from '../../../kit/pack';
import { Btn, Part } from '../../../kit/parts';
import type { SheetProps } from '../../../sheet';
import { cap } from '../../today/Line';
import { DayLine } from '../dayline';
import { day, FactList, Kept, keepFiles, listed, money, shortDay } from '../ph';
import { askDay } from '../pw/parts';
import { burns, carMenu, duesOf, km, latest, logFill, logTrip, saysDue, serviceDone, setCar, thereBy, type VehiclesView } from './cars';
import { Costs, FuelMonths, fuelMonths, KmYears, ServiceRun, taxWords, UseCurve, used } from './parts';
import { DueTable, FillTable, ServiceTable, TripTable } from './tables';

const text = (n: number | null) => (n === null ? '' : String(n));
const ENDS = { rego: { field: 'rego_due', name: 'Rego runs out' }, insurance: { field: 'insurance_due', name: 'Insurance runs out' }, service: { field: 'service_due', name: 'Next service' } } as const;

type Which = '' | 'due' | 'cost' | 'fuel' | 'trips';
export function CarPage({ tab, m, v }: { tab: SheetProps['tab']; m: VehiclesView; v: Vehicle }) {
  const canEdit = useApp((s) => s.canEdit);
  const fuel = usePartOn('vehicles', 'fuel') && burns(v);
  const [which, setWhich] = useState<Which>('');
  const [month, setMonth] = useState('');
  const sold = v.status === 'Sold';
  const [due, late] = [v.dues.filter((d) => d.soon && !d.late), v.dues.filter((d) => d.late)];
  const kinds = carCosts([fuel ? v : { ...v, fills: [] }], m.today);
  const cost = kinds.reduce((n, k) => n + k.n, 0);
  const years = kmByYear(v.trips, m.today);
  const driven = years.at(-1);
  const price = latest(v.fills).find((f) => f.price !== null)?.price;
  const service = v.dues.find((d) => d.what === 'service');
  const there = thereBy(v);
  const has = { due: late.length + due.length, cost: kinds.length, fuel: fuel ? v.fills.length : 0, trips: driven?.n };
  const at = which && has[which] ? which : '';
  const show = (id: Which) => !at || at === id;
  const lines = <T extends { row: number; date: string | null }>(of: T[]) => latest(of).map((x) => ({ v, x }));
  const fills = lines(v.fills).filter((o) => !month || o.x.date?.startsWith(month));
  const curve = used(v).length > 1;
  const byMonth = fuelMonths([v]).length > 1;
  const days: OnLine[] = [
    ...v.services.filter((s) => s.date && s.date >= addToDay(m.today, { years: -1 }) && s.date <= m.today).map((s) => ({ id: `done ${s.row}`, iso: s.date!, name: s.what || 'Service', is: 'done' as const })),
    ...(sold ? [] : v.dues.filter((d) => d.date).map((d) => ({ id: d.what, iso: d.date!, name: ENDS[d.what].name, is: d.late ? ('late' as const) : ('next' as const) }))),
  ];
  return (
    <PackSheet
      tab={tab}
      record={{ title: v.name, from: 'overview', path: v.path }}
      lede={
        sold ? 'It is sold. What it cost and where it went are kept.' : (
          <>
            {late.length > 0 && <span className="d-late">{cap(listed(late.map(saysDue)))}. </span>}
            {due.length > 0 && `${cap(listed(due.map(saysDue)))}. `}
            {!late.length && !due.length && (v.dues.some((d) => d.date || d.kmLeft !== null) ? 'Nothing is due on it soon.' : 'Say when its rego, insurance and service are due and you are told in time.')}
          </>
        )
      }
      acts={canEdit && !sold && (fuel ? <Btn kind="main" onClick={() => logFill(m, v)}>Log a fill-up</Btn> : <Btn kind="main" onClick={() => void serviceDone(m, v)}>Service done</Btn>)}
      menu={() => [...carMenu(m, v, fuel, canEdit), { label: 'Keep a paper or photo with it', icon: 'paperclip', disabled: !canEdit, run: () => void keepFiles('vehicles', v.path, v.name) }]}
      top={
        <>
          <Numbers<Which>
            name={`${v.name} in numbers`}
            value={at || undefined}
            onChange={(id) => setWhich(id === which ? '' : id)}
            of={[
              !sold && late.length + due.length > 0 && { id: 'due', n: late.length || due.length, label: late.length ? 'late' : 'due soon', tone: late.length ? 'late' : 'soon' },
              cost > 0 && { id: 'cost', n: money(cost, m.currency, false), label: 'to run, the last 12 months' },
              fuel && v.per100 !== null && { id: 'fuel', n: String(v.per100), label: `${v.unit}/100 km${v.trend === 'better' ? ', less than it did' : v.trend === 'worse' ? ', more than it did' : ''}`, tone: v.trend === 'worse' ? 'soon' : undefined },
              !!driven?.n && { id: 'trips', n: driven.n.toLocaleString('en-AU'), label: `km for work, ${taxWords(driven.id)}` },
            ]}
          />
          {!at && days.length > 1 && <DayLine name={`What was done to ${v.name}, and what is due`} today={m.today} of={days} onOpen={(id) => { const what = ENDS[id as keyof typeof ENDS]; if (what && canEdit) askDay({ title: what.name, value: days.find((d) => d.id === id)!.iso, save: (iso) => setCar(v, what.field, iso) }); }} onMove={canEdit ? (id, iso) => { const what = ENDS[id as keyof typeof ENDS]; if (what) void setCar(v, what.field, iso); } : undefined} />}
        </>
      }
    >
      <div>
        {!sold && show('due') && v.dues.length > 0 && <Part name="What is due"><DueTable alone m={m} of={duesOf(v).map((d) => ({ ...d, vehicle: v }))} /></Part>}
        {fuel && show('fuel') && (
          <Part name="Fuel" count={v.fills.length || undefined} acts={canEdit && !sold && <Btn kind="quiet" onClick={() => logFill(m, v)}>Log a fill-up</Btn>}>
            <p className="d-said">
              {v.per100 === null && 'What it uses shows after two full tanks with the kilometres on the clock. '}
              {v.trend === 'better' ? 'It uses less than it did. ' : v.trend === 'worse' && 'It uses more than it did. '}
              {v.costPer100 !== null && `100 km costs ${money(v.costPer100, m.currency)}. `}
              {price != null && `The last fill was ${money(price, m.currency)} a ${v.unit === 'kWh' ? 'kWh' : 'litre'}.`}
            </p>
            {(curve || byMonth) && (
              <div className="d-spread ps-two">
                {curve && <UseCurve v={v} m={m} />}
                {byMonth && <FuelMonths cars={[v]} m={m} value={month || undefined} onPick={(id) => setMonth(id === month ? '' : id)} />}
              </div>
            )}
            {fills.length > 0 && <FillTable alone m={m} of={fills} />}
          </Part>
        )}
        {show('cost') && (
          <Part name="Services" count={v.services.length || undefined} acts={canEdit && !sold && <Btn kind="quiet" onClick={() => void serviceDone(m, v)}>Service done</Btn>}>
            {service && !sold && <p className="d-said ca-next"><ServiceRun v={v} m={m} />{there && `At ${km(there.pace)} a month it gets there about ${shortDay(there.day, m.today)}.`}</p>}
            {v.services.length ? <ServiceTable alone m={m} of={lines(v.services)} /> : <p className="d-said">None recorded yet. Record one and the next is worked out from it.</p>}
          </Part>
        )}
        {show('cost') && kinds.length > 1 && <Part name="What it cost, the last 12 months"><Costs cars={[fuel ? v : { ...v, fills: [] }]} m={m} /></Part>}
        {show('trips') && (
          <Part name="Trips" count={v.trips.length || undefined} acts={canEdit && !sold && <Btn kind="quiet" onClick={() => logTrip(m, v)}>Log a trip</Btn>}>
            {years.length > 1 ? <KmYears of={v.trips} m={m} /> : <p className="d-said">{driven ? `${km(driven.n)} in ${taxWords(driven.id)}, over ${plural(driven.trips, 'trip')}.` : 'Log a work trip with its kilometres and each financial year adds itself up for tax.'}</p>}
            {v.trips.length > 0 && <TripTable alone m={m} of={lines(v.trips)} />}
          </Part>
        )}
        {!at && (
          <div className="d-spread ps-two">
            <Part name="About it">
              <FactList
                of={[
                  { name: 'Plate', field: 'rego', value: v.rego },
                  { name: 'Rego runs to', field: 'rego_due', as: 'day', value: v.regoDue ?? '', shown: day(v.regoDue, m.today) },
                  { name: 'Insurer', field: 'insurer', value: v.insurer, go: (e) => openRef({ type: 'org', name: v.insurer }, { where: A.whereOf(e) }) },
                  { name: 'Insurance runs to', field: 'insurance_due', as: 'day', value: v.insuranceDue ?? '', shown: day(v.insuranceDue, m.today) },
                  { name: 'Next service', field: 'service_due', as: 'day', value: v.serviceDue ?? '', shown: day(v.serviceDue, m.today) },
                  { name: 'Next service at', field: 'service_km', as: 'number', value: text(v.serviceKm), shown: km(v.serviceKm) },
                  { name: 'Kind', field: 'vehicle_kind', value: v.kind, of: VEHICLE_KINDS },
                  { name: 'Make', field: 'make', value: v.make },
                  { name: 'Model', field: 'model', value: v.model },
                  { name: 'Year', field: 'year', as: 'number', value: text(v.year) },
                  { name: 'Runs on', field: 'fuel_type', value: v.fuel, of: FUEL_TYPES },
                  { name: 'VIN', field: 'vin', value: v.vin },
                  { name: 'Up to', field: 'status', value: v.status, of: VEHICLE_STATUSES },
                ]}
                save={(field, x) => setCar(v, field, x)}
                also={[v.odometer !== null && ['On the clock', km(v.odometer)]]}
              />
            </Part>
            <Kept module="vehicles" rel={v.path} of={v.name} files={v.files} say="The rego papers, the insurance certificate and photos of it." />
          </div>
        )}
      </div>
    </PackSheet>
  );
}
