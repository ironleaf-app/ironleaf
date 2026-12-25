// Releases, customers, campaigns, support and websites as ruled tables.

import { CAMPAIGN_STATUSES, CUSTOMER_STATUSES, RELEASE_STATUSES, SUPPORT_PRIORITIES, SUPPORT_STATUSES, WEBSITE_STATUSES } from '../../../../../../shared/life-records';
import type { Campaign, Customer, Release, SupportItem, Website } from '../../../../../../shared/business';
import { dueWords } from '../../../../../../shared/finance';
import { checkedWords } from '../../../../../../shared/pack-dates';
import type { MenuItem } from '../../../../components/Menu';
import { linkOf, siteOf } from '../../../../lib/webLink';
import * as A from '../../../../state/actions';
import { showError, useApp } from '../../../../state/store';
import { workDid } from '../../../../state/workModules';
import { cash, Change, Ledger, State, When } from '../pw/parts';
import { call, checkForm, openAt, set, type BusinessView } from './act';

export const tone = (s: string): 'ok' | 'warn' | 'bad' | undefined => (/^(up|released|active|live|solved|closed|done|posted)$/i.test(s) ? 'ok' : /^(slow|waiting|trial|paused|planned|in progress|scheduled|high)$/i.test(s) ? 'warn' : /^(down|urgent|pulled|dropped)$/i.test(s) ? 'bad' : undefined);
export const releaseName = (r: Release) => [r.product, r.version].filter(Boolean).join(' ');
export const pays = (c: Customer, m: BusinessView) => (c.value === null ? '' : `${cash(c.value, m.currency)}${{ Monthly: ' a month', Yearly: ' a year', Once: ' once' }[c.period] ?? ''}`);
export const siteWords = (w: Website) => (w.status === 'Unknown' ? 'Not checked yet' : w.status);
export const checkNow = (w: Website) => void workDid(call<string>('site-check', w.path));

const noteMenu = (path: string, canEdit: boolean): MenuItem[] => [
  { label: 'Open its note', icon: 'notes', run: () => A.openPath(path, { where: 'tab' }) },
  { separator: true },
  { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(path).catch(showError) },
];
const Stands = ({ kind, x, of, words = x.status, name = 'Where it stands' }: { kind: string; x: { path: string; status: string }; of: readonly string[]; words?: string; name?: string }) => <Change name={name} value={x.status} shown={<State tone={tone(x.status)} words={words} />} of={of} save={set(kind, x.path, 'status')} />;

export function ReleaseTable({ of, m }: { of: Release[]; m: BusinessView }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <Ledger
      name="Releases"
      first="Release"
      of={of}
      id={(r) => r.path}
      title={releaseName}
      say={(r) => r.changes.slice(0, 4).join('; ') + (r.changes.length > 4 ? `; and ${r.changes.length - 4} more` : '')}
      open={(r) => openAt('release', r.path)}
      menu={(r) => noteMenu(r.path, canEdit)}
      cols={[
        { name: 'Day', cell: (r) => <Change name="Day" kind="date" value={r.date ?? ''} shown={r.date && (r.status === 'Released' ? dueWords(r.date, m.today) : <When iso={r.date} today={m.today} />)} save={set('release', r.path, 'date')} /> },
        { name: 'Where it stands', cell: (r) => <Stands kind="release" x={r} of={RELEASE_STATUSES} /> },
      ]}
    />
  );
}

export function CustomerTable({ of, m }: { of: Customer[]; m: BusinessView }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <Ledger
      name="Customers"
      first="Customer"
      of={of}
      id={(c) => c.path}
      title={(c) => c.name}
      say={(c) => [c.plan, c.contact].filter(Boolean).join(', ')}
      done={(c) => c.status === 'Churned'}
      open={(c) => openAt('customer', c.path)}
      menu={(c) => noteMenu(c.path, canEdit)}
      cols={[
        { name: 'Standing', cell: (c) => <Stands name="Standing" kind="customer" x={c} of={CUSTOMER_STATUSES} words={c.status === 'Churned' ? 'Left' : c.status} /> },
        { name: 'Renews', wide: true, cell: (c) => <Change name="Renews" kind="date" value={c.renews ?? ''} shown={c.renews && dueWords(c.renews, m.today)} none={c.status === 'Churned' ? 'No' : undefined} save={set('customer', c.path, 'renews')} /> },
        { name: 'Pays', n: true, cell: (c) => <Change name="Pays" kind="number" value={c.value === null ? '' : String(c.value)} shown={pays(c, m)} save={set('customer', c.path, 'pays')} /> },
      ]}
    />
  );
}

