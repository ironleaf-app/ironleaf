// Money's first page: the bills due, what this month has come to by category, and the 90 days ahead in a sentence.

import { useState } from 'react';
import { forecastWeekRange, monthWords, spendCategoryKey, TRANSFERS_CATEGORY, type Bill, type Budget } from '../../../../../../shared/finance';
import { attentionOrder } from '../../../../../../shared/module-purpose';
import { daysAgo } from '../../../../../../shared/pack-dates';
import type { FinanceView } from '../../../../../../shared/record-modules-api';
import * as A from '../../../../state/actions';
import { openModule, usePartOn } from '../../../../state/modules';
import { showError, useApp } from '../../../../state/store';
import { addBudget } from '../../../../views/modules/recordActions';
import { Btn, Meter, Part } from '../../../kit/parts';
import { cap } from '../../today/Line';
import { many } from '../../today/say';
import { Tidy } from '../pw/Lists';
import { cash, Change, day, Ledger, wrote } from '../pw/parts';
import { allBills, BillTable, stopped } from './BillTable';

export const monthName = (ym: string) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleDateString('en-AU', { month: 'long' });
export const openCategory = (name: string) => openModule('finance', `spending:${encodeURIComponent(name)}`);

export function MonthSays({ f }: { f: FinanceView }) {
  const late = f.dueSoon.filter((b) => b.overdue);
  const coming = f.dueSoon.filter((b) => !b.overdue).reduce((s, b) => s + (b.amount ?? 0), 0);
  const oldest = Math.max(0, ...late.map((b) => -(b.days ?? 0)));
  const next = f.bills.filter((b) => b.next && !b.overdue).sort((a, b) => a.next!.localeCompare(b.next!))[0];
  return (
    <>
      {late.length > 0 && <span data-tone="late">{late.length === 1 ? `${late[0].name} is ${oldest === 1 ? 'a day' : `${oldest} days`} late.` : `${cap(many(late.length))} bills are late, the oldest by ${oldest} days.`} </span>}
      {coming ? `${cash(coming, f.currency)} is due in the next 14 days.` : next ? `Next is ${next.name}, on ${day(next.next!, f.today)}.` : 'No bills are coming up.'}
      {f.committed > 0 && ` Bills come to ${cash(f.committed, f.currency)} a month.`}
    </>
  );
}

export function Month({ f }: { f: FinanceView }) {
  const bills = usePartOn('finance', 'bills');
  const spending = usePartOn('finance', 'spending');
  const due = attentionOrder(f.dueSoon.map((b) => ({ title: b.name, due: b.next, bill: b })), f.today).map((x) => x.bill);
  const undated = f.bills.filter((b) => !b.anchor && !b.paid && !stopped(b));
  const paid = f.bills.filter((b) => b.paid && b.paid >= daysAgo(f.today, 7) && !f.dueSoon.includes(b));
  const rows: Bill[] = [...due, ...undated, ...paid];
  const fc = f.forecast;
  return (
    <>
      <div className="d-spread pw-two" data-lead={(bills && spending) || undefined}>
        {bills && (
          <div>
            <Part name="Due" acts={f.bills.length > rows.length && <Btn kind="quiet" onClick={allBills}>All {f.bills.length} bills</Btn>}>
              {rows.length ? <BillTable f={f} of={rows} brief /> : <p className="d-said">{f.bills.length ? 'Nothing is due in the next 14 days.' : 'Add your bills to see what is due, here and on Today.'}</p>}
            </Part>
            {fc.events.length > 0 && (
              <Part name="The next 90 days" acts={<Btn kind="quiet" onClick={() => openModule('finance', 'lookahead')}>Week by week</Btn>}>
                <p className="d-said">
                  {cash(fc.totalOut, f.currency)} goes out{fc.totalIn ? ` and ${cash(fc.totalIn, f.currency)} is expected in` : ''}.
                  {fc.tightest && ` The tightest week is ${forecastWeekRange(fc.tightest)}${fc.tightest.balance !== null ? `, which ends with ${cash(fc.tightest.balance, f.currency)}` : ''}.`}
                </p>
              </Part>
            )}
          </div>
        )}
        {spending && <WhereItGoes f={f} />}
      </div>
      <Tidy move={f.billsMove} by="your assistant made" into="one Bills list you can read" job={(name) => window.nv.recmod[`billsMove${name}`]()} />
    </>
  );
}

interface Category {
  name: string;
  spent: number;
  budget?: Budget;
}
export function categories(f: FinanceView): Category[] {
  const of = new Map<string, Category>(f.budgets.map((b) => [spendCategoryKey(b.category), { name: b.category, spent: b.spent, budget: b }]));
  for (const [name, spent] of Object.entries(f.months.find((m) => m.month === f.thisMonth)?.byCategory ?? {})) if (name !== TRANSFERS_CATEGORY && !of.has(spendCategoryKey(name))) of.set(spendCategoryKey(name), { name, spent });
  return [...of.values()].sort((a, b) => b.spent - a.spent || (b.budget?.monthly ?? 0) - (a.budget?.monthly ?? 0));
}

/** This month by category: what went out, beside what was meant to. */
export function WhereItGoes({ f }: { f: FinanceView }) {
  const canEdit = useApp((s) => s.canEdit);
  const [now] = useState(() => monthWords(f.thisMonth));
  const of = categories(f);
  const money = (n: number | null) => cash(n, f.currency);
  return (
    <Part name={`${monthName(f.thisMonth)} so far`} acts={canEdit && <Btn kind="quiet" onClick={() => addBudget(f)}>Set a budget</Btn>}>
      {of.length ? (
        <Ledger
          name={`Spending in ${now}`}
          first="Category"
          of={of}
          id={(c) => c.name}
          title={(c) => c.name}
          say={(c) => c.budget?.monthly && <Meter done={c.spent} of={c.budget.monthly} say={c.budget.left! < 0 ? <span className="d-late">{money(-c.budget.left!)} over</span> : `${money(c.budget.left)} left`} />}
          open={(c) => openCategory(c.name)}
          menu={(c) => [
            { label: 'Its payments', icon: 'wallet', run: () => openCategory(c.name) },
            ...(c.budget
              ? [
                  { label: 'Open the budget’s note', icon: 'notes' as const, run: () => A.openPath(c.budget!.path, { where: 'tab' }) },
                  { separator: true as const },
                  { label: 'Delete the budget', icon: 'trash' as const, danger: true, disabled: !canEdit, run: () => void A.trashPath(c.budget!.path).catch(showError) },
                ]
              : []),
          ]}
          cols={[
            { name: 'Spent', n: true, sum: money(of.reduce((s, c) => s + c.spent, 0)), cell: (c) => money(c.spent) },
            { name: 'Budget', n: true, sum: money(of.reduce((s, c) => s + (c.budget?.monthly ?? 0), 0)), cell: (c) => c.budget && <Change name={`Budget for ${c.name}`} kind="number" value={c.budget.amount === null ? '' : String(c.budget.amount)} shown={money(c.budget.monthly)} save={(v) => wrote(window.nv.recmod.setField('budget', c.budget!.path, 'budget', v))} /> },
          ]}
          foot={of.length > 1 && 'In all'}
        />
      ) : (
        <p className="d-said">Nothing is recorded for {monthName(f.thisMonth)} yet. Import your bank’s CSV, or add what you spend, and it is added up here by category.</p>
      )}
    </Part>
  );
}
