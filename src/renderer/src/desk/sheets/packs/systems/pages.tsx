// A machine's, a service's and a runbook's own page.

import { useState } from 'react';
import { MACHINE_KINDS, MACHINE_STATUSES, RUN_RESULTS, RUNBOOK_EVERY, SERVICE_KINDS, SERVICE_STATUSES } from '../../../../../../shared/life-records';
import { alertsOf, type Machine, type Runbook, type Service } from '../../../../../../shared/systems';
import { daysChecked, diskOver, lastRead } from '../../../../../../shared/pack-sums';
import { daysFrom, dueWords } from '../../../../../../shared/finance';
import { joinNames, plural } from '../../../../../../shared/words';
import { confirm } from '../../../../components/Dialogs';
import { linkOf } from '../../../../lib/webLink';
import * as A from '../../../../state/actions';
import { useApp } from '../../../../state/store';
import { workDid } from '../../../../state/workModules';
import type { TabState } from '../../../../state/workspace';
import { Curve, Run } from '../../../kit/figures';
import { Facts, PackSheet } from '../../../kit/pack';
import { Btn, Part, PickOne } from '../../../kit/parts';
import { Been } from '../been';
import { Change, day, Leads, Ledger, Lines, seen, State, WriteAbout, wrote } from '../pw/parts';
import { addLoginFor, call, didMake, listOf, newRunbook, newService, openAt, set, type SystemsView } from './act';
import { Full, Needs } from './Needs';
import { HealthLog, Logins, Versions } from './parts';
import { Found, machineSaid, recordMenu, restart, Runs, RunbookTable, serviceTone, ServiceTable } from './tables';

type P<T> = { tab: TabState; m: SystemsView; x: T };
const its = (path: string, back: string, canEdit: boolean) => (listOf(path) ? recordMenu(path, back, canEdit) : []);

