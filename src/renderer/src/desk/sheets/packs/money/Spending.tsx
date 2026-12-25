// Where the money goes: this month by category, month by month, and the payments; and one category's payments.

import { spendCategoryKey, spendingOverUsual, dueWords } from '../../../../../../shared/finance';
import type { FinanceView } from '../../../../../../shared/record-modules-api';
import * as A from '../../../../state/actions';
import { openModule } from '../../../../state/modules';
import { useApp } from '../../../../state/store';
import type { TabState } from '../../../../state/workspace';
import { addBudget, addPayment } from '../../../../views/modules/recordActions';
import { Facts, PackSheet } from '../../../kit/pack';
import { Btn, Meter, None, Part, Pick } from '../../../kit/parts';
import { cash, Change, Ledger, wrote } from '../pw/parts';
import { importBankCsv } from './BankImport';
import { MoneyRecords } from './Bills';
import { categories, monthName, WhereItGoes } from './Month';

export function SpendingSays({ f }: { f: FinanceView }) {
  const money = (n: number) => cash(n, f.currency);
  const spent = f.months.find((m) => m.month === f.thisMonth)?.total ?? 0;
  const meant = f.budgets.reduce((s, b) => s + (b.monthly ?? 0), 0);
  const over = f.budgets.filter((b) => (b.left ?? 0) < 0);
  return (
    <>
      {spent ? `${money(spent)} spent so far in ${monthName(f.thisMonth)}` : `Nothing is recorded for ${monthName(f.thisMonth)} yet`}
      {meant ? `, with ${money(meant)} set aside.` : '.'}
      {over.map((b) => <span key={b.path} data-tone="late"> {b.category} is over by {money(-b.left!)}.</span>)}
      {spendingOverUsual(f).slice(0, 2).map((o) => ` ${o.category} is well above its usual ${money(o.usual)}.`)}
    </>
  );
}

/** What went out each month, the latest first. */
export function Months({ f }: { f: FinanceView }) {
  const months = f.months.toReversed();
  const most = Math.max(...months.map((m) => m.total));
  return months.length > 0 && (
    <Part name="Month by month">
      <div className="pw-months">
        {months.map((m) => <div key={m.month}><span>{monthName(m.month)}{m.month.slice(0, 4) !== f.today.slice(0, 4) && ` ${m.month.slice(0, 4)}`}</span><Meter done={m.total} of={most} say={cash(m.total, f.currency)} /></div>)}
      </div>
    </Part>
  );
}

export function Spending({ f, receipts }: { f: FinanceView; receipts: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const pick = <Pick name="Show" menu={() => [{ label: 'All of them', checked: !receipts, run: () => openModule('finance', 'spending') }, { label: 'The ones with a receipt', checked: receipts, run: () => openModule('finance', 'receipts') }]}>{receipts ? 'The ones with a receipt' : 'All of them'}</Pick>;
  return (
    <>
      <div className="d-spread pw-two" data-lead={f.months.length > 0 || undefined}>
        <WhereItGoes f={f} />
        <Months f={f} />
      </div>
      <Part name="Payments" count={f.spending.length || undefined} acts={f.spending.length > 0 && pick}>
        {f.spending.length ? (
          <MoneyRecords key={String(receipts)} f={f} section={receipts ? 'receipts' : 'spending'} at={receipts ? 0 : 2} />
        ) : (
          <None title="No payments yet." act={<Btn disabled={!canEdit} onClick={() => void importBankCsv(f)}>Import your bank’s CSV</Btn>}>Each month’s payments come in from your bank’s file, sorted by category. You check them before anything is added.</None>
        )}
      </Part>
    </>
  );
}

export function CategoryPage({ tab, name, f }: { tab: TabState; name: string; f: FinanceView }) {
  const canEdit = useApp((s) => s.canEdit);
  const c = categories(f).find((x) => spendCategoryKey(x.name) === spendCategoryKey(name)) ?? { name, spent: 0, budget: undefined };
  const money = (n: number | null) => cash(n, f.currency);
  const payments = f.spending.filter((s) => s.date.startsWith(f.thisMonth) && spendCategoryKey(s.category) === spendCategoryKey(name)).sort((a, b) => b.date.localeCompare(a.date));
  const left = c.budget?.left ?? null;
  return (
    <PackSheet
      tab={tab}
      record={{ title: c.name, from: 'spending' }}
      lede={<>{payments.length ? `${money(c.spent)} spent in ${monthName(f.thisMonth)}, in ${payments.length === 1 ? 'one payment' : `${payments.length} payments`}.` : `Nothing spent on it in ${monthName(f.thisMonth)}.`}{left !== null && (left < 0 ? <span data-tone="late"> That is {money(-left)} over.</span> : ` ${money(left)} is left.`)}</>}
      acts={canEdit && <Btn kind="main" onClick={() => addPayment(f)}>Add a payment</Btn>}
      menu={() => (c.budget ? [] : [{ label: 'Set a budget', icon: 'target', disabled: !canEdit, run: () => addBudget(f) }])}
    >
      <Facts of={[c.budget && ['Budget a month', <Change key="b" name="Budget" kind="number" value={c.budget.amount === null ? '' : String(c.budget.amount)} shown={money(c.budget.monthly)} save={(v) => wrote(window.nv.recmod.setField('budget', c.budget!.path, 'budget', v))} />]]} />
      {payments.length > 0 && (
        <Part name="Payments" count={payments.length}>
          <Ledger
            name="Payments"
            first="What"
            of={payments}
            id={(s) => s.id}
            title={(s) => s.what || 'Payment'}
            open={(s) => A.openPath(s.path, { where: 'current', line: s.line })}
            cols={[
              { name: 'Day', cell: (s) => dueWords(s.date, f.today) },
              { name: 'Paid from', wide: true, cell: (s) => s.account },
              { name: 'Amount', n: true, cell: (s) => <Change name="Amount" kind="number" value={String(s.amount)} shown={money(s.amount)} save={(v) => wrote(window.nv.recmod.setField('spend', s.path, 'amount', v, s.row))} /> },
            ]}
          />
        </Part>
      )}
    </PackSheet>
  );
}
