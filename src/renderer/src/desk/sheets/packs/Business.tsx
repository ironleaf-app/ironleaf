// Business: a business of your own. What needs you this week, who pays you and what, each release and what changed,
// campaigns with their posts, support until it is solved, and whether the websites are up.

import { useMemo } from 'react';
import { BUSINESS_EDITABLE, businessRecords, businessSectionViews } from '../../../../../shared/business';
import { CAMPAIGN_STATUSES } from '../../../../../shared/life-records';
import { isProjectProps } from '../../../../../shared/project-file';
import { addLink } from '../../../../../shared/relation-links';
import { projectsInRoom } from '../../../../../shared/room-links';
import { dueWords } from '../../../../../shared/finance';
import { addDays } from '../../../../../shared/hub';
import { cameIn } from '../../../../../shared/pack-sums';
import { joinNames, plural } from '../../../../../shared/words';
import type { MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { usePartOn } from '../../../state/modules';
import { setProp } from '../../../state/savedViews';
import { useApp } from '../../../state/store';
import { useWork } from '../../../state/workModules';
import { setRecordCurrency } from '../../../views/workspace/recordParts';
import { Bars, dayShort } from '../../kit/figures';
import { LIST_KEYS, PackSheet, PackStart } from '../../kit/pack';
import { Btn, None, Part, Row, Rows, Wait } from '../../kit/parts';
import type { SheetProps } from '../../sheet';
import { DayLine } from './dayline';
import { cap } from '../today/Line';
import { many } from '../today/say';
import { newCampaign, newCustomer, newRelease, newSupport, newWebsite, openAt, set, type BusinessView } from './business/act';
import { CampaignPage, CustomerPage, ReleasePage, SupportPage, WebsitePage } from './business/pages';
import { CAMPAIGNS, CampaignTable, CUSTOMERS, CustomerTable, releaseName, RELEASES, ReleaseTable, SiteTable, SUPPORT, SupportTable, WEBSITES } from './business/tables';
import { DuePost, Week } from './business/Week';
import { useNarrow } from './narrow';
import { cash, Gone, place } from './pw/parts';
import { Records, Ways } from './pw/Records';

export function BusinessPack({ tab }: SheetProps) {
  const { data: m, error, refreshing } = useWork<BusinessView>('business');
  const canEdit = useApp((s) => s.canEdit);
  const supportOn = usePartOn('business', 'support');
  const sitesOn = usePartOn('business', 'sites');
  const records = useMemo(() => (m ? businessRecords(m) : []), [m]);
  const projects = useApp((s) => s.notes).filter((n) => isProjectProps(n.props)).map((n) => ({ path: n.path, title: n.title, props: n.props ?? {} }));
  const mine = projectsInRoom(projects, 'business');
  const narrowCustomers = useNarrow(CUSTOMERS, m?.customers ?? []);
  const narrowSupport = useNarrow(SUPPORT, m?.support ?? []);
  const narrowReleases = useNarrow(m ? RELEASES(m) : [], m?.releases ?? []);
  const narrowCampaigns = useNarrow(m ? CAMPAIGNS(m) : [], m?.campaigns ?? []);
  const narrowSites = useNarrow(m ? WEBSITES(m) : [], m?.websites ?? []);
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
  const dated = narrowReleases.of.filter((r) => r.date);
  const [back, on] = [addDays(m.today, -60), addDays(m.today, 400)];
  const runs = narrowSites.of.flatMap((w) => ([['domain', w.domainRenews], ['certificate', w.certExpires]] as const).flatMap(([what, iso]) => (iso && iso > back && iso < on ? [{ id: `${w.path}|${what}`, iso, name: `${w.name}: ${what}`, is: iso < m.today ? 'late' as const : 'next' as const }] : [])));
  const shown = narrowSupport.on ? narrowSupport.of : m.openSupport;
  const solved = m.support.filter((s) => !s.open);
  const came = cameIn(m.support.map((s) => s.received), m.today);
  return (
    <PackSheet
      tab={tab}
      here={here}
      parts={parts}
      menu={menu}
      lede={<Says m={m} here={here} support={supportOn} sites={sitesOn} />}
      acts={canEdit && <Btn kind="main" onClick={add}>{name}</Btn>}
      keys={here !== 'overview' && LIST_KEYS}
      top={
        here === 'customers' ? narrowCustomers.numbers : here === 'support' ? narrowSupport.numbers : here === 'sites' ? <>{narrowSites.numbers}{runs.length > 1 && <DayLine name="What runs out" today={m.today} of={runs} onOpen={(id) => openAt('website', id.split('|')[0])} />}</> : here === 'campaigns' ? narrowCampaigns.numbers : here === 'releases' && (
          <>
            {narrowReleases.numbers}
            {dated.length > 1 && <DayLine name="When each went out" today={m.today} of={dated.map((r) => ({ id: r.path, iso: r.date!, name: releaseName(r), is: r.status === 'Released' ? 'done' : r.date! < m.today ? 'late' : 'next' }))} onOpen={(path) => openAt('release', path)} onMove={canEdit ? (path, iso) => void set('release', path, 'date')(iso) : undefined} />}
          </>
        )
      }
    >
      {here === 'overview' ? (
        <>
          <Week m={m} support={supportOn} sites={sitesOn} />
          {mine.length > 0 && <Part name="Projects" count={mine.length}><Rows name="Projects">{mine.map((p) => <Row key={p.path} name={p.title} onOpen={(e) => A.openPath(p.path, { where: A.whereOf(e) })} />)}</Rows></Part>}
        </>
      ) : here === 'customers' ? (
        <Ways name="Customers" count={narrowCustomers.of.length} made={made} full={full}>{m.customers.length ? <CustomerTable of={narrowCustomers.of} m={m} /> : <p className="d-said">No customers yet.</p>}</Ways>
      ) : here === 'support' ? (
        <div>
          {came.filter((w) => w.n).length > 2 && !narrowSupport.on && <Part name="What came in each week"><Bars name="What came in each week" say={(n) => plural(n, 'item')} short={(n) => (n ? String(n) : '')} height={96} of={came.map((w) => ({ id: w.id, label: dayShort(w.id), n: w.n, part: w.part }))} /></Part>}
          <Part name={narrowSupport.on === 'done' ? 'Solved and closed' : 'Open'} count={shown.length || undefined}>{shown.length ? <SupportTable of={shown} m={m} /> : <p className="d-said">{m.support.length ? 'Nothing is open.' : 'Nothing has come in.'}</p>}</Part>
          {!narrowSupport.on && solved.length > 0 && <Part name="Solved and closed" count={solved.length}><SupportTable of={solved} m={m} /></Part>}
        </div>
      ) : here === 'releases' ? (
        <Ways name="Releases" count={narrowReleases.of.length} made={made} full={full}>{m.releases.length ? <ReleaseTable of={narrowReleases.of} m={m} /> : <p className="d-said">No releases yet.</p>}</Ways>
      ) : here === 'campaigns' ? (
        <div>
          {m.postsDue.length > 0 && <Part name="Posts due" count={m.postsDue.length}><Rows name="Posts due">{m.postsDue.map((p) => <DuePost key={`${p.campaign}${p.row}`} p={p} m={m} />)}</Rows></Part>}
          <Ways name="Campaigns" count={narrowCampaigns.of.length} made={made} full={full}>{m.campaigns.length ? <CampaignTable of={narrowCampaigns.of} m={m} /> : <p className="d-said">No campaigns yet.</p>}</Ways>
        </div>
      ) : (
        <Part name="Websites" count={narrowSites.of.length || undefined}>{m.websites.length ? <SiteTable of={narrowSites.of} m={m} /> : <p className="d-said">No websites yet. Once its address is here, a site is checked each day.</p>}</Part>
      )}
    </PackSheet>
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
    const slow = m.websites.filter((w) => w.status === 'Slow');
    return <>{off}{slow.length > 0 && ` ${joinNames(slow.map((w) => w.name))} ${slow.length === 1 ? 'is' : 'are'} slow to answer.`}{!off && !slow.length && (m.websites.length > unknown ? 'Every site checked was up.' : 'None have been checked yet.')}</>;
  }
  return <>{off} {support && asks} {money || (!m.customers.length ? '' : 'Nobody is paying yet.')}</>;
}
