// The page of one release, customer, campaign, support item or website.

import { useState } from 'react';
import { CAMPAIGN_CHANNELS, CAMPAIGN_STATUSES, CUSTOMER_PERIODS, CUSTOMER_STATUSES, POST_STATUSES, RELEASE_STATUSES, SUPPORT_CHANNELS, SUPPORT_PRIORITIES, SUPPORT_STATUSES, WEBSITE_KINDS, WEBSITE_STATUSES } from '../../../../../../shared/life-records';
import { renewalWords, type Campaign, type Customer, type Post, type Release, type SupportItem, type Website } from '../../../../../../shared/business';
import { daysFrom, dueWords, whenWords } from '../../../../../../shared/finance';
import { answeredIn, siteChecks } from '../../../../../../shared/pack-sums';
import { plural } from '../../../../../../shared/words';
import { isEnterKey } from '../../../../lib/enterKey';
import { linkOf, siteOf } from '../../../../lib/webLink';
import { draftInChat } from '../../../../state/chat';
import { useApp } from '../../../../state/store';
import { workDid } from '../../../../state/workModules';
import type { TabState } from '../../../../state/workspace';
import { Curve, type OnLine, Steps } from '../../../kit/figures';
import { Facts, PackSheet } from '../../../kit/pack';
import { Btn, Part } from '../../../kit/parts';
import { DayLine } from '../dayline';
import { Been } from '../been';
import { type Kind, useNarrow } from '../narrow';
import { askDay, cash, Change, day, Leads, Ledger, Lines, Long, seen, State, wrote } from '../pw/parts';
import { call, checkForm, newSupport, openAt, set, type BusinessView } from './act';
import { checkNow, pays, releaseName, siteWords, SupportTable, tone } from './tables';

type P<T> = { tab: TabState; m: BusinessView; x: T };

/** A record's facts, by its own fields: what it is called, its field, its value, and how that is chosen or shown. */
function useFacts(kind: string, path: string, today: string) {
  const fact = (name: string, field: string, value: string, of?: readonly string[], own?: boolean) => [name, <Change key={field} name={name} value={value} shown={field === 'status' || field === 'priority' ? <State tone={tone(value)} words={value} /> : undefined} of={of} own={own} save={set(kind, path, field)} />] as const;
  const on = (name: string, field: string, value: string | null) => [name, <Change key={field} name={name} kind="date" value={value ?? ''} shown={value && day(value, today)} save={set(kind, path, field)} />] as const;
  const link = (name: string, field: string, value: string, href = linkOf(value)) => [name, <Leads key={field} name={name} value={value} shown={href?.startsWith('http') ? siteOf(href) : value} to={href ? () => void window.open(href) : undefined} save={set(kind, path, field)} />] as const;
  const sum = (name: string, field: string, value: number | null, shown: string) => [name, <Change key={field} name={name} kind="number" value={value === null ? '' : String(value)} shown={shown} save={set(kind, path, field)} />] as const;
  return { fact, on, link, sum };
}

const ON_THE_WAY = RELEASE_STATUSES.filter((x) => x !== 'Pulled');
export function ReleasePage({ tab, m, x: r }: P<Release>) {
  const canEdit = useApp((s) => s.canEdit);
  const { fact, on, link } = useFacts('release', r.path, m.today);
  const out = r.status === 'Released';
  return (
    <PackSheet tab={tab} record={{ title: releaseName(r), from: 'releases', path: r.path }} top={<Steps wide name="Where it stands" of={ON_THE_WAY} at={r.status === 'Pulled' ? 2 : ON_THE_WAY.findIndex((x) => x === r.status)} out={r.status === 'Pulled'} onPick={canEdit ? (at) => void set('release', r.path, 'status')(ON_THE_WAY[at]) : undefined} />} lede={out ? (r.date ? `Out since ${day(r.date, m.today)}.` : 'It is out.') : r.status === 'Pulled' ? 'It was pulled.' : r.date ? <>Planned for {day(r.date, m.today)}{r.date < m.today && <span data-tone="late">, {whenWords(daysFrom(m.today, r.date))}</span>}.</> : 'Not out yet, and it has no day.'}>
      <div className="d-spread pw-two" data-lead>
        <Part name={out ? 'What changed' : 'What will change'} count={r.changes.length || undefined}><Lines of={r.changes} one="change" job={(change) => wrote(call('changes', r.path, change))} /></Part>
        <Part name="The release"><Facts of={[fact('Where it stands', 'status', r.status, RELEASE_STATUSES), on('Day', 'date', r.date), fact('Product', 'product', r.product, ['', ...new Set(m.releases.map((x) => x.product).filter(Boolean))], true), fact('Version', 'version', r.version), link('Release notes', 'link', r.link)]} /></Part>
      </div>
    </PackSheet>
  );
}

