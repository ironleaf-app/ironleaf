// Machines, services and runbooks as ruled tables, their states in words, and what a check found.

import { alertsOf, machineState, machineTone, type Machine, type Runbook, type Service } from '../../../../../../shared/systems';
import { SERVICE_STATUSES } from '../../../../../../shared/life-records';
import { dueWords } from '../../../../../../shared/finance';
import { checkedWords } from '../../../../../../shared/pack-dates';
import { plural } from '../../../../../../shared/words';
import type { MenuItem } from '../../../../components/Menu';
import { linkOf } from '../../../../lib/webLink';
import * as A from '../../../../state/actions';
import { openModule } from '../../../../state/modules';
import { showError, useApp } from '../../../../state/store';
import { workDid } from '../../../../state/workModules';
import { Btn, Part, Row, Rows } from '../../../kit/parts';
import { Change, Ledger, State, When } from '../pw/parts';
import { call, didMake, listOf, openAt, set, type SystemsView } from './act';

type Said = { tone?: 'ok' | 'warn' | 'bad'; words: string; why?: string };
export const serviceTone = (s: string) => (/^up$/i.test(s) ? 'ok' : /^down$/i.test(s) ? 'bad' : /^(degraded|maintenance|stopped)$/i.test(s) ? 'warn' : undefined);

/** How a machine is, and why. One never checked says so: it is never called good. */
export function machineSaid(m: SystemsView, x: Machine): Said {
  const st = machineState(x);
  const last = x.health.toSorted((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))[0]?.note.trim();
  if (/^retired$/i.test(x.status)) return { words: 'Retired' };
  if (!st.checked) return { words: 'Not checked yet', why: st.needsAddress ? 'It needs its address' : st.needsLogin ? 'It needs its login' : undefined };
  if (/^maintenance$/i.test(x.status)) return { tone: 'warn', words: 'In maintenance', why: last };
  const off = m.services.filter((s) => s.machinePath === x.path && !/^up$/i.test(s.status)).map((s) => `${s.name} is ${s.status.toLowerCase()}`).join(', ');
  const tone = machineTone(m, x);
  if (tone === 'ok') return { tone, words: 'Good' };
  if (tone === 'bad') return { tone, words: 'Down', why: /^down$/i.test(x.status) ? last || (x.checked ? `No reply since ${dueWords(x.checked, m.today)}` : 'No reply') : off || alertsOf(m).find((a) => a.path === x.path)?.title };
  return { tone: 'warn', words: tone === 'warn' ? 'At risk' : st.words, why: alertsOf(m).find((a) => a.path === x.path)?.title || off || undefined };
}

/** Deleting one that is only a line takes it out of its list; a note goes to Recently deleted. */
export function remove(path: string, back: string): void {
  if (listOf(path)) void workDid(call<string>('remove-record', path)).then((done) => done !== null && openModule('systems', back));
  else void A.trashPath(path).then((gone) => gone && openModule('systems', back), showError);
}
export const recordMenu = (path: string, back: string, canEdit: boolean): MenuItem[] => [
  { label: listOf(path) ? 'Open its list' : 'Open its note', icon: 'notes', run: () => A.openPath(listOf(path) ?? path, { where: 'tab' }) },
  { separator: true },
  { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => remove(path, back) },
];

export function MachineTable({ of, m }: { of: Machine[]; m: SystemsView }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <Ledger
      name="Machines"
      first="Machine"
      of={of}
      id={(x) => x.path}
      title={(x) => x.name}
      say={(x) => [x.kind, x.role].filter(Boolean).join(', ')}
      done={(x) => x.status === 'Retired'}
      open={(x) => openAt('machine', x.path)}
      menu={(x) => recordMenu(x.path, 'overview', canEdit)}
      cols={[
        { name: 'How it is', cell: (x) => { const said = machineSaid(m, x); return <><State tone={said.tone} words={said.words} />{said.why && <small>{said.why}</small>}</>; } },
        { name: 'What runs on it', wide: true, cell: (x) => <ServiceNames of={m.services.filter((s) => s.machinePath === x.path)} /> },
        { name: 'Address', wide: true, cell: (x) => <Change name="Address" value={x.address} save={set('machine', x.path, 'address')} /> },
        { name: 'Checked', cell: (x) => (x.checked ? checkedWords(x.checked, m.today) : 'Never') },
      ]}
    />
  );
}

