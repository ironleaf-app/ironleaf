// What Suppliers does: the forms for a supplier, a quote, an order and a contract; a quote accepted or given a new day;
// a file kept with a record; and how far ahead it reminds.

import { dueWords } from '../../../../../../shared/finance';
import { todayIso } from '../../../../../../shared/health';
import { CONTRACT_PERIODS, CONTRACT_RENEWALS, PO_STATUSES, VENDOR_CATEGORIES, VENDOR_STATUSES } from '../../../../../../shared/work-modules';
import type { Quote, VendorsModel } from '../../../../../../shared/work-vendors';
import { plural } from '../../../../../../shared/words';
import { openModule } from '../../../../state/modules';
import { workCall, workDid } from '../../../../state/workModules';
import { openRecordForm, valueNumber, valueWords } from '../../../../views/modules/RecordForm';

export type View = VendorsModel & { currency: string; folder: string; projects: { path: string; name: string }[] };
export const call = <T,>(name: string, ...args: unknown[]) => workCall<T>('vendors', name, ...args);
export const openOne = (kind: 'vendor' | 'quote' | 'order' | 'contract', key: string) => openModule('vendors', `${kind}:${encodeURIComponent(key)}`);

export const setField = (kind: string, path: string, field: string, value: unknown) => workDid(call<string | null>('set-field', { kind, path, field, value })).then((r) => r !== null);

export function addVendor(prefill: { name?: string } = {}): void {
  openRecordForm({
    title: 'New supplier',
    line: 'Their quotes, orders and contracts gather on their page.',
    ok: 'Add supplier',
    fields: [
      { key: 'name', label: 'Name', kind: 'text', required: true, wide: true, placeholder: 'Northwind Builders', value: prefill.name ?? '' },
      { key: 'category', label: 'What they supply', kind: 'choice', options: [...VENDOR_CATEGORIES], value: 'Other' },
      { key: 'status', label: 'Status', kind: 'choice', options: [...VENDOR_STATUSES], value: 'Active' },
      { key: 'contact', label: 'Contact person', kind: 'text', placeholder: 'Their name (linked to People)' },
      { key: 'email', label: 'Email', kind: 'text' },
      { key: 'phone', label: 'Phone', kind: 'text' },
      { key: 'website', label: 'Website', kind: 'text' },
    ],
    submit: async (v) => {
      const rel = await call<string>('add-vendor', { name: valueWords(v, 'name'), category: valueWords(v, 'category'), status: valueWords(v, 'status'), contact: valueWords(v, 'contact'), email: valueWords(v, 'email'), phone: valueWords(v, 'phone'), website: valueWords(v, 'website') });
      void workDid(Promise.resolve(rel), `Added ${valueWords(v, 'name')}.`, { label: 'Open', run: () => openOne('vendor', rel) });
    },
  });
}

export function addQuote(m: View | null, prefill: { vendor?: string; project?: string } = {}): void {
  const vendors = m?.vendors.map((x) => x.name) ?? [];
  const projects = m?.projects.map((p) => p.name) ?? [];
  const cur = m?.currency ?? 'AUD';
  openRecordForm({
    title: 'New quote',
    line: 'You are told before it lapses, and it can be set beside others for the same project.',
    ok: 'Add quote',
    fields: [
      { key: 'vendor', label: 'From', kind: 'vendor', options: vendors, required: true, value: prefill.vendor ?? '', hint: 'A new name becomes a supplier too.' },
      { key: 'project', label: 'For project', kind: 'choice', options: ['', ...projects], own: true, value: prefill.project ?? '' },
      { key: 'amount', label: 'Amount', kind: 'money' },
      { key: 'lead_time', label: 'Lead time', kind: 'text' },
      { key: 'terms', label: 'Payment terms', kind: 'text' },
      { key: 'currency', label: 'Currency', kind: 'choice', options: [...new Set([cur, 'AUD', 'NZD', 'USD', 'EUR', 'GBP', 'SGD', 'AED'])], own: true, value: cur },
      { key: 'received', label: 'Received', kind: 'date', value: todayIso() },
      { key: 'valid', label: 'Valid until', kind: 'date', hint: 'Today and the bell say so before it lapses.' },
      { key: 'status', label: 'Where it stands', kind: 'segment', options: ['Received', 'Requested'] },
      { key: 'reference', label: 'Their reference', kind: 'text', placeholder: 'Q-1182' },
    ],
    submit: async (v) => {
      const r = await call<{ path: string; vendor: string | null }>('add-quote', { leadTime: valueWords(v, 'lead_time'), terms: valueWords(v, 'terms'), vendor: valueWords(v, 'vendor'), project: valueWords(v, 'project'), amount: valueNumber(v, 'amount'), currency: valueWords(v, 'currency') === cur ? '' : valueWords(v, 'currency'), received: valueWords(v, 'received') || null, validUntil: valueWords(v, 'valid') || null, status: valueWords(v, 'status'), reference: valueWords(v, 'reference') });
      void workDid(Promise.resolve(r), `Added the quote from ${valueWords(v, 'vendor')}${r.vendor ? `, and ${valueWords(v, 'vendor')} as a supplier` : ''}.`, { label: 'Open', run: () => openOne('quote', r.path) });
    },
  });
}

