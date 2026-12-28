// A supplier's, a quote's, an order's and a contract's own page.

import { useState } from 'react';
import { billsForSupplier, dueWords, supplierSpend, whenWords } from '../../../../../../shared/finance';
import { CONTRACT_PERIODS, CONTRACT_RENEWALS, CONTRACT_STATUSES, PO_STATUSES, QUOTE_STATUSES, VENDOR_CATEGORIES, VENDOR_STATUSES } from '../../../../../../shared/work-modules';
import type { Contract, PurchaseOrder, Quote, Vendor } from '../../../../../../shared/work-vendors';
import { plural } from '../../../../../../shared/words';
import { isEnterKey } from '../../../../lib/enterKey';
import * as A from '../../../../state/actions';
import { openModule, usePartOn } from '../../../../state/modules';
import { openPersonByName } from '../../../../state/openRef';
import { useFinance } from '../../../../state/recordModules';
import { useApp } from '../../../../state/store';
import { workDid } from '../../../../state/workModules';
import type { TabState } from '../../../../state/workspace';
import { addBill } from '../../../../views/modules/recordActions';
import { type OnLine } from '../../../kit/figures';
import { Facts, PackSheet } from '../../../kit/pack';
import { Btn, Part, Tool } from '../../../kit/parts';
import { DayLine } from '../dayline';
import { BillTable } from '../money/BillTable';
import { Files } from '../files';
import { askDay, cash, Change, day, Leads } from '../pw/parts';
import { acceptQuote, addContract, addOrder, addQuote, addVendor, call, extendQuote, keepFile, openOne, setField, type View } from './act';
import { DaysWith } from './Now';
import { theirs } from './sums';
import { contractMenu, ContractTable, each, orderMenu, orderName, orderNext, OrderSteps, OrderTable, orderWords, quoteMenu, QuoteTable } from './tables';

type P<T> = { tab: TabState; m: View; x: T };

/** Where a record belongs: its supplier and its project, each a way there and changeable. */
function belongsTo(kind: 'quote' | 'order' | 'contract', x: Quote | PurchaseOrder | Contract, m: View): (readonly [string, React.ReactNode])[] {
  return [
    [kind === 'quote' ? 'From' : 'With', <Leads key="v" name="Supplier" value={x.vendor} of={m.vendors.map((v) => v.name)} to={() => openOne('vendor', x.vendorPath || x.vendor)} save={(v) => setField(kind, x.path, 'vendor', v)} />],
    ['For', <Leads key="p" name="Project" value={x.project} of={['', ...m.projects.map((p) => p.name)]} none="Add its project" to={x.projectPath ? (e) => A.openPath(x.projectPath!, { where: A.whereOf(e) }) : undefined} save={(v) => setField(kind, x.path, 'project', v)} />],
  ];
}

/** How to reach a supplier, each a way there and changeable. */
const reach = (v: Vendor): (readonly [string, React.ReactNode])[] => {
  const save = (field: string) => (x: string) => setField('vendor', v.path, field, x);
  return [
    ['You deal with', <Leads key="c" name="Contact" value={v.contact} to={(e) => void openPersonByName(v.contact, A.whereOf(e))} save={save('contact')} />],
    ['Email', <Leads key="e" name="Email" value={v.email} to={() => window.open(`mailto:${v.email}`)} save={save('email')} />],
    ['Phone', <Change key="t" name="Phone" value={v.phone} save={save('phone')} />],
    ['Website', <Leads key="w" name="Website" value={v.website} to={() => window.open(/^https?:/i.test(v.website) ? v.website : `https://${v.website}`)} save={save('website')} />],
  ];
};
/** Beside a quote, an order or a contract: who to ask about it. */
function WhoToAsk({ x, m }: { x: Quote | PurchaseOrder | Contract; m: View }) {
  const v = m.vendors.find((s) => s.path && s.path === x.vendorPath);
  return v ? <Part name="Who to ask"><Facts of={reach(v)} /></Part> : null;
}

