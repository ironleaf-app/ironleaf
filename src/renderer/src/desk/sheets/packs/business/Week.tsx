// This week in the business: what needs you, what is coming up on which day, and who brings in what.

import { useState } from 'react';
import { businessWeek, renewalWords, type Post } from '../../../../../../shared/business';
import { dueWords, whenWords } from '../../../../../../shared/finance';
import { useApp } from '../../../../state/store';
import { Lines, type OnLine } from '../../../kit/figures';
import { LIST_KEYS, Numbers } from '../../../kit/pack';
import { Btn, Keys, Part, Row, Rows } from '../../../kit/parts';
import { DayLine } from '../dayline';
import { dollars, wrote } from '../pw/parts';
import { call, openAt, type BusinessView } from './act';
import { CustomerTable, releaseName, ReleaseTable } from './tables';

export function DuePost({ p, m }: { p: Post; m: BusinessView }) {
  const canEdit = useApp((s) => s.canEdit);
  return <Row name={`Post “${p.title || 'a post'}”`} say={[p.campaignName, p.channel].filter(Boolean).join(', ')} aside={p.date === m.today ? 'Today' : p.date && dueWords(p.date, m.today)} late={!!p.date && p.date < m.today} onOpen={() => openAt('campaign', p.campaign)} acts={canEdit && <Btn onClick={() => void wrote(call('set-post', p.campaign, p.row, p.title, { status: 'Posted' }))}>It is out</Btn>} />;
}

type Which = '' | 'money' | 'down' | 'support' | 'posts' | 'ends';
export function Week({ m, support, sites }: { m: BusinessView; support: boolean; sites: boolean }) {
  const [which, setWhich] = useState<Which>('');
  const week = businessWeek(m);
  const down = sites ? week.sitesDown : [];
  const open = support ? m.openSupport.filter((s) => s.status !== 'Waiting') : [];
  const ending = sites ? m.renewals : [];
  const releases = [...m.releases.filter((r) => r.status === 'Planned' || r.status === 'In progress'), ...week.releases.filter((r) => r.status === 'Released')].sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999'));
  const paying = m.customers.filter((c) => c.status === 'Active' && c.monthly > 0).sort((a, b) => b.monthly - a.monthly);
  const renewing = m.customers.filter((c) => c.status === 'Active' && c.renewsDays !== null && c.renewsDays >= 0 && c.renewsDays <= 30).sort((a, b) => a.renewsDays! - b.renewsDays!);
  const has = { money: paying.length > 0, down: down.length > 0, support: open.length > 0, posts: m.postsDue.length > 0, ends: ending.length > 0 };
  const at = which && has[which] ? which : '';
  const shows = (id: Which) => !at || at === id;
  const count = down.length + open.length + ending.length + m.postsDue.length;
  const day = (id: string, iso: string | null, name: string, done?: boolean): OnLine[] => (iso ? [{ id, iso, name, is: done ? 'done' : iso < m.today ? 'late' : 'next' }] : []);
  const ahead = [
    ...releases.flatMap((r) => day(`release ${r.path}`, r.date, `${releaseName(r)} ${r.status === 'Released' ? 'went out' : 'goes out'}`, r.status === 'Released')),
    ...m.campaigns.filter((c) => c.status === 'Live' || c.status === 'Planned').flatMap((c) => c.posts.filter((p) => p.status !== 'Posted').flatMap((p) => day(`campaign ${c.path}`, p.date, p.title || c.name))),
    ...renewing.flatMap((c) => day(`customer ${c.path}`, c.renews, `${c.name} renews`)),
    ...ending.flatMap((r) => day(`website ${r.site.path}`, r.date, `${r.site.name}: ${r.what}`)),
  ];
  return (
    <>
      <div className="pk-top">
        <Numbers<Which>
          name="This week"
          value={at || undefined}
          onChange={(id) => setWhich(id === which ? '' : id)}
          of={[
            has.money && { id: 'money', n: dollars(m.monthly, m.currency), label: 'comes in each month' },
            has.down && { id: 'down', n: down.length, label: down.length === 1 ? 'website down' : 'websites down', tone: 'late' },
            has.support && { id: 'support', n: open.length, label: open.length === 1 ? 'support item open' : 'support items open', tone: open.some((s) => s.priority === 'Urgent') ? 'late' : undefined },
            has.posts && { id: 'posts', n: m.postsDue.length, label: m.postsDue.length === 1 ? 'post due' : 'posts due', tone: 'late' },
            has.ends && { id: 'ends', n: ending.length, label: 'running out', tone: 'soon' },
          ]}
        />
        {!at && ahead.length > 1 && <DayLine name="What is coming up" today={m.today} of={ahead} onOpen={(id) => { const [kind, ...path] = id.split(' '); openAt(kind, path.join(' ')); }} />}
      </div>
      {at === 'money' ? (
        <Part name="Who pays you" count={paying.length}><CustomerTable of={paying} m={m} /></Part>
      ) : (
        <div>
          <div className="d-spread ps-two" data-lead>
            <Part name="Needs you" count={(at ? { down, support: open, posts: m.postsDue, ends: ending }[at].length : count) || undefined}>
              {count ? (
                <Rows name="Needs you">
                  {shows('down') && down.map((w) => <Row key={w.path} name={`${w.name} is down`} aside={w.checked && dueWords(w.checked, m.today)} late onOpen={() => openAt('website', w.path)} />)}
                  {shows('support') && open.map((s) => <Row key={s.path} name={s.name} say={[s.customer, s.product].filter(Boolean).join(', ')} facts={s.priority !== 'Normal' && s.priority !== 'Low' ? s.priority : undefined} aside={s.received && whenWords(-(s.age ?? 0))} late={s.priority === 'Urgent'} onOpen={() => openAt('ticket', s.path)} />)}
                  {shows('posts') && m.postsDue.map((p) => <DuePost key={`${p.campaign}${p.row}`} p={p} m={m} />)}
                  {shows('ends') && ending.map((r) => <Row key={`${r.site.path}${r.what}`} name={`${r.site.name}: ${renewalWords(r, m.today).replace(/ \(.*\)$/, '').replace(/^./, (c) => c.toLowerCase())}`} aside={dueWords(r.date, m.today)} late={r.days < 0} onOpen={() => openAt('website', r.site.path)} />)}
                </Rows>
              ) : (
                <p className="d-said">Nothing does.</p>
              )}
            </Part>
            {!at && paying.length > 1 && (
              <Part name="What each brings in a month">
                <Lines name="What each customer brings in a month" of={paying.slice(0, 8).map((c) => ({ id: c.path, name: c.name, n: c.monthly, say: dollars(c.monthly, m.currency) }))} onPick={(path) => openAt('customer', path)} />
              </Part>
            )}
          </div>
          {!at && releases.length > 0 && <Part name="Releases" count={releases.length}><ReleaseTable of={releases} m={m} /></Part>}
          {!at && renewing.length > 0 && <Part name="Renewing this month" count={renewing.length}><CustomerTable of={renewing} m={m} /></Part>}
          <Keys of={LIST_KEYS} />
        </div>
      )}
    </>
  );
}
