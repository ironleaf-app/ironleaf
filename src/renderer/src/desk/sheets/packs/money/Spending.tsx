// Where the money goes: month by month, a month by category against its budgets, and the payments; and one category.

import { useState } from 'react';
import { dueWords, spendCategoryKey, spendingOverUsual } from '../../../../../../shared/finance';
import { monthName, shortMonth } from '../../../../../../shared/pack-dates';
import { usualMonth } from '../../../../../../shared/pack-sums';
import type { FinanceView } from '../../../../../../shared/record-modules-api';
import type { IconName } from '../../../../components/Icon';
import * as A from '../../../../state/actions';
import { openModule } from '../../../../state/modules';
import { useApp } from '../../../../state/store';
import type { TabState } from '../../../../state/workspace';
import { addBudget, addPayment } from '../../../../views/modules/recordActions';
import { Bars, type Sum, Ways } from '../../../kit/figures';
import { Facts, FIND_KEYS, Numbers, type PackFrame, PackSheet } from '../../../kit/pack';
import { Btn, Find, None, Part, Pick } from '../../../kit/parts';
import { keep, kept } from '../../view/book';
import { cash, Change, dollars, Ledger, wrote } from '../pw/parts';
import { importBankCsv } from './BankImport';
import { MoneyRecords } from './Bills';
import { categories, openCategory, WhereItGoes } from './Month';

type Spend = FinanceView['spending'][number];

/** What went out each month, this one last. Pressed, a month is the one shown. */
export function Months({ f, of = f.months, name = 'Month by month', value, onPick, aim }: { f: FinanceView; of?: readonly { month: string; total: number }[]; name?: string; value?: string; onPick?(month: string): void; aim?: number }) {
  const [all, setAll] = useState(false);
  const months = all ? of : of.slice(-YEAR);
  if (!months.some((m) => m.total)) return null;
  return (
    <Part name={name} acts={!all && of.length > YEAR && <Btn kind="quiet" onClick={() => setAll(true)}>All {of.length} months</Btn>}>
      <Bars name={name} of={months.map((m) => ({ id: m.month, label: shortMonth(m.month), n: m.total, part: m.month === f.thisMonth }))} say={(n) => cash(n, f.currency)} short={(n) => dollars(n, f.currency)} value={value} onPick={onPick} aim={aim} aimName="Budget" />
    </Part>
  );
}
const YEAR = 12;

function SpendingSays({ f }: { f: FinanceView }) {
  const money = (n: number) => cash(n, f.currency);
  const over = f.budgets.filter((b) => (b.left ?? 0) < 0);
  const more = spendingOverUsual(f).slice(0, 2);
  if (!f.spending.length) return <>Each month’s payments, added up by category.</>;
  return (
    <>
      {over.map((b) => <span key={b.path} data-tone="late">{b.category} is over by {money(-b.left!)}. </span>)}
      {more.map((o) => `${o.category} is well above its usual ${money(o.usual)}. `)}
      {!over.length && !more.length && 'Nothing is over its budget or above its usual.'}
    </>
  );
}

