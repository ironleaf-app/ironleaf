// What a trip costs against its budget, by kind, and what was spent on it line by line. And the same over every trip.

import { useState } from 'react';
import { EXPENSE_CATEGORIES } from '../../../../../../shared/personal-modules';
import { tripCosts } from '../../../../../../shared/pack-sums';
import { BOOKING_CATEGORY, type Expense, type Trip } from '../../../../../../shared/travel';
import { useApp } from '../../../../state/store';
import { Lines, Run } from '../../../kit/figures';
import { LIST_KEYS, Numbers } from '../../../kit/pack';
import { Btn, Keys, None, Part } from '../../../kit/parts';
import { Ledger } from '../ledger';
import { InPlace, money, shortDay, takeOut } from '../ph';
import { newExpense, openTrip, range, setExpense, type TravelView } from './trips';

export const costTone = (x: Pick<Trip, 'left' | 'budget'>) => (x.left !== null && x.left < 0 ? ('bad' as const) : x.budget ? ('ok' as const) : ('none' as const));

/** What was spent, each line changed where it stands. `whose`: the trip of each is said too. */
function SpentTable({ m, of, name, whose }: { m: TravelView; of: readonly Expense[]; name: string; whose?: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <Ledger
      name={name}
      first="What"
      of={of}
      id={(e) => `${e.trip}${e.row}`}
      title={(e) => <InPlace name="What" value={e.what} save={(v) => setExpense(e, 'title', v)} />}
      by={(e) => e.what}
      say={whose ? (e) => e.tripName : undefined}
      cap={30}
      short={!whose}
      foot={of.length > 1 && 'In all'}
      menu={(e) => [
        ...(whose ? [{ label: `Open ${e.tripName}`, icon: 'plane' as const, run: () => openTrip(e.trip) }, { separator: true as const }] : []),
        { label: 'Take it out', icon: 'close', disabled: !canEdit, run: () => takeOut('travel', e.trip, 'expenses', { row: e.row, title: e.what }) },
      ]}
      cols={[
        { name: 'Kind', from: 'm', w: 'minmax(100px, 1fr)', by: (e) => e.category, cell: (e) => <InPlace name="Kind" value={e.category} of={EXPENSE_CATEGORIES} save={(v) => setExpense(e, 'category', v)} /> },
        { name: 'Paid by', from: 'm', by: (e) => e.paidBy, cell: (e) => <InPlace name="Paid by" value={e.paidBy} save={(v) => setExpense(e, 'paid_by', v)} /> },
        { name: 'Day', from: 'm', w: 'minmax(92px, max-content)', by: (e) => e.date, cell: (e) => <InPlace name="Day" as="day" value={e.date ?? ''} shown={shortDay(e.date, m.today)} save={(v) => setExpense(e, 'date', v)} /> },
        { name: 'Amount', n: true, by: (e) => e.amount, sum: money(of.reduce((n, e) => n + (e.amount ?? 0), 0), m.currency), cell: (e) => <InPlace name="Amount" as="number" value={e.amount === null ? '' : String(e.amount)} shown={money(e.amount, m.currency)} save={(v) => setExpense(e, 'amount', v)} /> },
      ]}
    />
  );
}

/** One trip: how much of its budget is gone, and what on. A kind pressed shows only that below. */
export function Costs({ m, x }: { m: TravelView; x: Trip }) {
  const canEdit = useApp((s) => s.canEdit);
  const [kind, setKind] = useState('');
  const kinds = tripCosts([x]);
  const $ = (n: number) => money(n, m.currency);
  const spent = x.expenses.filter((e) => !kind || e.category === kind).toSorted((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));
  const booked = x.bookings.filter((b) => b.cost && kind && (BOOKING_CATEGORY[b.kind] ?? 'Other') === kind);
  return (
    <Part name="What it costs" acts={canEdit && <Btn kind="quiet" onClick={() => newExpense(x, m.today)}>Add what was spent</Btn>}>
      <div className="tr-cost">
        <p>
          <b>{$(x.forecast)}</b> {x.budget !== null ? `of ${$(x.budget)}` : 'so far'}
          {x.left !== null && x.forecast > 0 && <span className={x.left < 0 ? 'd-late' : undefined}>{x.left < 0 ? `${$(-x.left)} over` : `${$(x.left)} left`}</span>}
        </p>
        {!!x.budget && <Run part={Math.min(1, x.forecast / x.budget)} tone={costTone(x)} name={`${Math.round((x.forecast / x.budget) * 100)}% of the budget`} />}
      </div>
      {kinds.length > 1 && <Lines name="What it costs by kind" of={kinds.map((k) => ({ id: k.kind, name: k.kind, n: k.amount, say: $(k.amount) }))} value={kind || undefined} onPick={(k) => setKind(k === kind ? '' : k)} />}
      {booked.length > 0 && <p className="d-said ph-under">{booked.map((b) => `${b.what || b.kind}, ${$(b.cost!)}`).join('. ')}. {booked.length === 1 ? 'That is a booking' : 'Those are bookings'}, on its day.</p>}
      {spent.length > 0 && <div className="ph-under"><SpentTable m={m} name={`Spent on ${x.name}`} of={spent} /></div>}
      {!x.forecast && <p className="d-said ph-under">What you book and spend there counts against the budget.</p>}
    </Part>
  );
}