export function SupplierPage({ tab, m, x: v }: P<Vendor>) {
  const canEdit = useApp((s) => s.canEdit);
  const [orders, contracts, billsOn] = [usePartOn('vendors', 'orders'), usePartOn('vendors', 'contracts'), usePartOn('finance', 'bills')];
  const { data: f } = useFinance(billsOn);
  const bills = f?.bills.filter((b) => [v.name, v.path].some((x) => x && billsForSupplier([b], x).length)) ?? [];
  const mine = { quotes: theirs(v, m.quotes), orders: orders ? theirs(v, m.orders) : [], contracts: contracts ? theirs(v, m.contracts) : [] };
  const live = mine.contracts.filter((c) => c.amount !== null && c.state !== 'Ended' && c.state !== 'Draft');
  const costs = [bills.length > 0 && `${cash(supplierSpend(bills).monthly, f!.currency)} a month in bills`, ...live.map((c) => `${cash(c.amount, m.currency)}${each(c)} under contract`)].filter(Boolean);
  const change = (name: string, field: string, value: string, of?: readonly string[]) => <Change name={name} value={value} of={of} save={(x) => setField('vendor', v.path, field, x)} />;
  return (
    <PackSheet
      tab={tab}
      record={{ title: v.name, from: 'overview', path: v.path || undefined }}
      lede={v.path ? <>{costs.length ? `${costs.join(', and ')}. ` : ''}{v.openQuotes ? `${plural(v.openQuotes, 'open quote')}, ${v.openValueWords}.` : costs.length ? '' : v.acceptedValue ? `${v.acceptedValueWords} accepted so far.` : 'Nothing is open with them.'}</> : 'Named on a quote, order or contract, but not kept as a supplier yet.'}
      acts={canEdit && (v.path ? <Btn kind="main" onClick={() => addQuote(m, { vendor: v.name })}>New quote</Btn> : <Btn kind="main" onClick={() => addVendor({ name: v.name })}>Add them as a supplier</Btn>)}
      menu={() => [
        ...(orders ? [{ label: 'New order', icon: 'receipt' as const, disabled: !canEdit, run: () => addOrder(m, undefined, { vendor: v.name }) }] : []),
        ...(contracts ? [{ label: 'New contract', icon: 'doc' as const, disabled: !canEdit, run: () => addContract(m, { vendor: v.name }) }] : []),
        ...(billsOn ? [{ label: 'New bill', icon: 'wallet' as const, disabled: !canEdit, run: () => addBill(f, { name: v.name, supplier: v.name }) }] : []),
      ]}
      top={<DaysWith v={v} m={m} on={{ contracts, finance: f }} />}
    >
      {v.path && (
        <div className="d-spread pw-two">
          <Part name="Who they are">
            <Facts
              of={[
                ['Supplies', change('Supplies', 'category', v.category, VENDOR_CATEGORIES)],
                ['Standing', change('Standing', 'status', v.status, VENDOR_STATUSES)],
                ...reach(v),
              ]}
            />
          </Part>
          <Files of={v.files} keep={() => void keepFile(v.path, v.name)} none="A price list or a signed copy can be kept here." />
        </div>
      )}
      {mine.quotes.length > 0 && <Part name="Quotes" count={mine.quotes.length}><QuoteTable of={mine.quotes} m={m} orders={orders} theirs /></Part>}
      {mine.orders.length > 0 && <Part name="Orders" count={mine.orders.length}><OrderTable of={mine.orders} m={m} theirs /></Part>}
      {mine.contracts.length > 0 && <Part name="Contracts" count={mine.contracts.length}><ContractTable of={mine.contracts} m={m} theirs /></Part>}
      {bills.length > 0 && <Part name="Bills" count={bills.length}><BillTable f={f!} of={bills} brief /></Part>}
    </PackSheet>
  );
}

