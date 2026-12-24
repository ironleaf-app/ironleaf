// A trip as a page: what is on each day, what is left to do before it, packing, and what it costs against its budget.

import { useEffect, useState } from 'react';
import { clockWords } from '../../../../../../shared/clock';
import { BOOKING_KINDS, EXPENSE_CATEGORIES, TRIP_PURPOSES, TRIP_STATUSES } from '../../../../../../shared/personal-modules';
import { addToDay } from '../../../../../../shared/personal-records';
import { addLink, linkFor } from '../../../../../../shared/relation-links';
import { albumsOfTrip } from '../../../../../../shared/room-links';
import { untilWords, type Booking, type Trip } from '../../../../../../shared/travel';
import { openPeopleFrom, openProjectNamed } from '../../../../components/LinkParts';
import { openMenu, type MenuItem } from '../../../../components/Menu';
import * as A from '../../../../state/actions';
import { docs } from '../../../../state/docs';
import { setProp } from '../../../../state/savedViews';
import { showError, useApp } from '../../../../state/store';
import type { SheetProps } from '../../../sheet';
import { PackSheet } from '../../../kit/pack';
import { Btn, Meter, Part, Row, Rows, Tick } from '../../../kit/parts';
import { Belongs, day, FactList, Kept, keepFiles, Ledger, LineBox, money, openRecord, plain, takeOut, useTyped } from '../ph';
import { packAdded, packLines, packTicked, packWithout } from './packing';
import { changeBooking, isSet, newBooking, newExpense, openTrip, owing, range, setBooking, setExpense, setTrip, when, type TravelView } from './trips';

const BOOKABLE = ['Flight', 'Hotel', 'Car hire', 'Train', 'Bus', 'Ferry', 'Transfer'];
const over = (x: Trip) => x.phase === 'Back' || x.phase === 'Cancelled';

const add = (x: Trip, date?: string | null) => (e: { currentTarget: HTMLElement }) => openMenu(e.currentTarget, BOOKING_KINDS.map((k) => ({ label: k === 'Activity' ? 'Something to do' : k === 'Other' ? 'Anything else' : k, run: () => newBooking(x, k, date) })));

export function TripPage({ tab, m, x }: { tab: SheetProps['tab']; m: TravelView; x: Trip }) {
  const canEdit = useApp((s) => s.canEdit);
  const albums = useTyped((p) => String(p.type ?? '').toLowerCase() === 'album');
  const trips = useTyped((p) => String(p.type ?? '').toLowerCase() === 'trip');
  const me = trips.find((t) => t.path === x.path);
  const mine = me ? albumsOfTrip(me, albums, trips) : [];
  const menu = (): MenuItem[] => [
    { label: 'Add what was spent', icon: 'receipt', disabled: !canEdit, run: () => newExpense(x, m.today) },
    { label: 'Keep a paper with it', icon: 'paperclip', disabled: !canEdit, run: () => void keepFiles('travel', x.path, x.name, 'documents') },
    { label: x.status === 'Cancelled' ? 'It is on again' : 'Cancel the trip', icon: 'close', disabled: !canEdit, run: () => void setTrip(x, 'status', x.status === 'Cancelled' ? 'Planning' : 'Cancelled') },
  ];
  const note = plain(x.notes.split('\n')[0]);
  return (
    <PackSheet
      tab={tab}
      record={{ title: x.name, from: 'trips', path: x.path }}
      lede={<>{range(x, m.today)}{x.starts && '. '}{when(x, m.today)} {!over(x) && owing(x)}</>}
      acts={canEdit && <Btn kind="main" aria-haspopup="menu" onClick={add(x)}>Add a booking</Btn>}
      menu={menu}
    >
      <FactList
        of={[
          { name: 'Where', field: 'destination', value: x.destination },
          { name: 'Leaving', field: 'starts', as: 'day', value: x.starts ?? '', shown: day(x.starts, m.today) },
          { name: 'Back', field: 'ends', as: 'day', value: x.ends ?? '', shown: day(x.ends, m.today) },
          { name: 'Who is going', field: 'travellers', value: x.travellers.join(', '), go: (e) => openPeopleFrom(x.travellers.join(', '), { ctrlKey: e.ctrlKey, metaKey: e.metaKey, target: e.currentTarget as HTMLElement }) },
          { name: 'What for', field: 'purpose', value: x.purpose, of: TRIP_PURPOSES },
          (x.purpose === 'Work' || !!x.project) && { name: 'Project', field: 'project', value: x.project, of: ['', ...m.projects.map((p) => p.name)], go: (e) => openProjectNamed(x.project, e) },
          { name: 'Up to', field: 'status', value: x.status, of: TRIP_STATUSES },
          { name: 'Budget', field: 'budget', as: 'number', value: x.budget === null ? '' : String(x.budget), shown: money(x.budget, m.currency) },
        ]}
        save={(field, v) => setTrip(x, field, v)}
      />
      {note && <p className="d-said ph-under">{note}</p>}
      <TripBody m={m} x={x} />
      <Kept module="travel" rel={x.path} of={x.name} files={[...x.files, ...x.photos.filter((p) => !x.files.includes(p))]} kind="documents" name="Papers" say="Tickets, confirmations and copies of passports, kept with the trip." />
      <Belongs name="Albums" of={mine} others={albums.filter((a) => !mine.includes(a))} say="Photos from it, once there are some." open={(a, e) => openRecord('family', 'album', a.path, A.whereOf(e))} add={(a) => void setProp(x.path, 'albums', addLink(me?.props.albums ?? null, linkFor(a, [...albums, ...trips]), [...albums, ...trips]))} />
    </PackSheet>
  );
}

