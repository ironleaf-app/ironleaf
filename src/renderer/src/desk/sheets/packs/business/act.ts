// What Business does: the forms for a release, a customer, a campaign, a support item, a website and a check of one.

import { CAMPAIGN_CHANNELS, CAMPAIGN_STATUSES, CUSTOMER_PERIODS, CUSTOMER_STATUSES, RELEASE_STATUSES, SUPPORT_CHANNELS, SUPPORT_PRIORITIES, WEBSITE_KINDS } from '../../../../../../shared/life-records';
import type { BusinessModel, SiteChecks, Website } from '../../../../../../shared/business';
import { openModule } from '../../../../state/modules';
import { workCall, workDid } from '../../../../state/workModules';
import { openRecordForm, valueWords } from '../../../../views/modules/RecordForm';
import { wrote } from '../pw/parts';

export type BusinessView = BusinessModel & { folder: string; siteChecks: Record<string, SiteChecks> };
export const call = <T,>(name: string, ...args: unknown[]) => workCall<T>('business', name, ...args);
export const openAt = (kind: string, rel: string) => openModule('business', `${kind}:${encodeURIComponent(rel)}`);
export const set = (kind: string, path: string, field: string) => (value: string) => wrote(call('set-field', { kind, path, field, value }));

export function newRelease(m: BusinessView | null): void {
  const products = [...new Set(m?.releases.map((r) => r.product).filter(Boolean) ?? [])];
  openRecordForm({
    title: 'Log a release',
    line: 'A version that went out, or is about to.',
    ok: 'Log it',
    fields: [
      { key: 'product', label: 'Product', kind: 'choice', options: ['', ...products], value: products[0] ?? '', own: true },
      { key: 'version', label: 'Version', kind: 'text', required: true, placeholder: '2.4.0' },
      { key: 'date', label: 'Day', kind: 'date' },
      { key: 'status', label: 'Status', kind: 'choice', options: [...RELEASE_STATUSES], value: 'Released' },
      { key: 'changes', label: 'What changed', kind: 'text', wide: true, placeholder: 'Faster search; New export; Fixed the login loop', hint: 'Put a ; between them. Add more on its page.' },
    ],
    submit: async (v) => {
      const product = valueWords(v, 'product');
      const version = valueWords(v, 'version');
      const rel = await call<string>('add-release', { name: product ? `${product} ${version}` : version, product, version, date: valueWords(v, 'date'), status: valueWords(v, 'status'), changes: valueWords(v, 'changes') });
      await workDid(Promise.resolve(rel), `Logged ${product ? `${product} ` : ''}${version}.`, { label: 'Open', run: () => openAt('release', rel) });
    },
  });
}

export function newCustomer(): void {
  openRecordForm({
    title: 'New customer',
    line: 'Someone who buys from you, or may.',
    ok: 'Add the customer',
    fields: [
      { key: 'name', label: 'Customer', kind: 'text', required: true, wide: true, placeholder: 'Harbour Cafe' },
      { key: 'contact', label: 'Contact', kind: 'text' },
      { key: 'email', label: 'Email', kind: 'text' },
      { key: 'plan', label: 'Plan', kind: 'text', placeholder: 'Pro' },
      { key: 'status', label: 'Status', kind: 'choice', options: [...CUSTOMER_STATUSES], value: 'Active' },
      { key: 'value', label: 'What they pay', kind: 'money' },
      { key: 'period', label: 'How often', kind: 'segment', options: [...CUSTOMER_PERIODS], value: 'Monthly' },
      { key: 'renews', label: 'Renews', kind: 'date' },
      { key: 'source', label: 'Came from', kind: 'text', placeholder: 'LinkedIn post' },
    ],
    submit: async (v) => {
      const rel = await call<string>('add-customer', Object.fromEntries(['name', 'contact', 'email', 'plan', 'status', 'value', 'period', 'renews', 'source'].map((k) => [k, valueWords(v, k)])));
      await workDid(Promise.resolve(rel), `Added ${valueWords(v, 'name')}.`, { label: 'Open', run: () => openAt('customer', rel) });
    },
  });
}

