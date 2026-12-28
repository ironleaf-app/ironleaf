// The machines as cards, each with what runs on it: how full it is, how it has been, and what its services need.

import { daysChecked, lastRead } from '../../../../../../shared/pack-sums';
import type { Machine, Service } from '../../../../../../shared/systems';
import { useApp } from '../../../../state/store';
import { Shape, Squares } from '../../../kit/figures';
import { Card, Cards } from '../card';
import { State } from '../pw/parts';
import { openAt, type SystemsView } from './act';
import { Full } from './Needs';
import { machineSaid, recordMenu, serviceTone } from './tables';

const Inside = ({ of }: { of: Service[] }) => (
  <ul className="sy-inside">
    {of.map((s) => {
      const more = /^up$/i.test(s.status) ? [s.port && `Port ${s.port}`, s.dependsOn.length > 0 && `needs ${s.dependsOn.map((d) => d.name).join(', ')}`].filter(Boolean).join(', ') : s.status;
      return (
        <li key={s.path}>
          <button type="button" onClick={() => openAt('service', s.path)}>
            <Shape of={serviceTone(s.status) ?? 'none'} />
            <span>{s.name}{more && <small className={/^(down|degraded)$/i.test(s.status) ? 'd-late' : undefined}>{more.charAt(0).toUpperCase() + more.slice(1)}</small>}</span>
          </button>
        </li>
      );
    })}
  </ul>
);

export function MachineMap({ of, m }: { of: Machine[]; m: SystemsView }) {
  const canEdit = useApp((s) => s.canEdit);
  const loose = m.services.filter((s) => !s.machinePath);
  return (
    <Cards name="Machines">
      {of.filter((x) => x.status !== 'Retired').map((x) => {
        const said = machineSaid(m, x);
        const on = m.services.filter((s) => s.machinePath === x.path);
        return (
          <Card key={x.path} name={x.name} near={x.path} onOpen={() => openAt('machine', x.path)} menu={() => recordMenu(x.path, 'overview', canEdit)} stand={<State tone={said.tone} words={said.words} />}>
            <p className="d-count">{[x.kind, x.role].filter(Boolean).join(', ')}</p>
            {lastRead(x.health) ? <Full x={x} /> : said.why && <p>{said.why}.</p>}
            {on.length > 0 && <Inside of={on} />}
            {x.health.length > 0 && <Squares row size={12} today={m.today} name={`${x.name}, the last two weeks`} of={daysChecked(x.health, m.today)} />}
          </Card>
        );
      })}
      {loose.length > 0 && <Card name="Not on a machine"><Inside of={loose} /></Card>}
    </Cards>
  );
}