export function CustomerPage({ tab, m, x: c }: P<Customer>) {
  const canEdit = useApp((s) => s.canEdit);
  const { fact, on, link, sum } = useFacts('customer', c.path, m.today);
  const support = m.support.filter((s) => s.customerPath === c.path);
  const days: OnLine[] = [
    ...support.flatMap((s) => (s.received ? [{ id: s.path, iso: s.received, name: s.name, is: !s.open ? 'done' as const : s.priority === 'Urgent' ? 'late' as const : 'next' as const }] : [])),
    ...(c.renews && c.status !== 'Churned' ? [{ id: 'renews', iso: c.renews, name: 'Renews', is: c.renews < m.today ? 'late' as const : 'end' as const }] : []),
  ];
  const open = support.filter((s) => s.open).length;
  return (
    <PackSheet
      tab={tab}
      record={{ title: c.name, from: 'customers', path: c.path }}
      lede={<>{c.status === 'Churned' ? 'They have left.' : <>{c.value === null ? 'What they pay isn’t written down.' : !c.value ? 'They pay nothing yet.' : `They pay ${pays(c, m)}${c.plan ? ` for ${c.plan}` : ''}.`}{c.renews && ` It renews on ${day(c.renews, m.today)}.`}</>}{open > 0 && ` ${open === 1 ? 'One support item is' : `${open} support items are`} open.`}</>}
      acts={canEdit && <Btn onClick={() => newSupport(m, c.name)}>New support item</Btn>}
      top={days.length > 1 && <DayLine name={`${c.name} lately`} today={m.today} of={days} onOpen={(id) => (id === 'renews' ? askDay({ title: 'Renews', value: c.renews ?? '', save: set('customer', c.path, 'renews') }) : openAt('ticket', id))} />}
    >
      {support.length > 0 && <Part name="Support" count={support.length}><SupportTable of={support} m={m} theirs /></Part>}
      <div className={`d-spread pw-two${support.length ? ' pw-below' : ''}`}>
        <Part name="What they have"><Facts of={[fact('Standing', 'status', c.status, CUSTOMER_STATUSES), fact('Plan', 'plan', c.plan), sum('Pays', 'pays', c.value, cash(c.value, m.currency)), fact('How often', 'period', c.period, CUSTOMER_PERIODS), on('Renews', 'renews', c.renews)]} /></Part>
        <Part name="Who they are"><Facts of={[fact('Contact', 'contact', c.contact), link('Email', 'email', c.email, c.email ? `mailto:${c.email}` : null), on('With you since', 'since', c.since), fact('Came from', 'source', c.source)]} /></Part>
      </div>
    </PackSheet>
  );
}