export function addOrder(m: View | null, from?: Quote, prefill: { vendor?: string } = {}): void {
  const vendors = m?.vendors.map((x) => x.name) ?? [];
  const projects = m?.projects.map((p) => p.name) ?? [];
  openRecordForm({
    title: from ? `Purchase order for ${from.vendor || from.name}` : 'New purchase order',
    line: from ? 'Its supplier, project and amount come from the quote.' : 'Followed from raised to paid.',
    ok: 'Add purchase order',
    fields: [
      { key: 'vendor', label: 'With', kind: 'vendor', options: vendors, required: true, value: from?.vendor ?? prefill.vendor ?? '' },
      { key: 'project', label: 'For project', kind: 'choice', options: ['', ...projects], own: true, value: from?.project ?? '' },
      { key: 'number', label: 'PO number', kind: 'text', placeholder: '4501' },
      { key: 'amount', label: 'Amount', kind: 'money', value: from?.amount !== null && from?.amount !== undefined ? String(from.amount) : '' },
      { key: 'raised', label: 'Raised', kind: 'date', value: todayIso() },
      { key: 'delivery', label: 'Delivery due', kind: 'date' },
      { key: 'status', label: 'Status', kind: 'choice', options: [...PO_STATUSES], value: 'Raised' },
    ],
    submit: async (v) => {
      const rel = await call<string>('add-order', { vendor: valueWords(v, 'vendor'), project: valueWords(v, 'project'), number: valueWords(v, 'number'), amount: valueNumber(v, 'amount'), raised: valueWords(v, 'raised') || null, delivery: valueWords(v, 'delivery') || null, status: valueWords(v, 'status'), ...(from ? { quotePath: from.path, quote: from.name } : {}) });
      void workDid(Promise.resolve(rel), `Added ${valueWords(v, 'number') ? `PO ${valueWords(v, 'number')}` : 'the purchase order'}.`, { label: 'Open', run: () => openOne('order', rel) });
    },
  });
}

export function addContract(m: View | null, prefill: { vendor?: string } = {}): void {
  const vendors = m?.vendors.map((x) => x.name) ?? [];
  const projects = m?.projects.map((p) => p.name) ?? [];
  openRecordForm({
    title: 'New contract',
    line: 'You are told before the day to give notice, and before it ends.',
    ok: 'Add contract',
    fields: [
      { key: 'vendor', label: 'With', kind: 'vendor', options: vendors, required: true, value: prefill.vendor ?? '' },
      { key: 'project', label: 'For project', kind: 'choice', options: ['', ...projects], own: true },
      { key: 'amount', label: 'Value', kind: 'money', hint: 'Each period (a year’s value for a yearly contract).' },
      { key: 'period', label: 'Charged', kind: 'choice', options: [...CONTRACT_PERIODS], value: 'Yearly' },
      { key: 'starts', label: 'Starts', kind: 'date' },
      { key: 'ends', label: 'Ends', kind: 'date' },
      { key: 'notice', label: 'Notice (days)', kind: 'number', placeholder: '30' },
      { key: 'renewal', label: 'At the end it', kind: 'choice', options: [...CONTRACT_RENEWALS], value: 'Ends' },
      { key: 'reference', label: 'Reference', kind: 'text', wide: true },
    ],
    submit: async (v) => {
      const rel = await call<string>('add-contract', { vendor: valueWords(v, 'vendor'), project: valueWords(v, 'project'), amount: valueNumber(v, 'amount'), period: valueWords(v, 'period'), starts: valueWords(v, 'starts') || null, ends: valueWords(v, 'ends') || null, noticeDays: valueNumber(v, 'notice'), renewal: valueWords(v, 'renewal'), reference: valueWords(v, 'reference') });
      void workDid(Promise.resolve(rel), `Added the contract with ${valueWords(v, 'vendor')}.`, { label: 'Open', run: () => openOne('contract', rel) });
    },
  });
}