export function MachinePage({ tab, m, x }: P<Machine>) {
  const canEdit = useApp((s) => s.canEdit);
  const [busy, setBusy] = useState(false);
  const services = m.services.filter((s) => s.machinePath === x.path);
  const runbooks = m.runbooks.filter((r) => r.for.some((f) => f.path === x.path) || services.some((s) => s.runbookPath === r.path));
  const needs = alertsOf(m).filter((a) => a.path === x.path || services.some((s) => s.path === a.path));
  const said = machineSaid(m, x);
  const ready = !!x.address && x.credentials.length > 0;
  const run = (action: string, service?: string) => void workDid(call<string>('run-action', x.path, { action, ...(service ? { service } : {}) }));
  const change = (name: string, field: string, value: string) => <Change name={name} value={value} save={set('machine', x.path, field)} />;
  const writeRunbooks = () => void didMake(call<{ words: string; created: string[] }>('ensure-runbooks', x.path));
  return (
    <PackSheet
      tab={tab}
      record={{ title: x.name, from: 'overview', path: listOf(x.path) ? undefined : x.path }}
      lede={<><span data-tone={said.tone === 'bad' ? 'late' : undefined}>{said.words}.</span> {said.why && `${said.why}. `}{services.length ? `It runs ${joinNames(services.map((s) => s.name))}. ` : ''}{x.checked && `Checked ${seen(x.checked, m.today)}.`}</>}
      acts={
        canEdit &&
        (ready ? (
          <Btn kind="main" disabled={busy} onClick={() => (setBusy(true), void didMake(call<{ words: string; created: string[] }>('check', x.path)).finally(() => setBusy(false)))}>{busy ? 'Checking…' : 'Check it now'}</Btn>
        ) : (
          x.address && <Btn kind="main" onClick={() => addLoginFor(x.path, x.name)}>Add its login</Btn>
        ))
      }
      menu={() => [
        { label: 'Add a service on it', icon: 'bolt', disabled: !canEdit, run: () => newService(m, { runs_on: x.name }) },
        { label: 'Add a runbook for it', icon: 'task', disabled: !canEdit, run: () => newRunbook(m, { for: x.name }) },
        { label: 'Write the runbooks it needs', icon: 'doc', disabled: !canEdit, run: writeRunbooks },
        { separator: true },
        { label: 'Install updates', icon: 'download', disabled: !canEdit || !ready, run: () => run('install-updates') },
        { label: 'See what fills its disk', icon: 'layers', disabled: !canEdit || !ready, run: () => run('free-disk') },
        { label: 'Restart the machine', icon: 'refresh', disabled: !canEdit || !ready, run: () => void confirm(`Restart ${x.name}?`, { message: 'What runs on it is off until it is back, in a few minutes.', ok: 'Restart it', danger: true }).then((yes) => yes && run('reboot')) },
        ...its(x.path, 'overview', canEdit),
      ]}
    >
      <Versions m={m} kind="machine" x={x} />
      <HowItHasBeen x={x} today={m.today} />
      <Needs m={m} on={x.path} of={needs} />
      <div className="d-spread pw-two pw-below">
        <Part name="The machine">
          <Facts
            of={[
              ['How it is', <Change key="s" name="How it is" value={x.status} shown={<State tone={said.tone} words={said.words} />} of={MACHINE_STATUSES} save={set('machine', x.path, 'status')} />],
              ['Address', change('Address', 'address', x.address)],
              ['Kind', <Change key="k" name="Kind" value={x.kind} of={MACHINE_KINDS} save={set('machine', x.path, 'machine_kind')} />],
              ['What it does', change('What it does', 'role', x.role)],
              ['System', change('System', 'os', x.os)],
              ['Where it is', change('Where it is', 'location', x.location)],
              ['Last checked', <Change key="c" name="Last checked" kind="date" value={x.checked ?? ''} shown={x.checked && day(x.checked, m.today)} none="Never" save={set('machine', x.path, 'checked')} />],
            ]}
          />
        </Part>
        <div>
          <Logins rel={x.path} name={x.name} credentials={x.credentials} plain={x.plain} />
        </div>
      </div>
      <Found m={m} on={x.path} />
      {services.length > 0 && <Part name="What runs on it" count={services.length}><ServiceTable of={services} m={m} here /></Part>}
      <Part name="Runbooks for it" count={runbooks.length || undefined} acts={canEdit && !runbooks.length && <Btn kind="quiet" onClick={writeRunbooks}>Write the ones it needs</Btn>}>
        {runbooks.length ? <RunbookTable of={runbooks} m={m} /> : <p className="d-said">None yet. They are written when you ask for them.</p>}
      </Part>
      <HealthLog rel={x.path} name={x.name} kind="machine" status={x.status} health={x.health} today={m.today} />
      {listOf(x.path) && <Part name="Notes"><WriteAbout name={x.name} save={(words) => call<string>('note-words', x.path, words).then((rel) => openAt('machine', rel))} /></Part>}
    </PackSheet>
  );
}

/** How full it is and how that has gone, beside each day it was looked at. */
function HowItHasBeen({ x, today }: { x: Machine | Service; today: string }) {
  const first = x.health.reduce((a, h) => (h.date && h.date < a ? h.date : a), today);
  const days = daysChecked(x.health, today, Math.max(28, Math.min(84, daysFrom(first, today) + 1)));
  if (days.filter((d) => d.is !== 'none' && d.is !== 'before').length < 2) return null;
  const disk = diskOver(x.health);
  const read = lastRead(x.health);
  return (
    <div className="d-spread ps-two" data-lead={disk.length > 2 || undefined}>
      {read && 'services' in x && (
        <Part name="How full it is" acts={!!read.updates && <span className="d-count">{plural(read.updates, 'update')} waiting</span>}>
          <Full x={x} big />
          <Curve name="How full its disk has been" of={disk} say={(n) => `${n}% full`} axis={(n) => `${n}%`} today={today} height={140} />
        </Part>
      )}
      <Part name="How it has been">
        <Been today={today} name={`${x.name}, day by day`} of={days} words={BEEN} />
      </Part>
    </div>
  );
}
const BEEN = [['yes', 'day all was well', 'days all was well'], ['warn', 'day at risk', 'days at risk'], ['bad', 'day down', 'days down'], ['none', 'day not looked at', 'days not looked at']] as const;

