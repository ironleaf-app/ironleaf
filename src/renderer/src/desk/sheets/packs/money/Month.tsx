// Money's first page: what is left each week, the bills due, and what this month has come to by category.

import { useState } from 'react';
import { forecastWeekRange, monthWords, spendCategoryKey, TRANSFERS_CATEGORY, type Bill, type Budget } from '../../../../../../shared/finance';
import { attentionOrder } from '../../../../../../shared/module-purpose';
import { daysAgo, monthName } from '../../../../../../shared/pack-dates';
import { againstLast, monthGone } from '../../../../../../shared/pack-sums';
import type { FinanceView } from '../../../../../../shared/record-modules-api';
import * as A from '../../../../state/actions';
import { openModule, usePartOn } from '../../../../state/modules';
import { showError, useApp } from '../../../../state/store';
import { addBudget } from '../../../../views/modules/recordActions';
import { Lines, Run, type Sum } from '../../../kit/figures';
import { LIST_KEYS, Numbers, type PackFrame, PackSheet } from '../../../kit/pack';
import { Btn, Part } from '../../../kit/parts';
import { briefly } from '../../../kit/words';
import { cap } from '../../today/Line';
import { many } from '../../today/say';
import { Tidy } from '../pw/Lists';
import { cash, Change, dollars, Ledger, wrote } from '../pw/parts';
import { allBills, BillTable, stopped } from './BillTable';
import { Weeks, WEEKS_ARE, weeksKind } from './Weeks';

export const openCategory = (name: string) => openModule('finance', `spending:${encodeURIComponent(name)}`);
export const openWeekAhead = (start: string) => openModule('finance', `lookahead:${start}`);

type Which = 'all' | 'late' | 'due' | 'over';
const lateOf = (f: FinanceView) => f.dueSoon.filter((b) => b.overdue);
const comingOf = (f: FinanceView) => f.dueSoon.filter((b) => !b.overdue);

function MonthSays({ f }: { f: FinanceView }) {
  const late = lateOf(f);
  const over = f.budgets.filter((b) => (b.left ?? 0) < 0);
  const oldest = Math.max(0, ...late.map((b) => -(b.days ?? 0)));
  const low = f.forecast.tightest;
  return (
    <>
      {late.length > 0 && <span data-tone="late">{late.length === 1 ? `${late[0].name} is ${oldest === 1 ? 'a day' : `${oldest} days`} late.` : `${cap(many(late.length))} bills are late, the oldest by ${oldest} days.`} </span>}
      {over.length === 1 ? `${over[0].category} is over its budget. ` : over.length > 1 ? `${cap(many(over.length))} budgets are over. ` : ''}
      {low ? `The tightest week ahead is ${forecastWeekRange(low)}.` : f.bills.length ? 'Nothing is late.' : 'Add your bills to see what is due, here and on Today.'}
    </>
  );
}

/** The numbers Money is about. The first few narrow this page; the others go to their own. */
function MonthSums({ f, which, onWhich }: { f: FinanceView; which: Which; onWhich(next: Which): void }) {
  const money = (n: number) => dollars(n, f.currency);
  const late = lateOf(f);
  const over = f.budgets.filter((b) => (b.left ?? 0) < 0).length;
  const spent = f.months.find((m) => m.month === f.thisMonth)?.total ?? 0;
  const low = f.forecast.tightest?.balance ?? null;
  const add = (of: Bill[]) => of.reduce((s, b) => s + (b.amount ?? 0), 0);
  type Id = Which | 'bills' | 'spending' | 'lookahead';
  const of: (Sum<Id> | false)[] = [
    late.length > 0 && { id: 'late', n: money(add(late)), label: late.length === 1 ? 'one bill late' : `${many(late.length)} bills late`, tone: 'late' },
    comingOf(f).length > 0 && { id: 'due', n: money(add(comingOf(f))), label: 'due in the next 14 days' },
    low !== null && { id: 'lookahead', n: money(low), label: 'left in the tightest week', tone: low < 0 ? 'late' : undefined },
    spent > 0 && { id: 'spending', n: money(spent), label: `spent in ${monthName(f.thisMonth)}` },
    over > 0 && { id: 'over', n: over, label: over === 1 ? 'budget over' : 'budgets over', tone: 'late' },
    f.committed > 0 && { id: 'bills', n: money(f.committed), label: 'of bills a month' },
  ];
  return <Numbers name="Money in numbers" of={of} value={which === 'all' ? undefined : which} onChange={(id) => (id === 'bills' || id === 'spending' || id === 'lookahead' ? openModule('finance', id) : onWhich(id === which ? 'all' : id))} />;
}