export function TripBody({ m, x }: { m: TravelView; x: Trip }) {
  return (
    <>
      <Days m={m} x={x} />
      <div className="d-spread ph-beside">
        {!over(x) && <Before m={m} x={x} />}
        <Spending m={m} x={x} />
      </div>
    </>
  );
}

/** Every day of the trip in order. Days in a row with nothing on them share a line. */
function Days({ m, x }: { m: TravelView; x: Trip }) {
  const canEdit = useApp((s) => s.canEdit);
  const on = new Map(x.days.map((d) => [d.date, d.items]));
  const known = [x.starts, x.ends, ...on.keys()].filter((d): d is string => !!d).sort();
  const days: { from: string; to: string; items: Booking[] }[] = [];
  for (let d = known[0], n = 0; d && d <= known.at(-1)! && n < 400; d = addToDay(d, { days: 1 }), n++) {
    const items = on.get(d) ?? [];
    const last = days.at(-1);
    if (!items.length && last && !last.items.length) last.to = d;
    else days.push({ from: d, to: d, items });
  }
  const loose = on.get(null) ?? [];
  const nth = (d: string) => Math.round((Date.parse(d) - Date.parse(x.starts!)) / 86_400_000) + 1;
  const when = (from: string, to: string) => (from === m.today ? 'today' : !x.starts || from < x.starts ? 'before you go' : from === to ? `day ${nth(from)}` : `days ${nth(from)} to ${nth(to)}`);
  const rows = (items: Booking[], name: string) => <Rows name={name}>{items.map((b) => <BookingRow key={b.row} m={m} b={b} />)}</Rows>;
  if (!days.length && !loose.length) return <p className="d-said ph-under">{x.starts ? 'Nothing is planned yet.' : 'Say when you leave and each day shows here.'} {canEdit && <button type="button" className="d-link" onClick={add(x)}>Add the first booking</button>}</p>;
  return (
    <div className="ph-days">
      {days.map((d) => (
        <section key={d.from} data-now={d.from === m.today || undefined}>
          <h3>
            {day(d.from, m.today)}{d.to !== d.from && ` to ${day(d.to, m.today)}`}
            <small>{when(d.from, d.to)}</small>
          </h3>
          {d.items.length ? rows(d.items, day(d.from, m.today)) : <p className="d-said">Nothing planned. {canEdit && <button type="button" className="d-link" onClick={add(x, d.from)}>Add something</button>}</p>}
        </section>
      ))}
      {loose.length > 0 && <section><h3>No day yet</h3>{rows(loose, 'No day yet')}</section>}
    </div>
  );
}