export function Spending({ frame, f, receipts }: { frame: PackFrame; f: FinanceView; receipts: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const [month, setMonth] = useState(f.thisMonth);
  const [over, setOver] = useState(false);
  const [way, setWay] = useState<Way>(() => kept('nv-money-payments', 'list'));
  const [find, setFind] = useState('');
  const money = (n: number) => dollars(n, f.currency);
  const spent = f.months.find((m) => m.month === f.thisMonth)?.total ?? 0;
  const meant = f.budgets.reduce((s, b) => s + (b.monthly ?? 0), 0);
  const left = f.budgets.reduce((s, b) => s + (b.left ?? 0), 0);
  const overs = f.budgets.filter((b) => (b.left ?? 0) < 0).length;
  const usual = usualMonth(f.months, f.thisMonth);
  const sums: (Sum<'spent' | 'left' | 'over' | 'usual'> | false)[] = [
    { id: 'spent', n: money(spent), label: `spent in ${monthName(f.thisMonth)}` },
    meant > 0 && { id: 'left', n: money(left), label: 'left in your budgets', tone: left < 0 ? 'late' : undefined },
    overs > 0 && { id: 'over', n: overs, label: overs === 1 ? 'budget over' : 'budgets over', tone: 'late' },
    usual !== null && { id: 'usual', n: money(usual), label: 'in a usual month' },
  ];
  const words = find.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const payments = f.spending
    .filter((s) => (words.length ? words.every((w) => `${s.what} ${s.category} ${s.account} ${s.amount}`.toLowerCase().includes(w)) : s.date.startsWith(month)) && (!receipts || !!s.receipt))
    .sort((a, b) => b.date.localeCompare(a.date));
  const table = way === 'table';
  const list = f.spending.length > 0 && (
    <Part name={table || words.length ? 'Payments' : `Payments in ${monthName(month)}`} count={table ? undefined : payments.length || undefined} acts={<Ways of={WAYS} value={way} onChange={(w) => (setWay(w), keep('nv-money-payments', w))} />}>
      <div className="d-bar">
        {!table && <Find value={find} onChange={setFind} placeholder="Find any payment" />}
        <span className="d-gap" />
        <Pick name="Show" menu={() => [{ label: 'All of them', checked: !receipts, run: () => openModule('finance', 'spending') }, { label: 'The ones with a receipt', checked: receipts, run: () => openModule('finance', 'receipts') }]}>{receipts ? 'The ones with a receipt' : 'All of them'}</Pick>
      </div>
      {table ? <MoneyRecords key={String(receipts)} f={f} section={receipts ? 'receipts' : 'spending'} at={receipts ? 0 : 2} /> : payments.length ? <Payments f={f} of={payments} /> : <p className="d-said">{words.length ? 'No payment has those words.' : receipts ? `No payment in ${monthName(month)} has a receipt.` : `Nothing was paid in ${monthName(month)}.`}</p>}
    </Part>
  );
  return (
    <PackSheet
      {...frame}
      keys={list && !table ? FIND_KEYS : undefined}
      lede={<SpendingSays f={f} />}
      top={
        <>
          <Numbers name="Spending in numbers" of={sums} value={over ? 'over' : undefined} onChange={(id) => (setOver(id === 'over' && !over), setMonth(f.thisMonth))} />
          {f.months.length > 1 && <Months f={f} value={month} onPick={(m) => (setMonth(m), setOver(false))} />}
        </>
      }
    >
      <div className={list && !table ? 'd-spread pw-two' : undefined}>
        <WhereItGoes key={`${month}${over}`} f={f} month={month} over={over} />
        {list || (
          <Part name="Payments">
            <None title="No payments yet." act={<Btn disabled={!canEdit} onClick={() => void importBankCsv(f)}>Import your bank’s CSV</Btn>}>Each month’s payments come in from your bank’s file, sorted by category. You check them before anything is added.</None>
          </Part>
        )}
      </div>
    </PackSheet>
  );
}
type Way = 'list' | 'table';
const WAYS: { id: Way; label: string; icon: IconName }[] = [{ id: 'list', label: 'List', icon: 'list' }, { id: 'table', label: 'Table', icon: 'table' }];

/** A receipt is kept as a link to its file. */
const receiptOf = (s: Spend) => /\[\[([^|\]]+)/.exec(s.receipt)?.[1];

/** Payments, newest first, each changed where it stands. `plain`: they are all of one category. */
function Payments({ f, of, plain }: { f: FinanceView; of: Spend[]; plain?: boolean }) {
  const set = (s: Spend, field: string) => (v: string) => wrote(window.nv.recmod.setField('spend', s.path, field, v, s.row));
  const known = [...new Set([...f.budgets.map((b) => b.category), ...f.spending.map((s) => s.category)])].filter(Boolean).sort();
  return (
    <Ledger
      name={plain ? 'Payments of a category' : 'Payments'}
      first="What"
      of={of}
      id={(s) => s.id}
      title={(s) => s.what || 'Payment'}
      open={(s) => A.openPath(s.path, { where: 'current', line: s.line })}
      near={(s) => s.path}
      cap={30}
      menu={(s) => [
        { label: 'Open its month', icon: 'notes', run: () => A.openPath(s.path, { where: 'tab', line: s.line }) },
        ...(receiptOf(s) ? [{ label: 'Open its receipt', icon: 'files' as const, run: () => A.openPath(receiptOf(s)!, { where: 'tab' }) }] : []),
        ...(plain ? [] : [{ label: `All of ${s.category}`, icon: 'wallet' as const, disabled: !s.category, run: () => openCategory(s.category) }]),
      ]}
      cols={[
        { name: 'Day', w: 'minmax(84px, max-content)', by: (s) => s.date, cell: (s) => <Change name="Day" kind="date" value={s.date} shown={dueWords(s.date, f.today)} save={set(s, 'date')} /> },
        ...(plain ? [] : [{ name: 'Category', from: 'm' as const, by: (s: Spend) => s.category, cell: (s: Spend) => <Change name="Category" value={s.category} of={known} own save={set(s, 'category')} /> }]),
        { name: 'Paid from', from: 'm', under: 'from', by: (s) => s.account, cell: (s) => <Change name="Paid from" value={s.account} of={f.accounts.length ? f.accounts.map((a) => a.name) : undefined} own save={set(s, 'account')} /> },
        { name: 'Amount', n: true, by: (s) => s.amount, sum: cash(of.reduce((n, s) => n + s.amount, 0), f.currency), cell: (s) => <Change name="Amount" kind="number" value={String(s.amount)} shown={cash(s.amount, f.currency)} save={set(s, 'amount')} /> },
      ]}
      foot={of.length > 1 && 'In all'}
    />
  );
}

export function CategoryPage({ tab, name, f }: { tab: TabState; name: string; f: FinanceView }) {
  const canEdit = useApp((s) => s.canEdit);
  const [month, setMonth] = useState(f.thisMonth);
  const same = (n: string) => spendCategoryKey(n) === spendCategoryKey(name);
  const c = categories(f).find((x) => same(x.name)) ?? { name, spent: 0, budget: undefined };
  const money = (n: number | null) => cash(n, f.currency);
  const payments = f.spending.filter((s) => s.date.startsWith(month) && same(s.category)).sort((a, b) => b.date.localeCompare(a.date));
  const left = c.budget?.left ?? null;
  const months = f.months.map((m) => ({ month: m.month, total: Object.entries(m.byCategory).reduce((s, [n, x]) => s + (same(n) ? x : 0), 0) }));
  return (
    <PackSheet
      tab={tab}
      record={{ title: c.name, from: 'spending' }}
      lede={<>{c.spent ? `${money(c.spent)} spent in ${monthName(f.thisMonth)}.` : `Nothing spent on it in ${monthName(f.thisMonth)}.`}{left !== null && (left < 0 ? <span data-tone="late"> That is {money(-left)} over.</span> : ` ${money(left)} is left.`)}</>}
      acts={canEdit && <Btn kind="main" onClick={() => addPayment(f)}>Add a payment</Btn>}
      menu={() => (c.budget ? [] : [{ label: 'Set a budget', icon: 'target', disabled: !canEdit, run: () => addBudget(f) }])}
      top={months.filter((m) => m.total).length > 1 && <Months f={f} of={months.slice(months.findIndex((m) => m.total))} value={month} onPick={setMonth} aim={c.budget?.monthly ?? undefined} />}
    >
      <Facts of={[c.budget && ['Budget a month', <Change key="b" name="Budget" kind="number" value={c.budget.amount === null ? '' : String(c.budget.amount)} shown={money(c.budget.monthly)} save={(v) => wrote(window.nv.recmod.setField('budget', c.budget!.path, 'budget', v))} />]]} />
      {payments.length > 0 ? (
        <Part name={`Payments in ${monthName(month)}`} count={payments.length}>
          <Payments f={f} of={payments} plain />
        </Part>
      ) : month !== f.thisMonth && <p className="d-said">Nothing was spent on it in {monthName(month)}.</p>}
    </PackSheet>
  );
}
