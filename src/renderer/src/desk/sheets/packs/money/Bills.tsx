// Every bill and subscription: as a list, as a calendar, or as a table with its own filters and columns.

import { useMemo, useState } from 'react';
import type { Bill } from '../../../../../../shared/finance';
import { addDays } from '../../../../../../shared/hub';
import { attentionOrder } from '../../../../../../shared/module-purpose';
import { billDays, EDITABLE, financeRecords, sectionViews } from '../../../../../../shared/record-modules';
import type { FinanceView } from '../../../../../../shared/record-modules-api';
import { fieldsOf, type FieldInfo } from '../../../../../../shared/record-views';
import type { WsRecord } from '../../../../../../shared/workspace-records';
import type { IconName } from '../../../../components/Icon';
import * as A from '../../../../state/actions';
import { openModule } from '../../../../state/modules';
import { openBill } from '../../../../views/modules/recordActions';
import { type Sum, Ways } from '../../../kit/figures';
import { FIND_KEYS, LIST_KEYS, Numbers, type PackFrame, PackSheet } from '../../../kit/pack';
import { Find, None } from '../../../kit/parts';
import { DayLine } from '../dayline';
import { day, dollars } from '../pw/parts';
import { Records } from '../pw/Records';
import { BillTable, stopped } from './BillTable';

export type Way = 'bills' | 'calendar' | 'bills-table';
const WAYS: { id: Way; label: string; icon: IconName }[] = [{ id: 'bills', label: 'List', icon: 'list' }, { id: 'calendar', label: 'Calendar', icon: 'calendar' }, { id: 'bills-table', label: 'Table', icon: 'table' }];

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

function BillsSay({ f }: { f: FinanceView }) {
  const next = f.bills.filter((b) => b.next && !b.overdue).sort((a, b) => a.next!.localeCompare(b.next!))[0];
  return <>{!f.bills.length ? 'What you pay, how often, and the next day each is due.' : next ? `Next is ${next.name}, on ${day(next.next!, f.today)}.` : 'No bills are coming up.'}</>;
}

type Which = 'all' | 'late' | 'due' | 'hand' | 'changed' | 'stopped';
const FITS: Record<Which, (b: Bill, f: FinanceView) => boolean> = {
  all: () => true,
  late: (b) => b.overdue,
  due: (b, f) => f.dueSoon.includes(b) && !b.overdue,
  hand: (b) => !b.autopay && !stopped(b),
  changed: (b, f) => f.priceChanges.includes(b),
  stopped,
};

const SIX_WEEKS = 42;
/** The bills in numbers, and the days they fall on over the next six weeks. */
function BillsTop({ f, which, onWhich }: { f: FinanceView; which: Which; onWhich(next: Which): void }) {
  const n = (w: Which) => f.bills.filter((b) => FITS[w](b, f)).length;
  const money = (x: number) => dollars(x, f.currency);
  const sums: (Sum<Which> | false)[] = [
    { id: 'all', n: money(f.committed * 12), label: 'a year in all' },
    n('late') > 0 && { id: 'late', n: n('late'), label: 'late', tone: 'late' },
    n('due') > 0 && { id: 'due', n: n('due'), label: 'due in the next 14 days' },
    n('hand') > 0 && n('hand') < f.bills.length && { id: 'hand', n: n('hand'), label: 'you pay by hand' },
    n('changed') > 0 && { id: 'changed', n: n('changed'), label: n('changed') === 1 ? 'changed its price' : 'changed their price', tone: 'soon' },
    n('stopped') > 0 && { id: 'stopped', n: n('stopped'), label: 'stopped or paused' },
  ];
  const last = addDays(f.today, SIX_WEEKS);
  const late = f.bills.filter((b) => b.overdue && b.next).map((b) => ({ id: b.path, iso: b.next!, name: b.name, is: 'late' as const }));
  const coming = f.forecast.events.filter((e) => e.kind !== 'income' && e.date <= last && e.date >= f.today && !(late.some((l) => l.id === e.path && l.iso === e.date))).map((e) => ({ id: `${e.path}#${e.date}`, iso: e.date, name: e.name, is: 'next' as const }));
  const days = [...late, ...coming];
  const pathOf = (id: string) => f.bills.find((b) => id === b.path || id.startsWith(`${b.path}#`));
  return (
    <>
      <Numbers name="Bills in numbers" of={sums} value={which === 'all' ? undefined : which} onChange={(id) => onWhich(id === which ? 'all' : id)} />
      {days.length > 1 && <DayLine name="The next six weeks of bills" of={days} today={f.today} onOpen={(id) => { const b = pathOf(id); if (b) openBill(b.path, b.name); }} />}
    </>
  );
}
export function Bills({ frame, f, way }: { frame: PackFrame; f: FinanceView; way: Way }) {
  const [which, setWhich] = useState<Which>('all');
  const [find, setFind] = useState('');
  const words = find.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const of = attentionOrder(f.bills.map((b) => ({ title: b.name, due: b.next, bill: b })), f.today)
    .map((x) => x.bill)
    .filter((b) => FITS[which](b, f) && words.every((w) => [b.name, b.category, b.supplier, b.account, b.cycle, b.kind].join(' ').toLowerCase().includes(w)));
  return (
    <PackSheet {...frame} keys={way === 'bills' && of.length > 0 ? (f.bills.length > 5 ? FIND_KEYS : LIST_KEYS) : undefined} lede={<BillsSay f={f} />} top={<BillsTop f={f} which={which} onWhich={setWhich} />}>
      <div className="d-bar">
        {way === 'bills' && f.bills.length > 5 && <Find value={find} onChange={setFind} placeholder="Find a bill" />}
        <span className="d-gap" />
        <Ways of={WAYS} value={way} onChange={(w) => openModule('finance', w)} />
      </div>
      {way !== 'bills' ? <MoneyRecords f={f} section={way === 'calendar' ? 'calendar' : 'bills'} /> : of.length ? <BillTable f={f} of={of} /> : <None title={words.length ? 'No bill has those words.' : 'No bills yet.'}>{words.length ? null : 'Add one, and it comes to Today when it is due.'}</None>}
    </PackSheet>
  );
}