function WeeksPart({ f }: { f: FinanceView }) {
  if (!f.forecast.events.length) return null;
  return (
    <Part name={WEEKS_ARE[weeksKind(f)]} acts={<Btn kind="quiet" onClick={() => openModule('finance', 'lookahead')}>Week by week</Btn>}>
      <Weeks f={f} onPick={openWeekAhead} />
    </Part>
  );
}

export function Month({ frame, f }: { frame: PackFrame; f: FinanceView }) {
  const [which, setWhich] = useState<Which>('all');
  const bills = usePartOn('finance', 'bills');
  const spending = usePartOn('finance', 'spending');
  const due = attentionOrder(f.dueSoon.map((b) => ({ title: b.name, due: b.next, bill: b })), f.today).map((x) => x.bill);
  const undated = f.bills.filter((b) => !b.anchor && !b.paid && !stopped(b));
  const paid = f.bills.filter((b) => b.paid && b.paid >= daysAgo(f.today, 7) && !f.dueSoon.includes(b));
  const rows: Bill[] = which === 'late' ? due.filter((b) => b.overdue) : which === 'due' ? due.filter((b) => !b.overdue) : [...due, ...undated, ...paid];
  const showBills = bills && which !== 'over';
  const showSpending = spending && (which === 'all' || which === 'over');
  return (
    <PackSheet {...frame} keys={rows.length > 0 ? LIST_KEYS : undefined} lede={<MonthSays f={f} />} top={<><MonthSums f={f} which={which} onWhich={setWhich} />{bills && which === 'all' && <WeeksPart f={f} />}</>}>
      <div className={showBills && showSpending ? 'd-spread pw-two' : undefined}>
        {showBills && (
          <Part name={which === 'late' ? 'Late' : 'Due'} count={rows.length || undefined} acts={f.bills.length > rows.length && <Btn kind="quiet" onClick={allBills}>All {f.bills.length} bills</Btn>}>
            {rows.length ? <BillTable f={f} of={rows} brief /> : <p className="d-said">{f.bills.length ? 'Nothing is due in the next 14 days.' : 'Add your bills to see what is due, here and on Today.'}</p>}
          </Part>
        )}
        {showSpending && (which === 'over' ? <WhereItGoes f={f} over /> : <Against f={f} />)}
      </div>
      <Tidy move={f.billsMove} by="your assistant made" into="one Bills list you can read" job={(name) => window.nv.recmod[`billsMove${name}`]()} />
    </PackSheet>
  );
}

/** This month by category against the month before, the most first. */
function Against({ f }: { f: FinanceView }) {
  const canEdit = useApp((s) => s.canEdit);
  const all = againstLast(f.months, f.thisMonth, [TRANSFERS_CATEGORY]);
  const last = f.months.filter((m) => m.month < f.thisMonth).at(-1);
  const over = new Set(f.budgets.filter((b) => (b.left ?? 0) < 0).map((b) => spendCategoryKey(b.category)));
  const money = (n: number) => cash(n, f.currency);
  if (!all.length) return <WhereItGoes f={f} />;
  return (
    <Part name={`${monthName(f.thisMonth)} so far`} acts={<><Btn kind="quiet" onClick={() => openModule('finance', 'spending')}>By month</Btn>{canEdit && <Btn kind="quiet" onClick={() => addBudget(f)}>Set a budget</Btn>}</>}>
      <Lines
        name={`Spending in ${monthName(f.thisMonth)} by category`}
        of={all.slice(0, 9).map((c) => ({ id: c.name, name: c.name, n: c.n, mark: c.last || undefined, tone: over.has(spendCategoryKey(c.name)) ? 'bad' : undefined, say: over.has(spendCategoryKey(c.name)) ? `${money(c.n)}, over` : c.n ? money(c.n) : 'Nothing yet', title: c.last ? `${money(c.last)} in ${monthName(last!.month)}` : undefined }))}
        onPick={openCategory}
        marks={last && `What it came to in ${monthName(last.month)}`}
      />
    </Part>
  );
}

