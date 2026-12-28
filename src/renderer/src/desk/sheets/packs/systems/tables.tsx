// Machines, services and runbooks as ruled tables, their states in words, and what a check found.

import { alertsOf, machineState, machineTone, type Machine, type Runbook, type Service } from '../../../../../../shared/systems';
import { MACHINE_STATUSES, RUNBOOK_EVERY, SERVICE_STATUSES } from '../../../../../../shared/life-records';
import { dueWords } from '../../../../../../shared/finance';
import { checkedWords } from '../../../../../../shared/pack-dates';
import { daysChecked, lastRead } from '../../../../../../shared/pack-sums';
import { plural } from '../../../../../../shared/words';
import type { MenuItem } from '../../../../components/Menu';
import { linkOf } from '../../../../lib/webLink';
import * as A from '../../../../state/actions';
import { openModule } from '../../../../state/modules';
import { showError, useApp } from '../../../../state/store';
import { workDid } from '../../../../state/workModules';
import { dayShort, Squares, Stood } from '../../../kit/figures';
import { Btn, Part, Row, Rows } from '../../../kit/parts';
import { Goes } from '../ledger';
import type { Kind } from '../narrow';
import { Change, Ledger, seen, State, When } from '../pw/parts';
import { call, didMake, listOf, openAt, set, type SystemsView } from './act';
import { Full } from './Needs';

export type Said = { tone?: 'ok' | 'warn' | 'bad'; words: string; why?: string };
export const serviceTone = (s: string): Said['tone'] => (/^up$/i.test(s) ? 'ok' : /^down$/i.test(s) ? 'bad' : /^(degraded|maintenance|stopped)$/i.test(s) ? 'warn' : undefined);

/** How a machine is, and why. One never checked says so: it is never called good. */
export function machineSaid(m: SystemsView, x: Machine): Said {
  const st = machineState(x);
  const last = x.health.toSorted((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))[0]?.note.trim();
  if (/^retired$/i.test(x.status)) return { words: 'Retired' };
  if (!st.checked) return { words: 'Not checked yet', why: st.needsAddress ? 'It needs its address' : st.needsLogin ? 'It needs its login' : undefined };
  if (/^maintenance$/i.test(x.status)) return { tone: 'warn', words: 'In maintenance', why: last };
  const off = m.services.filter((s) => s.machinePath === x.path && !/^up$/i.test(s.status)).map((s) => `${s.name} is ${s.status.toLowerCase()}`).join(', ');
  if (/^down$/i.test(x.status)) return { tone: 'bad', words: 'Down', why: last || (x.checked ? `No reply since ${dueWords(x.checked, m.today)}` : 'No reply') };
  if (machineTone(m, x) === 'ok') return { tone: 'ok', words: 'Good' };
  return { tone: 'warn', words: st.failed ? st.words : 'At risk', why: alertsOf(m).find((a) => a.path === x.path)?.title || off || undefined };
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

export const MACHINES = (m: SystemsView): Kind<Machine>[] => {
  const is = (words: string) => (x: Machine) => machineSaid(m, x).words === words;
  return [
    { id: 'down', label: 'down', tone: 'late', is: is('Down') },
    { id: 'risk', label: 'at risk', tone: 'soon', is: (x) => /^(At risk|Could not be checked)$/.test(machineSaid(m, x).words) },
    { id: 'care', label: 'in maintenance', is: is('In maintenance') },
    { id: 'updates', label: 'with updates waiting', is: (x) => x.status !== 'Retired' && (lastRead(x.health)?.updates ?? 0) > 0 },
    { id: 'fresh', label: 'not checked yet', is: is('Not checked yet') },
    { id: 'good', label: 'good', is: is('Good') },
  ];
};
export function MachineTable({ of, m }: { of: Machine[]; m: SystemsView }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <Ledger
      name="Machines"
      first="Machine"
      of={of}
      id={(x) => x.path}
      title={(x) => x.name}
      say={(x) => [x.kind, x.role]}
      past={(x) => x.status === 'Retired'}
      near={(x) => x.path}
      open={(x) => openAt('machine', x.path)}
      menu={(x) => recordMenu(x.path, 'overview', canEdit)}
      cols={[
        { name: 'How it is', w: 'minmax(130px, 1fr)', by: (x) => machineSaid(m, x).words, cell: (x) => { const said = machineSaid(m, x); return <Change name="How it is" value={x.status} shown={<State tone={said.tone} words={said.words} />} of={MACHINE_STATUSES} save={set('machine', x.path, 'status')} />; } },
        ...(of.some((x) => lastRead(x.health)) ? [{ name: 'How full', w: 'minmax(168px, 1.1fr)', by: (x: Machine) => lastRead(x.health)?.disk, cell: (x: Machine) => <Full x={x} /> }] : []),
        ...(of.some((x) => x.health.length) ? [{ name: 'Lately', from: 'l' as const, under: false as const, w: 'max-content', cell: (x: Machine) => x.health.length > 0 && <Squares row size={10} today={m.today} name={`${x.name}, the last two weeks`} of={daysChecked(x.health, m.today)} /> }] : []),
        { name: 'What runs on it', from: 'l', cell: (x) => <ServiceNames of={m.services.filter((s) => s.machinePath === x.path)} /> },
        { name: 'Address', from: 'xl', by: (x) => x.address, cell: (x) => <Change name="Address" value={x.address} save={set('machine', x.path, 'address')} /> },
        { name: 'Checked', w: 'minmax(80px, max-content)', by: (x) => x.checked, cell: (x) => (x.checked ? checkedWords(x.checked, m.today) : 'Never') },
      ]}
    />
  );
}

