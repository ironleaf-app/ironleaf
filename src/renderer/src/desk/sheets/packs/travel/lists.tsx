// The trips as a list, and every booking on them, each fact changed where it stands.

import { clockWords } from '../../../../../../shared/clock';
import { BOOKING_KINDS, TRIP_STATUSES } from '../../../../../../shared/personal-modules';
import type { Booking, Trip } from '../../../../../../shared/travel';
import { fileUrl } from '../../../../lib/resolve';
import * as A from '../../../../state/actions';
import { useApp } from '../../../../state/store';
import { Run } from '../../../kit/figures';
import { Btn, None, Part, Tick } from '../../../kit/parts';
import { DayLine } from '../dayline';
import { Ledger } from '../ledger';
import { type Kind, useNarrow } from '../narrow';
import { InPlace, money, shortDay, takeOut } from '../ph';
import { costTone } from './Costs';
import { changeBooking, newBooking, newExpense, openTrip, range, setBooking, setTrip, soon, toBook, toPay, type TravelView } from './trips';

export function TripTable({ m, name, of, first = of.length, more }: { m: TravelView; name: string; of: readonly Trip[]; first?: number; more?(): void }) {
  const canEdit = useApp((s) => s.canEdit);
  if (!of.length) return null;
  const pictures = m.trips.some((x) => x.photos.length);
  return (
    <Part name={name} count={of.length}>
      <Ledger
        name={name}
        first="Trip"
        of={of.slice(0, first)}
        id={(x) => x.path}
        title={(x) => x.name}
        say={(x) => [x.destination !== x.name && x.destination, x.phase === 'Upcoming' && x.daysTo !== null && soon(x.daysTo), x.purpose !== 'Personal' && x.purpose]}
        lead={pictures ? (x) => (x.photos[0] ? <img className="ph-thumb" src={fileUrl(x.photos[0])} alt="" loading="lazy" /> : <span className="ph-thumb" />) : undefined}
        near={(x) => x.path}
        past={(x) => x.phase === 'Cancelled'}
        open={(x, e) => openTrip(x.path, A.whereOf(e))}
        menu={(x) => [
          { label: 'Add a booking', icon: 'plus', disabled: !canEdit, run: () => newBooking(x) },
          { label: 'Add what was spent', icon: 'receipt', disabled: !canEdit, run: () => newExpense(x, m.today) },
          { separator: true },
          { label: x.status === 'Cancelled' ? 'It is on again' : 'Cancel the trip', icon: 'close', disabled: !canEdit, run: () => void setTrip(x, 'status', x.status === 'Cancelled' ? 'Planning' : 'Cancelled') },
          { label: 'Open its note', icon: 'notes', run: () => A.openPath(x.path, { where: 'tab' }) },
          { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(x.path) },
        ]}
        cols={[
          { name: 'When', w: 'minmax(130px, 1fr)', by: (x) => x.starts, cell: (x) => range(x, m.today) || 'No dates yet' },
          { name: 'Nights', n: true, from: 'l', under: false, by: (x) => x.nights, cell: (x) => x.nights || '' },
          { name: 'Up to', from: 'm', w: 'minmax(84px, max-content)', by: (x) => x.status, cell: (x) => <InPlace name="Up to" value={x.status} of={TRIP_STATUSES} save={(v) => setTrip(x, 'status', v)} /> },
          { name: 'What it costs', w: 'minmax(150px, 1.4fr)', by: (x) => x.forecast, cell: (x) => (x.forecast > 0 || x.budget !== null) && (
            <span className="pk-line">
              {!!x.budget && <Run part={Math.min(1, x.forecast / x.budget)} tone={costTone(x)} name={`${Math.round((x.forecast / x.budget) * 100)}% of its budget`} />}
              <span className={x.left !== null && x.left < 0 ? 'd-late' : undefined}>{money(x.forecast, m.currency)}{x.budget !== null && ` of ${money(x.budget, m.currency)}`}</span>
            </span>
          ) },
        ]}
      />
      {of.length > first && <Btn kind="quiet" className="d-rows-more" onClick={more}>All {of.length}</Btn>}
    </Part>
  );
}

const TRIPS: readonly Kind<Trip>[] = [
  { id: 'ahead', label: 'coming up', is: (x) => ['Upcoming', 'Away', 'No dates yet'].includes(x.phase) },
  { id: 'past', label: 'been on', is: (x) => x.phase === 'Back' },
  { id: 'over', label: 'over their budget', one: 'over its budget', tone: 'late', is: (x) => x.phase !== 'Cancelled' && (x.left ?? 0) < 0 },
  { id: 'off', label: 'cancelled', is: (x) => x.phase === 'Cancelled' },
];
export function Trips({ m }: { m: TravelView }) {
  const { numbers, of } = useNarrow(TRIPS, m.trips);
  const some = (list: Trip[]) => list.filter((x) => of.includes(x));
  const dated = some([...m.away, ...m.upcoming]).filter((x) => x.starts);
  return (
    <>
      <div className="pk-top">
        {numbers}
        {dated.length > 1 && <DayLine name="When they are" today={m.today} of={dated.map((x) => ({ id: x.path, iso: x.starts!, name: x.name, is: 'next' }))} onOpen={(path) => openTrip(path)} />}
      </div>
      <div>
        <TripTable m={m} name="Coming up" of={some([...m.away, ...m.upcoming])} />
        <TripTable m={m} name="Past trips" of={some(m.past)} />
        <TripTable m={m} name="Cancelled" of={of.filter((x) => x.phase === 'Cancelled')} />
      </div>
    </>
  );
}