export function QuotePage({ tab, m, x: q }: P<Quote>) {
  const canEdit = useApp((s) => s.canEdit);
  const orders = usePartOn('vendors', 'orders');
  const belongs = belongsTo('quote', q, m);
  const others = q.project ? m.quotes.filter((x) => x.project === q.project && x.path !== q.path) : [];
  const raised = m.orders.filter((o) => o.quotePath === q.path);
  const late = q.state === 'Lapsed' || q.state === 'Lapses soon';
  const differs = q.itemsTotal !== null && q.amount !== null && Math.abs(q.itemsTotal - q.amount) >= 0.01;
  const set = (field: string) => (v: string) => setField('quote', q.path, field, v);
  return (
    <PackSheet
      tab={tab}
      record={{ title: q.name, from: 'quotes', path: q.path }}
      lede={
        <>
          {cash(q.amount, q.currency) || 'No amount yet'}{q.vendor && ` from ${q.vendor}`}{q.project && ` for ${q.project}`}.{' '}
          {q.state === 'Accepted' ? 'You accepted it.' : q.state === 'Declined' || q.state === 'Superseded' ? `${q.state}.` : q.validUntil && (q.state === 'Lapsed' ? <span data-tone="late">It lapsed on {day(q.validUntil, m.today)}.</span> : `Good until ${day(q.validUntil, m.today)}${q.days !== null ? `, ${whenWords(q.days)}` : ''}.`)}
          {raised.length > 0 && ` ${raised.map(orderName).join(' and ')} ${raised.length === 1 ? 'was' : 'were'} raised from it.`}
        </>
      }
      acts={canEdit && <>{late && <Btn onClick={() => extendQuote(q)}>Give it a new day</Btn>}{q.state !== 'Accepted' ? <Btn kind="main" onClick={() => void acceptQuote(q)}>Accept this quote</Btn> : orders && !raised.length && <Btn kind="main" onClick={() => addOrder(m, q)}>Make an order from it</Btn>}</>}
      menu={() => [...quoteMenu(q, m, canEdit, orders).slice(q.state !== 'Accepted' ? 1 : 0, -4), ...(others.length ? [{ label: `Beside the ${plural(others.length, 'other quote')}`, icon: 'table' as const, run: () => openModule('vendors', 'compare') }] : [])]}
    >
      <Items q={q} />
      <div className="d-spread pw-two pw-below">
        <Part name="The quote">
          <Facts
            of={[
              ...belongs,
              ['Amount', <span key="a" className="pw-with"><Change name="Amount" kind="number" value={q.amount === null ? '' : String(q.amount)} shown={cash(q.amount, q.currency)} save={set('amount')} />{differs && canEdit && <button type="button" className="d-link" onClick={() => void setField('quote', q.path, 'amount', q.itemsTotal)}>Use the items’ total, {cash(q.itemsTotal, q.currency)}</button>}</span>],
              ['Received', <Change key="r" name="Received" kind="date" value={q.received ?? ''} shown={q.received && day(q.received, m.today)} save={set('received')} />],
              ['Good until', <Change key="g" name="Good until" kind="date" value={q.validUntil ?? ''} shown={q.validUntil && day(q.validUntil, m.today)} save={set('valid_until')} />],
              ['Where it stands', <Change key="s" name="Where it stands" value={q.status} of={QUOTE_STATUSES} save={set('status')} />],
              ['Their reference', <Change key="f" name="Their reference" value={q.reference} save={set('reference')} />],
              ['Version', <Change key="n" name="Version" value={q.version} save={set('version')} />],
            ]}
          />
        </Part>
        <div><Files of={q.files} keep={() => void keepFile(q.path, q.name)} none="The PDF they sent can be kept here." /><WhoToAsk x={q} m={m} /></div>
      </div>
      {others.length > 0 && <Part name="Others for the same project" count={others.length}><QuoteTable of={others} m={m} orders={orders} /></Part>}
    </PackSheet>
  );
}

/** A quote's items, each cell changed where it stands, the next one added in the last line. */
function Items({ q }: { q: Quote }) {
  const canEdit = useApp((s) => s.canEdit);
  const [next, setNext] = useState({ item: '', qty: '', unit: '' });
  const set = (row: number, part: string) => async (v: string) => (await workDid(call<string | null>('set-item', q.path, row, part, v).then((said) => ({ said })), (r) => r.said ?? '')) !== null;
  const add = async () => {
    if (!next.item.trim()) return;
    const n = (v: string) => (v.trim() ? Number(v.replace(/[$,\s]/g, '')) : null);
    if (await workDid(call<string | null>('add-item', q.path, { item: next.item, qty: n(next.qty), unit: n(next.unit) }).then((said) => ({ said })), (r) => r.said ?? `Added ${next.item}.`)) setNext({ item: '', qty: '', unit: '' });
  };
  const cell = (it: Quote['items'][number], part: 'qty' | 'unit' | 'total', name: string) => (q.cols[part] >= 0 ? <Change name={`${name} of ${it.item}`} kind="number" value={it[part] === null ? '' : String(it[part])} shown={part === 'qty' ? it.qty : cash(it[part], q.currency)} save={set(it.row, part)} /> : cash(it[part], q.currency));
  const box = (part: keyof typeof next, name: string, hint: string) => <input className="d-inplace pw-in" aria-label={name} placeholder={hint} inputMode={part === 'item' ? undefined : 'decimal'} value={next[part]} onChange={(e) => setNext({ ...next, [part]: e.target.value })} onKeyDown={(e) => isEnterKey(e) && void add()} />;
  if (!q.items.length && !canEdit) return null;
  return (
    <Part name="Items" count={q.items.length || undefined}>
      <div className="d-table-box">
        <table className="d-table pw-ledger" aria-label="Items">
          <thead><tr><th>Item</th><th data-n>How many</th><th data-n>Each</th><th data-n>In all</th><th className="pw-more" aria-label="Take out" /></tr></thead>
          <tbody>
            {q.items.map((it) => (
              <tr key={it.row}>
                <td><Change name="Item" value={it.item} save={set(it.row, 'item')} /></td>
                <td data-n>{cell(it, 'qty', 'How many')}</td>
                <td data-n>{cell(it, 'unit', 'Price each')}</td>
                <td data-n>{cell(it, 'total', 'Total')}</td>
                <td className="pw-more">{canEdit && <Tool icon="close" name={`Take out ${it.item}`} onClick={() => void workDid(call<string | null>('remove-item', q.path, it.row), (said) => said ?? `Took out ${it.item}.`)} />}</td>
              </tr>
            ))}
            {canEdit && <tr><td>{box('item', 'New item', 'Add an item')}</td><td data-n>{next.item && box('qty', 'How many of it', '1')}</td><td data-n>{next.item && box('unit', 'Its price each', '0.00')}</td><td data-n>{next.item && <Btn onClick={() => void add()}>Add it</Btn>}</td><td className="pw-more" /></tr>}
          </tbody>
          {q.itemsTotal !== null && <tfoot><tr><td>In all</td><td /><td /><td data-n>{cash(q.itemsTotal, q.currency)}</td><td className="pw-more" /></tr></tfoot>}
        </table>
      </div>
    </Part>
  );
}