export function ServicePage({ tab, m, x: s }: P<Service>) {
  const canEdit = useApp((a) => a.canEdit);
  const href = linkOf(s.url);
  const needed = m.services.filter((o) => s.dependents.includes(o.path));
  const change = (name: string, field: string, value: string, of?: readonly string[]) => <Change name={name} value={value} of={of} own save={set('service', s.path, field)} />;
  return (
    <PackSheet
      tab={tab}
      record={{ title: s.name, from: 'services', path: listOf(s.path) ? undefined : s.path }}
      lede={<><span data-tone={/^down$/i.test(s.status) ? 'late' : undefined}>{s.status}{s.checked ? `, checked ${seen(s.checked, m.today)}` : ', not checked yet'}.</span> {s.runsOn && `It runs on ${s.runsOn}${s.port ? `, port ${s.port}` : ''}.`}</>}
      acts={<>{href && <Btn onClick={() => window.open(href)}>Open it</Btn>}{canEdit && s.machinePath && <Btn onClick={() => restart(s)}>Restart it</Btn>}</>}
      menu={() => its(s.path, 'services', canEdit)}
    >
      <Versions m={m} kind="service" x={s} />
      <HowItHasBeen x={s} today={m.today} />
      <div className="d-spread pw-two">
        <Part name="The service">
          <Facts
            of={[
              ['How it is', <Change key="s" name="How it is" value={s.status} shown={<State tone={serviceTone(s.status)} words={s.status} />} of={SERVICE_STATUSES} save={set('service', s.path, 'status')} />],
              ['Kind', <Change key="k" name="Kind" value={s.kind} of={SERVICE_KINDS} save={set('service', s.path, 'service_kind')} />],
              ['Runs on', <Leads key="r" name="Runs on" value={s.runsOn} of={['', ...m.machines.map((x) => x.name)]} to={s.machinePath ? () => openAt('machine', s.machinePath!) : undefined} save={set('service', s.path, 'runs_on')} />],
              ['Port', change('Port', 'port', s.port)],
              ['Address', change('Address', 'url', s.url)],
              ['Needs', change('Needs', 'depends_on', s.dependsOn.map((d) => d.name).join(', '), m.services.filter((o) => o.path !== s.path).map((o) => o.name))],
              needed.length > 0 && ['Needed by', <span key="n" className="pk-line">{needed.map((o) => <button key={o.path} type="button" className="d-link" onClick={() => openAt('service', o.path)}>{o.name}</button>)}</span>],
              ['Runbook', <Leads key="b" name="Runbook" value={s.runbook} of={['', ...m.runbooks.map((r) => r.name)]} to={s.runbookPath ? () => openAt('runbook', s.runbookPath!) : undefined} save={set('service', s.path, 'runbook')} />],
              ['Last checked', <Change key="c" name="Last checked" kind="date" value={s.checked ?? ''} shown={s.checked && day(s.checked, m.today)} none="Never" save={set('service', s.path, 'checked')} />],
            ]}
          />
        </Part>
        <Logins rel={s.path} name={s.name} credentials={s.credentials} plain={s.plain} />
      </div>
      <div className="pw-below"><HealthLog rel={s.path} name={s.name} kind="service" status={s.status} health={s.health} today={m.today} /></div>
      {listOf(s.path) && <Part name="Notes"><WriteAbout name={s.name} save={(words) => call<string>('note-words', s.path, words).then((rel) => openAt('service', rel))} /></Part>}
    </PackSheet>
  );
}

