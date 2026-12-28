// Releases, customers, campaigns, support and websites as ruled tables.

import { CAMPAIGN_STATUSES, CUSTOMER_STATUSES, RELEASE_STATUSES, SUPPORT_PRIORITIES, SUPPORT_STATUSES, WEBSITE_STATUSES } from '../../../../../../shared/life-records';
import type { Campaign, Customer, Release, SupportItem, Website } from '../../../../../../shared/business';
import { dueWords, whenWords } from '../../../../../../shared/finance';
import { checkedWords } from '../../../../../../shared/pack-dates';
import { answeredIn, siteChecks } from '../../../../../../shared/pack-sums';
import { plural } from '../../../../../../shared/words';
import type { MenuItem } from '../../../../components/Menu';
import { linkOf, siteOf } from '../../../../lib/webLink';
import * as A from '../../../../state/actions';
import { showError, useApp } from '../../../../state/store';
import { workDid } from '../../../../state/workModules';
import { Bricks, Life, LifeDays, lifeOver, type Stands, Squares, Steps, Trail } from '../../../kit/figures';
import { Drawn, Goes } from '../ledger';
import type { Kind } from '../narrow';
import { cash, Change, Ledger, seen, State, When } from '../pw/parts';
import { call, checkForm, openAt, set, type BusinessView } from './act';

/** Only what is going badly or may is coloured so: what is planned or being built is just not out yet. */
export const tone = (s: string): Stands | undefined =>
  /^(released|solved|closed|done|posted)$/i.test(s) ? 'done' : /^(up|active|live|open|in progress|scheduled)$/i.test(s) ? 'ok' : /^(slow|high)$/i.test(s) ? 'warn' : /^(waiting|paused)$/i.test(s) ? 'hold' : /^(down|urgent|pulled)$/i.test(s) ? 'bad' : undefined;
export const releaseName = (r: Release) => [r.product, r.version].filter(Boolean).join(' ');
export const pays = (c: Customer, m: BusinessView) => (c.value === null ? '' : !c.value ? 'Nothing yet' : `${cash(c.value, m.currency)}${{ Monthly: ' a month', Yearly: ' a year', Once: ' once' }[c.period] ?? ''}`);
export const siteWords = (w: Website) => (w.status === 'Unknown' ? 'Not checked yet' : w.status);
export const checkNow = (w: Website) => void workDid(call<string>('site-check', w.path));

const noteMenu = (path: string, canEdit: boolean): MenuItem[] => [
  { label: 'Open its note', icon: 'notes', run: () => A.openPath(path, { where: 'tab' }) },
  { separator: true },
  { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(path).catch(showError) },
];
const Where = ({ kind, x, of, words = x.status, name = 'Where it stands' }: { kind: string; x: { path: string; status: string }; of: readonly string[]; words?: string; name?: string }) => <Change name={name} value={x.status} shown={<State tone={tone(x.status)} words={words} />} of={of} save={set(kind, x.path, 'status')} />;

export const RELEASES = (m: BusinessView): Kind<Release>[] => [
  { id: 'building', label: 'being built', is: (r) => r.status === 'In progress' },
  { id: 'planned', label: 'planned', is: (r) => r.status === 'Planned' },
  { id: 'out', label: `out in ${m.today.slice(0, 4)}`, is: (r) => r.status === 'Released' && !!r.date?.startsWith(m.today.slice(0, 4)) },
  { id: 'pulled', label: 'pulled', tone: 'late', is: (r) => r.status === 'Pulled' },
];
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
      past={(r) => r.status === 'Pulled'}
      near={(r) => r.path}
      open={(r) => openAt('release', r.path)}
      menu={(r) => noteMenu(r.path, canEdit)}
      w="minmax(170px, 3fr)"
      cols={[
        { name: 'Changes', n: true, from: 'm', under: false, w: 'max-content', by: (r) => r.changes.length, cell: (r) => r.changes.length || '' },
        { name: 'Day', w: 'minmax(110px, max-content)', by: (r) => r.date, cell: (r) => <Change name="Day" kind="date" value={r.date ?? ''} shown={r.date && (/^(Released|Pulled)$/.test(r.status) ? dueWords(r.date, m.today) : <When iso={r.date} today={m.today} />)} save={set('release', r.path, 'date')} /> },
        { name: 'Where it stands', w: 'minmax(120px, max-content)', by: (r) => r.status, cell: (r) => <Where kind="release" x={r} of={RELEASE_STATUSES} /> },
      ]}
    />
  );
}

