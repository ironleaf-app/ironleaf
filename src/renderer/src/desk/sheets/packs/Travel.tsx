// Trips: the next one as a day-by-day page, then what else is coming and where you have been; every booking and what
// travel costs across them.

import { useMemo, useState } from 'react';
import { monthWords } from '../../../../../shared/personal-records';
import { travelRecords, travelSectionViews, TRAVEL_EDITABLE, type Trip } from '../../../../../shared/travel';
import type { MenuItem } from '../../../components/Menu';
import { fileUrl } from '../../../lib/resolve';
import * as A from '../../../state/actions';
import { openModule, usePartOn } from '../../../state/modules';
import { useApp } from '../../../state/store';
import { useWork } from '../../../state/workModules';
import { Facts, PackSheet, PackStart } from '../../kit/pack';
import { Btn, None, Part, Row, Rows } from '../../kit/parts';
import type { SheetProps } from '../../sheet';
import { day, money, placeIn, Reading, RecordTables, shortDay, useAsTable } from './ph';
import { BookingRow, TripBody, TripPage } from './travel/Trip';
import { newBooking, newExpense, newTrip, openTrip, owing, range, setTrip, travelOptions, when, type TravelView } from './travel/trips';

const PARTS = [{ id: 'overview', label: 'Next trip' }, { id: 'trips', label: 'All trips' }, { id: 'itinerary', label: 'Itinerary' }, { id: 'expenses', label: 'Expenses' }];
/** Parts that share a page now. */
const AT: Record<string, string> = { trips: 'trips', timeline: 'trips', itinerary: 'itinerary', expenses: 'expenses', forecast: 'expenses' };

export function TravelPack({ tab }: SheetProps) {
  const canEdit = useApp((s) => s.canEdit);
  const forecastOn = usePartOn('travel', 'forecast');
  const { data: m, error, reload } = useWork<TravelView>('travel');
  const place = placeIn(tab);
  const part = AT[place.part] ?? 'overview';
  const [asTable, tableTool] = useAsTable(`travel-${part}`);
  const records = useMemo(() => (m && asTable ? travelRecords(m) : []), [m, asTable]);
  if (!m) return <PackSheet tab={tab} parts={PARTS} here={part}><Reading error={error} again={reload} /></PackSheet>;
  if (place.part === 'trip') {
    const x = m.trips.find((t) => t.path === place.key);
    return x ? <TripPage key={x.path} tab={tab} m={m} x={x} /> : (
      <PackSheet tab={tab} record={{ title: 'Not here any more', from: 'trips' }}>
        <None title="That trip isn’t here any more" act={<Btn onClick={() => openModule('travel', 'trips')}>Every trip</Btn>}>It may have been renamed, moved or deleted.</None>
      </PackSheet>
    );
  }
  const next = m.away[0] ?? m.upcoming.find((x) => x.starts) ?? m.upcoming[0];
  const ahead = m.months.reduce((n, x) => n + x.forecast, 0);
  const menu = (): MenuItem[] => [
    { label: 'Reminders and currency', icon: 'settings', disabled: !canEdit, run: () => travelOptions(m) },
    { label: 'Show the folder', icon: 'folder', run: () => A.revealInExplorer(m.folder) },
  ];
  const tables = (section: string) => <RecordTables module="travel" part={section} made={travelSectionViews(section)} records={records} editable={TRAVEL_EDITABLE} people={m.people} open={(r) => r.path && openTrip(r.path)} />;
  const lists = asTable && part !== 'overview';
  return (
    <PackSheet
      tab={tab}
      parts={m.trips.length ? PARTS : []}
      here={part}
      menu={menu}
      tools={part !== 'overview' && m.trips.length > 0 && tableTool}
      acts={canEdit && m.trips.length > 0 && <Btn kind="main" onClick={() => newTrip(m)}>Plan a trip</Btn>}
      lede={!m.trips.length ? undefined : part === 'overview' ? next ? <>{next.name}{next.starts && `, ${range(next, m.today)}`}. {when(next, m.today)} {owing(next)}</> : 'Nothing is planned.' : part === 'expenses' ? `${m.thisYear ? `${money(m.thisYear, m.currency)} spent` : 'Nothing spent'} on travel this year.${ahead ? ` The trips ahead come to ${money(ahead, m.currency)}.` : ''}` : undefined}
    >
      {!m.trips.length ? (
        <PackStart
          id="travel"
          title="Every trip, day by day"
          line="Flights, stays and plans on their days, the papers that go with them, and what it costs against a budget."
          starters={[
            { title: 'Plan a holiday', line: 'Where, when and the budget. The days fill as you book.', run: () => newTrip(m) },
            { title: 'Plan a work trip', line: 'Tied to its project, with its costs kept apart.', run: () => newTrip(m, { purpose: 'Work' }) },
            { title: 'Plan a family trip', line: 'Everyone’s papers and bookings together.', run: () => newTrip(m, { purpose: 'Family' }) },
            { title: 'Keep a trip you have had', line: 'Where you went and what it cost.', run: () => newTrip(m, { status: 'Done' }) },
          ]}
        />
      ) : lists ? (
        part === 'trips' ? <>{tables('trips')}{tables('timeline')}</> : part === 'expenses' ? <>{tables('expenses')}{forecastOn && tables('forecast')}</> : tables(part)
      ) : part === 'trips' ? <Trips m={m} /> : part === 'itinerary' ? <Bookings m={m} /> : part === 'expenses' ? <Costs m={m} forecast={forecastOn} /> : (
        <>
          {next && (
            <Part name={next.name} acts={<Btn kind="quiet" onClick={(e) => openTrip(next.path, A.whereOf(e))}>Open it</Btn>}>
              <TripBody m={m} x={next} />
            </Part>
          )}
          {next || m.upcoming.length > 1 ? <List m={m} name="Also coming up" of={[...m.away, ...m.upcoming].filter((x) => x !== next)} /> : <None title="No trips coming up" act={canEdit && <Btn onClick={() => newTrip(m)}>Plan the next one</Btn>} />}
          <List m={m} name="Past trips" of={m.past} first={6} more={() => openModule('travel', 'trips')} />
        </>
      )}
    </PackSheet>
  );
}