export function SupportTable({ of, m, theirs }: { of: SupportItem[]; m: BusinessView; theirs?: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <Ledger
      name="Support"
      first="What it is"
      of={of}
      id={(s) => s.path}
      title={(s) => s.name}
      say={(s) => [s.product, s.version].filter(Boolean).join(' ')}
      done={(s) => !s.open}
      open={(s) => openAt('ticket', s.path)}
      menu={(s) => noteMenu(s.path, canEdit)}
      cols={[
        ...(theirs ? [] : [{ name: 'From', cell: (s: SupportItem) => (s.customerPath ? <button type="button" className="d-who" onClick={() => openAt('customer', s.customerPath!)}>{s.customer}</button> : s.customer) }]),
        { name: 'Came in', wide: true, cell: (s) => s.received && dueWords(s.received, m.today) },
        { name: 'Priority', cell: (s) => <Change name="Priority" value={s.priority} shown={<State tone={tone(s.priority)} words={s.priority} />} of={SUPPORT_PRIORITIES} save={set('ticket', s.path, 'priority')} /> },
        { name: 'Where it stands', cell: (s) => <Stands kind="ticket" x={s} of={SUPPORT_STATUSES} words={s.status === 'Waiting' ? 'Waiting on them' : s.status} /> },
      ]}
    />
  );
}

export function CampaignTable({ of, m }: { of: Campaign[]; m: BusinessView }) {
  const canEdit = useApp((s) => s.canEdit);
  const posted = (c: Campaign) => c.posts.filter((p) => p.status === 'Posted').length;
  return (
    <Ledger
      name="Campaigns"
      first="Campaign"
      of={of}
      id={(c) => c.path}
      title={(c) => c.name}
      say={(c) => c.goal}
      done={(c) => /^(Done|Dropped)$/.test(c.status)}
      open={(c) => openAt('campaign', c.path)}
      menu={(c) => noteMenu(c.path, canEdit)}
      cols={[
        { name: 'Where', wide: true, cell: (c) => c.channel },
        { name: 'When', cell: (c) => [c.starts, c.ends !== c.starts && c.ends].map((d) => d && dueWords(d, m.today)).filter(Boolean).join(' to ') },
        { name: 'Posts out', wide: true, cell: (c) => (c.posts.length ? `${posted(c)} of ${c.posts.length}` : '') },
        { name: 'Where it stands', cell: (c) => <Stands kind="campaign" x={c} of={CAMPAIGN_STATUSES} /> },
      ]}
    />
  );
}

export function SiteTable({ of, m }: { of: Website[]; m: BusinessView }) {
  const canEdit = useApp((s) => s.canEdit);
  const runsOut = (w: Website, what: 'domain' | 'certificate') => {
    const iso = what === 'domain' ? w.domainRenews : w.certExpires;
    return iso && (iso <= m.today ? <span className="d-late">Ended {dueWords(iso, m.today)}</span> : dueWords(iso, m.today));
  };
  return (
    <Ledger
      name="Websites"
      first="Website"
      of={of}
      id={(w) => w.path}
      title={(w) => w.name}
      say={(w) => linkOf(w.url) && siteOf(linkOf(w.url)!)}
      open={(w) => openAt('website', w.path)}
      menu={(w) => [
        { label: 'Check it now', icon: 'refresh', disabled: !canEdit || !w.url, run: () => checkNow(w) },
        { label: 'Note a check of your own', icon: 'check', disabled: !canEdit, run: () => checkForm(w) },
        ...(linkOf(w.url) ? [{ label: 'Open it in your browser', icon: 'external' as const, run: () => void window.open(linkOf(w.url)!) }] : []),
        ...noteMenu(w.path, canEdit),
      ]}
      cols={[
        { name: 'How it is', cell: (w) => <Stands name="How it is" kind="website" x={w} of={WEBSITE_STATUSES} words={siteWords(w)} /> },
        { name: 'Checked', wide: true, cell: (w) => (w.checked ? checkedWords(w.checked, m.today) : 'Never') },
        { name: 'Domain until', cell: (w) => runsOut(w, 'domain') },
        { name: 'Certificate until', cell: (w) => runsOut(w, 'certificate') },
      ]}
    />
  );
}
