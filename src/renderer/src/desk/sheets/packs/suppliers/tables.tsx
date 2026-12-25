// Quotes, orders and contracts as ruled tables, on their own pages and on their supplier's.

import { dueWords } from '../../../../../../shared/finance';
import { aYear } from '../../../../../../shared/pack-sums';
import { CONTRACT_STATUSES, PO_STATUSES, QUOTE_STATUSES } from '../../../../../../shared/work-modules';
import type { Contract, PurchaseOrder, Quote } from '../../../../../../shared/work-vendors';
import type { MenuItem } from '../../../../components/Menu';
import * as A from '../../../../state/actions';
import { showError, useApp } from '../../../../state/store';
import { Life, LifeDays, lifeOver, State, Steps, type Tone } from '../../../kit/figures';
import { Drawn } from '../ledger';
import { cash, Change, dollars, Ledger, When } from '../pw/parts';
import { acceptQuote, addOrder, extendQuote, keepFile, openOne, setField, type View } from './act';

export const quoteTone = (q: Quote): Tone | undefined => ({ Lapsed: 'bad' as const, 'Lapses soon': 'warn' as const, Accepted: 'ok' as const })[q.state as string];
export const contractTone = (c: Contract) => (/notice|ending/i.test(c.state) ? 'warn' : c.state === 'Active' ? 'ok' : undefined);
export const orderName = (o: PurchaseOrder) => (o.number ? `PO ${o.number}` : o.name);
/** Placed with the supplier and on its way reads Ordered. */
export const orderWords = (s: string) => (s === 'Approved' ? 'Ordered' : s);
export const each = (c: Contract) => (c.period === 'One-off' ? '' : c.period === 'Yearly' ? ' a year' : c.period === 'Monthly' ? ' a month' : c.period === 'Quarterly' ? ' a quarter' : ` ${c.period.toLowerCase()}`);
/** The four steps an order goes through; an invoice comes with the goods. */
const STEPS = ['Raised', 'Approved', 'Delivered', 'Paid'];
export function OrderSteps({ o, wide }: { o: PurchaseOrder; wide?: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  return <Steps wide={wide} name={`Where ${orderName(o)} is`} of={STEPS.map(orderWords)} at={STEPS.indexOf(o.status === 'Invoiced' ? 'Delivered' : o.status)} onPick={canEdit ? (i) => void setField('order', o.path, 'status', STEPS[i]) : undefined} />;
}
/** What stands next for an order, and the press that does it. */
export const orderNext = (o: PurchaseOrder) => (o.open && !['Delivered', 'Invoiced'].includes(o.status) ? { words: 'Mark delivered', status: 'Delivered' } : ['Delivered', 'Invoiced'].includes(o.status) ? { words: 'Mark paid', status: 'Paid' } : null);

const noteItems = (path: string, name: string, canEdit: boolean): MenuItem[] => [
  { label: 'Keep a file with it', icon: 'paperclip', disabled: !canEdit, run: () => void keepFile(path, name) },
  { label: 'Open its note', icon: 'notes', run: () => A.openPath(path, { where: 'tab' }) },
  { separator: true },
  { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(path).catch(showError) },
];
export const quoteMenu = (q: Quote, m: View, canEdit: boolean, orders: boolean): MenuItem[] => [
  ...(q.state !== 'Accepted' ? [{ label: 'Accept this quote', icon: 'check' as const, disabled: !canEdit, run: () => void acceptQuote(q) }] : []),
  { label: 'Give it a new day', icon: 'calendar', disabled: !canEdit, run: () => extendQuote(q) },
  ...(orders ? [{ label: 'Make an order from it', icon: 'receipt' as const, disabled: !canEdit, run: () => addOrder(m, q) }] : []),
  ...noteItems(q.path, q.name, canEdit),
];
export const orderMenu = (o: PurchaseOrder, canEdit: boolean): MenuItem[] => {
  const next = orderNext(o);
  return [...(next ? [{ label: next.words, icon: 'check' as const, disabled: !canEdit, run: () => void setField('order', o.path, 'status', next.status) }] : []), ...noteItems(o.path, orderName(o), canEdit)];
};
export const contractMenu = (c: Contract, canEdit: boolean) => noteItems(c.path, c.name, canEdit);

export function QuoteTable({ of, m, orders, theirs }: { of: Quote[]; m: View; orders: boolean; theirs?: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const holds = lifeOver(of.filter((q) => q.validUntil).map((q) => ({ from: q.received, to: q.validUntil })), m.today, 60, 200);
  return (
    <Ledger
      name="Quotes"
      first="Quote"
      of={of}
      id={(q) => q.path}
      title={(q) => (theirs ? q.name : q.vendor || q.name)}
      say={(q) => [q.project, q.reference]}
      past={(q) => ['Declined', 'Superseded'].includes(q.state)}
      near={(q) => q.path}
      open={(q) => openOne('quote', q.path)}
      menu={(q) => quoteMenu(q, m, canEdit, orders)}
      cols={[
        ...(of.some((q) => q.validUntil) ? [{ name: 'How long it holds', from: 'l' as const, w: 'minmax(150px, 1.1fr)', under: false as const, cell: (q: Quote) => q.validUntil && !['Declined', 'Superseded'].includes(q.state) && <Life from={q.received} to={q.validUntil} today={m.today} over={holds} tone={quoteTone(q)} name={`Good until ${dueWords(q.validUntil, m.today)}`} /> }] : []),
        { name: 'Good until', by: (q) => q.validUntil, cell: (q) => <Change name="Good until" kind="date" value={q.validUntil ?? ''} shown={q.validUntil && dueWords(q.validUntil, m.today)} save={(v) => setField('quote', q.path, 'valid_until', v)} /> },
        { name: 'Where it stands', by: (q) => q.state, cell: (q) => <Change name="Where it stands" value={q.status} shown={<State of={quoteTone(q) ?? 'none'}>{q.state}</State>} of={QUOTE_STATUSES} save={(v) => setField('quote', q.path, 'status', v)} /> },
        { name: 'Amount', n: true, by: (q) => q.amount, cell: (q) => <Change name="Amount" kind="number" value={q.amount === null ? '' : String(q.amount)} shown={cash(q.amount, q.currency)} save={(v) => setField('quote', q.path, 'amount', v)} /> },
      ]}
    />
  );
}

export function OrderTable({ of, m, theirs }: { of: PurchaseOrder[]; m: View; theirs?: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <Ledger
      name="Orders"
      first="Order"
      of={of}
      id={(o) => o.path}
      title={(o) => (theirs ? orderName(o) : o.vendor || orderName(o))}
      say={(o) => [!theirs && o.vendor && orderName(o), o.project]}
      past={(o) => !o.open}
      near={(o) => o.path}
      open={(o) => openOne('order', o.path)}
      menu={(o) => orderMenu(o, canEdit)}
      cols={[
        { name: 'Raised', from: 'l', under: 'raised', by: (o) => o.raised, cell: (o) => <Change name="Raised" kind="date" value={o.raised ?? ''} shown={o.raised && dueWords(o.raised, m.today)} save={(v) => setField('order', o.path, 'raised', v)} /> },
        { name: 'Arrives', by: (o) => o.delivery, cell: (o) => <Change name="Arrives" kind="date" value={o.delivery ?? ''} shown={o.late ? <When iso={o.delivery} today={m.today} /> : o.delivery && dueWords(o.delivery, m.today)} save={(v) => setField('order', o.path, 'delivery', v)} /> },
        { name: 'Where it is', w: 'minmax(150px, max-content)', by: (o) => PO_STATUSES.findIndex((s) => s === o.status), cell: (o) => <><Drawn><OrderSteps o={o} /></Drawn><Change name="Where it is" value={o.status} shown={orderWords(o.status)} of={PO_STATUSES} save={(v) => setField('order', o.path, 'status', v)} /></> },
        { name: 'Amount', n: true, by: (o) => o.amount, cell: (o) => <Change name="Amount" kind="number" value={o.amount === null ? '' : String(o.amount)} shown={cash(o.amount, m.currency)} save={(v) => setField('order', o.path, 'amount', v)} /> },
      ]}
    />
  );
}

/** The soonest to end first, the ended after them. */
const soonestFirst = (a: Contract, b: Contract) => Number(a.state === 'Ended') - Number(b.state === 'Ended') || (a.ends ?? '9').localeCompare(b.ends ?? '9');

export function ContractTable({ of: all, m, theirs }: { of: Contract[]; m: View; theirs?: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const of = all.toSorted(soonestFirst);
  const runs = lifeOver(of.map((c) => ({ from: c.starts, to: c.ends })), m.today);
  const year = of.filter((c) => c.state !== 'Ended' && c.state !== 'Draft').reduce((n, c) => n + aYear(c.amount, c.period), 0);
  return (
    <Ledger
      name="Contracts"
      first="Contract"
      of={of}
      id={(c) => c.path}
      title={(c) => (theirs ? c.name : c.vendor || c.name)}
      say={(c) => [!theirs && c.vendor && c.name, c.project, c.reference]}
      past={(c) => c.state === 'Ended'}
      near={(c) => c.path}
      open={(c) => openOne('contract', c.path)}
      menu={(c) => contractMenu(c, canEdit)}
      foot={of.length > 1 && year > 0 && 'What is running'}
      cols={[
        { name: 'How long it runs', head: <LifeDays today={m.today} over={runs} />, from: 'l', w: 'minmax(220px, 2fr)', under: false, cell: (c) => (c.starts || c.ends) && <Life from={c.starts} to={c.ends} mark={c.state === 'Ended' ? null : c.noticeBy} today={m.today} over={runs} tone={contractTone(c)} name={`Runs${c.starts ? ` from ${dueWords(c.starts, m.today)}` : ''}${c.ends ? ` to ${dueWords(c.ends, m.today)}` : ''}`} /> },
        { name: 'Where it stands', by: (c) => c.state, cell: (c) => <Change name="Where it stands" value={c.status} shown={<State of={contractTone(c) ?? 'none'}>{c.state}</State>} of={CONTRACT_STATUSES} save={(v) => setField('contract', c.path, 'status', v)} /> },
        { name: 'Give notice by', from: 'l', under: 'Notice by', by: (c) => c.noticeBy, cell: (c) => <Change name="Give notice by" kind="date" value={c.noticeBy ?? ''} shown={c.noticeBy && dueWords(c.noticeBy, m.today)} none="Not needed" save={(v) => setField('contract', c.path, 'notice_by', v)} /> },
        { name: 'Ends', w: 'minmax(92px, max-content)', by: (c) => c.ends, cell: (c) => <Change name="Ends" kind="date" value={c.endsWritten ?? ''} shown={c.ends && `${c.renewal === 'Auto-renews' ? 'Renews ' : ''}${dueWords(c.ends, m.today)}`} save={(v) => setField('contract', c.path, 'ends', v)} /> },
        { name: 'Costs', n: true, by: (c) => aYear(c.amount, c.period) || c.amount, sum: `${dollars(year, m.currency)} a year`, cell: (c) => <Change name="Costs" kind="number" value={c.amount === null ? '' : String(c.amount)} shown={`${cash(c.amount, m.currency)}${each(c)}`} save={(v) => setField('contract', c.path, 'amount', v)} /> },
      ]}
    />
  );
}