function List({ m, name, of, first = of.length, more }: { m: TravelView; name: string; of: Trip[]; first?: number; more?(): void }) {
  const canEdit = useApp((s) => s.canEdit);
  if (!of.length) return null;
  return (
    <Part name={name} count={of.length}>
      <Rows name={name}>
        {of.slice(0, first).map((x) => (
          <Row
            key={x.path}
            lead={x.photos[0] && <img className="ph-thumb" src={fileUrl(x.photos[0])} alt="" loading="lazy" />}
            name={x.name}
            facts={<>{x.destination !== x.name && <span>{x.destination}</span>}{(x.forecast > 0 || x.budget !== null) && <span>{money(x.forecast, m.currency)}{x.budget !== null && ` of ${money(x.budget, m.currency)}`}</span>}{x.left !== null && x.left < 0 && <span className="d-late">Over its budget</span>}{x.phase === 'Upcoming' && x.daysTo !== null && <span>{when(x, m.today).replace(/\.$/, '')}</span>}</>}
            aside={range(x, m.today) || 'No dates yet'}
            onOpen={(e) => openTrip(x.path, A.whereOf(e))}
            menu={() => [
              { label: 'Add a booking', icon: 'plus', disabled: !canEdit, run: () => newBooking(x) },
              { label: 'Add what was spent', icon: 'receipt', disabled: !canEdit, run: () => newExpense(x, m.today) },
              { separator: true },
              { label: x.status === 'Cancelled' ? 'It is on again' : 'Cancel the trip', icon: 'close', disabled: !canEdit, run: () => void setTrip(x, 'status', x.status === 'Cancelled' ? 'Planning' : 'Cancelled') },
              { label: 'Open its note', icon: 'notes', run: () => A.openPath(x.path, { where: 'tab' }) },
              { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(x.path) },
            ]}
          />
        ))}
      </Rows>
      {of.length > first && <Btn kind="quiet" className="d-rows-more" onClick={more}>All {of.length}</Btn>}
    </Part>
  );
}

