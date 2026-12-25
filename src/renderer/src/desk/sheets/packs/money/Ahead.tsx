// The next 90 days, week by week: what goes out, what comes in, what is left, and whether a cost would fit.

import { useState } from 'react';
import { affordCheck, biggestOut, dueWords, forecastWeekRange } from '../../../../../../shared/finance';
import { weeksAhead } from '../../../../../../shared/pack-sums';
import type { FinanceView } from '../../../../../../shared/record-modules-api';
import { openModule } from '../../../../state/modules';
import { useApp } from '../../../../state/store';
import { financeOptions, openBill } from '../../../../views/modules/recordActions';
import { Lines, type Sum } from '../../../kit/figures';
import { LIST_KEYS, Numbers, type PackFrame, PackSheet } from '../../../kit/pack';
import { Btn, Field, None, Part } from '../../../kit/parts';
import { cash, day, dollars, Ledger } from '../pw/parts';
import { openWeekAhead } from './Month';
import { Weeks, WEEKS_ARE } from './Weeks';

export function Ahead({ frame, f, week }: { frame: PackFrame; f: FinanceView; week?: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const [cost, setCost] = useState('');
  const fc = f.forecast;
  const money = (n: number) => cash(n, f.currency);
  if (!fc.events.length && !fc.startingBalance)
    return <PackSheet {...frame} lede="What goes out, what comes in, and whether a cost would fit."><None title="Nothing to look ahead at yet.">Add your bills, and each week of the next 90 days is worked out here.</None></PackSheet>;
  const amount = Number(cost.replace(/[^0-9.]/g, '')) || 0;
  const fits = amount > 0 ? affordCheck(fc, amount) : null;
  const { kind } = weeksAhead(fc);
  const big = biggestOut(fc.events);
  const now = fc.weeks.find((w) => w.start === week);
  const by = new Map<string, { name: string; n: number; times: number }>();
  for (const e of fc.events) if (e.path && e.kind !== 'income') by.set(e.path, { name: e.name, n: (by.get(e.path)?.n ?? 0) + e.amount, times: (by.get(e.path)?.times ?? 0) + 1 });
  const most = [...by].sort(([, a], [, b]) => b.n - a.n).slice(0, 8);
  const sums: (Sum<'have' | 'out' | 'in' | 'low'> | false)[] = [
    fc.startingBalance !== null && { id: 'have', n: dollars(fc.startingBalance, f.currency), label: 'to spend now' },
    { id: 'out', n: dollars(fc.totalOut, f.currency), label: `goes out by ${day(fc.to, f.today).replace(/^\S+ /, '')}` },
    fc.totalIn > 0 && { id: 'in', n: dollars(fc.totalIn, f.currency), label: 'expected in' },
    fc.tightest?.balance != null && { id: 'low', n: dollars(fc.tightest.balance, f.currency), label: 'left in the tightest week', tone: fc.tightest.balance < 0 ? 'late' : undefined },
  ];
  const goes = { have: () => openModule('finance', 'accounts'), out: () => openModule('finance', 'bills'), in: () => financeOptions(f.currency, f.remindDays, f.income), low: () => openWeekAhead(week === fc.tightest!.start ? '' : fc.tightest!.start) };
  return (
    <PackSheet
      {...frame}
      keys={LIST_KEYS}
      lede={fc.tightest ? <>The tightest week is {forecastWeekRange(fc.tightest)}.{big && ` The biggest bill is ${big.name}, ${money(big.amount)} on ${day(big.date, f.today)}.`}</> : 'What goes out, what comes in, and whether a cost would fit.'}
      top={
        <>
          <Numbers name="The next 90 days in numbers" of={sums} value={now && now.start === fc.tightest?.start ? 'low' : undefined} onChange={(id) => goes[id]()} />
          <Part name={fits?.known && kind === 'left' ? `${WEEKS_ARE.left}, with ${money(amount)} taken out now` : WEEKS_ARE[kind]}>
            <Weeks f={f} cost={kind === 'left' ? amount : 0} value={now?.start ?? ''} onPick={(w) => openWeekAhead(w === week ? '' : w)} height={170} />
          </Part>
        </>
      }
    >
      <div className="d-spread pw-two" data-lead>
        {now ? (
          <Part name={forecastWeekRange(now)} acts={<Btn kind="quiet" onClick={() => openWeekAhead('')}>Every week</Btn>}>
            <Ledger
              name="In that week"
              first="What"
              of={fc.events.filter((e) => e.date >= now.start && e.date <= now.end)}
              id={(e) => `${e.path}${e.date}${e.name}`}
              title={(e) => e.name}
              open={(e) => (e.path ? openBill(e.path, e.name) : financeOptions(f.currency, f.remindDays, f.income))}
              near={(e) => e.path}
              cols={[
                { name: 'Day', by: (e) => e.date, cell: (e) => dueWords(e.date, f.today) },
                { name: 'In', n: true, cell: (e) => (e.kind === 'income' ? money(e.amount) : '') },
                { name: 'Out', n: true, cell: (e) => (e.kind === 'income' ? '' : money(e.amount)) },
              ]}
            />
            {now.balance !== null && <p className="d-said pw-after">{now.balance < 0 ? <span className="d-late">It ends {money(-now.balance)} short.</span> : `It ends with ${money(now.balance)}.`}</p>}
          </Part>
        ) : (
          <Part name="Week by week">
            <Ledger
              name="The next 90 days"
              first="Week"
              of={fc.weeks}
              id={(w) => w.start}
              title={(w) => forecastWeekRange(w)}
              by={(w) => w.start}
              say={(w) => fc.events.filter((e) => e.date >= w.start && e.date <= w.end).map((e) => e.name).join(', ')}
              open={(w) => openWeekAhead(w.start)}
              cols={[
                { name: 'Out', n: true, by: (w) => w.out, cell: (w) => (w.out ? money(w.out) : '') },
                ...(fc.totalIn ? [{ name: 'In', n: true, by: (w: (typeof fc.weeks)[number]) => w.in, cell: (w: (typeof fc.weeks)[number]) => (w.in ? money(w.in) : '') }] : []),
                ...(kind === 'left' ? [{ name: 'Left', n: true, by: (w: (typeof fc.weeks)[number]) => w.balance, cell: (w: (typeof fc.weeks)[number]) => <span className={w.balance! < 0 ? 'd-late' : undefined}>{money(w.balance!)}</span> }] : []),
              ]}
            />
          </Part>
        )}
        <div>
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
          {most.length > 1 && (
            <Part name="Where it goes">
              <Lines name="The next 90 days of bills, the most first" of={most.map(([path, x]) => ({ id: path, name: x.name, n: x.n, say: `${money(x.n)}${x.times > 1 ? `, ${x.times} times` : ''}` }))} onPick={(path) => openBill(path, '')} />
            </Part>
          )}
        </div>
      </div>
    </PackSheet>
  );
}
