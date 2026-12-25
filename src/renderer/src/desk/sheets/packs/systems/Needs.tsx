// What a machine or a service needs from you, each with the one thing that sees to it; and how full a machine is.

import { FULL, lastRead } from '../../../../../../shared/pack-sums';
import { alertsOf, machineState, type Machine, type SystemAlert } from '../../../../../../shared/systems';
import { useApp } from '../../../../state/store';
import { workDid } from '../../../../state/workModules';
import { Run } from '../../../kit/figures';
import { Btn, Part, Row, Rows } from '../../../kit/parts';
import { useFlat } from '../ledger';
import { addLoginFor, call, openAt, type SystemsView } from './act';

const FIX: Record<string, string> = { 'free-disk': 'See what fills it', 'install-updates': 'Install updates', 'restart-service': 'Restart it' };
/** `on`: the page it is on already, which it need not open. */
export function Needs({ m, on, of = alertsOf(m) }: { m: SystemsView; on?: string; of?: SystemAlert[] }) {
  const canEdit = useApp((s) => s.canEdit);
  if (!of.length) return null;
  const act = (a: SystemAlert) => {
    const s = m.services.find((x) => x.path === a.path);
    const x = m.machines.find((y) => y.path === (s?.machinePath ?? a.path));
    if (!x) return null;
    if (a.key.startsWith('not-checked:')) return machineState(x).needsLogin && !!x.address ? <Btn onClick={() => addLoginFor(x.path, x.name)}>Add its login</Btn> : null;
    return a.action && x.address && x.credentials.length > 0 ? <Btn onClick={() => void workDid(call<string>('run-action', x.path, { action: a.action, ...(a.action === 'restart-service' ? { service: a.name } : {}) }))}>{FIX[a.action]}</Btn> : null;
  };
  return (
    <Part name="Needs you" count={of.length}>
      <Rows name="Needs you">
        {of.map((a) => <Row key={a.key} name={a.title} say={`${a.nextStep}.`} onOpen={a.path !== on ? () => openAt(a.kind, a.path) : undefined} acts={canEdit && act(a)} />)}
      </Rows>
    </Part>
  );
}

/** How full its disk and its memory were when they were last read. */
export function Full({ x, big }: { x: Machine; big?: boolean }) {
  const r = lastRead(x.health);
  const flat = useFlat();
  if (!r) return null;
  if (flat) return <>{(['disk', 'memory'] as const).flatMap((k) => (r[k] === null ? [] : [`${k} ${r[k]}%`])).join(', ')}</>;
  return (
    <span className="sy-full" data-big={big || undefined}>
      {(['disk', 'memory'] as const).map((k) => {
        const n = r[k];
        return n !== null && <span key={k}><small>{k === 'disk' ? 'Disk' : 'Memory'}</small><Run part={n / 100} tone={n > 95 ? 'bad' : n > FULL[k] ? 'warn' : 'none'} name={`${k === 'disk' ? 'Disk' : 'Memory'}, ${n}% full`} /><b>{n}%</b></span>;
      })}
    </span>
  );
}