const Trips = ({ m }: { m: TravelView }) => (
  <>
    <List m={m} name="Coming up" of={[...m.away, ...m.upcoming]} />
    <List m={m} name="Past trips" of={m.past} />
    <List m={m} name="Cancelled" of={m.trips.filter((x) => x.phase === 'Cancelled')} />
  </>
);

function Bookings({ m }: { m: TravelView }) {
  const [all, setAll] = useState(false);
  const ahead = m.bookings.filter((b) => !b.date || b.date >= m.today);
  const before = m.bookings.filter((b) => b.date && b.date < m.today).reverse();
  if (!m.bookings.length) return <None title="No bookings yet">Flights, stays and plans show here by day, across every trip.</None>;
  const days = [...new Set(ahead.map((b) => b.date))];
  return (
    <>
      <div className="ph-days">
        {days.map((d) => (
          <section key={d ?? ''}>
            <h3>{d ? day(d, m.today) : 'No day yet'}</h3>
            <Rows name={d ? day(d, m.today) : 'No day yet'}>{ahead.filter((b) => b.date === d).map((b) => <BookingRow key={`${b.trip}${b.row}`} m={m} b={b} whose />)}</Rows>
          </section>
        ))}
      </div>
      {!ahead.length && <p className="d-said">Nothing is booked ahead.</p>}
      {before.length > 0 && (
        <Part name="Before today" count={before.length}>
          <Rows name="Before today">{(all ? before : before.slice(0, 12)).map((b) => <Row key={`${b.trip}${b.row}`} name={b.what || b.kind} facts={<><span>{b.tripName}</span>{b.booking && <span>{b.booking}</span>}</>} aside={shortDay(b.date, m.today)} onOpen={(e) => openTrip(b.trip, A.whereOf(e))} />)}</Rows>
          {!all && before.length > 12 && <Btn kind="quiet" className="d-rows-more" onClick={() => setAll(true)}>Show all {before.length}</Btn>}
        </Part>
      )}
    </>
  );
}

function Costs({ m, forecast }: { m: TravelView; forecast: boolean }) {
  const [all, setAll] = useState(false);
  const spent = m.trips.flatMap((x) => x.expenses).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
  const ahead = m.months.filter((x) => x.forecast || x.budget);
  return (
    <>
      <div className="d-spread ph-beside">
        {m.categories.length > 0 && (
          <Part name="Every trip by kind"><Facts of={m.categories.map((c) => [c.category, money(c.amount, m.currency)] as const)} /></Part>
        )}
        {forecast && (
          <Part name="Coming up">
            {!ahead.length && <p className="d-said">Give a trip bookings or a budget and what is coming shows by month.</p>}
            <Rows name="Coming up by month">{ahead.map((x) => <Row key={x.month} name={monthWords(x.month)} facts={<span>{x.trips.join(', ')}</span>} aside={`${money(x.forecast, m.currency)}${x.budget ? ` of ${money(x.budget, m.currency)}` : ''}`} late={!!x.budget && x.forecast > x.budget} />)}</Rows>
          </Part>
        )}
      </div>
      <Part name="Spent" count={spent.length || undefined}>
        {!spent.length && <p className="d-said">Meals, taxis and tickets are added on each trip’s page.</p>}
        <Rows name="Spent">
          {(all ? spent : spent.slice(0, 20)).map((e) => <Row key={`${e.trip}${e.row}`} name={e.what} facts={<><span>{e.tripName}</span><span>{e.category}</span>{e.paidBy && <span>{e.paidBy}</span>}{e.date && <span>{shortDay(e.date, m.today)}</span>}</>} aside={money(e.amount, m.currency)} onOpen={(ev) => openTrip(e.trip, A.whereOf(ev))} />)}
        </Rows>
        {!all && spent.length > 20 && <Btn kind="quiet" className="d-rows-more" onClick={() => setAll(true)}>Show all {spent.length}</Btn>}
      </Part>
    </>
  );
}