/** Every trip together: what it goes on, each trip ahead against its budget, and every line of it. */
export function AllCosts({ m, forecast }: { m: TravelView; forecast: boolean }) {
  const [which, setWhich] = useState('');
  const [kind, setKind] = useState('');
  const $ = (n: number) => money(n, m.currency);
  const year = m.today.slice(0, 4);
  const live = m.trips.filter((x) => x.phase !== 'Cancelled');
  const ahead = live.filter((x) => x.phase === 'Upcoming' || x.phase === 'Away' || x.phase === 'No dates yet');
  const shown = which === 'year' ? live.filter((x) => x.starts?.startsWith(year) && x.phase !== 'Upcoming') : which === 'ahead' ? ahead : which === 'over' ? live.filter((x) => (x.left ?? 0) < 0) : live;
  const kinds = tripCosts(shown);
  const spent = shown.flatMap((x) => x.expenses).filter((e) => !kind || e.category === kind).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
  const coming = ahead.reduce((n, x) => n + x.forecast, 0);
  const over = live.filter((x) => (x.left ?? 0) < 0).length;
  const dear = ahead.filter((x) => x.forecast > 0).sort((a, b) => (a.starts ?? '9').localeCompare(b.starts ?? '9'));
  if (!live.some((x) => x.forecast || x.budget)) return <None title="Nothing costed yet">Give a trip bookings or a budget, and what travel costs shows here.</None>;
  return (
    <>
      <div className="pk-top">
        <Numbers
          name="What travel costs"
          value={which || undefined}
          onChange={(id) => setWhich(id === which ? '' : id)}
          of={[
            m.thisYear > 0 && { id: 'year', n: $(m.thisYear), label: 'spent this year' },
            coming > 0 && { id: 'ahead', n: $(coming), label: 'for the trips ahead' },
            over > 0 && { id: 'over', n: over, label: over === 1 ? 'trip over its budget' : 'trips over their budget', tone: 'late' },
          ]}
        />
      </div>
      <div>
        <div className="d-spread ps-two">
          {kinds.length > 0 && (
            <Part name="What it goes on">
              <Lines name="What it goes on" of={kinds.map((k) => ({ id: k.kind, name: k.kind, n: k.amount, say: $(k.amount) }))} value={kind || undefined} onPick={(k) => setKind(k === kind ? '' : k)} />
            </Part>
          )}
          {forecast && dear.length > 0 && (
            <Part name="The trips ahead">
              <Lines
                name="What each trip ahead costs, its budget marked"
                marks="Budget"
                of={dear.map((x) => ({ id: x.path, name: x.name, n: x.forecast, mark: x.budget ?? undefined, tone: (x.left ?? 0) < 0 ? 'bad' : undefined, say: x.budget ? `${$(x.forecast)} of ${$(x.budget)}` : $(x.forecast), title: range(x, m.today) || 'No dates yet' }))}
                onPick={(path) => openTrip(path)}
              />
            </Part>
          )}
        </div>
        <Part name="Spent" count={spent.length || undefined}>
          {spent.length ? <SpentTable m={m} name="Spent on trips" of={spent} whose /> : <p className="d-said">Meals, taxis and tickets are added on each trip’s page.</p>}
        </Part>
        {spent.length > 0 && <Keys of={LIST_KEYS} />}
      </div>
    </>
  );
}