const BOOKINGS: readonly Kind<Booking>[] = [
  { id: 'book', label: 'to book', tone: 'soon', is: toBook },
  { id: 'pay', label: 'to pay', is: toPay },
  { id: 'set', label: 'booked and paid', is: (b) => b.paid },
];
function BookingTable({ m, name, of, cap }: { m: TravelView; name: string; of: readonly Booking[]; cap?: number }) {
  const canEdit = useApp((s) => s.canEdit);
  const set = (b: Booking, field: string) => (v: string) => setBooking(b, field, v);
  return (
    <Ledger
      name={name}
      first="What"
      of={of}
      id={(b) => `${b.trip}${b.row}`}
      title={(b) => b.what || b.kind}
      say={(b) => b.tripName}
      near={(b) => b.trip}
      cap={cap}
      open={canEdit ? (b) => changeBooking(b) : (b, e) => openTrip(b.trip, A.whereOf(e))}
      menu={(b) => [
        { label: b.paid ? 'It isn’t paid yet' : 'Mark as paid', icon: 'check', disabled: !canEdit, run: () => void setBooking(b, 'is_paid', b.paid ? 'No' : 'Yes') },
        { label: 'Change it', icon: 'pencil', disabled: !canEdit, run: () => changeBooking(b) },
        { label: `Open ${b.tripName}`, icon: 'plane', run: () => openTrip(b.trip) },
        { separator: true },
        { label: 'Take it out', icon: 'close', disabled: !canEdit, run: () => takeOut('travel', b.trip, 'itinerary', { row: b.row, title: b.what || b.kind }) },
      ]}
      cols={[
        { name: 'Day', w: 'minmax(96px, max-content)', by: (b) => b.date, cell: (b) => <InPlace name="Day" as="day" value={b.date ?? ''} shown={shortDay(b.date, m.today)} save={set(b, 'date')} /> },
        { name: 'Time', w: 'minmax(72px, max-content)', by: (b) => b.time, cell: (b) => <InPlace name="Time" as="time" value={b.time} shown={b.time && clockWords(b.time)} save={set(b, 'time')} /> },
        { name: 'Kind', from: 'l', by: (b) => b.kind, cell: (b) => <InPlace name="Kind" value={b.kind} of={BOOKING_KINDS} save={set(b, 'booking_kind')} /> },
        { name: 'Where', from: 'm', w: 'minmax(110px, 1.2fr)', by: (b) => b.where, cell: (b) => <InPlace name="Where" value={b.where} save={set(b, 'place')} /> },
        { name: 'Booking', from: 'm', w: 'minmax(100px, 1fr)', by: (b) => b.booking, cell: (b) => (toBook(b) ? <span className="tr-to-book">To book</span> : <InPlace name="Booking" value={b.booking} save={set(b, 'reference')} />) },
        { name: 'Paid', from: 'm', under: false, w: 'max-content', by: (b) => (b.cost ? Number(b.paid) : null), cell: (b) => !!b.cost && <Tick on={b.paid} name={`${b.what || b.kind} is paid`} disabled={!canEdit} onChange={(on) => void setBooking(b, 'is_paid', on ? 'Yes' : 'No')} /> },
        { name: 'Costs', n: true, by: (b) => b.cost, cell: (b) => (b.cost ? money(b.cost, m.currency) : '') },
      ]}
    />
  );
}
export function Bookings({ m }: { m: TravelView }) {
  const { numbers, of } = useNarrow(BOOKINGS, m.bookings.filter((b) => !b.date || b.date >= m.today));
  const before = m.bookings.filter((b) => b.date && b.date < m.today).reverse();
  if (!m.bookings.length) return <None title="No bookings yet">Flights, stays and plans show here by day, across every trip.</None>;
  return (
    <>
      <div className="pk-top">{numbers}</div>
      <div>
        {of.length > 0 ? <Part name="Ahead" count={of.length}><BookingTable m={m} name="Bookings ahead" of={of} /></Part> : <p className="d-said">Nothing is booked ahead.</p>}
        {before.length > 0 && <Part name="Before today" count={before.length}><BookingTable m={m} name="Bookings before today" of={before} cap={12} /></Part>}
      </div>
    </>
  );
}