export const CUSTOMERS: readonly Kind<Customer>[] = [
  { id: 'active', label: 'paying you', is: (c) => c.status === 'Active' },
  { id: 'trial', label: 'trying it', is: (c) => c.status === 'Trial' },
  { id: 'lead', label: 'may buy', is: (c) => c.status === 'Lead' },
  { id: 'renews', label: 'renewing soon', tone: 'soon', is: (c) => c.status === 'Active' && c.renewsDays !== null && c.renewsDays >= 0 && c.renewsDays <= 30 },
  { id: 'asks', label: 'waiting on an answer', is: (c) => c.openSupport > 0 },
  { id: 'left', label: 'have left', one: 'has left', is: (c) => c.status === 'Churned' },
];
export function CustomerTable({ of, m }: { of: Customer[]; m: BusinessView }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <Ledger
      name="Customers"
      first="Customer"
      of={of}
      id={(c) => c.path}
      title={(c) => c.name}
      say={(c) => [c.plan, c.contact]}
      past={(c) => c.status === 'Churned'}
      near={(c) => c.path}
      open={(c) => openAt('customer', c.path)}
      menu={(c) => noteMenu(c.path, canEdit)}
      cols={[
        { name: 'Standing', w: 'minmax(96px, 1fr)', by: (c) => c.status, cell: (c) => <Where name="Standing" kind="customer" x={c} of={CUSTOMER_STATUSES} words={c.status === 'Churned' ? 'Left' : c.status} /> },
        { name: 'With you since', from: 'l', under: 'since', by: (c) => c.since, cell: (c) => <Change name="With you since" kind="date" value={c.since ?? ''} shown={c.since && dueWords(c.since, m.today)} save={set('customer', c.path, 'since')} /> },
        { name: 'Renews', from: 'm', under: 'renews', by: (c) => c.renews, cell: (c) => <Change name="Renews" kind="date" value={c.renews ?? ''} shown={c.renews && dueWords(c.renews, m.today)} none={c.status === 'Churned' ? 'No' : undefined} save={set('customer', c.path, 'renews')} /> },
        ...(of.some((c) => c.openSupport) ? [{ name: 'Support open', n: true, from: 'l' as const, under: (c: Customer) => `${plural(c.openSupport, 'support item')} open`, by: (c: Customer) => c.openSupport || null, cell: (c: Customer) => c.openSupport || '' }] : []),
        { name: 'Pays', n: true, w: 'minmax(110px, max-content)', by: (c) => c.monthly || c.value, cell: (c) => <Change name="Pays" kind="number" value={c.value === null ? '' : String(c.value)} shown={pays(c, m)} save={set('customer', c.path, 'pays')} /> },
      ]}
    />
  );
}

