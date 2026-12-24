// Suppliers: who you buy from, what for, what each costs and what is next with them. Their quotes side by side, the
// orders and the contracts are parts of their own; the pages of each are in suppliers/.

import { useMemo } from 'react';
import { billsForSupplier, dueWords, supplierSpend } from '../../../../../shared/finance';
import { vendorRecords, vendorSectionViews, VENDOR_EDITABLE, type Attention, type Vendor } from '../../../../../shared/work-vendors';
import { VENDOR_CATEGORIES } from '../../../../../shared/work-modules';
import { plural } from '../../../../../shared/words';
import type { MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { usePartOn } from '../../../state/modules';
import { useFinance } from '../../../state/recordModules';
import { useApp } from '../../../state/store';
import { useWork, useWorkOptions } from '../../../state/workModules';
import { setRecordCurrency } from '../../../views/workspace/recordParts';
import { PackSheet, PackStart } from '../../kit/pack';
import { Btn, None, Part, Row, Rows, Wait } from '../../kit/parts';
import type { SheetProps } from '../../sheet';
import { cap } from '../today/Line';
import { many } from '../today/say';
import { cash, Change, Gone, Ledger, place } from './pw/parts';
import { Records, Ways } from './pw/Records';
import { addContract, addOrder, addQuote, addVendor, extendQuote, openOne, setField, vendorOptions, type View } from './suppliers/act';
import { Compare } from './suppliers/Compare';
import { ContractPage, OrderPage, QuotePage, SupplierPage, theirs } from './suppliers/pages';
import { ContractTable, each, orderName, OrderTable, QuoteTable } from './suppliers/tables';

export function VendorsPack({ tab }: SheetProps) {
  const { data: m, error, refreshing } = useWork<View>('vendors');
  const { save } = useWorkOptions('vendors');
  const canEdit = useApp((s) => s.canEdit);
  const orders = usePartOn('vendors', 'orders');
  const contracts = usePartOn('vendors', 'contracts');
  const records = useMemo(() => (m ? vendorRecords(m).filter((r) => (r.kind !== 'order' || orders) && (r.kind !== 'contract' || contracts)) : []), [m, orders, contracts]);
  const at = place(tab);
  const parts = [{ id: 'overview', label: 'Suppliers', count: m?.vendors.length || undefined }, { id: 'quotes', label: 'Quotes', count: m?.quotes.length || undefined }, orders && { id: 'orders', label: 'Purchase orders', count: m?.orders.length || undefined }, contracts && { id: 'contracts', label: 'Contracts', count: m?.contracts.length || undefined }].filter((x) => !!x);
  const under = { vendors: 'overview', compare: 'quotes' }[at.part] ?? at.part;
  const here = parts.some((p) => p.id === under) ? under : 'overview';
  if (!m) return <PackSheet tab={tab} parts={at.kind ? [] : parts} here={here}>{error ? <None title="Your suppliers couldn’t be read.">{error}</None> : <Wait />}</PackSheet>;
  setRecordCurrency(m.currency);

  if (at.kind) {
    const same = (x: { path: string; name: string }) => x.path === at.key || x.name === at.key;
    const found = { vendor: [SupplierPage, m.vendors.find(same)], quote: [QuotePage, m.quotes.find(same)], order: [OrderPage, m.orders.find(same)], contract: [ContractPage, m.contracts.find(same)] }[at.kind] as [typeof SupplierPage, Vendor | undefined] | undefined;
    const [Page, x] = found ?? [null, undefined];
    if (Page && x) return <Page key={at.key} tab={tab} m={m} x={x} />;
    return <Gone tab={tab} opening={refreshing} all="All suppliers" />;
  }

  const menu = (): MenuItem[] => [
    { label: 'Add a supplier', icon: 'briefcase', disabled: !canEdit, run: () => addVendor() },
    { label: 'New quote', icon: 'tag', disabled: !canEdit, run: () => addQuote(m) },
    ...(orders ? [{ label: 'New order', icon: 'receipt' as const, disabled: !canEdit, run: () => addOrder(m) }] : []),
    ...(contracts ? [{ label: 'New contract', icon: 'doc' as const, disabled: !canEdit, run: () => addContract(m) }] : []),
    { separator: true },
    { label: 'Reminders and currency', icon: 'settings', disabled: !canEdit, run: () => vendorOptions(m.remindDays, m.currency, save) },
    { label: 'Show the folder', icon: 'folder', run: () => A.revealInExplorer(m.folder) },
  ];
  if (here === 'overview' && !m.vendors.length && !m.quotes.length && !m.orders.length && !m.contracts.length)
    return (
      <PackSheet tab={tab} parts={parts} menu={menu}>
        <PackStart
          id="vendors"
          title="The people you buy from, and what you owe them."
          line="Quotes set side by side and brought up before they lapse, orders followed from raised to paid, and contracts before their notice day."
          starters={[
            { title: 'Add a supplier', line: 'Who they are and what they supply.', run: () => addVendor() },
            { title: 'Add a quote', line: 'Its amount, and the day it lapses.', run: () => addQuote(m) },
            ...(orders ? [{ title: 'Raise an order', line: 'Followed from raised to paid.', run: () => addOrder(m) }] : []),
            ...(contracts ? [{ title: 'Add a contract', line: 'Its notice day and its end.', run: () => addContract(m) }] : []),
          ]}
        />
      </PackSheet>
    );
  const main = { quotes: ['New quote', () => addQuote(m)], orders: ['New order', () => addOrder(m)], contracts: ['New contract', () => addContract(m)] }[here] ?? ['Add a supplier', () => addVendor()];
  const made = vendorSectionViews(here === 'overview' ? 'vendors' : here);
  const full = (i: number) => <Records key={i} pack="vendors" views={[{ key: `${here === 'overview' ? 'vendors' : here}:${i}`, first: made[i] }]} records={records} editable={(r) => (r.kind === 'vendor' && !r.path ? [] : (VENDOR_EDITABLE[r.kind] ?? []))} open={(r) => openOne(r.kind as 'vendor', r.path || r.title)} />;
  return (
    <PackSheet tab={tab} here={here} parts={parts} menu={menu} lede={<Says m={m} here={here} contracts={contracts} />} acts={canEdit && <Btn kind="main" onClick={main[1] as () => void}>{main[0] as string}</Btn>}>
      {here === 'overview' ? (
        <>
          <NeedsYou m={m} contracts={contracts} />
          <Ways name="Suppliers" count={m.vendors.length} start={at.part === 'vendors' ? 0 : -1} made={made} full={full}><SupplierTable m={m} contracts={contracts} /></Ways>
        </>
      ) : here === 'quotes' ? (
        <>
          <Ways name="Quotes" count={m.quotes.length} made={made} full={full}>{m.quotes.length ? <QuoteTable of={m.quotes} m={m} orders={orders} /> : <p className="d-said">No quotes yet. A quote from someone new adds them as a supplier too.</p>}</Ways>
          <Compare m={m} />
        </>
      ) : here === 'orders' ? (
        <Ways name="Orders" count={m.orders.length} made={made} full={full}>{m.orders.length ? <OrderTable of={m.orders} m={m} /> : <p className="d-said">No orders yet. A quote you accept can become one.</p>}</Ways>
      ) : (
        <Ways name="Contracts" count={m.contracts.length} made={made} full={full}>{m.contracts.length ? <ContractTable of={m.contracts} m={m} /> : <p className="d-said">No contracts yet. You are told before the day to give notice, and before each ends.</p>}</Ways>
      )}
    </PackSheet>
  );
}

const wanted = (m: View, contracts: boolean) => m.attention.filter((a) => a.kind !== 'contract' || contracts);

function Says({ m, here, contracts }: { m: View; here: string; contracts: boolean }) {
  if (here === 'quotes') {
    const open = m.quotes.filter((q) => q.open);
    return <>{open.length ? `${cap(many(open.length))} ${open.length === 1 ? 'quote is' : 'quotes are'} waiting on you.` : 'No quotes are waiting on you.'}</>;
  }
  if (here === 'orders') {
    const open = m.orders.filter((o) => o.open);
    const late = open.filter((o) => o.late);
    return <>{late.length > 0 && <span data-tone="late">{late.map(orderName).join(' and ')} should have arrived. </span>}{open.length ? `${cash(open.reduce((s, o) => s + (o.amount ?? 0), 0), m.currency)} on order.` : 'Nothing is on order.'}</>;
  }
  if (here === 'contracts') {
    const live = m.contracts.filter((c) => c.state !== 'Ended' && c.state !== 'Draft');
    const next = live.find((c) => c.ends);
    return <>{live.length ? `${cap(many(live.length))} running.${next ? ` The next to end is ${next.vendor || next.name}, on ${dueWords(next.ends!, m.today)}.` : ''}` : 'None are running.'}</>;
  }
  const want = wanted(m, contracts);
  return want.length ? <><span data-tone={want[0].tone === 'bad' ? 'late' : undefined}>{want[0].words}.</span>{want.length > 1 && ` ${cap(many(want.length - 1))} more need${want.length === 2 ? 's' : ''} you.`}</> : <>Nothing lapses or ends in the next {plural(m.remindDays, 'day')}.</>;
}

/** Each with the one press that settles it. */
function NeedsYou({ m, contracts }: { m: View; contracts: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const want = wanted(m, contracts);
  const act = (a: Attention) => {
    const q = a.kind === 'quote' && m.quotes.find((x) => x.path === a.path);
    return q ? <Btn onClick={() => extendQuote(q)}>Give it a new day</Btn> : a.kind === 'order' ? <Btn onClick={() => void setField('order', a.path, 'status', 'Delivered')}>Mark delivered</Btn> : null;
  };
  if (!want.length) return null;
  return (
    <Part name="Needs you" count={want.length}>
      <Rows name="Needs you">{want.map((a) => <Row key={a.key} name={a.words} say={a.sub.replaceAll(' · ', ', ').replace(/\bApproved\b/, 'Ordered')} onOpen={() => openOne(a.kind, a.path)} acts={canEdit && act(a)} />)}</Rows>
    </Part>
  );
}

function SupplierTable({ m, contracts }: { m: View; contracts: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const { data: f } = useFinance(usePartOn('finance', 'bills'));
  const billsOf = (v: Vendor) => f?.bills.filter((b) => [v.name, v.path].some((x) => x && billsForSupplier([b], x).length)) ?? [];
  const live = (v: Vendor) => (contracts ? theirs(v, m.contracts).filter((c) => c.state !== 'Ended' && c.state !== 'Draft') : []);
  const costs = (v: Vendor) => {
    const bills = billsOf(v);
    const of = [...(bills.length ? [`${cash(supplierSpend(bills).monthly, f!.currency)} a month`] : []), ...live(v).filter((c) => c.amount !== null).map((c) => `${cash(c.amount, m.currency)}${each(c)}`)];
    return of.length ? of.join(', ') : v.acceptedValue ? `${v.acceptedValueWords} accepted` : v.openValue ? `${v.openValueWords} quoted` : '';
  };
  /** The nearest day that matters with them: a quote lapsing, an order arriving, a contract's notice or end, a bill. */
  const next = (v: Vendor) => {
    const days: [string, string, boolean?][] = [
      ...theirs(v, m.quotes).flatMap((q): [string, string, boolean?][] => (q.validUntil && (q.open || (q.state === 'Lapsed' && /^Re(ceived|quested)$/.test(q.status))) ? [[q.validUntil, q.state === 'Lapsed' ? 'Quote lapsed' : 'Quote lapses', q.state === 'Lapsed']] : [])),
      ...theirs(v, m.orders).flatMap((o): [string, string, boolean?][] => (o.open && o.delivery && !['Delivered', 'Invoiced'].includes(o.status) ? [[o.delivery, o.late ? 'Order was due' : 'Order arrives', o.late]] : [])),
      ...live(v).flatMap((c): [string, string, boolean?][] => [...(c.noticeBy && c.noticeBy >= m.today ? [[c.noticeBy, 'Give notice by'] as [string, string]] : []), ...(c.ends ? [[c.ends, c.renewal === 'Auto-renews' ? 'Renews' : 'Ends'] as [string, string]] : [])]),
      ...billsOf(v).flatMap((b): [string, string, boolean?][] => (b.next ? [[b.next, b.overdue ? 'Bill was due' : 'Bill due', b.overdue]] : [])),
    ];
    return days.sort((a, b) => Number(!!b[2]) - Number(!!a[2]) || a[0].localeCompare(b[0]))[0];
  };
  return (
    <Ledger
      name="Suppliers"
      first="Supplier"
      of={m.vendors}
      id={(v) => v.path || v.name}
      title={(v) => v.name}
      say={(v) => (v.path ? [v.contact, v.status !== 'Active' && v.status].filter(Boolean).join(', ') : 'Named on a quote, not added yet')}
      open={(v) => openOne('vendor', v.path || v.name)}
      menu={(v) => [
        { label: 'New quote', icon: 'tag', disabled: !canEdit, run: () => addQuote(m, { vendor: v.name }) },
        ...(v.path
          ? [
              { label: 'Open their note', icon: 'notes' as const, run: () => A.openPath(v.path, { where: 'tab' }) },
              { separator: true as const },
              { label: 'Delete', icon: 'trash' as const, danger: true, disabled: !canEdit, run: () => void A.trashPath(v.path) },
            ]
          : [{ label: 'Add them as a supplier', icon: 'plus' as const, disabled: !canEdit, run: () => addVendor({ name: v.name }) }]),
      ]}
      cols={[
        { name: 'What for', cell: (v) => (v.path ? <Change name="What for" value={v.category === 'Other' ? '' : v.category} of={VENDOR_CATEGORIES} save={(x) => setField('vendor', v.path, 'category', x)} /> : '') },
        { name: 'What is next', cell: (v) => { const n = next(v); return n && <span className={n[2] ? 'd-late' : undefined}>{n[1]} {dueWords(n[0], m.today)}</span>; } },
        { name: 'Costs', n: true, cell: costs },
      ]}
    />
  );
}
