// What the pages for trips share: the model, a trip's days and how soon it is in words, and the forms for a trip, a
// booking and what was spent.

import { BOOKING_KINDS, EXPENSE_CATEGORIES, TRIP_PURPOSES, TRIP_STATUSES } from '../../../../../../shared/personal-modules';
import { whenWords } from '../../../../../../shared/personal-records';
import type { Booking, Expense, TravelModel, Trip } from '../../../../../../shared/travel';
import * as A from '../../../../state/actions';
import { workCall, workDid } from '../../../../state/workModules';
import type { Where } from '../../../../state/workspace';
import { openRecordForm, valueWords } from '../../../../views/modules/RecordForm';
import { day, openChange, openRecord, setField } from '../ph';

export type TravelView = TravelModel & { folder: string; currency: string; people: string[]; projects: { path: string; name: string }[] };

export const openTrip = (path: string, where?: Where) => openRecord('travel', 'trip', path, where);
export const setTrip = (x: Trip, field: string, value: string) => setField('travel', 'trip', x.path, field, value);
export const setBooking = (b: Booking, field: string, value: string) => setField('travel', 'booking', b.trip, field, value, { row: b.row, title: b.what || b.kind });

const isSet = (b: Booking) => b.paid || !!b.booking;
const BOOKABLE = ['Flight', 'Hotel', 'Car hire', 'Train', 'Bus', 'Ferry', 'Transfer'];
/** Something that has to be booked and isn't yet. */
export const toBook = (b: Booking) => !isSet(b) && BOOKABLE.includes(b.kind);
/** Booked, or needing no booking, and still to pay for. */
export const toPay = (b: Booking) => !toBook(b) && !b.paid && !!b.cost;

const words = (iso: string, today: string, month: boolean) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-AU', { day: 'numeric', ...(month ? { month: 'long' } : {}), ...(month && iso.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}) });
/** "12 to 14 March 2027". */
export const range = (x: Pick<Trip, 'starts' | 'ends'>, today: string): string =>
  !x.starts ? '' : !x.ends || x.ends === x.starts ? day(x.starts, today) : `${words(x.starts, today, x.starts.slice(0, 7) !== x.ends.slice(0, 7))} to ${words(x.ends, today, true)}`;
export const soon = (n: number) => (n <= 21 ? whenWords(n) : n <= 91 ? `in ${Math.round(n / 7)} weeks` : `in ${Math.round(n / 30.4)} months`);
/** "You leave in 11 weeks." */
export const when = (x: Trip, today: string): string => {
  if (x.phase === 'Cancelled') return 'It was cancelled.';
  if (x.daysTo === null) return 'It has no dates yet.';
  if (x.phase === 'Upcoming') return `You leave ${soon(x.daysTo)}.`;
  if (x.phase === 'Away') return `You are away now, day ${1 - x.daysTo}${x.nights ? ` of ${x.nights + 1}` : ''}.`;
  return x.ends && x.ends.slice(0, 4) === today.slice(0, 4) ? 'It is over.' : 'It was a while ago.';
};
/** What is still to book and to pay. */
export const owing = (x: Trip): string => {
  const pay = x.bookings.filter(toPay).length;
  const book = x.bookings.filter(toBook).length;
  const n = (k: number, what: string) => (k ? [`${k === 1 ? 'one booking' : `${k} bookings`} ${what}`] : []);
  const all = [...n(pay, 'to pay'), ...n(book, 'to make')];
  return all.length ? `There ${pay + book === 1 ? 'is' : 'are'} ${all.join(' and ')}.` : '';
};

export function newTrip(m: TravelView | null, prefill: { purpose?: string; status?: string } = {}): void {
  openRecordForm({
    title: 'Plan a trip',
    icon: 'plane',
    line: 'Its bookings and plans, its papers and what it costs go with it.',
    ok: 'Add the trip',
    fields: [
      { key: 'destination', label: 'Where', kind: 'text', required: true, wide: true, placeholder: 'Harbour City' },
      { key: 'starts', label: 'Leaving', kind: 'date' },
      { key: 'ends', label: 'Back', kind: 'date' },
      { key: 'purpose', label: 'What for', kind: 'segment', options: [...TRIP_PURPOSES], value: prefill.purpose ?? 'Personal' },
      { key: 'budget', label: 'Budget', kind: 'money' },
      { key: 'status', label: 'Up to', kind: 'choice', options: [...TRIP_STATUSES], value: prefill.status ?? 'Planning' },
      { key: 'project', label: 'Project', kind: 'choice', options: ['', ...(m?.projects.map((p) => p.name) ?? [])], show: (v) => v.purpose === 'Work', hint: 'The work this trip is for.' },
      { key: 'name', label: 'Name, if you like', kind: 'text', hint: 'The place and the month when left empty.' },
    ],
    submit: async (v) => {
      const rel = await workCall<string>('travel', 'add-trip', Object.fromEntries(['destination', 'starts', 'ends', 'purpose', 'budget', 'status', 'project', 'name'].map((k) => [k, valueWords(v, k)])));
      await workDid(Promise.resolve(rel), `Added ${A.titleOf(rel)}.`);
      openTrip(rel);
    },
  });
}