export const SUPPORT: readonly Kind<SupportItem>[] = [
  { id: 'urgent', label: 'urgent', tone: 'late', is: (s) => s.open && s.priority === 'Urgent' },
  { id: 'open', label: 'open', is: (s) => s.open && s.status !== 'Waiting' },
  { id: 'waiting', label: 'waiting on them', is: (s) => s.open && s.status === 'Waiting' },
  { id: 'done', label: 'solved and closed', is: (s) => !s.open },
];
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
      near={(s) => s.path}
      open={(s) => openAt('ticket', s.path)}
      menu={(s) => noteMenu(s.path, canEdit)}
      cols={[
        ...(theirs ? [] : [{ name: 'From', by: (s: SupportItem) => s.customer, cell: (s: SupportItem) => (s.customerPath ? <Goes onClick={() => openAt('customer', s.customerPath!)}>{s.customer}</Goes> : s.customer) }]),
        { name: 'Came in', from: 'm', under: 'came in', w: 'minmax(96px, max-content)', by: (s) => s.received, cell: (s) => s.received && (s.open ? whenWords(-(s.age ?? 0)) : dueWords(s.received, m.today)) },
        { name: 'Priority', from: 'l', by: (s) => SUPPORT_PRIORITIES.findIndex((p) => p === s.priority), cell: (s) => <Change name="Priority" value={s.priority} shown={<State tone={tone(s.priority)} words={s.priority} />} of={SUPPORT_PRIORITIES} save={set('ticket', s.path, 'priority')} /> },
        { name: 'Where it stands', w: 'minmax(150px, max-content)', by: (s) => SUPPORT_STATUSES.findIndex((p) => p === s.status), cell: (s) => (
          <span className="pk-line">
            <Drawn><Steps of={SUPPORT_STATUSES} at={SUPPORT_STATUSES.findIndex((p) => p === s.status)} name={`Where “${s.name}” stands`} onPick={canEdit ? (at) => void set('ticket', s.path, 'status')(SUPPORT_STATUSES[at]) : undefined} /></Drawn>
            {s.status === 'Waiting' ? 'Waiting on them' : s.status}
          </span>
        ) },
      ]}
    />
  );
}

export const CAMPAIGNS = (m: BusinessView): Kind<Campaign>[] => [
  { id: 'due', label: 'with a post due', tone: 'late', is: (c) => m.postsDue.some((p) => p.campaign === c.path) },
  { id: 'live', label: 'live', is: (c) => c.status === 'Live' },
  { id: 'next', label: 'planned', is: (c) => /^(Planned|Idea)$/.test(c.status) },
  { id: 'done', label: 'done', is: (c) => /^(Done|Dropped)$/.test(c.status) },
];
/** A campaign's posts, a mark for each: out, late, still to come. */
const PostsOut = ({ c, today }: { c: Campaign; today: string }) => {
  const [out, late] = [c.posts.filter((p) => p.status === 'Posted').length, c.posts.filter((p) => p.status !== 'Posted' && !!p.date && p.date < today).length];
  return c.posts.length > 0 && <span className="pk-line"><Bricks done={out} late={late} open={c.posts.length - out - late} />{out ? `${out} of ${c.posts.length} out` : plural(c.posts.length, 'post')}</span>;
};
export function CampaignTable({ of, m }: { of: Campaign[]; m: BusinessView }) {
  const canEdit = useApp((s) => s.canEdit);
  const dated = of.filter((c) => c.starts || c.ends).map((c) => ({ from: c.starts, to: c.ends ?? c.starts }));
  const over = lifeOver(dated, m.today, 200, 400);
  return (
    <Ledger
      name="Campaigns"
      first="Campaign"
      of={of}
      id={(c) => c.path}
      title={(c) => c.name}
      say={(c) => [c.channel, c.goal]}
      past={(c) => /^(Done|Dropped)$/.test(c.status)}
      near={(c) => c.path}
      open={(c) => openAt('campaign', c.path)}
      menu={(c) => noteMenu(c.path, canEdit)}
      cols={[
        ...(dated.length ? [{ name: 'When', under: false as const, from: 'm' as const, w: 'minmax(170px, 1.6fr)', by: (c: Campaign) => c.starts, head: <LifeDays today={m.today} over={over} />, cell: (c: Campaign) => (c.starts || c.ends) && <Life from={c.starts} to={c.ends ?? c.starts} today={m.today} over={over} tone={c.status === 'Live' ? 'ok' : 'none'} name={[c.starts && `From ${dueWords(c.starts, m.today)}`, c.ends && `until ${dueWords(c.ends, m.today)}`].filter(Boolean).join(' ')} /> }] : []),
        { name: 'Posts', w: 'minmax(130px, 1.1fr)', by: (c) => c.posts.length, cell: (c) => <PostsOut c={c} today={m.today} /> },
        { name: 'Ends', from: 'l', under: 'ends', w: 'minmax(96px, max-content)', by: (c) => c.ends, cell: (c) => <Change name="Ends" kind="date" value={c.ends ?? ''} shown={c.ends && dueWords(c.ends, m.today)} save={set('campaign', c.path, 'ends')} /> },
        { name: 'Where it stands', w: 'minmax(110px, max-content)', by: (c) => c.status, cell: (c) => <Where kind="campaign" x={c} of={CAMPAIGN_STATUSES} /> },
      ]}
    />
  );
}

