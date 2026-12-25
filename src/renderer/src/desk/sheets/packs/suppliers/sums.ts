// What belongs to a supplier, and what they come to in a year.

import { billsForSupplier, supplierSpend, type Bill } from '../../../../../../shared/finance';
import { aYear } from '../../../../../../shared/pack-sums';
import type { Contract, Vendor } from '../../../../../../shared/work-vendors';
import type { View } from './act';

/** The other things the page reads: whether contracts are on, and the bills. */
export interface On {
  contracts: boolean;
  finance?: { bills: Bill[] } | null;
}
/** What is this supplier's: by their note, or by name when they have none yet. */
export const theirs = <T extends { vendor: string; vendorPath: string | null }>(v: Vendor, of: T[]) => of.filter((x) => (v.path && x.vendorPath ? x.vendorPath === v.path : x.vendor.toLowerCase() === v.name.toLowerCase()));
export const wanted = (m: View, contracts: boolean) => m.attention.filter((a) => a.kind !== 'contract' || contracts);
export const wantsOf = (v: Vendor, m: View, on: On) => {
  const paths = new Set([...theirs(v, m.quotes), ...theirs(v, m.orders), ...theirs(v, m.contracts)].map((x) => x.path));
  return wanted(m, on.contracts).filter((a) => paths.has(a.path));
};
export const live = (v: Vendor, m: View, on: On): Contract[] => (on.contracts ? theirs(v, m.contracts).filter((c) => c.state !== 'Ended' && c.state !== 'Draft') : []);
export const billsOf = (v: Vendor, on: On) => on.finance?.bills.filter((b) => [v.name, v.path].some((x) => x && billsForSupplier([b], x).length)) ?? [];
/** Bills and contracts together, for a year. A bill that pays for a contract is counted once: the dearer of the two. */
export const costs = (v: Vendor, m: View, on: On): { year: number; bills: number; contracts: number } => {
  const bills = Math.round(supplierSpend(billsOf(v, on)).yearly);
  const contracts = live(v, m, on).reduce((n, c) => n + aYear(c.amount, c.period), 0);
  return { year: Math.max(bills, contracts), bills, contracts };
};