const bookingFields = (b: Partial<Booking>) => [
  { key: 'booking_kind', label: 'Kind', kind: 'choice' as const, options: [...BOOKING_KINDS], value: b.kind },
  { key: 'title', label: 'What', kind: 'text' as const, required: true, wide: true, value: b.what, placeholder: 'QF 412 Harbour City to Bayport, or the hotel’s name' },
  { key: 'date', label: 'Day', kind: 'date' as const, value: b.date ?? '' },
  { key: 'time', label: 'Time', kind: 'text' as const, value: b.time, placeholder: '07:05' },
  { key: 'until', label: 'Until', kind: 'text' as const, value: b.until, placeholder: 'Arrives 08:35, or check-out Sunday' },
  { key: 'place', label: 'Where', kind: 'text' as const, value: b.where, placeholder: 'Terminal 3, or the address' },
  { key: 'reference', label: 'Booking reference', kind: 'text' as const, value: b.booking },
  { key: 'cost', label: 'Cost', kind: 'money' as const, value: b.cost == null ? '' : String(b.cost) },
  { key: 'is_paid', label: 'Paid', kind: 'segment' as const, options: ['Yes', 'No'], value: b.paid === false ? 'No' : 'Yes' },
];

export function newBooking(x: Trip, kind = 'Flight', date = x.starts): void {
  openRecordForm({
    title: `Add to ${x.name}`,
    icon: 'calendar',
    line: 'It shows on its day, and on Today when that day comes.',
    ok: 'Add it',
    fields: bookingFields({ kind, date }),
    submit: async (v) => {
      const w = (k: string) => valueWords(v, k);
      await workDid(workCall<string>('travel', 'add-booking', x.path, { kind: w('booking_kind'), what: w('title'), date: w('date'), time: w('time'), until: w('until'), where: w('place'), booking: w('reference'), cost: w('cost'), paid: w('is_paid') === 'Yes' }));
    },
  });
}
export const changeBooking = (b: Booking): void => openChange({ title: b.what || b.kind, icon: 'calendar', fields: bookingFields(b), save: (field, value) => setBooking(b, field, value) });

export function newExpense(x: Trip, today: string): void {
  openRecordForm({
    title: `Spent on ${x.name}`,
    icon: 'receipt',
    ok: 'Add it',
    fields: [
      { key: 'what', label: 'What', kind: 'text', required: true, wide: true, placeholder: 'Taxi to the hotel' },
      { key: 'amount', label: 'Amount', kind: 'money', required: true },
      { key: 'category', label: 'Kind', kind: 'choice', options: [...EXPENSE_CATEGORIES], value: 'Food' },
      { key: 'date', label: 'Day', kind: 'date', value: x.phase === 'Away' ? today : (x.starts ?? today) },
      { key: 'paid_by', label: 'Paid by', kind: 'text', placeholder: 'Card, cash or a person' },
    ],
    submit: async (v) => void (await workDid(workCall<string>('travel', 'add-expense', x.path, Object.fromEntries(['what', 'amount', 'category', 'date', 'paid_by'].map((k) => [k, valueWords(v, k)]))))),
  });
}
export const setExpense = (e: Expense, field: string, value: string) => setField('travel', 'expense', e.trip, field, value, { row: e.row, title: e.what });

export function travelOptions(m: TravelView): void {
  openRecordForm({
    title: 'How trips work',
    icon: 'settings',
    ok: 'Save',
    fields: [
      { key: 'remind', label: 'Days before a trip it comes to Today', kind: 'number', value: String(m.remindDays) },
      { key: 'currency', label: 'Currency', kind: 'text', value: m.currency, hint: 'Three letters, like AUD.' },
    ],
    submit: async (v) => void (await workDid(workCall('travel', 'options', { remindDays: Math.max(0, Math.min(365, Math.round(Number(valueWords(v, 'remind')) || 0))), currency: valueWords(v, 'currency').toLocaleUpperCase('en-AU') }), 'Saved.')),
  });
}