interface Category {
  name: string;
  spent: number;
  budget?: Budget;
}
/** A month's categories: each budget, and whatever else was spent on. */
export function categories(f: FinanceView, month = f.thisMonth): Category[] {
  const spentOn = f.months.find((m) => m.month === month)?.byCategory ?? {};
  const inMonth = (name: string) => Object.entries(spentOn).filter(([n]) => spendCategoryKey(n) === spendCategoryKey(name)).reduce((s, [, n]) => s + n, 0);
  const of = new Map<string, Category>(f.budgets.map((b) => [spendCategoryKey(b.category), { name: b.category, spent: month === f.thisMonth ? b.spent : inMonth(b.category), budget: b }]));
  for (const [name, spent] of Object.entries(spentOn)) if (name !== TRANSFERS_CATEGORY && !of.has(spendCategoryKey(name))) of.set(spendCategoryKey(name), { name, spent });
  return [...of.values()].sort((a, b) => b.spent - a.spent || (b.budget?.monthly ?? 0) - (a.budget?.monthly ?? 0));
}

/** A month by category: what went out, beside what was meant to. */
export function WhereItGoes({ f, month = f.thisMonth, over }: { f: FinanceView; month?: string; over?: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const [now] = useState(() => monthWords(month));
  const left = (c: Category) => (c.budget?.monthly == null ? null : c.budget.monthly - c.spent);
  const of = categories(f, month).filter((c) => !over || (left(c) ?? 0) < 0);
  const money = (n: number | null) => cash(n, f.currency);
  const gone = monthGone(month, f.today);
  const budgets = of.some((c) => c.budget?.monthly);
  const before = f.months.filter((m) => m.month < month).at(-1);
  const wasSpent = new Map(before && categories(f, before.month).map((c) => [spendCategoryKey(c.name), c.spent]));
  const was = (c: Category) => wasSpent.get(spendCategoryKey(c.name)) || null;
  return (
    <Part name={month === f.thisMonth ? `${monthName(month)} so far` : monthName(month)} acts={canEdit && <Btn kind="quiet" onClick={() => addBudget(f)}>Set a budget</Btn>}>
      {of.length ? (
        <Ledger
          name={`Spending in ${now}`}
          first="Category"
          of={of}
          id={(c) => c.name}
          title={(c) => (c.name.length > 40 ? <span title={c.name}>{briefly(c.name, 40)}</span> : c.name)}
          by={(c) => c.name}
          open={(c) => openCategory(c.name)}
          near={(c) => c.budget?.path}
          w="minmax(130px, 1fr)"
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
            ...(budgets ? [{ name: 'Against its budget', w: 'minmax(96px, 1.6fr)', cell: (c: Category) => c.budget?.monthly ? <Run part={Math.min(1, c.spent / c.budget.monthly)} due={gone < 1 ? gone : null} tone={left(c)! < 0 ? 'bad' : 'ok'} name={left(c)! < 0 ? `${money(-left(c)!)} over` : `${money(left(c))} left`} /> : null }] : []),
            { name: 'Spent', n: true, by: (c) => c.spent, sum: money(of.reduce((s, c) => s + c.spent, 0)), cell: (c) => money(c.spent) },
            ...(before ? [{ name: monthName(before.month), n: true, from: 'l' as const, under: false as const, by: was, sum: money(before.total), cell: (c: Category) => money(was(c)) }] : []),
            ...(budgets ? [
              { name: 'Left', n: true, from: 'm' as const, under: false as const, by: left, sum: '', cell: (c: Category) => { const n = left(c); return n === null ? '' : n < 0 ? <span className="d-late">{money(-n)} over</span> : money(n); } },
              { name: 'Budget', n: true, by: (c: Category) => c.budget?.monthly, sum: money(of.reduce((s, c) => s + (c.budget?.monthly ?? 0), 0)), cell: (c: Category) => c.budget && <Change name={`Budget for ${c.name}`} kind="number" value={c.budget.amount === null ? '' : String(c.budget.amount)} shown={money(c.budget.monthly)} save={(v) => wrote(window.nv.recmod.setField('budget', c.budget!.path, 'budget', v))} /> },
            ] : []),
          ]}
          foot={of.length > 1 && 'In all'}
        />
      ) : (
        <p className="d-said">Nothing is recorded for {monthName(month)} yet. Import your bank’s CSV, or add what you spend, and it is added up here by category.</p>
      )}
      {budgets && gone > 0 && gone < 1 && <p className="g-means"><i aria-hidden="true" />Where the month is up to</p>}
    </Part>
  );
}