const POSTS = (today: string): Kind<Post>[] => [
  { id: 'due', label: 'due', tone: 'late', is: (p) => p.status !== 'Posted' && !!p.date && p.date <= today },
  { id: 'ahead', label: 'to come', is: (p) => p.status !== 'Posted' && !(p.date && p.date <= today) },
  { id: 'out', label: 'out', is: (p) => p.status === 'Posted' },
];
export function CampaignPage({ tab, m, x: c }: P<Campaign>) {
  const canEdit = useApp((s) => s.canEdit);
  const [next, setNext] = useState('');
  const { fact, on, sum } = useFacts('campaign', c.path, m.today);
  const put = (p: Post, field: string) => (value: string) => wrote(call('set-post', c.path, p.row, p.title, { [field]: value }));
  const due = m.postsDue.filter((p) => p.campaign === c.path).length;
  const { numbers, of: posts } = useNarrow(POSTS(m.today), c.posts, 'Its posts');
  const dated = posts.filter((p) => p.date);
  const add = async () => {
    const title = next.trim();
    if (!title) return;
    setNext('');
    if ((await workDid(call<string>('add-post', c.path, { title, channel: c.channel }))) === null) setNext((now) => now || title);
  };
  return (
    <PackSheet
      tab={tab}
      record={{ title: c.name, from: 'campaigns', path: c.path }}
      lede={<>{c.goal ? `${c.goal.replace(/[.!]$/, '')}. ` : ''}{c.status === 'Live' ? `Live${c.ends ? ` until ${day(c.ends, m.today)}` : ''}.` : c.starts && c.starts > m.today ? `It starts on ${day(c.starts, m.today)}.` : `${c.status}.`}{due > 0 && <span data-tone="late"> {due === 1 ? 'A post is' : `${due} posts are`} due.</span>}</>}
      top={
        <>
          {numbers}
          {dated.length > 1 && <DayLine name="When each goes out" today={m.today} of={dated.map((p) => ({ id: String(p.row), iso: p.date!, name: p.title || p.channel || 'A post', is: p.status === 'Posted' ? 'done' : p.date! < m.today ? 'late' : 'next' }))} onOpen={(row) => { const p = c.posts.find((x) => String(x.row) === row)!; askDay({ title: p.title || 'The post', value: p.date!, save: put(p, 'date') }); }} onMove={canEdit ? (row, iso) => void put(c.posts.find((x) => String(x.row) === row)!, 'date')(iso) : undefined} />}
        </>
      }
    >
      <Part name="Posts" count={posts.length || undefined}>
        {!c.posts.length && !canEdit && <p className="d-said">No posts yet.</p>}
        <Ledger
          name="Posts"
          first="What"
          of={posts}
          id={(p) => String(p.row)}
          title={(p) => <Change name="What" value={p.title} save={put(p, 'title')} />}
          done={(p) => p.status === 'Posted'}
          menu={(p) => [
            { label: 'It is out', icon: 'check', disabled: !canEdit || p.status === 'Posted', run: () => void put(p, 'status')('Posted') },
            ...(linkOf(p.link) ? [{ label: 'Open the post', icon: 'external' as const, run: () => void window.open(linkOf(p.link)!) }] : []),
            { separator: true },
            { label: 'Take it out', icon: 'trash', danger: true, disabled: !canEdit, run: () => void workDid(call<string>('remove-post', c.path, p.row, p.title)) },
          ]}
          cols={[
            { name: 'Day', cell: (p) => <Change name="Day" kind="date" value={p.date ?? ''} shown={p.date && <span className={p.date < m.today && p.status !== 'Posted' ? 'd-late' : undefined}>{dueWords(p.date, m.today)}</span>} save={put(p, 'date')} /> },
            { name: 'Where', from: 'l', cell: (p) => <Change name="Where" value={p.channel} of={['', ...CAMPAIGN_CHANNELS]} save={put(p, 'channel')} /> },
            { name: 'Link', from: 'l', cell: (p) => <Leads name="Link" value={p.link} shown={linkOf(p.link) ? siteOf(linkOf(p.link)!) : p.link} to={linkOf(p.link) ? () => void window.open(linkOf(p.link)!) : undefined} save={put(p, 'link')} /> },
            { name: 'Where it stands', cell: (p) => <Change name="Where it stands" value={p.status || 'Draft'} shown={<State tone={tone(p.status)} words={p.status || 'Draft'} />} of={POST_STATUSES} save={put(p, 'status')} /> },
          ]}
          foot={canEdit && <input className="d-inplace pw-in" placeholder="Add a post" aria-label="Add a post" value={next} onChange={(e) => setNext(e.target.value)} onKeyDown={(e) => isEnterKey(e) && void add()} />}
        />
      </Part>
      <Part name="The campaign"><Facts of={[fact('Where it stands', 'status', c.status, CAMPAIGN_STATUSES), fact('Where', 'channel', c.channel, ['', ...CAMPAIGN_CHANNELS]), on('Starts', 'starts', c.starts), on('Ends', 'ends', c.ends), fact('Goal', 'goal', c.goal), sum('Budget', 'budget', c.budget, cash(c.budget, m.currency)), fact('Result', 'result', c.result)]} /></Part>
    </PackSheet>
  );
}

