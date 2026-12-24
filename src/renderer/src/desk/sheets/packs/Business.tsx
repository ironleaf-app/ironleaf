// Business: a business of your own. What needs you this week, who pays you and what, each release and what changed,
// campaigns with their posts, support until it is solved, and whether the websites are up.

import { useMemo, useState } from 'react';
import { BUSINESS_EDITABLE, businessRecords, businessSectionViews, businessWeek, renewalWords, type Post } from '../../../../../shared/business';
import { CAMPAIGN_STATUSES } from '../../../../../shared/life-records';
import { isProjectProps } from '../../../../../shared/project-file';
import { addLink } from '../../../../../shared/relation-links';
import { projectsInRoom } from '../../../../../shared/room-links';
import { dueWords, whenWords } from '../../../../../shared/finance';
import { joinNames } from '../../../../../shared/words';
import type { MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { usePartOn } from '../../../state/modules';
import { setProp } from '../../../state/savedViews';
import { useApp } from '../../../state/store';
import { useWork } from '../../../state/workModules';
import { setRecordCurrency } from '../../../views/workspace/recordParts';
import { PackSheet, PackStart } from '../../kit/pack';
import { Btn, None, Part, Pick, Row, Rows, Wait } from '../../kit/parts';
import type { SheetProps } from '../../sheet';
import { cap } from '../today/Line';
import { many } from '../today/say';
import { call, newCampaign, newCustomer, newRelease, newSupport, newWebsite, openAt, type BusinessView } from './business/act';
import { CampaignPage, CustomerPage, ReleasePage, SupportPage, WebsitePage } from './business/pages';
import { CampaignTable, CustomerTable, releaseName, ReleaseTable, SiteTable, SupportTable } from './business/tables';
import { cash, Gone, place, wrote } from './pw/parts';
import { Records, Ways } from './pw/Records';

export function BusinessPack({ tab }: SheetProps) {
  const { data: m, error, refreshing } = useWork<BusinessView>('business');
  const canEdit = useApp((s) => s.canEdit);
  const supportOn = usePartOn('business', 'support');
  const sitesOn = usePartOn('business', 'sites');
  const records = useMemo(() => (m ? businessRecords(m) : []), [m]);
  const projects = useApp((s) => s.notes).filter((n) => isProjectProps(n.props)).map((n) => ({ path: n.path, title: n.title, props: n.props ?? {} }));
  const mine = projectsInRoom(projects, 'business');
  const at = place(tab);
  const parts = [
    { id: 'overview', label: 'This week' },
    { id: 'customers', label: 'Customers', count: m?.customers.length || undefined },
    supportOn && { id: 'support', label: 'Support', count: m?.openSupport.length || undefined },
    { id: 'releases', label: 'Release log', count: m?.releases.length || undefined },
    { id: 'campaigns', label: 'Campaigns', count: m?.campaigns.length || undefined },
    sitesOn && { id: 'sites', label: 'Website health', count: m?.websites.length || undefined },
  ].filter((x) => !!x);
  const here = parts.some((p) => p.id === at.part) ? at.part : 'overview';
  if (!m) return <PackSheet tab={tab} parts={at.kind ? [] : parts} here={here}>{error ? <None title="Your business couldn’t be read.">{error}</None> : <Wait />}</PackSheet>;
  setRecordCurrency(m.currency);
  if (at.kind) {
    const same = (x: { path: string }) => x.path === at.key;
    const it = { tab, m, key: at.key };
    const [release, customer, campaign, ticket, website] = [m.releases.find(same), m.customers.find(same), m.campaigns.find(same), m.support.find(same), m.websites.find(same)];
    if (release) return <ReleasePage {...it} x={release} />;
    if (customer) return <CustomerPage {...it} x={customer} />;
    if (campaign) return <CampaignPage {...it} x={campaign} />;
    if (ticket) return <SupportPage {...it} x={ticket} />;
    if (website) return <WebsitePage {...it} x={website} />;
    return <Gone tab={tab} opening={refreshing} all="This week" />;
  }

  const adds: Record<string, [string, () => void]> = { customers: ['New customer', newCustomer], support: ['New support item', () => newSupport(m)], releases: ['Log a release', () => newRelease(m)], campaigns: ['New campaign', newCampaign], sites: ['New website', newWebsite] };
  const menu = (): MenuItem[] => [
    ...parts.slice(1).map((p) => ({ label: adds[p.id][0], icon: ({ customers: 'person', support: 'chat', releases: 'flag', campaigns: 'bolt', sites: 'globe' } as const)[p.id as 'sites'], disabled: !canEdit, run: adds[p.id][1] })),
    { separator: true },
    ...(mine.length < projects.length ? [{ label: 'Put a project here', icon: 'briefcase' as const, disabled: !canEdit, submenu: projects.filter((p) => !mine.includes(p)).map((p) => ({ label: p.title, run: () => void setProp(p.path, 'rooms', addLink(p.props.rooms ?? null, 'Business')) })) }] : []),
    { label: 'Show the folder', icon: 'folder', run: () => A.revealInExplorer(m.folder) },
  ];
  if (here === 'overview' && !m.releases.length && !m.customers.length && !m.campaigns.length && !m.support.length && !m.websites.length)
    return (
      <PackSheet tab={tab} parts={parts} menu={menu}>
        <PackStart
          id="business"
          title="Who pays you, and what they need."
          line="Customers with what they pay, each release and what changed, campaigns and their posts, and support until it is solved."
          starters={[
            { title: 'Add a customer', line: 'What they pay, and when it renews.', run: newCustomer },
            { title: 'Log a release', line: 'What changed, and when it went out.', run: () => newRelease(m) },
            { title: 'Plan a campaign', line: 'Its posts, each on its day.', run: newCampaign },
            ...(supportOn ? [{ title: 'Log a support item', line: 'A question or a problem, until it is solved.', run: () => newSupport(m) }] : []),
          ]}
        />
      </PackSheet>
    );
  const made = businessSectionViews(here);
  const full = (i: number) => <Records key={`${here}${i}`} pack="business" views={[{ key: `${here}:${i}`, first: made[i] }]} records={records} editable={(r) => BUSINESS_EDITABLE[r.kind] ?? []} open={(r) => r.path && openAt(r.kind, r.path)} />;
  const [name, add] = adds[here] ?? adds.customers;
  return (
    <PackSheet tab={tab} here={here} parts={parts} menu={menu} lede={<Says m={m} here={here} support={supportOn} sites={sitesOn} />} acts={canEdit && <Btn kind="main" onClick={add}>{name}</Btn>}>
      {here === 'overview' ? (
        <>
          <Week m={m} support={supportOn} sites={sitesOn} />
          {mine.length > 0 && <Part name="Projects" count={mine.length}><Rows name="Projects">{mine.map((p) => <Row key={p.path} name={p.title} onOpen={(e) => A.openPath(p.path, { where: A.whereOf(e) })} />)}</Rows></Part>}
        </>
      ) : here === 'customers' ? (
        <Ways name="Customers" count={m.customers.length} made={made} full={full}>{m.customers.length ? <CustomerTable of={m.customers} m={m} /> : <p className="d-said">No customers yet.</p>}</Ways>
      ) : here === 'support' ? (
        <Support m={m} />
      ) : here === 'releases' ? (
        <Ways name="Releases" count={m.releases.length} made={made} full={full}>{m.releases.length ? <ReleaseTable of={m.releases} m={m} /> : <p className="d-said">No releases yet.</p>}</Ways>
      ) : here === 'campaigns' ? (
        <>
          {m.postsDue.length > 0 && <Part name="Posts due" count={m.postsDue.length}><Rows name="Posts due">{m.postsDue.map((p) => <DuePost key={`${p.campaign}${p.row}`} p={p} m={m} />)}</Rows></Part>}
          <Ways name="Campaigns" count={m.campaigns.length} made={made} full={full}>{m.campaigns.length ? <CampaignTable of={m.campaigns} m={m} /> : <p className="d-said">No campaigns yet.</p>}</Ways>
        </>
      ) : (
        <Part name="Websites" count={m.websites.length || undefined}>{m.websites.length ? <SiteTable of={m.websites} m={m} /> : <p className="d-said">No websites yet. Once its address is here, a site is checked each day.</p>}</Part>
      )}
    </PackSheet>
  );
}

function DuePost({ p, m }: { p: Post; m: BusinessView }) {
  const canEdit = useApp((s) => s.canEdit);
  return <Row name={`Post “${p.title || 'a post'}”`} say={[p.campaignName, p.channel].filter(Boolean).join(', ')} aside={p.date === m.today ? 'Today' : p.date && dueWords(p.date, m.today)} late={!!p.date && p.date < m.today} onOpen={() => openAt('campaign', p.campaign)} acts={canEdit && <Btn onClick={() => void wrote(call('set-post', p.campaign, p.row, p.title, { status: 'Posted' }))}>It is out</Btn>} />;
}

const SHOW = { open: 'Open', waiting: 'Waiting on them', done: 'Solved and closed', all: 'All of them' };
function Support({ m }: { m: BusinessView }) {
  const [show, setShow] = useState<keyof typeof SHOW>('open');
  const of = { open: m.openSupport.filter((s) => s.status !== 'Waiting'), waiting: m.openSupport.filter((s) => s.status === 'Waiting'), done: m.support.filter((s) => !s.open), all: m.support };
  return (
    <Part name={SHOW[show]} count={of[show].length || undefined} acts={<Pick name="Which to show" menu={() => (Object.keys(SHOW) as (keyof typeof SHOW)[]).map((id) => ({ label: SHOW[id], hint: String(of[id].length), checked: id === show, run: () => setShow(id) }))}>{SHOW[show]}</Pick>}>
      {of[show].length ? <SupportTable of={of[show]} m={m} /> : <p className="d-said">{show === 'open' && m.support.length ? 'Nothing is open.' : 'Nothing here.'}</p>}
    </Part>
  );
}

/** What needs you, then what went out or is being built, and who renews next. */
function Week({ m, support, sites }: { m: BusinessView; support: boolean; sites: boolean }) {
  const week = businessWeek(m);
  const down = sites ? week.sitesDown : [];
  const open = support ? m.openSupport.filter((s) => s.status !== 'Waiting') : [];
  const ending = sites ? m.renewals : [];
  const releases = [...m.releases.filter((r) => r.status === 'Planned' || r.status === 'In progress'), ...week.releases.filter((r) => r.status === 'Released')];
  const renewing = m.customers.filter((c) => c.status === 'Active' && c.renewsDays !== null && c.renewsDays >= 0 && c.renewsDays <= 30).sort((a, b) => a.renewsDays! - b.renewsDays!);
  const count = down.length + open.length + ending.length + m.postsDue.length;
  return (
    <>
      <Part name="Needs you" count={count || undefined}>
        {count ? (
          <Rows name="Needs you">
            {down.map((w) => <Row key={w.path} name={`${w.name} is down`} aside={w.checked && dueWords(w.checked, m.today)} late onOpen={() => openAt('website', w.path)} />)}
            {open.map((s) => <Row key={s.path} name={s.name} say={[s.customer, s.product].filter(Boolean).join(', ')} facts={s.priority !== 'Normal' && s.priority !== 'Low' ? s.priority : undefined} aside={s.received && whenWords(-(s.age ?? 0))} late={s.priority === 'Urgent'} onOpen={() => openAt('ticket', s.path)} />)}
            {m.postsDue.map((p) => <DuePost key={`${p.campaign}${p.row}`} p={p} m={m} />)}
            {ending.map((r) => <Row key={`${r.site.path}${r.what}`} name={`${r.site.name}: ${renewalWords(r, m.today).replace(/ \(.*\)$/, '').replace(/^./, (c) => c.toLowerCase())}`} aside={dueWords(r.date, m.today)} late={r.days < 0} onOpen={() => openAt('website', r.site.path)} />)}
          </Rows>
        ) : (
          <p className="d-said">Nothing does.</p>
        )}
      </Part>
      {releases.length > 0 && <Part name="Releases" count={releases.length}><ReleaseTable of={releases} m={m} /></Part>}
      {renewing.length > 0 && <Part name="Renewing this month" count={renewing.length}><CustomerTable of={renewing} m={m} /></Part>}
    </>
  );
}

function Says({ m, here, support, sites }: { m: BusinessView; here: string; support: boolean; sites: boolean }) {
  const active = m.customers.filter((c) => c.status === 'Active').length;
  const trying = m.customers.filter((c) => c.status === 'Trial').length;
  const down = sites ? m.websites.filter((w) => w.status === 'Down') : [];
  const open = m.openSupport.filter((s) => s.status !== 'Waiting');
  const urgent = open.filter((s) => s.priority === 'Urgent').length;
  const money = active > 0 && `${cap(many(active))} ${active === 1 ? 'customer brings' : 'customers bring'} in ${cash(Math.round(m.monthly), m.currency)} a month.`;
  const asks = open.length > 0 && <span data-tone={urgent ? 'late' : undefined}>{cap(many(open.length))} support {open.length === 1 ? 'item is' : 'items are'} open{urgent ? `, ${urgent === open.length ? (urgent === 1 ? 'and it is' : 'all') : `${many(urgent)} of them`} urgent` : ''}.</span>;
  const off = down.length > 0 && <span data-tone="late">{joinNames(down.map((w) => w.name))} {down.length === 1 ? 'is' : 'are'} down.</span>;
  if (here === 'customers') return <>{money || 'Nobody is paying yet.'}{trying > 0 && ` ${cap(many(trying))} ${trying === 1 ? 'is' : 'are'} trying it.`}</>;
  if (here === 'support') return <>{asks || 'Nothing is open.'}</>;
  if (here === 'releases') {
    const [last, next] = [m.releases.find((r) => r.status === 'Released'), m.releases.find((r) => r.status === 'In progress') ?? m.releases.find((r) => r.status === 'Planned')];
    return <>{last && `${releaseName(last)} is out${last.date ? `, since ${dueWords(last.date, m.today)}` : ''}.`}{next && ` ${releaseName(next)} is ${next.status.toLowerCase()}.`}</>;
  }
  if (here === 'campaigns') {
    const live = m.campaigns.filter((c) => c.status === CAMPAIGN_STATUSES[2]);
    return <>{live.length ? `${joinNames(live.map((c) => c.name))} ${live.length === 1 ? 'is' : 'are'} live.` : 'None are live.'}{m.postsDue.length > 0 && <span data-tone="late"> {cap(many(m.postsDue.length))} {m.postsDue.length === 1 ? 'post is' : 'posts are'} due.</span>}</>;
  }
  if (here === 'sites') {
    const unknown = m.websites.filter((w) => w.status === 'Unknown').length;
    return <>{off || (m.websites.length > unknown ? 'Every site checked was up.' : 'None have been checked yet.')}</>;
  }
  return <>{off} {support && asks} {money || (!m.customers.length ? '' : 'Nobody is paying yet.')}</>;
}