export function extendQuote(q: Pick<Quote, 'path' | 'vendor' | 'validUntil'>): void {
  openRecordForm({
    title: `A new day for ${q.vendor ? `${q.vendor}’s quote` : 'the quote'}`,
    line: 'The day the supplier will hold the price until.',
    ok: 'Save the new day',
    fields: [{ key: 'valid', label: 'Valid until', kind: 'date', required: true, value: q.validUntil ?? '' }],
    submit: async (v) => {
      const day = valueWords(v, 'valid');
      await call('set-field', { kind: 'quote', path: q.path, field: 'valid_until', value: day });
      // A quote marked lapsed by hand is back on the table once it has a new day. Both writes land together
      // (9.2 uplift F114): when reviving fails, the new day is backed out rather than left on a lapsed quote.
      let revived = false;
      try {
        await call('set-field', { kind: 'quote', path: q.path, field: 'status', value: 'Received' });
        revived = true;
      } catch {
        revived = false;
      }
      if (!revived) {
        await call('set-field', { kind: 'quote', path: q.path, field: 'valid_until', value: q.validUntil ?? '' }).catch(() => null);
        throw new Error('The new day wouldn’t save. Nothing was changed.');
      }
      void workDid(Promise.resolve(''), `Good until ${dueWords(day, todayIso())}.`);
    },
  });
}

export async function acceptQuote(q: Quote): Promise<void> {
  const r = await workDid(call<{ words: string; others: { path: string; vendor: string; name: string }[] }>('accept-quote', q.path), (x) => x.words);
  if (!r || !r.others.length) return;
  // The others for its project stay as they are unless the person says.
  const names = r.others.map((o) => o.vendor || o.name);
  window.setTimeout(
    () =>
      void workDid(Promise.resolve(''), `${plural(r.others.length, 'other quote')} for ${q.project} ${r.others.length === 1 ? 'is' : 'are'} still open (${names.join(', ')}).`, {
        label: r.others.length === 1 ? 'Mark it declined' : 'Mark them declined',
        run: () => void workDid(call<string>('decline-quotes', r.others.map((o) => o.path))),
      }),
    400,
  );
}

export async function keepFile(path: string, name: string): Promise<void> {
  const files = await call<string[]>('pick-files', `Choose files to keep with ${name}`).catch(() => [] as string[]);
  if (!files.length) return;
  await workDid(call<string[]>('keep-files', path, files), (added) => (added.length ? `Kept ${plural(added.length, 'file')} with ${name}.` : 'Nothing was kept (the files were too big or not there).'));
}

export function vendorOptions(remindDays: number, currency: string, save: (p: { remindDays?: number; settings?: Record<string, string | number | boolean> }) => Promise<void>): void {
  openRecordForm({
    title: 'Reminders and currency',
    line: 'How far ahead you are told that a quote lapses, or a contract needs notice or ends.',
    ok: 'Save',
    fields: [
      { key: 'days', label: 'Days ahead', kind: 'number', value: String(remindDays), hint: 'This many days before each.' },
      { key: 'currency', label: 'Currency', kind: 'choice', options: [...new Set([currency, 'AUD', 'NZD', 'USD', 'EUR', 'GBP', 'SGD', 'AED'])], own: true, value: currency, hint: 'A quote in another currency keeps its own.' },
    ],
    submit: async (v) => {
      const cur = valueWords(v, 'currency').toUpperCase();
      if (cur && !/^[A-Z]{3}$/.test(cur)) throw new Error('A currency is three letters, like AUD or USD.');
      await save({ remindDays: valueNumber(v, 'days') ?? remindDays, settings: { currency: cur } });
    },
  });
}