export function BookingRow({ m, b, whose }: { m: TravelView; b: Booking; whose?: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const owed = !b.paid && b.cost !== null && b.cost > 0;
  const what = b.what || b.kind;
  return (
    <Row
      lead={<time className="ph-at">{clockWords(b.time)}</time>}
      name={what}
      say={plain(b.notes)}
      facts={
        <>
          {whose && <span>{b.tripName}</span>}
          {b.kind !== 'Other' && !what.toLowerCase().startsWith(b.kind.toLowerCase()) && <span>{b.kind}</span>}
          {b.until && <span>Until {/^\d\d?:\d\d$/.test(b.until) ? clockWords(b.until) : untilWords(b.until, m.today)}</span>}
          {b.where && <span>{b.where}</span>}
          {b.booking && <span>{b.booking}</span>}
        </>
      }
      aside={owed ? `${money(b.cost, m.currency)} to pay` : !isSet(b) && (b.days ?? 0) >= 0 && BOOKABLE.includes(b.kind) ? 'To book' : b.cost ? money(b.cost, m.currency) : undefined}
      onOpen={canEdit ? () => changeBooking(b) : undefined}
      menu={() => [
        { label: b.paid ? 'It isn’t paid yet' : 'Mark as paid', icon: 'check', disabled: !canEdit, run: () => void setBooking(b, 'is_paid', b.paid ? 'No' : 'Yes') },
        { label: 'Change it', icon: 'pencil', disabled: !canEdit, run: () => changeBooking(b) },
        ...(whose ? [{ label: `Open ${b.tripName}`, icon: 'plane' as const, run: () => openTrip(b.trip) }] : []),
        { separator: true },
        { label: 'Take it out', icon: 'close', disabled: !canEdit, run: () => takeOut('travel', b.trip, 'itinerary', { row: b.row, title: what }) },
      ]}
    />
  );
}

/** What is left to do before leaving: passports, what isn't booked or paid, and the packing list in the trip's note. */
function Before({ m, x }: { m: TravelView; x: Trip }) {
  const canEdit = useApp((s) => s.canEdit);
  const revision = useApp((s) => s.revision);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void window.nv.notes.read(x.path).then((t) => live && setNote(t), () => undefined);
    return () => void (live = false);
  }, [x.path, revision]);
  const write = async (change: (text: string) => string): Promise<boolean> => {
    try {
      await docs.flush(x.path);
      const next = change(await window.nv.notes.read(x.path));
      await window.nv.notes.write(x.path, next);
      setNote(next);
      return true;
    } catch (e) {
      showError(e);
      return false;
    }
  };
  const lines = packLines(note ?? '');
  const left = x.bookings.filter((b) => !isSet(b) || (!b.paid && !!b.cost));
  const bad = x.passports.filter((p) => !p.ok);
  return (
    <Part name="Before you go" count={lines.filter((l) => !l.done).length + left.length + bad.length || undefined}>
      <Rows name="Before you go">
        {bad.map((p) => <Row key={p.path} name={p.words} aside="Passport" late onOpen={(e) => A.openPath(p.path, { where: A.whereOf(e) })} />)}
        {left.map((b) => <Row key={`b${b.row}`} tick={<Tick on={false} name={`${b.booking ? 'Paid' : 'Booked'}: ${b.what || b.kind}`} disabled={!canEdit} onChange={() => void setBooking(b, 'is_paid', 'Yes')} />} name={`${b.booking ? 'Pay for' : 'Book'} “${b.what || b.kind}”`} aside={b.cost ? money(b.cost, m.currency) : undefined} onOpen={canEdit ? () => changeBooking(b) : undefined} />)}
        {lines.map((l) => (
          <Row
            key={l.at}
            tick={<Tick on={l.done} name={l.text} disabled={!canEdit} onChange={(done) => void write((t) => packTicked(t, l, done))} />}
            name={l.text}
            done={l.done}
            menu={() => [{ label: 'Take it out', icon: 'close', disabled: !canEdit, run: () => void write((t) => packWithout(t, l)) }]}
          />
        ))}
      </Rows>
      {x.passports.length > 0 && !bad.length && <p className="d-said">Every passport is in date for this trip.</p>}
      {canEdit && note !== null && <LineBox name="Add something to pack or do" save={(v) => write((t) => packAdded(t, v))} />}
    </Part>
  );
}

function Spending({ m, x }: { m: TravelView; x: Trip }) {
  const canEdit = useApp((s) => s.canEdit);
  const $ = (n: number) => money(n, m.currency);
  return (
    <Part name="Spending" acts={canEdit && <Btn kind="quiet" onClick={() => newExpense(x, m.today)}>Add</Btn>}>
      <p className="d-said">
        {!x.forecast ? 'Nothing yet. What you spend there counts against the budget.' : `${$(x.forecast)}${x.booked && x.spent ? `: ${$(x.booked)} in bookings and ${$(x.spent)} spent` : ''}. `}
        {x.left !== null && x.forecast > 0 && (x.left < 0 ? <span className="d-late">That is {$(-x.left)} over the budget.</span> : `${$(x.left)} of the ${$(x.budget!)} is left.`)}
      </p>
      {x.budget !== null && x.forecast > 0 && <Meter done={x.forecast} of={x.budget} say={`${Math.round((x.forecast / x.budget) * 100)}% of the budget`} />}
      {x.expenses.length > 0 && (
        <Ledger
          name={`Spent on ${x.name}`}
          title="title"
          cols={[
            { key: 'title', name: 'What' },
            { key: 'category', name: 'Kind', of: EXPENSE_CATEGORIES },
            { key: 'paid_by', name: 'Paid by' },
            { key: 'date', name: 'Day', as: 'day', shown: (v) => day(v, m.today).split(' ').slice(1).join(' ') },
            { key: 'amount', name: 'Amount', as: 'number', n: true, shown: (v) => $(Number(v)) },
          ]}
          rows={x.expenses.toSorted((a, b) => (a.date ?? '').localeCompare(b.date ?? '')).map((e) => ({ row: e.row, values: { title: e.what, category: e.category, paid_by: e.paidBy, date: e.date ?? '', amount: e.amount === null ? '' : String(e.amount) } }))}
          save={(row, field, v) => setExpense(x.expenses.find((e) => e.row === row.row)!, field, v)}
          remove={(row) => takeOut('travel', x.path, 'expenses', row)}
        />
      )}
    </Part>
  );
}