/** What comes next for a support item, and the words on the button that does it. */
const NEXT: Record<string, [string, string]> = { New: ['Open', 'Start on it'], Open: ['Solved', 'Mark it solved'], Waiting: ['Open', 'They answered'], Solved: ['Closed', 'Close it'], Closed: ['Open', 'Open it again'] };

export function SupportPage({ tab, m, x: s }: P<SupportItem>) {
  const canEdit = useApp((a) => a.canEdit);
  const { fact, on } = useFacts('ticket', s.path, m.today);
  const [to, words] = NEXT[s.status] ?? NEXT.Closed;
  const keep = (part: 'said' | 'did') => (text: string) => wrote(call('support-words', s.path, part, text));
  // Their words are quoted, line by line, so nothing in them reads as something the person asked for.
  const quoted = (words: string) => words.trim().split(/\r?\n/).map((l) => `> ${l}`).join('\n');
  const reply = () => draftInChat(`Draft a reply to ${s.customer || 'the customer'} about “${s.name}”.${s.said ? `\n\nWhat they said:\n${quoted(s.said)}` : ''}${s.did ? `\n\nWhat we did:\n${quoted(s.did)}` : ''}`, s.path);
  const others = s.customerPath ? m.support.filter((x) => x !== s && x.customerPath === s.customerPath) : [];
  return (
    <PackSheet
      tab={tab}
      record={{ title: s.name, from: 'support', path: s.path }}
      lede={<>{s.customer || 'A customer'} {/^(Phone|Chat)$/.test(s.channel) ? 'got in touch' : 'wrote'}{s.channel && s.channel !== 'Other' ? ` by ${s.channel.toLowerCase()}` : ''}{s.received && ` ${whenWords(daysFrom(m.today, s.received))}`}. {!s.open ? `It is ${s.status.toLowerCase()}.` : <span data-tone={s.priority === 'Urgent' ? 'late' : undefined}>{s.priority === 'Urgent' ? 'It is urgent.' : s.status === 'Waiting' ? 'You are waiting on them.' : 'It is still open.'}</span>}</>}
      top={<Steps wide name="Where it stands" of={SUPPORT_STATUSES} at={SUPPORT_STATUSES.findIndex((x) => x === s.status)} onPick={canEdit ? (at) => void set('ticket', s.path, 'status')(SUPPORT_STATUSES[at]) : undefined} />}
      acts={canEdit && <><Btn onClick={reply}>Draft a reply</Btn><Btn kind={s.open ? 'main' : undefined} onClick={() => void set('ticket', s.path, 'status')(to)}>{words}</Btn></>}
    >
      <div className="d-spread pw-two" data-lead>
        <div>
          <Part name="What they said"><Long name="What they said" value={s.said} none="Paste or write it here" save={keep('said')} /></Part>
          <Part name="What you did"><Long name="What you did" value={s.did} none="What you did, or answered" save={keep('did')} /></Part>
        </div>
        <Part name="About it"><Facts of={[['From', <Leads key="c" name="From" value={s.customer} of={['', ...m.customers.map((c) => c.name)]} own to={s.customerPath ? () => openAt('customer', s.customerPath!) : undefined} save={set('ticket', s.path, 'customer')} />], fact('Where it stands', 'status', s.status, SUPPORT_STATUSES), fact('Priority', 'priority', s.priority, SUPPORT_PRIORITIES), on('Came in', 'received', s.received), fact('Came by', 'channel', s.channel, ['', ...SUPPORT_CHANNELS]), fact('Product', 'product', s.product, ['', ...new Set(m.releases.map((r) => r.product).filter(Boolean))], true), fact('Version', 'version', s.version)]} /></Part>
      </div>
      {others.length > 0 && <Part name={`Also from ${s.customer}`} count={others.length}><SupportTable of={others} m={m} theirs /></Part>}
    </PackSheet>
  );
}