export function RunbookPage({ tab, m, x: r, running }: P<Runbook> & { running: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const [done, setDone] = useState<ReadonlySet<number>>(new Set());
  const [result, setResult] = useState<string>(RUN_RESULTS[0]);
  const [note, setNote] = useState('');
  const finish = async () => {
    if ((await workDid(call<string>('mark-run', r.path, { result, note }))) !== null) openAt('runbook', r.path);
  };
  const made = listOf(r.path);
  return (
    <PackSheet
      tab={tab}
      record={{ title: r.name, from: 'runbooks', path: made ? undefined : r.path }}
      lede={running ? (done.size === r.steps.length ? 'Every step is done.' : `${done.size} of ${plural(r.steps.length, 'step')} done. Tick each as you go.`) : <>{r.nextDue ? <span data-tone={r.days! < 0 ? 'late' : undefined}>{r.days! < 0 ? `It was due on ${day(r.nextDue, m.today)}.` : `Next due on ${day(r.nextDue, m.today)}.`}</span> : 'Run when it is needed.'} {r.lastRun ? `Last run ${seen(r.lastRun, m.today)}.` : 'It has never been run.'}</>}
      acts={running ? <Btn onClick={() => openAt('runbook', r.path)}>Stop</Btn> : r.steps.length > 0 && <Btn kind="main" onClick={() => openAt('run', r.path)}>Run it</Btn>}
      menu={() => its(r.path, 'runbooks', canEdit)}
    >
      <Versions m={m} kind="runbook" x={r} />
      {running && r.steps.length > 0 && <div className="pk-top"><Run part={done.size / r.steps.length} tone="ok" name={`${done.size} of ${plural(r.steps.length, 'step')} done`} /></div>}
      <div className="d-spread pw-two" data-lead>
        <Part name="Steps" count={r.steps.length || undefined}>
          {!running && made && r.steps.length > 0 && <p className="d-said">These steps come from a shared pattern. Changing one makes this runbook a note of its own.</p>}
          <Lines of={r.steps.map((s) => s.text)} one="step" job={(change) => wrote(call('step', r.path, change))} ticks={running ? { done, tick: (at, on) => setDone((d) => new Set(on ? [...d, at] : [...d].filter((i) => i !== at))) } : undefined} />
          {running && (
            <div className="pw-write pw-after">
              <PickOne name="How it went" of={RUN_RESULTS.map((x) => ({ id: x as string, label: x }))} value={result} onChange={setResult} />
              <input className="d-box" placeholder="A note about this run" aria-label="A note about this run" value={note} onChange={(e) => setNote(e.target.value)} />
              <Btn kind="main" disabled={!canEdit} onClick={() => void finish()}>{done.size === r.steps.length ? 'Mark it run' : 'Mark it run anyway'}</Btn>
            </div>
          )}
        </Part>
        <div>
          <Part name="The runbook">
            <Facts
              of={[
                ['For', <Leads key="f" name="For" value={r.for.map((f) => f.name).join(', ')} of={[...m.machines.map((x) => x.name), ...m.services.map((x) => x.name)]} own to={r.for[0]?.path ? () => openAt(r.for[0].kind ?? 'machine', r.for[0].path!) : undefined} save={set('runbook', r.path, 'for_what')} />],
                ['How often', <Change key="e" name="How often" value={r.every} of={RUNBOOK_EVERY} save={set('runbook', r.path, 'every')} />],
                ['Last run', <Change key="l" name="Last run" kind="date" value={r.lastRun ?? ''} shown={r.lastRun && day(r.lastRun, m.today)} none="Never" save={set('runbook', r.path, 'last_run')} />],
              ]}
            />
          </Part>
          {r.runs.length > 0 && (
            <Part name="Each time it was run" count={r.runs.length}>
              {r.runs.length > 1 && <Runs r={r} m={m} most={10} wide />}
              <Ledger name="Runs" first="Day" cap={8} of={r.runs.toSorted((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))} id={(x) => String(x.row)} title={(x) => (x.date ? dueWords(x.date, m.today) : 'No day')} say={(x) => x.note} cols={[{ name: 'How it went', cell: (x) => x.result && <State tone={/fail/i.test(x.result) ? 'bad' : /problem/i.test(x.result) ? 'warn' : 'ok'} words={x.result} /> }]} />
            </Part>
          )}
        </div>
      </div>
      {made && <Part name="Notes"><WriteAbout name={r.name} save={(words) => call<string>('note-words', r.path, words).then((rel) => A.openPath(rel, { where: 'current' }))} /></Part>}
    </PackSheet>
  );
}
