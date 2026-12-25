// A trip as a page: what is on each day, what is left to do before it, packing, and what it costs against its budget.

import { useState } from 'react';
import { clockWords } from '../../../../../../shared/clock';
import { BOOKING_KINDS, TRIP_PURPOSES, TRIP_STATUSES } from '../../../../../../shared/personal-modules';
import { addToDay } from '../../../../../../shared/personal-records';
import { addLink, linkFor } from '../../../../../../shared/relation-links';
import { albumsOfTrip } from '../../../../../../shared/room-links';
import { untilWords, type Booking, type Trip } from '../../../../../../shared/travel';
import { plural } from '../../../../../../shared/words';
import { openPeopleFrom, openProjectNamed } from '../../../../components/LinkParts';
import { openMenu, type MenuItem } from '../../../../components/Menu';
import { fileUrl } from '../../../../lib/resolve';
import * as A from '../../../../state/actions';
import { setProp } from '../../../../state/savedViews';
import { useApp } from '../../../../state/store';
import { workCall } from '../../../../state/workModules';
import type { SheetProps } from '../../../sheet';
import { Bricks, walk } from '../../../kit/figures';
import { PackSheet } from '../../../kit/pack';
import { Btn, Part, Row, Rows } from '../../../kit/parts';
import { useNarrow } from '../narrow';
import { fileName } from '../files';
import { Belongs, day, FactList, Kept, keepFiles, money, openRecord, plain, takeOut, useTyped, withUndo } from '../ph';
import { Before, TO_DO, toDoFor, usePacking } from './Before';
import { Costs } from './Costs';
import { changeBooking, newBooking, newExpense, range, setBooking, setTrip, toBook, when, type TravelView } from './trips';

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
      lede={<>{range(x, m.today)}{x.starts && '. '}{when(x, m.today)}{note && ` ${note}`}</>}
      acts={canEdit && <Btn kind="main" aria-haspopup="menu" onClick={add(x)}>Add a booking</Btn>}
      menu={menu}
    >
      <TripBody m={m} x={x} />
      <div className="tr-rest">
        <Part name="The trip">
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
        </Part>
        <div>
      <Kept module="travel" rel={x.path} of={x.name} files={[...x.files, ...x.photos.filter((p) => !x.files.includes(p))]} kind="documents" name="Papers" say="Tickets, confirmations and copies of passports, kept with the trip." />
      <Belongs name="Albums" of={mine} others={albums.filter((a) => !mine.includes(a))} say="Photos from it, once there are some." open={(a, e) => openRecord('family', 'album', a.path, A.whereOf(e))} add={(a) => void setProp(x.path, 'albums', addLink(me?.props.albums ?? null, linkFor(a, [...albums, ...trips]), [...albums, ...trips]))} />
        </div>
      </div>
    </PackSheet>
  );
}

/** A trip drawn whole: its pictures, what it still needs, its days in a row (one pressed shows only that day), then day by
 *  day, what is left to do and what it costs. */
export function TripBody({ m, x }: { m: TravelView; x: Trip }) {
  const canEdit = useApp((s) => s.canEdit);
  const pack = usePacking(x.path);
  const todo = useNarrow(TO_DO, over(x) ? [] : toDoFor(x, pack), `What ${x.name} needs`);
  const [on, setOn] = useState('');
  const costs = <Costs m={m} x={x} />;
  return (
    <>
      <div className="pk-top">
        {x.photos.length > 0 && <div className="tr-cover">{x.photos.slice(0, 3).map((p) => <button key={p} type="button" title={fileName(p)} onClick={(e) => A.openPath(p, { where: A.whereOf(e) })}><img src={fileUrl(p)} alt={fileName(p)} /></button>)}</div>}
        {todo.numbers}
        <DayStrip x={x} today={m.today} value={on} onPick={(d) => setOn(d === on ? '' : d)} />
      </div>
      <div>
        <div className="d-spread ps-two" data-lead>
          <Part name="Day by day" acts={canEdit && <Btn kind="quiet" aria-haspopup="menu" onClick={add(x, on || undefined)}>Add</Btn>}><Days m={m} x={x} on={on} /></Part>
          {over(x) ? costs : <Before m={m} x={x} pack={pack} of={todo.of} narrowed={!!todo.on} />}
        </div>
        {!over(x) && costs}
      </div>
    </>
  );
}

const tripDays = (x: Trip): string[] => {
  const n = x.starts && x.ends ? Math.min(60, x.nights ?? 0) : -1;
  return Array.from({ length: n + 1 }, (_, i) => addToDay(x.starts!, { days: i }));
};
const nameDay = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
let held: Booking | null = null;
const moveTo = (b: Booking, iso: string) => void withUndo(b.trip, () => workCall<string>('travel', 'set-field', { kind: 'booking', path: b.trip, field: 'date', value: iso, ref: { row: b.row }, title: b.what || b.kind }), `Moved to ${nameDay(iso)}.`);

