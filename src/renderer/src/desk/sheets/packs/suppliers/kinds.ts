// How suppliers, quotes, orders and contracts are counted at the top of their pages: each a group that a press narrows
// the list to.

import type { Attention, Contract, PurchaseOrder, Quote, Vendor } from '../../../../../../shared/work-vendors';
import type { Kind } from '../narrow';
import type { View } from './act';
import { live, type On, theirs, wantsOf } from './sums';
import { contractTone } from './tables';

type Whose = { v: Vendor; m: View; on: On };
/** An order only needs you once its day has gone. */
const late = (a: Attention) => a.tone === 'bad' || a.kind === 'order';
export const SUPPLIERS: readonly Kind<Whose>[] = [
  { id: 'late', label: 'need you now', one: 'needs you now', tone: 'late', is: ({ v, m, on }) => wantsOf(v, m, on).some(late) },
  { id: 'soon', label: 'need you soon', one: 'needs you soon', tone: 'soon', is: ({ v, m, on }) => wantsOf(v, m, on).some((a) => !late(a)) },
  { id: 'quote', label: 'with a quote open', is: ({ v, m }) => theirs(v, m.quotes).some((q) => q.open) },
  { id: 'order', label: 'with an order coming', is: ({ v, m }) => theirs(v, m.orders).some((o) => o.open && !['Delivered', 'Invoiced'].includes(o.status)) },
  { id: 'contract', label: 'under contract', is: ({ v, m, on }) => live(v, m, on).length > 0 },
];
export const QUOTES: readonly Kind<Quote>[] = [
  { id: 'lapsed', label: 'lapsed', tone: 'late', is: (q) => q.state === 'Lapsed' },
  { id: 'soon', label: 'lapse soon', one: 'lapses soon', tone: 'soon', is: (q) => q.state === 'Lapses soon' },
  { id: 'open', label: 'waiting on you', is: (q) => q.open },
  { id: 'accepted', label: 'accepted', is: (q) => q.state === 'Accepted' },
];
export const ORDERS: readonly Kind<PurchaseOrder>[] = [
  { id: 'late', label: 'should have arrived', tone: 'late', is: (o) => o.late },
  { id: 'coming', label: 'on the way', is: (o) => o.open && !['Delivered', 'Invoiced'].includes(o.status) },
  { id: 'pay', label: 'here, not paid', is: (o) => ['Delivered', 'Invoiced'].includes(o.status) },
  { id: 'paid', label: 'paid', is: (o) => o.status === 'Paid' },
];
const running = (c: Contract) => c.state !== 'Ended' && c.state !== 'Draft';
export const CONTRACTS: readonly Kind<Contract>[] = [
  { id: 'soon', label: 'need you soon', one: 'needs you soon', tone: 'soon', is: (c) => contractTone(c) === 'warn' },
  { id: 'running', label: 'running', is: running },
  { id: 'rolls', label: 'renew by themselves', one: 'renews by itself', is: (c) => running(c) && c.renewal === 'Auto-renews' },
  { id: 'ended', label: 'ended', is: (c) => c.state === 'Ended' },
];