export function OrderPage({ tab, m, x: o }: P<PurchaseOrder>) {
  const canEdit = useApp((s) => s.canEdit);
  const belongs = belongsTo('order', o, m);
  const quote = m.quotes.find((q) => q.path === o.quotePath);
  const next = orderNext(o);
  const set = (field: string) => (v: string) => setField('order', o.path, field, v);
  return (
    <PackSheet
      tab={tab}
      record={{ title: orderName(o), from: 'orders', path: o.path }}
      lede={<>{cash(o.amount, m.currency) || 'No amount yet'}{o.vendor && ` with ${o.vendor}`}{o.project && ` for ${o.project}`}. {o.late ? <span data-tone="late">It was due on {day(o.delivery!, m.today)} and is not marked delivered.</span> : o.open && o.delivery && !['Delivered', 'Invoiced'].includes(o.status) ? `It arrives on ${day(o.delivery, m.today)}.` : `${orderWords(o.status)}.`}</>}
      acts={canEdit && next && <Btn kind="main" onClick={() => void setField('order', o.path, 'status', next.status)}>{next.words}</Btn>}
      top={!['Draft', 'Cancelled'].includes(o.status) && <OrderSteps wide o={o} />}
      menu={() => [...orderMenu(o, canEdit).slice(next ? 1 : 0, -4), ...(quote ? [{ label: 'The quote it came from', icon: 'tag' as const, run: () => openOne('quote', quote.path) }] : [])]}
    >
      <div className="d-spread pw-two">
        <Part name="The order">
          <Facts
            of={[
              ...belongs,
              ['Order number', <Change key="n" name="Order number" value={o.number} save={set('po_number')} />],
              ['Amount', <Change key="a" name="Amount" kind="number" value={o.amount === null ? '' : String(o.amount)} shown={cash(o.amount, m.currency)} save={set('amount')} />],
              ['Raised', <Change key="r" name="Raised" kind="date" value={o.raised ?? ''} shown={o.raised && day(o.raised, m.today)} save={set('raised')} />],
              ['Arrives', <Change key="d" name="Arrives" kind="date" value={o.delivery ?? ''} shown={o.delivery && day(o.delivery, m.today)} save={set('delivery')} />],
              ['Where it is', <Change key="s" name="Where it is" value={o.status} shown={orderWords(o.status)} of={PO_STATUSES} save={set('status')} />],
              quote && ['From the quote', <button key="q" type="button" className="d-link" onClick={() => openOne('quote', quote.path)}>{quote.name}</button>],
            ]}
          />
        </Part>
        <div><Files of={o.files} keep={() => void keepFile(o.path, orderName(o))} none="The signed copy or their invoice can be kept here." /><WhoToAsk x={o} m={m} /></div>
      </div>
      {quote && quote.items.length > 0 && <Part name="What was ordered" count={quote.items.length}><Facts of={quote.items.map((it) => [it.qty !== null ? `${it.qty} of` : '', `${it.item}${it.total !== null ? `, ${cash(it.total, quote.currency)}` : ''}`] as const)} /></Part>}
    </PackSheet>
  );
}

