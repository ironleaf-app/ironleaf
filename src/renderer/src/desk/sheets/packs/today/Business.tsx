// Today's line for the business: a website that is down, support that is new or pressing, a post due, or a domain or
// certificate about to run out.

import { renewalWords } from '../../../../../../shared/business';
import { openModule, useModuleOn, usePartOn } from '../../../../state/modules';
import { useWork } from '../../../../state/workModules';
import { Line } from '../../today/Line';
import { openAt, type BusinessView } from '../business/act';

export function BusinessLine() {
  const on = useModuleOn('business');
  const [support, sites] = [usePartOn('business', 'support'), usePartOn('business', 'sites')];
  const { data: m } = useWork<BusinessView>('business', 'model', [], on);
  if (!on || !m) return null;
  const items = [
    ...(sites ? m.websites.filter((w) => w.status === 'Down').map((w) => ({ say: `${w.name} is down.`, late: 'Down', open: () => openAt('website', w.path) })) : []),
    ...(support ? m.openSupport.filter((s) => s.priority === 'Urgent' || s.priority === 'High' || s.status === 'New').map((s) => ({ say: `${s.customer ? `${s.customer}: ` : ''}${s.name}.`, late: s.priority === 'Urgent' ? 'Urgent' : undefined, open: () => openAt('ticket', s.path) })) : []),
    ...m.postsDue.map((p) => ({ say: `Post “${p.title || 'a post'}”${p.channel ? ` on ${p.channel}` : ''}.`, late: undefined, open: () => openAt('campaign', p.campaign) })),
    ...(sites ? m.renewals.filter((r) => r.days <= 14).map((r) => ({ say: `${r.site.name}: ${renewalWords(r, m.today).replace(/ \(.*\)$/, '').replace(/^./, (c) => c.toLowerCase())}.`, late: r.days < 0 ? 'Late' : undefined, open: () => openAt('website', r.site.path) })) : []),
  ];
  if (!items.length) return null;
  return <Line say={items[0].say} more={items.length > 1 ? items.slice(1, 4).map((x) => x.say).join(' ') : undefined} late={items[0].late} open={items.length > 1 ? () => openModule('business') : items[0].open} />;
}
