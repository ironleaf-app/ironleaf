// Quotes, orders and contracts as ruled tables, on their own pages and on their supplier's.

import { dueWords } from '../../../../../../shared/finance';
import { CONTRACT_STATUSES, PO_STATUSES, QUOTE_STATUSES } from '../../../../../../shared/work-modules';
import type { Contract, PurchaseOrder, Quote } from '../../../../../../shared/work-vendors';
import type { MenuItem } from '../../../../components/Menu';
import * as A from '../../../../state/actions';
import { showError, useApp } from '../../../../state/store';
import { cash, Change, Ledger, When } from '../pw/parts';
import { acceptQuote, addOrder, extendQuote, keepFile, openOne, setField, type View } from './act';

export const quoteTone = (q: Quote) => ({ Lapsed: 'bad', 'Lapses soon': 'warn', Accepted: 'ok' })[q.state as string];
export const contractTone = (c: Contract) => (/notice|ending/i.test(c.state) ? 'warn' : c.state === 'Active' ? 'ok' : undefined);
export const orderName = (o: PurchaseOrder) => (o.number ? `PO ${o.number}` : o.name);
/** Placed with the supplier and on its way reads Ordered. */
export const orderWords = (s: string) => (s === 'Approved' ? 'Ordered' : s);
export const each = (c: Contract) => (c.period === 'One-off' ? '' : c.period === 'Yearly' ? ' a year' : c.period === 'Monthly' ? ' a month' : c.period === 'Quarterly' ? ' a quarter' : ` ${c.period.toLowerCase()}`);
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
  return (
    <Ledger
      name="Quotes"
      first="Quote"
      of={of}
      id={(q) => q.path}
      title={(q) => (theirs ? q.name : q.vendor || q.name)}
      say={(q) => [q.project, q.reference].filter(Boolean).join(', ')}
      done={(q) => ['Declined', 'Superseded'].includes(q.state)}
      open={(q) => openOne('quote', q.path)}
      menu={(q) => quoteMenu(q, m, canEdit, orders)}
      cols={[
        { name: 'Good until', cell: (q) => <Change name="Good until" kind="date" value={q.validUntil ?? ''} shown={q.validUntil && dueWords(q.validUntil, m.today)} save={(v) => setField('quote', q.path, 'valid_until', v)} /> },
        { name: 'Where it stands', cell: (q) => <Change name="Where it stands" value={q.status} shown={<span className="d-state" data-tone={quoteTone(q)}>{q.state}</span>} of={QUOTE_STATUSES} save={(v) => setField('quote', q.path, 'status', v)} /> },
        { name: 'Amount', n: true, cell: (q) => <Change name="Amount" kind="number" value={q.amount === null ? '' : String(q.amount)} shown={cash(q.amount, q.currency)} save={(v) => setField('quote', q.path, 'amount', v)} /> },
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
      say={(o) => [!theirs && o.vendor && orderName(o), o.project].filter(Boolean).join(', ')}
      done={(o) => !o.open}
      open={(o) => openOne('order', o.path)}
      menu={(o) => orderMenu(o, canEdit)}
      cols={[
        { name: 'Raised', wide: true, cell: (o) => <Change name="Raised" kind="date" value={o.raised ?? ''} shown={o.raised && dueWords(o.raised, m.today)} save={(v) => setField('order', o.path, 'raised', v)} /> },
        { name: 'Arrives', cell: (o) => <Change name="Arrives" kind="date" value={o.delivery ?? ''} shown={o.late ? <When iso={o.delivery} today={m.today} /> : o.delivery && dueWords(o.delivery, m.today)} save={(v) => setField('order', o.path, 'delivery', v)} /> },
        { name: 'Where it is', cell: (o) => <Change name="Where it is" value={o.status} shown={orderWords(o.status)} of={PO_STATUSES} save={(v) => setField('order', o.path, 'status', v)} /> },
        { name: 'Amount', n: true, cell: (o) => <Change name="Amount" kind="number" value={o.amount === null ? '' : String(o.amount)} shown={cash(o.amount, m.currency)} save={(v) => setField('order', o.path, 'amount', v)} /> },
      ]}
    />
  );
}

export function ContractTable({ of, m, theirs }: { of: Contract[]; m: View; theirs?: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <Ledger
      name="Contracts"
      first="Contract"
      of={of}
      id={(c) => c.path}
      title={(c) => (theirs ? c.name : c.vendor || c.name)}
      say={(c) => [c.project, c.reference].filter(Boolean).join(', ')}
      done={(c) => c.state === 'Ended'}
      open={(c) => openOne('contract', c.path)}
      menu={(c) => contractMenu(c, canEdit)}
      cols={[
        { name: 'Where it stands', cell: (c) => <Change name="Where it stands" value={c.status} shown={<span className="d-state" data-tone={contractTone(c)}>{c.state}</span>} of={CONTRACT_STATUSES} save={(v) => setField('contract', c.path, 'status', v)} /> },
        { name: 'Give notice by', wide: true, cell: (c) => <Change name="Give notice by" kind="date" value={c.noticeBy ?? ''} shown={c.noticeBy && dueWords(c.noticeBy, m.today)} none="Not needed" save={(v) => setField('contract', c.path, 'notice_by', v)} /> },
        { name: 'Ends', cell: (c) => <Change name="Ends" kind="date" value={c.endsWritten ?? ''} shown={c.ends && `${c.renewal === 'Auto-renews' ? 'Renews ' : ''}${dueWords(c.ends, m.today)}`} save={(v) => setField('contract', c.path, 'ends', v)} /> },
        { name: 'Costs', n: true, cell: (c) => <Change name="Costs" kind="number" value={c.amount === null ? '' : String(c.amount)} shown={`${cash(c.amount, m.currency)}${each(c)}`} save={(v) => setField('contract', c.path, 'amount', v)} /> },
      ]}
    />
  );
}