export const ServiceNames = ({ of }: { of: Service[] }) => <>{of.map((s, i) => <span key={s.path}>{i > 0 && ', '}<button type="button" className={`d-who${/^(down|degraded)$/i.test(s.status) ? ' d-late' : ''}`} title={`${s.name}: ${s.status.toLowerCase()}`} onClick={() => openAt('service', s.path)}>{s.name}</button></span>)}</>;

export function ServiceTable({ of, m, here }: { of: Service[]; m: SystemsView; here?: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <Ledger
      name="Services"
      first="Service"
      of={of}
      id={(s) => s.path}
      title={(s) => s.name}
      say={(s) => [s.kind, s.dependsOn.length > 0 && `needs ${s.dependsOn.map((d) => d.name).join(', ')}`].filter(Boolean).join(', ')}
      open={(s) => openAt('service', s.path)}
      menu={(s) => [...(s.machinePath ? [{ label: 'Restart it', icon: 'refresh' as const, disabled: !canEdit, run: () => restart(s) }] : []), ...recordMenu(s.path, 'services', canEdit)]}
      cols={[
        { name: 'How it is', cell: (s) => <Change name="How it is" value={s.status} shown={<State tone={serviceTone(s.status)} words={s.status} />} of={SERVICE_STATUSES} save={set('service', s.path, 'status')} /> },
        ...(here ? [] : [{ name: 'Runs on', cell: (s: Service) => <Change name="Runs on" value={s.runsOn} of={['', ...m.machines.map((x) => x.name)]} save={set('service', s.path, 'runs_on')} /> }]),
        { name: 'Port', wide: true, cell: (s) => <Change name="Port" value={s.port} save={set('service', s.path, 'port')} /> },
        { name: 'Address', wide: true, cell: (s) => (linkOf(s.url) ? <a className="d-link" href={linkOf(s.url)!} target="_blank" rel="noreferrer" title="Open it in your browser">{s.url}</a> : <Change name="Address" value={s.url} save={set('service', s.path, 'url')} />) },
      ]}
    />
  );
}
export const restart = (s: Service) => void workDid(call<string>('run-action', s.machinePath, { action: 'restart-service', service: s.name }));

export function RunbookTable({ of, m }: { of: Runbook[]; m: SystemsView }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <Ledger
      name="Runbooks"
      first="Runbook"
      of={of}
      id={(r) => r.path}
      title={(r) => r.name}
      say={(r) => [r.for.map((f) => f.name).join(', '), plural(r.steps.length, 'step')].filter(Boolean).join(', ')}
      open={(r) => openAt('runbook', r.path)}
      menu={(r) => recordMenu(r.path, 'runbooks', canEdit)}
      cols={[
        { name: 'How often', wide: true, cell: (r) => r.every },
        { name: 'Last run', wide: true, cell: (r) => (r.lastRun ? checkedWords(r.lastRun, m.today) : 'Never') },
        { name: 'Next', cell: (r) => (r.nextDue ? <When iso={r.nextDue} today={m.today} /> : 'When needed') },
        { name: '', n: true, cell: (r) => <button type="button" className="d-link" onClick={() => openAt('run', r.path)}>Run it</button> },
      ]}
    />
  );
}

/** What a check found but never added by itself. */
export function Found({ m, on }: { m: SystemsView; on?: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const found = (m.found ?? []).filter((g) => !on || g.machinePath === on);
  const add = (...args: [string, string?]) => void didMake(call<{ words: string; created: string[] }>(...args));
  if (!found.length) return null;
  return (
    <Part name="Found on your machines" acts={canEdit && found.length > 1 && <Btn kind="quiet" onClick={() => add('found-add-all')}>Add it all</Btn>}>
      <Rows name="Found on your machines">
        {found.map((g) => (
          <Row
            key={g.machinePath}
            name={g.machineName}
            say={[g.services.length && `${plural(g.services.length, 'new service')}: ${g.services.map((s) => s.name).join(', ')}.`, g.runbooks?.length && `${plural(g.runbooks.length, 'runbook')} it needs: ${g.runbooks.map((r) => r.name).join(', ')}.`].filter(Boolean).join(' ')}
            lead={false}
            acts={canEdit && <><Btn onClick={() => add('found-add', g.machinePath)}>Add</Btn><Btn kind="quiet" onClick={() => void workDid(call<string>('found-dismiss', g.machinePath))}>Not now</Btn></>}
          />
        ))}
      </Rows>
    </Part>
  );
}
