// Systems: how each machine is and what runs on it, the runbooks that have come round, and what a check found.

import { useMemo, type MouseEvent } from 'react';
import { alertsOf, systemRecords, systemSectionViews, SYSTEM_EDITABLE } from '../../../../../shared/systems';
import { plural } from '../../../../../shared/words';
import { openMenu, type MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { usePartOn } from '../../../state/modules';
import { useApp } from '../../../state/store';
import { useWork } from '../../../state/workModules';
import { LIST_KEYS, PackSheet, PackStart } from '../../kit/pack';
import { Btn, None, Part, Wait } from '../../kit/parts';
import type { SheetProps } from '../../sheet';
import { DayLine } from './dayline';
import { cap } from '../today/Line';
import { many } from '../today/say';
import { useNarrow } from './narrow';
import { Tidy } from './pw/Lists';
import { Gone, place } from './pw/parts';
import { Records, Ways } from './pw/Records';
import { call, healthForm, newMachine, newRunbook, newService, openAt, type SystemsView } from './systems/act';
import { MachineMap } from './systems/Map';
import { Needs } from './systems/Needs';
import { MachinePage, RunbookPage, ServicePage } from './systems/pages';
import { Found, MACHINES, machineSaid, MachineTable, remove, RUNBOOKS, RunbookTable, ServiceNames, SERVICES, ServiceTable } from './systems/tables';
import { SEEN, SeenTable, Watched } from './systems/Watch';

export function SystemsPack({ tab }: SheetProps) {
  const { data: m, error, refreshing } = useWork<SystemsView>('systems');
  const canEdit = useApp((s) => s.canEdit);
  const runbooks = usePartOn('systems', 'runbooks');
  const monitoring = usePartOn('systems', 'monitoring');
  const records = useMemo(() => (m ? systemRecords(m) : []), [m]);
  const narrowMachines = useNarrow(m ? MACHINES(m) : [], m?.machines ?? []);
  const narrowServices = useNarrow(SERVICES, m?.services ?? []);
  const narrowRunbooks = useNarrow(m ? RUNBOOKS(m) : [], m?.runbooks ?? []);
  const narrowSeen = useNarrow(SEEN, m?.health ?? []);
  const at = place(tab);
  const parts = [{ id: 'overview', label: 'Machines', count: m?.machines.length || undefined }, { id: 'services', label: 'Services', count: m?.services.length || undefined }, runbooks && { id: 'runbooks', label: 'Runbooks', count: m?.runbooks.length || undefined }, monitoring && { id: 'health', label: 'Monitoring', count: m?.health.length || undefined }].filter((x) => !!x);
  const here = parts.some((p) => p.id === at.part) ? at.part : 'overview';
  if (!m) return <PackSheet tab={tab} parts={at.kind ? [] : parts} here={here}>{error ? <None title="Your systems couldn’t be read.">{error}</None> : <Wait />}</PackSheet>;
  const same = (x: { path: string; rowPath?: string }) => x.path === at.key || x.rowPath === at.key;
  const [machine, service, runbook] = [at.kind === 'machine' && m.machines.find(same), at.kind === 'service' && m.services.find(same), /^run(book)?$/.test(at.kind ?? '') && m.runbooks.find(same)];
  if (machine) return <MachinePage key={machine.path} tab={tab} m={m} x={machine} />;
  if (service) return <ServicePage key={service.path} tab={tab} m={m} x={service} />;
  if (runbook) return <RunbookPage key={`${runbook.path}${at.kind}`} tab={tab} m={m} x={runbook} running={at.kind === 'run'} />;
  if (at.kind) return <Gone tab={tab} opening={refreshing} all="All machines" />;

  const menu = (): MenuItem[] => [
    { label: 'New machine', icon: 'server', disabled: !canEdit, run: newMachine },
    { label: 'New service', icon: 'bolt', disabled: !canEdit, run: () => newService(m) },
    ...(runbooks ? [{ label: 'New runbook', icon: 'task' as const, disabled: !canEdit, run: () => newRunbook(m) }] : []),
    { separator: true },
    { label: 'Show the folder', icon: 'folder', run: () => A.revealInExplorer(m.folder) },
  ];
  if (here === 'overview' && !m.machines.length && !m.services.length && !m.runbooks.length)
    return (
      <PackSheet tab={tab} parts={parts} menu={menu}>
        <PackStart
          id="systems"
          title="Your machines, and what runs on each."
          line="With an address and a login, a machine is checked for you: what runs on it, how full it is, and what needs updating. Logins stay in Locked."
          starters={[
            { title: 'Add a machine', line: 'A server, a storage box, a PC or a router.', run: newMachine },
            { title: 'Add a service', line: 'What runs, and where to reach it.', run: () => newService(m) },
            ...(runbooks ? [{ title: 'Write a runbook', line: 'The steps for an update, a restore or a restart.', run: () => newRunbook(m) }] : []),
          ]}
        />
      </PackSheet>
    );
  const section = here === 'overview' ? 'machines' : here;
  const made = systemSectionViews(section);
  const full = (i: number) => (
    <Records
      key={`${section}${i}`}
      pack="systems"
      views={[{ key: `${section}:${i}`, first: made[i] }]}
      records={records}
      editable={(r) => SYSTEM_EDITABLE[r.kind] ?? []}
      open={(r) => r.path && openAt(r.kind === 'machine' || r.kind === 'service' || r.kind === 'runbook' ? r.kind : m.machines.some((x) => x.path === r.path) ? 'machine' : 'service', r.path)}
      remove={(r) => r.path && remove(r.path, here)}
    />
  );
  const note = (e: MouseEvent<HTMLButtonElement>) => openMenu(e.currentTarget, [...m.machines.filter((x) => x.status !== 'Retired').map((x) => ({ label: x.name, run: () => healthForm(x.path, x.name, 'machine', x.status) })), ...m.services.map((s) => ({ label: s.name, run: () => healthForm(s.path, s.name, 'service', s.status) }))]);
  const [name, add] = here === 'health' ? ['Note what you saw', note] : here === 'services' ? ['New service', () => newService(m)] : here === 'runbooks' ? ['New runbook', () => newRunbook(m)] : ['New machine', newMachine];
  const loose = m.services.filter((s) => !s.machinePath);
  const due = runbooks ? m.runbooksDue : [];
  const machines = narrowMachines.of.toSorted((a, b) => Number(a.status === 'Retired') - Number(b.status === 'Retired'));
  const dated = narrowRunbooks.of.filter((r) => r.nextDue);
  return (
    <PackSheet
      tab={tab}
      here={here}
      parts={parts}
      menu={menu}
      lede={<Says m={m} runbooks={runbooks} here={here} />}
      acts={canEdit && <Btn kind="main" onClick={add}>{name}</Btn>}
      keys={LIST_KEYS}
      top={
        here === 'overview' ? narrowMachines.numbers : here === 'services' ? narrowServices.numbers : here === 'health' ? narrowSeen.numbers : (
          <>
            {narrowRunbooks.numbers}
            {dated.length > 1 && <DayLine name="When each is due" today={m.today} of={dated.map((r) => ({ id: r.path, iso: r.nextDue!, name: r.name, is: r.days! < 0 ? 'late' : 'next' }))} onOpen={(path) => openAt('runbook', path)} />}
          </>
        )
      }
    >
      {here === 'overview' ? (
        <div>
          <Ways name="Machines" count={m.machines.length} start={at.part === 'machines' ? 0 : undefined} made={made} full={full} drawn={{ label: 'Map', icon: 'grid', show: <MachineMap of={machines} m={m} /> }}>
            {m.machines.length ? <MachineTable of={machines} m={m} /> : <p className="d-said">No machines yet.</p>}
            {loose.length > 0 && <p className="d-said pw-after pk-line">Not on a machine <ServiceNames of={loose} /></p>}
          </Ways>
          <div className="d-spread ps-two">
            <Needs m={m} />
            {due.length > 0 && <Part name="Runbooks due" count={due.length}><RunbookTable of={due} m={m} /></Part>}
          </div>
          <Found m={m} />
          {!!m.tablesClash?.length && <Part name="A list is waiting">{m.tablesClash.map((rel) => <p key={rel} className="d-said">“{rel.split('/').pop()!.replace(/\.md$/, '')}” is already a note you wrote. Rename that note, and the list can move in.</p>)}</Part>}
          <Tidy move={m.move} by="your checks made" into="three lists you can read" job={(name) => call(`move-${name.toLowerCase()}`)} />
        </div>
      ) : here === 'services' ? (
        <Ways name="Services" count={narrowServices.of.length} made={made} full={full}>{m.services.length ? <ServiceTable of={narrowServices.of} m={m} /> : <p className="d-said">No services yet. A machine that has been checked lists what runs on it.</p>}</Ways>
      ) : here === 'runbooks' ? (
        <Part name="Runbooks" count={narrowRunbooks.of.length || undefined}>{m.runbooks.length ? <RunbookTable of={narrowRunbooks.of.toSorted((a, b) => (a.nextDue ?? '9999').localeCompare(b.nextDue ?? '9999'))} m={m} /> : <p className="d-said">No runbooks yet. The steps for an update, a restore or a restart go here.</p>}</Part>
      ) : (
        <div>
          <Watched m={m} />
          <Ways name="What was seen" count={narrowSeen.of.length || undefined} made={made} full={full}>{m.health.length ? <SeenTable of={narrowSeen.of} m={m} /> : <p className="d-said">Nothing has been checked yet. What you see when you look at a machine goes here.</p>}</Ways>
        </div>
      )}
    </PackSheet>
  );
}

function Says({ m, runbooks, here }: { m: SystemsView; runbooks: boolean; here: string }) {
  const late = m.runbooksDue.filter((r) => r.days !== null && r.days < 0);
  const runbookWords = late.length > 0 && <span data-tone="late">{late.length === 1 ? `${late[0].name} is ${plural(-late[0].days!, 'day')} late.` : `${cap(many(late.length))} runbooks are late.`}</span>;
  if (here === 'runbooks') return <>{runbookWords || (m.runbooks.length ? 'Nothing is due.' : 'The steps of the jobs you do now and then.')}</>;
  if (here === 'health') return <>What was seen each time a machine or a service was checked.</>;
  const off = m.services.filter((s) => /^(down|degraded)$/i.test(s.status));
  if (here === 'services') return <>{off.length ? <span data-tone="late">{off.map((s) => `${s.name} is ${s.status.toLowerCase()}`).join(', ')}.</span> : m.services.length ? 'Every service is up, as far as was last seen.' : 'What runs, and where to reach it.'}</>;
  const live = m.machines.filter((x) => x.status !== 'Retired');
  const of = (words: string) => live.filter((x) => machineSaid(m, x).words === words);
  const [down, risk, fresh, good] = ['Down', 'At risk', 'Not checked yet', 'Good'].map(of);
  const said = (list: typeof live, what: string) => list.length > 0 && `${list.length === 1 ? list[0].name : cap(many(list.length))} ${list.length === 1 ? 'is' : 'are'} ${what}. `;
  return (
    <>
      {down.length > 0 && <span data-tone="late">{said(down, 'down')}</span>}
      {said(risk, 'at risk')}
      {good.length > 0 && (good.length === live.length ? 'Every machine is good. ' : said(good, 'good'))}
      {said(fresh, 'not checked yet')}
      {m.plain.length > 0 && <span data-tone="late">{m.plain.length === 1 ? `A password is written in ${m.plain[0].name}. ` : `Passwords are written in ${many(m.plain.length)} notes. `}</span>}
      {runbooks && runbookWords}
      {!live.length && alertsOf(m).length === 0 && !late.length && 'No machines are running.'}
    </>
  );
}