export function newCampaign(): void {
  openRecordForm({
    title: 'New campaign',
    line: 'Where it runs, when, and what it should do. Its posts go on its page.',
    ok: 'Add the campaign',
    fields: [
      { key: 'name', label: 'Campaign', kind: 'text', required: true, wide: true, placeholder: 'Spring launch' },
      { key: 'channel', label: 'Channel', kind: 'choice', options: [...CAMPAIGN_CHANNELS], value: 'LinkedIn' },
      { key: 'status', label: 'Status', kind: 'choice', options: [...CAMPAIGN_STATUSES], value: 'Idea' },
      { key: 'starts', label: 'Starts', kind: 'date' },
      { key: 'ends', label: 'Ends', kind: 'date' },
      { key: 'goal', label: 'Goal', kind: 'text', wide: true, placeholder: '20 trial sign-ups' },
      { key: 'budget', label: 'Budget', kind: 'money' },
    ],
    submit: async (v) => {
      const rel = await call<string>('add-campaign', Object.fromEntries(['name', 'channel', 'status', 'starts', 'ends', 'goal', 'budget'].map((k) => [k, valueWords(v, k)])));
      await workDid(Promise.resolve(rel), `Added the campaign ${valueWords(v, 'name')}.`, { label: 'Open', run: () => openAt('campaign', rel) });
    },
  });
}

export function newSupport(m: BusinessView | null, customer?: string): void {
  openRecordForm({
    title: 'New support item',
    line: 'A question or a problem, followed until it is solved.',
    ok: 'Add it',
    fields: [
      { key: 'name', label: 'In a few words', kind: 'text', required: true, wide: true, placeholder: 'Can’t sign in after the update' },
      { key: 'customer', label: 'Customer', kind: 'choice', options: ['', ...(m?.customers.map((c) => c.name) ?? [])], value: customer ?? '', own: true },
      { key: 'priority', label: 'Priority', kind: 'segment', options: [...SUPPORT_PRIORITIES], value: 'Normal' },
      { key: 'channel', label: 'Came by', kind: 'choice', options: [...SUPPORT_CHANNELS], value: 'Email' },
      { key: 'product', label: 'Product', kind: 'text' },
      { key: 'version', label: 'Version', kind: 'text' },
      { key: 'said', label: 'What they said', kind: 'text', wide: true },
    ],
    submit: async (v) => {
      const rel = await call<string>('add-support', Object.fromEntries(['name', 'customer', 'priority', 'channel', 'product', 'version', 'said'].map((k) => [k, valueWords(v, k)])));
      await workDid(Promise.resolve(rel), `Added ${valueWords(v, 'name')}.`, { label: 'Open', run: () => openAt('ticket', rel) });
    },
  });
}

export function newWebsite(): void {
  openRecordForm({
    title: 'New website',
    line: 'It can be checked for you, and you are told before its domain or certificate runs out.',
    ok: 'Add the site',
    fields: [
      { key: 'name', label: 'Name', kind: 'text', required: true, placeholder: 'Main site' },
      { key: 'url', label: 'Address', kind: 'text', placeholder: 'https://example.com' },
      { key: 'kind', label: 'Kind', kind: 'choice', options: [...WEBSITE_KINDS], value: 'Website' },
      { key: 'host', label: 'Hosted with', kind: 'text' },
      { key: 'domain_renews', label: 'Domain renews', kind: 'date' },
      { key: 'cert_expires', label: 'Certificate expires', kind: 'date' },
    ],
    submit: async (v) => {
      const rel = await call<string>('add-website', Object.fromEntries(['name', 'url', 'kind', 'host', 'domain_renews', 'cert_expires'].map((k) => [k, valueWords(v, k)])));
      await workDid(Promise.resolve(rel), `Added ${valueWords(v, 'name')}.`, { label: 'Open', run: () => openAt('website', rel) });
    },
  });
}

export function checkForm(w: Website): void {
  openRecordForm({
    title: `Check ${w.name}`,
    line: 'The day is today unless you change it.',
    ok: 'Note the check',
    fields: [
      { key: 'status', label: 'It was', kind: 'segment', options: ['Up', 'Slow', 'Down'], value: 'Up' },
      { key: 'response', label: 'Response', kind: 'text', placeholder: '320 ms' },
      { key: 'date', label: 'Day', kind: 'date' },
      { key: 'note', label: 'Note', kind: 'text', wide: true },
    ],
    submit: async (v) => {
      await workDid(call<string>('add-check', w.path, { status: valueWords(v, 'status'), response: valueWords(v, 'response'), date: valueWords(v, 'date'), note: valueWords(v, 'note') }));
    },
  });
}