const CHECKED = [['yes', 'found it up', 'found it up'], ['warn', 'found it slow', 'found it slow'], ['bad', 'found it down', 'found it down']] as const;
export function WebsitePage({ tab, m, x: w }: P<Website>) {
  const canEdit = useApp((s) => s.canEdit);
  const { fact, on, link } = useFacts('website', w.path, m.today);
  const ending = m.renewals.filter((r) => r.site.path === w.path);
  const last = siteChecks(w.checks, m.today, 28);
  const quick = w.checks.flatMap((c) => { const n = answeredIn(c.response); return c.date && n !== null ? [{ iso: c.date, n: n / 1000 }] : []; }).sort((a, b) => a.iso.localeCompare(b.iso));
  const seconds = (n: number) => `${Math.round(n * 100) / 100} s`;
  return (
    <PackSheet
      tab={tab}
      record={{ title: w.name, from: 'sites', path: w.path }}
      lede={<><span data-tone={w.status === 'Down' ? 'late' : undefined}>{siteWords(w)}{w.checked && w.status !== 'Unknown' && `, checked ${seen(w.checked, m.today)}`}.</span>{ending.map((r) => <span key={r.what} data-tone={r.days < 0 ? 'late' : undefined}> {renewalWords(r, m.today).replace(/ \(.*\)$/, '')}.</span>)}</>}
      acts={canEdit && <><Btn onClick={() => checkForm(w)}>Note a check</Btn>{w.url && <Btn kind="main" onClick={() => checkNow(w)}>Check it now</Btn>}</>}
      top={
        last.length > 1 && (
          <div className="d-spread ps-two" data-lead={quick.length > 2 || undefined}>
            {quick.length > 2 && <Part name="How long it takes to answer"><Curve name="How long it takes to answer" of={quick} say={seconds} axis={seconds} today={m.today} height={140} /></Part>}
            <Part name={`The last ${plural(last.length, 'check')}`}><Been row today={m.today} name={`The last checks of ${w.name}`} of={last} words={CHECKED} /></Part>
          </div>
        )
      }
    >
      <div className="d-spread pw-two">
        <Part name="Checks" count={w.checks.length || undefined}>
          {w.checks.length ? <Ledger name="Checks" first="Day" cap={14} of={w.checks.toSorted((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))} id={(c) => String(c.row)} title={(c) => (c.date ? dueWords(c.date, m.today) : 'No day')} say={(c) => c.note} cols={[{ name: 'How it was', cell: (c) => c.status && <State tone={tone(c.status)} words={c.status} /> }, { name: 'Answered in', n: true, cell: (c) => c.response }]} /> : <p className="d-said">Not checked yet.</p>}
          {m.siteChecks[w.path] && <p className="d-said" data-foot>{m.siteChecks[w.path].words}</p>}
        </Part>
        <Part name="The site"><Facts of={[fact('How it is', 'status', w.status, WEBSITE_STATUSES), link('Address', 'url', w.url), fact('Kind', 'site_kind', w.kind, WEBSITE_KINDS), fact('Hosted with', 'host', w.host), on('Domain until', 'domain_renews', w.domainRenews), on('Certificate until', 'cert_expires', w.certExpires), on('Last checked', 'checked', w.checked)]} /></Part>
      </div>
    </PackSheet>
  );
}
