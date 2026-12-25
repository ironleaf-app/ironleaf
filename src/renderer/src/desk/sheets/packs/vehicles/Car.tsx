// One vehicle's page: what is due on it, its fuel, its services, the kilometres driven for work, and its papers.

import { FUEL_TYPES, VEHICLE_KINDS, VEHICLE_STATUSES } from '../../../../../../shared/personal-modules';
import { distanceByYear, type Vehicle } from '../../../../../../shared/vehicles';
import * as A from '../../../../state/actions';
import { usePartOn } from '../../../../state/modules';
import { openRef } from '../../../../state/openRef';
import { useApp } from '../../../../state/store';
import type { SheetProps } from '../../../sheet';
import { PackSheet } from '../../../kit/pack';
import { Btn, Part, Row, Rows } from '../../../kit/parts';
import { cap } from '../../today/Line';
import { day, FactList, Kept, keepFiles, Ledger, listed, money, setField, shortDay, takeOut, Trend } from '../ph';
import { carMenu, dueOn, km, latest, logFill, logTrip, saysDue, serviceDone, setCar, settle, unit, use, type VehiclesView } from './cars';

const text = (n: number | null) => (n === null ? '' : String(n));

export function CarPage({ tab, m, v }: { tab: SheetProps['tab']; m: VehiclesView; v: Vehicle }) {
  const canEdit = useApp((s) => s.canEdit);
  const fuel = usePartOn('vehicles', 'fuel');
  const $ = (x: string) => money(Number(x), m.currency);
  const [due, late] = [v.dues.filter((d) => d.soon && !d.late), v.dues.filter((d) => d.late)];
  const sold = v.status === 'Sold';
  const years = distanceByYear(v.trips);
  const table = (kind: string, id: string) => ({
    save: (row: { row: number; title: string }, field: string, value: string) => setField('vehicles', kind, v.path, field, value, row),
    remove: (row: { row: number; title: string }) => takeOut('vehicles', v.path, id, row),
  });
  const points = latest(v.fills).reverse().filter((f) => f.per100 !== null).slice(-24).map((f) => ({ at: shortDay(f.date, m.today) || f.dateWords, value: f.per100! }));
  const price = latest(v.fills).find((f) => f.price !== null)?.price;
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
    >
      {!sold && (
        <Rows name="What is due">
          {v.dues.map((d) => (
            <Row
              key={d.what}
              name={d.label}
              facts={<>{d.what === 'rego' && v.rego && <span>{v.rego}</span>}{d.what === 'insurance' && v.insurer && <span>{v.insurer}</span>}{d.what === 'service' && v.serviceKm !== null && <span>At {km(v.serviceKm)}</span>}{d.date && <span>{day(d.date, m.today)}</span>}</>}
              aside={dueOn(d)}
              late={d.late}
              acts={canEdit && <Btn kind="quiet" onClick={() => settle(m, v, d.what)}>{d.what === 'service' ? 'Service done' : 'Renewed'}</Btn>}
            />
          ))}
        </Rows>
      )}
      {fuel && (
        <Part name="Fuel" count={v.fills.length || undefined} acts={canEdit && !sold && <Btn kind="quiet" onClick={() => logFill(m, v)}>Log a fill-up</Btn>}>
          <p className="d-said">
            {v.per100 === null ? 'What it uses shows after two full tanks with the kilometres on the clock.' : `It uses ${use(v)}${v.trend === 'better' ? ', less than it did' : v.trend === 'worse' ? ', more than it did' : ''}${v.costPer100 === null ? '' : `, which costs ${money(v.costPer100, m.currency)}`}.`}
            {v.spend12 > 0 && ` ${money(v.spend12, m.currency, false)} over the last 12 months.`}
            {price != null && ` The last fill was ${money(price, m.currency)} a ${v.unit === 'kWh' ? 'kWh' : 'litre'}.`}
          </p>
          {points.length > 1 && <Trend name="Between full tanks" points={points} say={(n) => `${n} ${v.unit}/100 km`} />}
          {v.fills.length > 0 && (
            <Ledger
              name={`${v.name}’s fill-ups`}
              title="date"
              first={6}
              cols={[
                { key: 'date', name: 'Day', as: 'day', shown: (x) => shortDay(x, m.today) },
                { key: 'station', name: 'Where' },
                { key: 'full', name: 'Tank', of: ['Yes', 'No'], shown: (x) => (x === 'Yes' ? 'Full' : 'Part fill') },
                { key: 'odometer', name: 'On the clock', as: 'number', n: true, shown: (x) => km(Number(x)) },
                { key: 'litres', name: unit(v), as: 'number', n: true },
                { key: 'cost', name: 'Cost', as: 'number', n: true, shown: $ },
                { key: 'per100', name: `${v.unit}/100 km`, n: true, fixed: true },
              ]}
              rows={latest(v.fills).map((f) => ({ row: f.row, values: { date: f.date ?? f.dateWords, station: f.station, full: f.full ? 'Yes' : 'No', odometer: text(f.odometer), litres: text(f.litres), cost: text(f.cost), per100: text(f.per100) } }))}
              {...table('fuel', 'fuel')}
            />
          )}
        </Part>
      )}
      <Part name="Services" count={v.services.length || undefined} acts={canEdit && !sold && <Btn kind="quiet" onClick={() => void serviceDone(m, v)}>Service done</Btn>}>
        {!v.services.length ? <p className="d-said">None recorded yet. Record one and the next is worked out from it.</p> : (
          <Ledger
            name={`${v.name}’s services`}
            title="what"
            first={6}
            cols={[
              { key: 'date', name: 'Day', as: 'day', shown: (x) => shortDay(x, m.today) },
              { key: 'what', name: 'What' },
              { key: 'garage', name: 'Where' },
              { key: 'odometer', name: 'On the clock', as: 'number', n: true, shown: (x) => km(Number(x)) },
              { key: 'cost', name: 'Cost', as: 'number', n: true, shown: $ },
            ]}
            rows={latest(v.services).map((s) => ({ row: s.row, values: { date: s.date ?? s.dateWords, what: s.what, garage: s.where, odometer: text(s.odometer), cost: text(s.cost) } }))}
            {...table('servicing', 'service')}
          />
        )}
      </Part>
      <Part name="Trips" count={v.trips.length || undefined} acts={canEdit && !sold && <Btn kind="quiet" onClick={() => logTrip(m, v)}>Log a trip</Btn>}>
        <p className="d-said">{years.length ? `${listed(years.map((y) => `${km(y.km)} in ${y.year.replace('-', '–')}`))}.` : 'Log a work trip with its kilometres and each financial year adds itself up for tax.'}</p>
        {v.trips.length > 0 && (
          <Ledger
            name={`${v.name}’s trips`}
            title="date"
            first={6}
            cols={[
              { key: 'date', name: 'Day', as: 'day', shown: (x) => shortDay(x, m.today) },
              { key: 'reason', name: 'What for' },
              { key: 'from', name: 'From' },
              { key: 'to', name: 'To' },
              { key: 'km', name: 'Kilometres', as: 'number', n: true },
            ]}
            rows={latest(v.trips).map((t) => ({ row: t.row, values: { date: t.date ?? t.dateWords, reason: t.reason, from: t.from, to: t.to, km: text(t.km) } }))}
            {...table('trip', 'trips')}
          />
        )}
      </Part>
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
    </PackSheet>
  );
}