export const ServiceNames = ({ of }: { of: Service[] }) => <span className="pk-line">{of.map((s) => <Goes key={s.path} className={`d-who${/^(down|degraded)$/i.test(s.status) ? ' d-late' : ''}`} title={`${s.name}: ${s.status.toLowerCase()}`} onClick={() => openAt('service', s.path)}>{s.name}</Goes>)}</span>;

export const SERVICES: readonly Kind<Service>[] = [
  { id: 'off', label: 'not working', tone: 'late', is: (s) => /^(down|degraded)$/i.test(s.status) },
  { id: 'stopped', label: 'stopped', is: (s) => /^stopped$/i.test(s.status) },
  { id: 'up', label: 'running', is: (s) => /^up$/i.test(s.status) },
];
export function ServiceTable({ of, m, here }: { of: Service[]; m: SystemsView; here?: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <Ledger
      name="Services"
      first="Service"
      of={of}
      id={(s) => s.path}
      title={(s) => s.name}
      say={(s) => [s.kind, s.dependsOn.length > 0 && `needs ${s.dependsOn.map((d) => d.name).join(', ')}`]}
      near={(s) => s.path}
      open={(s) => openAt('service', s.path)}
      menu={(s) => [...(s.machinePath ? [{ label: 'Restart it', icon: 'refresh' as const, disabled: !canEdit, run: () => restart(s) }] : []), ...recordMenu(s.path, 'services', canEdit)]}
      cols={[
        { name: 'How it is', w: 'minmax(110px, 1fr)', by: (s) => s.status, cell: (s) => <Change name="How it is" value={s.status} shown={<State tone={serviceTone(s.status)} words={s.status} />} of={SERVICE_STATUSES} save={set('service', s.path, 'status')} /> },
        ...(of.some((s) => s.health.length) ? [{ name: 'Lately', from: 'l' as const, under: false as const, w: 'max-content', cell: (s: Service) => s.health.length > 0 && <Squares row size={10} today={m.today} name={`${s.name}, the last two weeks`} of={daysChecked(s.health, m.today)} /> }] : []),
        ...(here ? [] : [{ name: 'Runs on', by: (s: Service) => s.runsOn, cell: (s: Service) => <Change name="Runs on" value={s.runsOn} of={['', ...m.machines.map((x) => x.name)]} save={set('service', s.path, 'runs_on')} /> }]),
        { name: 'Port', from: 'l', under: 'port', w: 'minmax(64px, max-content)', by: (s) => Number(s.port) || null, cell: (s) => <Change name="Port" value={s.port} save={set('service', s.path, 'port')} /> },
        { name: 'Address', from: 'l', w: 'minmax(200px, 1.6fr)', by: (s) => s.url, cell: (s) => (linkOf(s.url) ? <Goes className="d-link" href={linkOf(s.url)!} title="Open it in your browser">{s.url}</Goes> : <Change name="Address" value={s.url} save={set('service', s.path, 'url')} />) },
      ]}
    />
  );
}
export const restart = (s: Service) => void workDid(call<string>('run-action', s.machinePath, { action: 'restart-service', service: s.name }));

export const RUNBOOKS = (m: SystemsView): Kind<Runbook>[] => [
  { id: 'late', label: 'late', tone: 'late', is: (r) => (r.days ?? 0) < 0 },
  { id: 'soon', label: m.remindDays === 7 ? 'due this week' : 'due soon', tone: 'soon', is: (r) => r.days !== null && r.days >= 0 && r.days <= m.remindDays },
  { id: 'round', label: 'come round by themselves', one: 'comes round by itself', is: (r) => r.days !== null },
  { id: 'need', label: 'run when needed', is: (r) => r.days === null },
];
const went = (result: string) => (/fail/i.test(result) ? 'bad' : /problem/i.test(result) ? 'warn' : 'ok');
/** How its last runs went, the newest at the end. */
export const Runs = ({ r, m, most = 6, wide }: { r: Runbook; m: SystemsView; most?: number; wide?: boolean }) => {
  const of = r.runs.filter((x) => x.date).sort((a, b) => a.date!.localeCompare(b.date!)).slice(-most);
  return of.length > 0 && <Stood wide={wide} name={`How ${r.name} went`} of={of.map((x) => ({ id: String(x.row), is: went(x.result), say: [dueWords(x.date!, m.today), x.result, x.note].filter(Boolean).join('. '), under: dayShort(x.date!) }))} />;
};
export function RunbookTable({ of, m }: { of: Runbook[]; m: SystemsView }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <Ledger
      name="Runbooks"
      first="Runbook"
      of={of}
      id={(r) => r.path}
      title={(r) => r.name}
      say={(r) => [r.for.map((f) => f.name).join(', '), plural(r.steps.length, 'step')]}
      near={(r) => r.path}
      open={(r) => openAt('runbook', r.path)}
      menu={(r) => recordMenu(r.path, 'runbooks', canEdit)}
      cols={[
        { name: 'How often', from: 'm', by: (r) => r.every, cell: (r) => <Change name="How often" value={r.every} of={RUNBOOK_EVERY} save={set('runbook', r.path, 'every')} /> },
        ...(of.some((r) => r.runs.length > 1) ? [{ name: 'How it went', from: 'l' as const, under: false as const, w: 'minmax(96px, max-content)', cell: (r: Runbook) => <Runs r={r} m={m} /> }] : []),
        { name: 'Last run', from: 'm', under: (r) => r.lastRun && `last run ${seen(r.lastRun, m.today)}`, w: 'minmax(96px, max-content)', by: (r) => r.lastRun, cell: (r) => (r.lastRun ? checkedWords(r.lastRun, m.today) : 'Never') },
        { name: 'Next', w: 'minmax(100px, max-content)', by: (r) => r.nextDue, cell: (r) => (r.nextDue ? <When iso={r.nextDue} today={m.today} /> : 'When needed') },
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
