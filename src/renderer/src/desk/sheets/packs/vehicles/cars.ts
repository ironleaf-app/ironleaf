// What the pages for cars share: the model, how something due reads, and the forms for a vehicle, a fill-up, a service, a
// trip and a renewal.

import { FUEL_TYPES, VEHICLE_KINDS } from '../../../../../../shared/personal-modules';
import { farOff } from '../../../../../../shared/pack-dates';
import { addToDay } from '../../../../../../shared/personal-records';
import type { Due, Vehicle, VehiclesModel } from '../../../../../../shared/vehicles';
import type { MenuItem } from '../../../../components/Menu';
import * as A from '../../../../state/actions';
import { workCall, workDid } from '../../../../state/workModules';
import type { Where } from '../../../../state/workspace';
import { openRecordForm, valueWords } from '../../../../views/modules/RecordForm';
import { dueIn, openRecord, setField } from '../ph';

export type VehiclesView = VehiclesModel & { folder: string; currency: string; serviceMonths: number; serviceKm: number };

export const openCar = (path: string, where?: Where) => openRecord('vehicles', 'vehicle', path, where);
export const setCar = (v: Vehicle, field: string, value: string) => setField('vehicles', 'vehicle', v.path, field, value);
/** Whether there is a tank to fill: a trailer has none. */
export const burns = (v: Vehicle) => v.fills.length > 0 || !/^(trailer|caravan)$/i.test(v.kind);
/** The day it will have driven as far as its next service, when that comes before the day it is due. */
export const thereBy = (v: Vehicle) => (v.serviceEta && v.kmPerMonth && (!v.serviceDue || v.serviceEta < v.serviceDue) ? { day: v.serviceEta, pace: v.kmPerMonth } : null);
export const live = (m: VehiclesView) => m.vehicles.filter((v) => v.status !== 'Sold');
export const km = (n: number | null) => (n === null ? '' : `${n.toLocaleString('en-AU')} km`);
export const use = (v: Vehicle) => `${v.per100} ${v.unit}/100 km`;
export const unit = (v: Vehicle) => (v.unit === 'kWh' ? 'kWh' : 'Litres');
export const latest = <T extends { date: string | null; row: number }>(of: T[]) => of.toSorted((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || b.row - a.row);

/** "in 27 days", "3 days late", "in 640 km": by its day or by its kilometres, whichever comes first. */
export const dueOn = (d: Pick<Due, 'days' | 'kmLeft'>): string => {
  if (d.kmLeft !== null && (d.days === null || d.kmLeft < 0 || d.kmLeft < d.days * 50) && !((d.days ?? 0) < 0)) return d.kmLeft < 0 ? `${km(-d.kmLeft)} late` : `in ${km(d.kmLeft)}`;
  return d.days === null ? 'No day yet' : d.days > 60 ? farOff(d.days) : dueIn(d.days);
};
export const dueTone = (d: Pick<Due, 'late' | 'soon'>) => (d.late ? ('bad' as const) : d.soon ? ('warn' as const) : ('ok' as const));
/** What is due on it, the soonest first. */
export const duesOf = (v: Vehicle) => v.dues.toSorted((a, b) => Number(b.late) - Number(a.late) || (a.days ?? 9999) - (b.days ?? 9999));
/** "Its service is 3 days late", for a sentence. */
export const saysDue = (d: Due): string => `${d.what === 'service' ? 'its next service' : d.what === 'rego' ? 'its rego' : 'its insurance'} is ${d.late ? '' : 'due '}${dueOn(d)}`;

const pick = (v: Parameters<typeof valueWords>[0], keys: string[]) => Object.fromEntries(keys.map((k) => [k, valueWords(v, k)]));

export function newCar(kind = 'Car'): void {
  openRecordForm({
    title: 'Add a vehicle',
    icon: 'car',
    line: 'Its rego, insurance and service come to Today before they are due.',
    ok: 'Add it',
    fields: [
      { key: 'kind', label: 'Kind', kind: 'choice', options: [...VEHICLE_KINDS], value: kind },
      { key: 'fuel', label: 'Runs on', kind: 'choice', options: [...FUEL_TYPES], value: 'Petrol' },
      { key: 'make', label: 'Make', kind: 'text', placeholder: 'Roadster' },
      { key: 'model', label: 'Model', kind: 'text', placeholder: 'Wagon' },
      { key: 'year', label: 'Year', kind: 'number', placeholder: '2021' },
      { key: 'rego', label: 'Plate', kind: 'text', placeholder: 'ABC123' },
      { key: 'name', label: 'Name, if you like', kind: 'text', wide: true, hint: 'What you call it, like “The wagon”. Its year, make and model when left empty.' },
      { key: 'odometer', label: 'On the clock (km)', kind: 'number' },
      { key: 'rego_due', label: 'Rego runs to', kind: 'date' },
      { key: 'insurer', label: 'Insurer', kind: 'text' },
      { key: 'insurance_due', label: 'Insurance runs to', kind: 'date' },
      { key: 'service_due', label: 'Next service', kind: 'date' },
      { key: 'service_km', label: 'Next service at (km)', kind: 'number' },
    ],
    submit: async (v) => {
      const rel = await workCall<string>('vehicles', 'add-vehicle', pick(v, ['kind', 'fuel', 'make', 'model', 'year', 'rego', 'name', 'odometer', 'rego_due', 'insurer', 'insurance_due', 'service_due', 'service_km']));
      await workDid(Promise.resolve(rel), `Added ${A.titleOf(rel)}.`);
      openCar(rel);
    },
  });
}

/** A form's own line for choosing which vehicle, when it wasn't opened from one. */
const which = (m: VehiclesView, at?: Vehicle) => (at || live(m).length < 2 ? [] : [{ key: 'vehicle', label: 'Vehicle', kind: 'choice' as const, options: live(m).map((v) => v.name), value: live(m)[0].name, wide: true }]);
const chosen = (m: VehiclesView, v: Parameters<typeof valueWords>[0], at?: Vehicle) => at ?? live(m).find((x) => x.name === valueWords(v, 'vehicle')) ?? live(m)[0];

export function logFill(m: VehiclesView, at?: Vehicle): void {
  const v0 = at ?? live(m)[0];
  openRecordForm({
    title: at ? `A fill-up for ${at.name}` : 'Log a fill-up',
    icon: 'fuel',
    line: 'Fuel use is worked out between full tanks, so a part fill never skews it.',
    ok: 'Log it',
    fields: [
      ...which(m, at),
      { key: 'date', label: 'Day', kind: 'date', value: m.today },
      { key: 'odometer', label: 'On the clock (km)', kind: 'number', placeholder: v0.odometer === null ? '' : String(v0.odometer) },
      { key: 'litres', label: unit(v0), kind: 'number' },
      { key: 'cost', label: 'Cost', kind: 'money' },
      { key: 'full', label: 'Tank', kind: 'segment', options: ['Full', 'Part fill'], value: 'Full' },
      { key: 'station', label: 'Where', kind: 'text' },
    ],
    submit: async (v) => void (await workDid(workCall<string>('vehicles', 'add-fill', chosen(m, v, at).path, { ...pick(v, ['date', 'odometer', 'litres', 'cost', 'station']), full: valueWords(v, 'full') === 'Full' }))),
  });
}

export function logTrip(m: VehiclesView, at?: Vehicle): void {
  openRecordForm({
    title: at ? `A trip in ${at.name}` : 'Log a trip',
    icon: 'car',
    line: 'Trips add up by financial year, July to June, for tax.',
    ok: 'Log it',
    fields: [
      ...which(m, at),
      { key: 'date', label: 'Day', kind: 'date', value: m.today },
      { key: 'km', label: 'Kilometres', kind: 'number', required: true },
      { key: 'reason', label: 'What for', kind: 'text', wide: true, placeholder: 'Client visit' },
      { key: 'from', label: 'From', kind: 'text' },
      { key: 'to', label: 'To', kind: 'text' },
    ],
    submit: async (v) => void (await workDid(workCall<string>('vehicles', 'add-trip', chosen(m, v, at).path, pick(v, ['date', 'reason', 'from', 'to', 'km'])))),
  });
}

const SERVICES = ['Logbook service', 'Oil and filter', 'Tyres', 'Brakes', 'Battery', 'Repair', 'Roadworthy'];
export async function serviceDone(m: VehiclesView, v: Vehicle): Promise<void> {
  const next = await workCall<{ date: string; km: number | null }>('vehicles', 'next-service', m.today, v.odometer).catch(() => null);
  openRecordForm({
    title: `A service for ${v.name}`,
    icon: 'settings',
    line: `The next one is set ${m.serviceMonths} months and ${km(m.serviceKm)} on, unless you change it.`,
    ok: 'Record it',
    fields: [
      { key: 'what', label: 'What was done', kind: 'choice', options: SERVICES, value: SERVICES[0], own: true, wide: true },
      { key: 'date', label: 'Day', kind: 'date', value: m.today },
      { key: 'odometer', label: 'On the clock (km)', kind: 'number', value: v.odometer === null ? '' : String(v.odometer) },
      { key: 'where', label: 'Where', kind: 'text', placeholder: 'The garage' },
      { key: 'cost', label: 'Cost', kind: 'money' },
      { key: 'next_due', label: 'Next service', kind: 'date', value: next?.date ?? '' },
      { key: 'next_km', label: 'Next service at (km)', kind: 'number', value: next?.km ? String(next.km) : '' },
    ],
    submit: async (f) => void (await workDid(workCall<string>('vehicles', 'add-service', v.path, pick(f, ['what', 'date', 'odometer', 'where', 'cost', 'next_due', 'next_km'])))),
  });
}

export function renewed(m: VehiclesView, v: Vehicle, what: 'rego' | 'insurance'): void {
  const now = what === 'rego' ? v.regoDue : v.insuranceDue;
  openRecordForm({
    title: `${what === 'rego' ? 'Rego' : 'Insurance'} renewed for ${v.name}`,
    icon: 'check',
    ok: 'Save',
    fields: [{ key: 'until', label: 'Runs to', kind: 'date', required: true, value: addToDay(now && now > m.today ? now : m.today, { years: 1 }) }, ...(what === 'insurance' ? [{ key: 'insurer', label: 'Insurer', kind: 'text' as const, value: v.insurer }] : [])],
    submit: async (f) => {
      await workDid(workCall<string>('vehicles', 'renewed', v.path, what, valueWords(f, 'until')));
      if (what === 'insurance' && valueWords(f, 'insurer') !== v.insurer) await setCar(v, 'insurer', valueWords(f, 'insurer'));
    },
  });
}
export const settle = (m: VehiclesView, v: Vehicle, what: Due['what']) => (what === 'service' ? void serviceDone(m, v) : renewed(m, v, what));

export const carMenu = (m: VehiclesView, v: Vehicle, fuel: boolean, canEdit: boolean): MenuItem[] => [
  ...(fuel ? [{ label: 'Log a fill-up', icon: 'fuel' as const, disabled: !canEdit, run: () => logFill(m, v) }] : []),
  { label: 'Log a trip', icon: 'car', disabled: !canEdit, run: () => logTrip(m, v) },
  { label: 'Service done', icon: 'settings', disabled: !canEdit, run: () => void serviceDone(m, v) },
  { label: 'Rego renewed', icon: 'check', disabled: !canEdit, run: () => renewed(m, v, 'rego') },
  { label: 'Insurance renewed', icon: 'check', disabled: !canEdit, run: () => renewed(m, v, 'insurance') },
];

export function carOptions(m: VehiclesView): void {
  openRecordForm({
    title: 'When Cars tells you',
    icon: 'settings',
    ok: 'Save',
    fields: [
      { key: 'remind', label: 'Days before something is due', kind: 'number', value: String(m.remindDays) },
      { key: 'months', label: 'Months between services', kind: 'number', value: String(m.serviceMonths) },
      { key: 'km', label: 'Kilometres between services', kind: 'number', value: String(m.serviceKm) },
      { key: 'currency', label: 'Currency', kind: 'text', value: m.currency, hint: 'Three letters, like AUD.' },
    ],
    submit: async (v) => {
      const n = (k: string) => Math.max(0, Math.round(Number(valueWords(v, k)) || 0));
      await workDid(workCall('vehicles', 'options', { remindDays: Math.min(365, n('remind')), serviceMonths: n('months') || 12, serviceKm: n('km'), currency: valueWords(v, 'currency').toLocaleUpperCase('en-AU') }), 'Saved.');
    },
  });
}
