// Every bill and subscription: as a list, as a calendar, or as a table with its own filters and columns.

import { useMemo } from 'react';
import { dueWords, type Bill } from '../../../../../../shared/finance';
import { attentionOrder } from '../../../../../../shared/module-purpose';
import { billDays, EDITABLE, financeRecords, sectionViews } from '../../../../../../shared/record-modules';
import type { FinanceView } from '../../../../../../shared/record-modules-api';
import { fieldsOf, type FieldInfo } from '../../../../../../shared/record-views';
import type { WsRecord } from '../../../../../../shared/workspace-records';
import * as A from '../../../../state/actions';
import { openModule } from '../../../../state/modules';
import { openBill } from '../../../../views/modules/recordActions';
import { Part, Pick } from '../../../kit/parts';
import { cap } from '../../today/Line';
import { many } from '../../today/say';
import { cash } from '../pw/parts';
import { Records } from '../pw/Records';
import { BillTable } from './BillTable';

const WAYS = { bills: 'As a list', calendar: 'As a calendar', 'bills-table': 'As a table' } as const;
export type Way = keyof typeof WAYS;

/** Money's records in a view of their own. A bill counts once, on however many days it falls. */
export function MoneyRecords({ f, section, at = 0 }: { f: FinanceView; section: 'bills' | 'calendar' | 'spending' | 'receipts'; at?: number }) {
  const records = useMemo(() => (section === 'calendar' ? billDays(f) : financeRecords(f)), [f, section]);
  const fields = useMemo((): FieldInfo[] => {
    const all = fieldsOf(records);
    return f.accounts.length ? [...all.filter((x) => x.key !== 'account'), { key: 'account', label: 'Account', type: 'status', values: f.accounts.map((a) => a.name) }] : all;
  }, [records, f.accounts]);
  return (
    <Records
      pack="finance"
      views={[{ key: `${section === 'bills' ? 'bills-table' : section}:${at}`, first: sectionViews('finance', section, f.today)[at] }]}
      records={records}
      fields={fields}
      editable={(r) => EDITABLE[r.kind] ?? []}
      set={(r, field, value) => window.nv.recmod.setField(r.kind, r.path!, field, value, r.ref?.at === 'table' ? r.ref.row : undefined)}
      open={(r) => (r.kind === 'bill' ? openBill(r.path!, r.title) : A.openPath(r.path!, { where: 'current', line: r.line }))}
      counted={(rows: WsRecord[]) => new Set(rows.map((r) => (r.kind === 'bill' ? r.path : r.id))).size}
    />
  );
}

export function BillsSay({ f }: { f: FinanceView }) {
  const n = f.bills.filter((b) => b.monthly !== null).length;
  const up = f.priceChanges.filter((b) => b.change);
  const money = (x: number) => cash(x, f.currency);
  return (
    <>
      {n ? `${cap(many(n))} ${n === 1 ? 'bill comes' : 'bills and subscriptions come'} to ${money(f.committed)} a month, ${money(f.committed * 12)} a year.` : 'No bills yet.'}
      {up.map((b) => ` ${b.name} went ${b.change!.to > b.change!.from ? 'up' : 'down'} from ${money(b.change!.from)} to ${money(b.change!.to)}${b.change!.date ? ` on ${dueWords(b.change!.date, f.today)}` : ''}.`)}
    </>
  );
}

export function Bills({ f, way }: { f: FinanceView; way: Way }) {
  const inOrder = (kind: Bill['kind']) => attentionOrder(f.bills.filter((b) => b.kind === kind).map((b) => ({ title: b.name, due: b.next, bill: b })), f.today).map((x) => x.bill);
  const pick = <Pick name="Show them" menu={() => (Object.keys(WAYS) as Way[]).map((w) => ({ label: WAYS[w], checked: w === way, run: () => openModule('finance', w) }))}>{WAYS[way]}</Pick>;
  return <Part name="Bills and subscriptions" count={f.bills.length} acts={pick}>{way === 'bills' ? <BillTable f={f} of={[...inOrder('Bill'), ...inOrder('Subscription')].sort((a, b) => (a.next ?? '9999').localeCompare(b.next ?? '9999'))} /> : <MoneyRecords f={f} section={way === 'calendar' ? 'calendar' : 'bills'} />}</Part>;
}
