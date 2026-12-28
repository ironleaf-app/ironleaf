// Suppliers: who you buy from, what for, what each costs and what is next with them. Their quotes side by side, the
// orders and the contracts are parts of their own; the pages of each are in suppliers/.

import { useMemo, useState } from 'react';
import { dueWords } from '../../../../../shared/finance';
import { vendorRecords, vendorSectionViews, VENDOR_EDITABLE, type Vendor } from '../../../../../shared/work-vendors';
import { plural } from '../../../../../shared/words';
import type { MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { usePartOn } from '../../../state/modules';
import { useFinance } from '../../../state/recordModules';
import { useApp } from '../../../state/store';
import { useWork, useWorkOptions } from '../../../state/workModules';
import { setRecordCurrency } from '../../../views/workspace/recordParts';
import { LIST_KEYS, Numbers, PackSheet, PackStart } from '../../kit/pack';
import { Btn, None, Wait } from '../../kit/parts';
import type { SheetProps } from '../../sheet';
import { cap } from '../today/Line';
import { many } from '../today/say';
import { count, type Kind } from './narrow';
import { cash, Gone, place } from './pw/parts';
import { Records, Ways } from './pw/Records';
import { addContract, addOrder, addQuote, addVendor, openOne, vendorOptions, type View } from './suppliers/act';
import { Compare } from './suppliers/Compare';
import { CONTRACTS, ORDERS, QUOTES, SUPPLIERS } from './suppliers/kinds';
import { Arrivals, Now, type On, SupplierTable, wanted } from './suppliers/Now';
import { ContractPage, OrderPage, QuotePage, SupplierPage } from './suppliers/pages';
import { ContractTable, orderName, OrderTable, QuoteTable } from './suppliers/tables';

export function VendorsPack({ tab }: SheetProps) {
  const { data: m, error, refreshing } = useWork<View>('vendors');
  const { save } = useWorkOptions('vendors');
  const { data: finance } = useFinance(usePartOn('finance', 'bills'));
  const [picked, setPicked] = useState({ on: '', id: '' });
  const canEdit = useApp((s) => s.canEdit);
  const orders = usePartOn('vendors', 'orders');
  const contracts = usePartOn('vendors', 'contracts');
  const records = useMemo(() => (m ? vendorRecords(m).filter((r) => (r.kind !== 'order' || orders) && (r.kind !== 'contract' || contracts)) : []), [m, orders, contracts]);
  const at = place(tab);
  const parts = [{ id: 'overview', label: 'Suppliers', count: m?.vendors.length || undefined }, { id: 'quotes', label: 'Quotes', count: m?.quotes.length || undefined }, orders && { id: 'orders', label: 'Purchase orders', count: m?.orders.length || undefined }, contracts && { id: 'contracts', label: 'Contracts', count: m?.contracts.length || undefined }].filter((x) => !!x);
  const under = { vendors: 'overview', compare: 'quotes' }[at.part] ?? at.part;
  const here = parts.some((p) => p.id === under) ? under : 'overview';
  const which = picked.on === here ? picked.id : '';
  const setWhich = (id: string) => setPicked({ on: here, id });
  if (!m) return <PackSheet tab={tab} parts={at.kind ? [] : parts} here={here}>{error ? <None title="Your suppliers couldn’t be read.">{error}</None> : <Wait />}</PackSheet>;
  setRecordCurrency(m.currency);
  const on: On = { contracts, finance };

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
  const sums = here === 'quotes' ? count(QUOTES, m.quotes) : here === 'orders' ? count(ORDERS, m.orders) : here === 'contracts' ? count(CONTRACTS, m.contracts) : count(SUPPLIERS, m.vendors.map((v) => ({ v, m, on })));
  const fits = <T,>(of: readonly Kind<T>[], x: T) => { const k = of.find((y) => y.id === which); return !k || k.is(x); };
  const shown = m.vendors.filter((v) => fits(SUPPLIERS, { v, m, on }));
  return (
    <PackSheet
      tab={tab}
      here={here}
      parts={parts}
      menu={menu}
      keys={LIST_KEYS}
      lede={<Says m={m} here={here} contracts={contracts} />}
      acts={canEdit && <Btn kind="main" onClick={main[1] as () => void}>{main[0] as string}</Btn>}
      top={
        <>
          <Numbers name="How they stand" value={which || undefined} onChange={(id) => setWhich(id === which ? '' : id)} of={sums} />
          {here === 'overview' ? <Now m={m} on={on} /> : here === 'orders' ? <Arrivals m={m} /> : null}
        </>
      }
    >
      {here === 'overview' ? (
        <Ways name="Everyone you buy from" count={m.vendors.length} start={at.part === 'vendors' ? 0 : undefined} made={made} full={full}><SupplierTable m={m} of={shown} on={on} /></Ways>
      ) : here === 'quotes' ? (
        <div>
          <Ways name="Quotes" count={m.quotes.length} made={made} full={full}>{m.quotes.length ? <QuoteTable of={m.quotes.filter((q) => fits(QUOTES, q))} m={m} orders={orders} /> : <p className="d-said">No quotes yet. A quote from someone new adds them as a supplier too.</p>}</Ways>
          <Compare m={m} />
        </div>
      ) : here === 'orders' ? (
        <Ways name="Orders" count={m.orders.length} made={made} full={full}>{m.orders.length ? <OrderTable of={m.orders.filter((o) => fits(ORDERS, o))} m={m} /> : <p className="d-said">No orders yet. A quote you accept can become one.</p>}</Ways>
      ) : (
        <Ways name="Contracts" count={m.contracts.length} made={made} full={full}>{m.contracts.length ? <ContractTable of={m.contracts.filter((c) => fits(CONTRACTS, c))} m={m} /> : <p className="d-said">No contracts yet. You are told before the day to give notice, and before each ends.</p>}</Ways>
      )}
    </PackSheet>
  );
}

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