/** The trip's days in a row, a brick for each thing on them: solid once it is booked or needs no booking. A booking is
 *  dragged onto another day, or moved there from its menu. */
function DayStrip({ x, today, value, onPick }: { x: Trip; today: string; value: string; onPick(iso: string): void }) {
  const [to, setTo] = useState('');
  const days = tripDays(x);
  if (days.length < 2) return null;
  return (
    <div className="ph-strip" role="group" aria-label={`The days of ${x.name}`} onKeyDown={(e) => walk(e)}>
      {days.map((d, i) => {
        const on = x.bookings.filter((b) => b.date === d);
        const book = on.filter(toBook).length;
        return (
          <button
            key={d}
            type="button"
            aria-pressed={value === d}
            data-now={d === today || undefined}
            data-over={to === d || undefined}
            tabIndex={value ? (value === d ? 0 : -1) : i ? -1 : 0}
            title={on.map((b) => b.what || b.kind).join('\n') || undefined}
            onClick={() => onPick(d)}
            onDragOver={(e) => held && held.trip === x.path && held.date !== d && (e.preventDefault(), setTo(d))}
            onDragLeave={() => setTo('')}
            onDrop={(e) => held && (e.preventDefault(), setTo(''), moveTo(held, d))}
          >
            <b>{nameDay(d)}</b>
            <span>{on.length > 0 && <Bricks open={book} done={on.length - book} />}</span>
            <small>{book ? `${book} to book` : on.length ? plural(on.length, 'thing') : over(x) ? 'Nothing' : 'Nothing yet'}</small>
          </button>
        );
      })}
    </div>
  );
}

/** Every day of the trip in order. Days in a row with nothing on them share a line. */
function Days({ m, x, on: only }: { m: TravelView; x: Trip; on: string }) {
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
  const loose = only ? [] : (on.get(null) ?? []);
  const all = tripDays(x);
  const nth = (d: string) => Math.round((Date.parse(d) - Date.parse(x.starts!)) / 86_400_000) + 1;
  const when = (from: string, to: string) => (from === m.today ? 'today' : !x.starts || from < x.starts ? 'before you go' : from === to ? `day ${nth(from)}` : `days ${nth(from)} to ${nth(to)}`);
  const rows = (items: Booking[], name: string) => <Rows name={name}>{items.map((b) => <BookingRow key={b.row} m={m} b={b} days={all} />)}</Rows>;
  if (!days.length && !loose.length) return <p className="d-said ph-under">{x.starts ? 'Nothing is planned yet.' : 'Say when you leave and each day shows here.'} {canEdit && <button type="button" className="d-link" onClick={add(x)}>Add the first booking</button>}</p>;
  const shown = days.filter((d) => (only ? d.from <= only && only <= d.to : d.items.length > 0 || !over(x)));
  return (
    <div className="ph-days">
      {shown.map((d) => (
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

function BookingRow({ m, b, days }: { m: TravelView; b: Booking; days: string[] }) {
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
          {b.kind !== 'Other' && !what.toLowerCase().startsWith(b.kind.toLowerCase()) && <span>{b.kind}</span>}
          {b.until && <span>Until {/^\d\d?:\d\d$/.test(b.until) ? clockWords(b.until) : untilWords(b.until, m.today)}</span>}
          {b.where && <span>{b.where}</span>}
          {b.booking && <span>{b.booking}</span>}
        </>
      }
      aside={owed ? `${money(b.cost, m.currency)} to pay` : (b.days ?? 0) >= 0 && toBook(b) ? 'To book' : b.cost ? money(b.cost, m.currency) : undefined}
      onOpen={canEdit ? () => changeBooking(b) : undefined}
      drag={canEdit && days.length > 1 ? (e) => {
        held = b;
        e.dataTransfer.setData('text/plain', what);
        e.dataTransfer.effectAllowed = 'move';
        addEventListener('dragend', () => (held = null), { once: true, capture: true });
      } : undefined}
      menu={() => [
        { label: b.paid ? 'It isn’t paid yet' : 'Mark as paid', icon: 'check', disabled: !canEdit, run: () => void setBooking(b, 'is_paid', b.paid ? 'No' : 'Yes') },
        { label: 'Change it', icon: 'pencil', disabled: !canEdit, run: () => changeBooking(b) },
        ...(days.length > 1 ? [{ label: 'Move it to', icon: 'calendar' as const, disabled: !canEdit, submenu: days.map((d) => ({ label: nameDay(d), checked: d === b.date, run: () => d !== b.date && moveTo(b, d) })) }] : []),
        { separator: true },
        { label: 'Take it out', icon: 'close', disabled: !canEdit, run: () => takeOut('travel', b.trip, 'itinerary', { row: b.row, title: what }) },
      ]}
    />
  );
}