const DAYS = { starts: 'Starts', notice_by: 'Give notice by', ends: 'Ends' };

export function ContractPage({ tab, m, x: c }: P<Contract>) {
  const belongs = belongsTo('contract', c, m);
  const canEdit = useApp((s) => s.canEdit);
  const set = (field: string) => (v: string) => setField('contract', c.path, field, v);
  const ends = c.ends && day(c.ends, m.today);
  const line: OnLine[] = [
    ...(c.starts ? [{ id: 'starts', iso: c.starts, name: DAYS.starts, is: c.starts <= m.today ? 'done' as const : 'next' as const }] : []),
    ...(c.noticeBy ? [{ id: 'notice_by', iso: c.noticeBy, name: DAYS.notice_by, is: c.noticeBy < m.today ? 'done' as const : 'next' as const }] : []),
    ...(c.ends ? [{ id: 'ends', iso: c.ends, name: c.renewal === 'Auto-renews' ? 'Renews' : DAYS.ends, is: 'end' as const }] : []),
  ];
  const date = (name: string, field: string, value: string | null, none?: string) => <Change name={name} kind="date" value={value ?? ''} shown={value && day(value, m.today)} none={none} save={set(field)} />;
  return (
    <PackSheet
      tab={tab}
      record={{ title: c.name, from: 'contracts', path: c.path }}
      lede={
        <>
          {c.amount !== null && `${cash(c.amount, m.currency)}${each(c)}${c.vendor ? ` with ${c.vendor}` : ''}. `}
          {!ends ? 'It has no end day.'
            : c.state === 'Ended' ? `It ended on ${ends}.`
            : c.renewal === 'Auto-renews' ? (c.state === 'In notice period' ? `It renews on ${ends}, and it is too late to give notice.` : `It renews by itself on ${ends}${c.noticeBy ? `, unless you give notice by ${day(c.noticeBy, m.today)}` : ''}.`)
            : `It ends on ${ends}${c.days !== null && c.days <= m.remindDays ? `, ${whenWords(c.days)}` : ''}.${c.noticeBy && c.state !== 'In notice period' ? ` Give notice by ${day(c.noticeBy, m.today)}.` : ''}`}
        </>
      }
      menu={() => contractMenu(c, canEdit).slice(0, -3)}
      top={line.length > 1 && <DayLine name={`The days of ${c.name}`} today={m.today} start={c.starts} of={line} onOpen={(id) => askDay({ title: DAYS[id as keyof typeof DAYS], value: line.find((x) => x.id === id)!.iso, save: set(id) })} onMove={canEdit ? (id, to) => void set(id)(to) : undefined} />}
    >
      <div className="d-spread pw-two">
        <Part name="The contract">
          <Facts
            of={[
              ...belongs,
              ['Costs', <Change key="a" name="Costs" kind="number" value={c.amount === null ? '' : String(c.amount)} shown={cash(c.amount, m.currency)} save={set('amount')} />],
              ['Charged', <Change key="p" name="Charged" value={c.period} of={CONTRACT_PERIODS} save={set('period')} />],
              ['Starts', date('Starts', 'starts', c.starts)],
              ['Ends', <>{date('Ends', 'ends', c.endsWritten)}{c.rolled && c.ends && <span className="d-count"> Renewed by itself, now to {dueWords(c.ends, m.today)}</span>}</>],
              ['Give notice by', <>{date('Give notice by', 'notice_by', c.noticeBy, 'Not needed')}{c.noticeBy && c.noticeDays ? <span className="d-count"> {plural(c.noticeDays, 'day')} before it ends</span> : null}</>],
              ['At the end it', <Change key="r" name="At the end it" value={c.renewal} of={CONTRACT_RENEWALS} save={set('renewal')} />],
              ['Where it stands', <Change key="s" name="Where it stands" value={c.status} of={CONTRACT_STATUSES} save={set('status')} />],
              ['Reference', <Change key="f" name="Reference" value={c.reference} save={set('reference')} />],
            ]}
          />
        </Part>
        <div><Files of={c.files} keep={() => void keepFile(c.path, c.name)} none="The signed copy can be kept here." /><WhoToAsk x={c} m={m} /></div>
      </div>
    </PackSheet>
  );
}