export const WEBSITES = (m: BusinessView): Kind<Website>[] => [
  { id: 'down', label: 'down', tone: 'late', is: (w) => w.status === 'Down' },
  { id: 'slow', label: 'slow', tone: 'soon', is: (w) => w.status === 'Slow' },
  { id: 'ends', label: 'with something running out', tone: 'soon', is: (w) => m.renewals.some((r) => r.site.path === w.path) },
  { id: 'up', label: 'up', is: (w) => w.status === 'Up' },
  { id: 'unknown', label: 'not checked yet', is: (w) => w.status === 'Unknown' },
];
export function SiteTable({ of, m }: { of: Website[]; m: BusinessView }) {
  const canEdit = useApp((s) => s.canEdit);
  const runsOut = (w: Website, what: 'domain' | 'certificate') => {
    const iso = what === 'domain' ? w.domainRenews : w.certExpires;
    return iso && (iso <= m.today ? <span className="d-late">Ended {dueWords(iso, m.today)}</span> : dueWords(iso, m.today));
  };
  const quick = (w: Website) => w.checks.filter((c) => c.date).sort((a, b) => a.date!.localeCompare(b.date!)).slice(-14).map((c) => answeredIn(c.response));
  return (
    <Ledger
      name="Websites"
      first="Website"
      of={of}
      id={(w) => w.path}
      title={(w) => w.name}
      say={(w) => linkOf(w.url) && siteOf(linkOf(w.url)!)}
      near={(w) => w.path}
      open={(w) => openAt('website', w.path)}
      menu={(w) => [
        { label: 'Check it now', icon: 'refresh', disabled: !canEdit || !w.url, run: () => checkNow(w) },
        { label: 'Note a check of your own', icon: 'check', disabled: !canEdit, run: () => checkForm(w) },
        ...(linkOf(w.url) ? [{ label: 'Open it in your browser', icon: 'external' as const, run: () => void window.open(linkOf(w.url)!) }] : []),
        ...noteMenu(w.path, canEdit),
      ]}
      cols={[
        { name: 'How it is', w: 'minmax(110px, 1fr)', by: (w) => w.status, cell: (w) => <Where name="How it is" kind="website" x={w} of={WEBSITE_STATUSES} words={siteWords(w)} /> },
        ...(of.some((w) => w.checks.length) ? [{ name: 'The last checks', w: 'max-content', cell: (w: Website) => w.checks.length > 0 && <Squares row size={12} today={m.today} name={`The last checks of ${w.name}`} of={siteChecks(w.checks, m.today)} /> }] : []),
        ...(of.some((w) => quick(w).filter((n) => n !== null).length > 2) ? [{ name: 'How quick', from: 'l' as const, under: false as const, w: 'max-content', cell: (w: Website) => <Trail width={104} of={quick(w)} name={`How long ${w.name} took to answer, the last ${plural(quick(w).length, 'check')}`} /> }] : []),
        { name: 'Checked', from: 'xl', under: (w) => w.checked && `checked ${seen(w.checked, m.today)}`, by: (w) => w.checked, cell: (w) => (w.checked ? checkedWords(w.checked, m.today) : 'Never') },
        { name: 'Domain until', from: 'm', under: 'domain until', by: (w) => w.domainRenews, cell: (w) => runsOut(w, 'domain') },
        { name: 'Certificate until', from: 'm', w: 'minmax(126px, 1fr)', under: 'certificate until', by: (w) => w.certExpires, cell: (w) => runsOut(w, 'certificate') },
      ]}
    />
  );
}
