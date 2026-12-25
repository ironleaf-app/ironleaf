// The accounts bills come out of, and what was in each when last written.

import { useState } from 'react';
import { ACCOUNT_KINDS } from '../../../../../../shared/module-records';
import { dueWords, type Account, type Bill } from '../../../../../../shared/finance';
import type { FinanceView } from '../../../../../../shared/record-modules-api';
import * as A from '../../../../state/actions';
import { openModule, usePartOn } from '../../../../state/modules';
import { showError, useApp } from '../../../../state/store';
import { justPaid } from '../../../../views/modules/billRow';
import { openBill } from '../../../../views/modules/recordActions';
import { Lines, type Sum } from '../../../kit/figures';
import { LIST_KEYS, Numbers, type PackFrame, PackSheet } from '../../../kit/pack';
import { None, Part } from '../../../kit/parts';
import { cash, Change, day, dollars, Ledger, wrote } from '../pw/parts';
import { BillTable, stopped } from './BillTable';

const save = (a: Account, field: string) => (v: string) => wrote(window.nv.recmod.setField('account', a.path, field, v));

function AccountsSay({ f }: { f: FinanceView }) {
  const last = f.accounts.map((a) => a.asOf ?? '').toSorted().at(-1);
  return <>{last ? `As they stood on ${day(last, f.today)}.` : 'Where your bills are paid from.'}</>;
}
type Which = 'all' | 'have' | 'owe';
/** Owed on it, not held in it (shared/finance.ts counts them the same way). */
const owed = (a: Account) => /credit|card|loan|mortgage|debt/i.test(a.type);

function AccountsSums({ f, which, onWhich }: { f: FinanceView; which: Which; onWhich(next: Which): void }) {
  const { startingBalance: have, debtTotal: owe, tightest } = f.forecast;
  const sums: (Sum<'have' | 'owe' | 'low'> | false)[] = [
    have !== null && { id: 'have', n: dollars(have, f.currency), label: 'to spend' },
    !!owe && { id: 'owe', n: dollars(owe, f.currency), label: 'owed on cards and loans', tone: 'soon' },
    tightest?.balance != null && { id: 'low', n: dollars(tightest.balance, f.currency), label: 'left in the tightest week ahead', tone: tightest.balance < 0 ? 'late' : undefined },
  ];
  return <Numbers name="Accounts in numbers" of={sums} value={which === 'all' ? undefined : which} onChange={(id) => (id === 'low' ? openModule('finance', 'lookahead') : onWhich(id === which ? 'all' : id))} />;
}

/** What goes out of each account every month, the most first, and the bills next to go. */
function GoesOut({ f, of }: { f: FinanceView; of: Account[] }) {
  const all = of.length === f.accounts.length;
  const named = (b: Bill, from: Account[]) => from.some((a) => a.name === b.account);
  const live = f.bills.filter((b) => !stopped(b));
  const next = live.filter((b) => b.next && !justPaid(b, f.today) && (all || named(b, of))).toSorted((a, b) => a.next!.localeCompare(b.next!)).slice(0, 6);
  const each = [
    ...of.map((a) => ({ name: `Out of ${a.name} each month`, bills: live.filter((b) => b.account === a.name) })),
    { name: 'Out of no account yet, each month', bills: all ? live.filter((b) => !named(b, f.accounts)) : [] },
  ].map((x) => ({ ...x, bills: x.bills.filter((b) => b.monthly).toSorted((a, b) => b.monthly! - a.monthly!) })).filter((x) => x.bills.length);
  if (!each.length) return null;
  return (
    <div className="d-spread pw-two pw-below">
      {each.map(({ name, bills }) => (
        <Part key={name} name={name} acts={<span className="d-count">{cash(bills.reduce((s, b) => s + b.monthly!, 0), f.currency)}</span>}>
          <Lines name={name} of={bills.map((b) => ({ id: b.path, name: b.name, n: b.monthly!, say: cash(b.monthly, f.currency) }))} onPick={(path) => openBill(path, bills.find((b) => b.path === path)!.name)} />
        </Part>
      ))}
      {next.length > 0 && <Part name="Next to go out" count={next.length}><BillTable f={f} of={next} brief /></Part>}
    </div>
  );
}

export function Accounts({ frame, f }: { frame: PackFrame; f: FinanceView }) {
  const canEdit = useApp((s) => s.canEdit);
  const billsOn = usePartOn('finance', 'bills');
  const [which, setWhich] = useState<Which>('all');
  const of = f.accounts.filter((a) => which === 'all' || owed(a) === (which === 'owe'));
  const bills = (a: Account) => f.bills.filter((b) => b.account === a.name).reduce((s, b) => s + (b.monthly ?? 0), 0) || null;
  return (
    <PackSheet {...frame} keys={of.length ? LIST_KEYS : undefined} lede={<AccountsSay f={f} />} top={<AccountsSums f={f} which={which} onWhich={setWhich} />}>
      {!f.accounts.length ? <None title="No accounts yet.">With a balance written, the next 90 days can say what is left each week. Account numbers go in Locked, never in the note.</None> : (
        <div>
          <Ledger
            name="Accounts"
            first="Account"
            of={of}
            id={(a) => a.path}
            title={(a) => a.name}
            say={(a) => (a.number ? (/secret:/.test(a.number) ? 'Number kept in Locked' : <span className="d-late">Its number is written in the note</span>) : undefined)}
            open={(a, e) => A.openPath(a.path, { where: A.whereOf(e) })}
            near={(a) => a.path}
            menu={(a) => [
              { label: 'Open its note', icon: 'notes', run: () => A.openPath(a.path, { where: 'tab' }) },
              { separator: true },
              { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(a.path).catch(showError) },
            ]}
            cols={[
              { name: 'Bank', from: 'm', by: (a) => a.institution, cell: (a) => <Change name="Bank" value={a.institution} save={save(a, 'institution')} /> },
              { name: 'Kind', by: (a) => a.type, cell: (a) => <Change name="Kind" value={a.type} of={ACCOUNT_KINDS} save={save(a, 'account_type')} /> },
              { name: 'Whose', from: 'l', by: (a) => a.holder, cell: (a) => <Change name="Whose" value={a.holder} save={save(a, 'holder')} /> },
              { name: 'As at', from: 'm', under: 'as at', by: (a) => a.asOf, cell: (a) => <Change name="As at" kind="date" value={a.asOf ?? ''} shown={a.asOf && dueWords(a.asOf, f.today)} save={save(a, 'as_of')} /> },
              ...(f.accounts.some(bills) ? [{ name: 'Bills a month', n: true, from: 'm' as const, under: (a: Account) => `${cash(bills(a), f.currency)} of bills a month`, by: bills, cell: (a: Account) => cash(bills(a), f.currency) }] : []),
              { name: 'Balance', n: true, by: (a) => a.balance, cell: (a) => <Change name="Balance" kind="number" value={a.balance === null ? '' : String(a.balance)} shown={cash(a.balance, f.currency)} save={save(a, 'balance')} /> },
            ]}
          />
          {billsOn && <GoesOut f={f} of={of} />}
        </div>
      )}
    </PackSheet>
  );
}
