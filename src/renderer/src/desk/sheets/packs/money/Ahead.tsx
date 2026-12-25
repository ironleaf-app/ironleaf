// The next 90 days, week by week: what goes out, what comes in, what is left, and whether a cost would fit.

import { useState } from 'react';
import { affordCheck, biggestOut, forecastWeekRange } from '../../../../../../shared/finance';
import type { FinanceView } from '../../../../../../shared/record-modules-api';
import { useApp } from '../../../../state/store';
import { financeOptions } from '../../../../views/modules/recordActions';
import { Field, None, Part } from '../../../kit/parts';
import { cash, day, Ledger } from '../pw/parts';

export function AheadSays({ f }: { f: FinanceView }) {
  const fc = f.forecast;
  const big = biggestOut(fc.events);
  const money = (n: number) => cash(n, f.currency);
  if (!fc.events.length) return <>What goes out, what comes in, and whether a cost would fit.</>;
  return (
    <>
      {money(fc.totalOut)} goes out by {day(fc.to, f.today)}{fc.totalIn ? `, and ${money(fc.totalIn)} is expected in` : ''}{fc.startingBalance !== null ? `, starting from ${money(fc.startingBalance)}` : ''}.
      {fc.tightest && ` The tightest week is ${forecastWeekRange(fc.tightest)}.`}
      {big && ` The biggest is ${big.name}, ${money(big.amount)} on ${day(big.date, f.today)}.`}
    </>
  );
}

export function Ahead({ f }: { f: FinanceView }) {
  const canEdit = useApp((s) => s.canEdit);
  const [cost, setCost] = useState('');
  const fc = f.forecast;
  const money = (n: number) => cash(n, f.currency);
  const amount = Number(cost.replace(/[^0-9.]/g, ''));
  const fits = amount > 0 ? affordCheck(fc, amount) : null;
  if (!fc.events.length && !fc.startingBalance) return <None title="Nothing to look ahead at yet.">Add your bills, and each week of the next 90 days is worked out here.</None>;
  const known = fc.weeks.some((w) => w.balance !== null);
  return (
    <div className="d-spread pw-two" data-lead>
      <Part name="Week by week">
        <Ledger
          name="The next 90 days"
          first="Week"
          of={fc.weeks}
          id={(w) => w.start}
          title={(w) => forecastWeekRange(w)}
          say={(w) => fc.events.filter((e) => e.date >= w.start && e.date <= w.end).map((e) => e.name).join(', ')}
          cols={[
            { name: 'Out', n: true, cell: (w) => (w.out ? money(w.out) : '') },
            ...(fc.totalIn ? [{ name: 'In', n: true, cell: (w: (typeof fc.weeks)[number]) => (w.in ? money(w.in) : '') }] : []),
            ...(known ? [{ name: 'Left', n: true, cell: (w: (typeof fc.weeks)[number]) => <span className={w.balance! < 0 ? 'd-late' : undefined}>{money(w.balance!)}</span> }] : []),
          ]}
        />
      </Part>
      <Part name="Can we afford it?">
        <Field name="What it costs"><input className="d-box pw-short" inputMode="decimal" placeholder="900" value={cost} onChange={(e) => setCost(e.target.value)} /></Field>
        {fits && (
          <p className="d-said pw-after" role="status">
            {!fits.known ? 'There is no pay or balance written to measure it against yet.' : fits.ok ? `Yes. That leaves ${money(fits.spare)} at the lowest point.` : <span className="d-late">Not yet. It would go {money(-fits.spare)} under at the lowest point.</span>}
            {fits.known && !fits.balanceKnown && ' That is on money in and out alone: no balance is written.'}
          </p>
        )}
        {!fc.totalIn && canEdit && <p className="d-said pw-after">{fc.startingBalance === null ? 'What comes in isn’t counted yet, nor what is in your accounts. ' : 'What comes in isn’t counted yet. '}<button type="button" className="d-link" onClick={() => financeOptions(f.currency, f.remindDays, f.income)}>Add your pay</button></p>}
      </Part>
    </div>
  );
}
