// An appliance, a job that comes round and a room, each on a page of its own, and the lines they show as in a list.

import { warrantyChecklist, type Appliance, type Job } from '../../../../../../shared/house';
import { APPLIANCE_KINDS, APPLIANCE_STATUSES, UPKEEP_EVERY, UPKEEP_STATUSES } from '../../../../../../shared/personal-modules';
import { plural } from '../../../../../../shared/words';
import { openPeopleFrom } from '../../../../components/LinkParts';
import * as A from '../../../../state/actions';
import { usePartOn } from '../../../../state/modules';
import { useApp } from '../../../../state/store';
import { workCall, workDid } from '../../../../state/workModules';
import { openRecordForm, valueWords } from '../../../../views/modules/RecordForm';
import type { SheetProps } from '../../../sheet';
import { PackSheet } from '../../../kit/pack';
import { Btn, None, Part, Row, Rows, Tick } from '../../../kit/parts';
import { day, dueIn, FactList, Kept, keepFiles, Ledger, listed, money, setField, shortDay, takeOut } from '../ph';
import { comesRound, doneOn, doneToday, jobDue, jobMenu, newAppliance, newJob, openAppliance, openJob, roomsOf, warranty, type HouseView } from './house';

const thing = (n: number) => plural(n, 'appliance');

export function JobRows({ m, jobs, name }: { m: HouseView; jobs: Job[]; name: string }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <Rows name={name}>
      {jobs.map((j) => (
        <Row
          key={j.path}
          tick={comesRound(j) && <Tick on={false} name={`${j.name}, done today`} disabled={!canEdit} onChange={() => doneToday(j)} />}
          name={j.name}
          facts={<>{(j.appliance || j.room) && <span>{j.appliance || j.room}</span>}<span>{j.every}</span>{j.who && <span>{j.who}</span>}{j.lastDone && <span>Last done {shortDay(j.lastDone, m.today)}</span>}</>}
          aside={jobDue(j)}
          late={j.state === 'Overdue'}
          onOpen={(e) => openJob(j.path, A.whereOf(e))}
          menu={() => [
            ...jobMenu(j, m, canEdit),
            { separator: true },
            { label: 'Open its note', icon: 'notes', run: () => A.openPath(j.path, { where: 'tab' }) },
            { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(j.path) },
          ]}
        />
      ))}
    </Rows>
  );
}

export function ApplianceRows({ m, of, name }: { m: HouseView; of: Appliance[]; name: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const warranties = usePartOn('house', 'warranties');
  return (
    <Rows name={name}>
      {of.map((a) => {
        const make = [a.make, a.model].filter(Boolean).join(' ');
        return (
          <Row
            key={a.path}
            name={a.name}
            facts={
              <>
                {make && make !== a.name && <span>{make}</span>}
                {a.kind !== 'Other' && !a.name.toLowerCase().includes(a.kind.toLowerCase()) && <span>{a.kind}</span>}
                {a.status !== 'In use' && <span className={a.status === 'Needs repair' ? 'd-late' : undefined}>{a.status}</span>}
                {warranties && a.warranty && <span className={a.warrantyState === 'Warranty ends soon' ? 'd-late' : undefined}>{warranty(a, m.today)}</span>}
                {a.manuals.length > 0 && <span>{plural(a.manuals.length, 'paper')} kept</span>}
              </>
            }
            onOpen={(e) => openAppliance(a.path, A.whereOf(e))}
            menu={() => [
              { label: 'Add a manual or receipt', icon: 'paperclip', disabled: !canEdit, run: () => void keepFiles('house', a.path, a.name, 'documents') },
              { label: 'Add a job for it', icon: 'task', disabled: !canEdit, run: () => newJob(m, { appliance: a.name, room: a.room }) },
              { separator: true },
              { label: 'Open its note', icon: 'notes', run: () => A.openPath(a.path, { where: 'tab' }) },
              { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(a.path) },
            ]}
          />
        );
      })}
    </Rows>
  );
}

function addHistory(a: Appliance, today: string): void {
  openRecordForm({
    title: `A service or repair for ${a.name}`,
    icon: 'settings',
    ok: 'Add it',
    fields: [
      { key: 'what', label: 'What was done', kind: 'text', required: true, wide: true, placeholder: 'Replaced the door seal' },
      { key: 'date', label: 'Day', kind: 'date', value: today },
      { key: 'by', label: 'By', kind: 'text' },
      { key: 'cost', label: 'Cost', kind: 'money' },
      { key: 'notes', label: 'Notes', kind: 'text', wide: true },
    ],
    submit: async (v) => void (await workDid(workCall<string>('house', 'add-row', a.path, 'history', Object.fromEntries(['what', 'date', 'by', 'cost', 'notes'].map((k) => [k, valueWords(v, k)]))))),
  });
}

export function AppliancePage({ tab, m, a }: { tab: SheetProps['tab']; m: HouseView; a: Appliance }) {
  const canEdit = useApp((s) => s.canEdit);
  const jobsOn = usePartOn('house', 'maintenance');
  const jobs = m.jobs.filter((j) => a.jobs.includes(j.path));
  const bought = [a.purchased && day(a.purchased, m.today).split(' ').slice(1).join(' '), a.supplier && `from ${a.supplier}`, a.price !== null && `for ${money(a.price, m.currency)}`].filter(Boolean).join(' ');
  return (
    <PackSheet
      tab={tab}
      record={{ title: a.name, from: 'appliances', path: a.path }}
      lede={[a.warranty && `${warranty(a, m.today)}.`, bought && `Bought ${bought}.`].filter(Boolean).join(' ') || undefined}
      acts={canEdit && <Btn kind="main" onClick={() => void keepFiles('house', a.path, a.name, 'documents')}>Add a manual</Btn>}
      menu={() => [
        { label: 'Add a service or repair', icon: 'settings', disabled: !canEdit, run: () => addHistory(a, m.today) },
        { label: 'Add a job for it', icon: 'task', disabled: !canEdit, run: () => newJob(m, { appliance: a.name, room: a.room }) },
      ]}
    >
      <FactList
        of={[
          { name: 'Room', field: 'room', value: a.room, of: roomsOf(m).map((r) => r.name).filter(Boolean), own: true },
          { name: 'Kind', field: 'appliance_kind', value: a.kind, of: APPLIANCE_KINDS },
          { name: 'Make', field: 'make', value: a.make },
          { name: 'Model', field: 'model', value: a.model },
          { name: 'Serial', field: 'serial', value: a.serial },
          { name: 'Bought on', field: 'purchased', as: 'day', value: a.purchased ?? '', shown: day(a.purchased, m.today) },
          { name: 'Bought from', field: 'supplier', value: a.supplier },
          { name: 'Price', field: 'price', as: 'number', value: a.price === null ? '' : String(a.price), shown: money(a.price, m.currency) },
          { name: 'Warranty ends', field: 'warranty', as: 'day', value: a.warranty ?? '', shown: day(a.warranty, m.today) },
          { name: 'Up to', field: 'status', value: a.status, of: APPLIANCE_STATUSES },
        ]}
        save={(field, v) => setField('house', 'appliance', a.path, field, v)}
      />
      {jobsOn && jobs.length > 0 && <Part name="Its jobs" count={jobs.length} acts={canEdit && <Btn kind="quiet" onClick={() => newJob(m, { appliance: a.name, room: a.room })}>Add</Btn>}><JobRows m={m} jobs={jobs} name="Its jobs" /></Part>}
      <Kept module="house" rel={a.path} of={a.name} files={a.files} kind="documents" name="Manual and receipt" say="Keep its manual, the receipt and the warranty card here, so they are there when it breaks." />
      {a.history.length > 0 && (
        <Part name="What has been done to it" count={a.history.length} acts={canEdit && <Btn kind="quiet" onClick={() => addHistory(a, m.today)}>Add</Btn>}>
          <Ledger
            name={`What has been done to ${a.name}`}
            title="what"
            cols={[
              { key: 'date', name: 'Day', as: 'day', shown: (v) => day(v, m.today) },
              { key: 'what', name: 'What' },
              { key: 'by', name: 'By' },
              { key: 'cost', name: 'Cost', as: 'number', n: true, shown: (v) => money(Number(v), m.currency) },
              { key: 'notes', name: 'Notes' },
            ]}
            rows={a.history.toSorted((x, y) => (y.date ?? '').localeCompare(x.date ?? '')).map((h) => ({ row: h.row, values: { date: h.date ?? h.dateWords, what: h.what, by: h.by, cost: h.cost === null ? '' : String(h.cost), notes: h.notes } }))}
            save={(row, field, v) => setField('house', 'history', a.path, field, v, row)}
            remove={(row) => takeOut('house', a.path, 'history', row)}
          />
        </Part>
      )}
      {a.warrantyState === 'Warranty ends soon' && <Part name="Before the warranty ends"><ol className="ph-read">{warrantyChecklist(a, m.today).map((s) => <li key={s}>{s}</li>)}</ol></Part>}
      <Part name="If it breaks">
        <ol className="ph-read">
          <li>Ring {a.supplier || 'where you bought it'}{a.serial && `, with the serial ${a.serial}`}.</li>
          <li>{a.warranty && (a.warrantyDays ?? -1) >= 0 ? `Say it is under warranty until ${day(a.warranty, m.today)}.` : 'Say when you bought it and what is wrong.'}</li>
          <li>Write the job number they give you in its note.</li>
        </ol>
      </Part>
    </PackSheet>
  );
}

export function JobPage({ tab, m, j }: { tab: SheetProps['tab']; m: HouseView; j: Job }) {
  const canEdit = useApp((s) => s.canEdit);
  const late = j.state === 'Overdue';
  const said = !comesRound(j) ? `${j.state === 'Done' ? 'It is done, and doesn’t come round again' : 'It is paused'}.` : j.days === null ? 'It has no day yet.' : late ? <span className="d-late">It is {dueIn(j.days)}.</span> : `It is due ${dueIn(j.days)}.`;
  return (
    <PackSheet
      tab={tab}
      record={{ title: j.name, from: 'maintenance', path: j.path }}
      lede={<>{said}{j.every !== 'Once' && comesRound(j) && ` It comes round ${j.every.toLowerCase()}.`}</>}
      acts={canEdit && comesRound(j) && <Btn kind="main" onClick={() => doneToday(j)}>Done today</Btn>}
      menu={() => jobMenu(j, m, canEdit)}
    >
      <FactList
        of={[
          { name: 'Next due', field: 'next_due', as: 'day', value: j.nextDue ?? '', shown: day(j.nextDue, m.today) },
          { name: 'How often', field: 'every', value: j.every, of: UPKEEP_EVERY },
          { name: 'Last done', field: 'last_done', as: 'day', value: j.lastDone ?? '', shown: day(j.lastDone, m.today) },
          { name: 'Appliance', field: 'appliance', value: j.appliance, of: ['', ...m.appliances.map((a) => a.name)], go: j.appliancePath ? (e) => openAppliance(j.appliancePath!, A.whereOf(e)) : undefined },
          { name: 'Room', field: 'room', value: j.room },
          { name: 'Who does it', field: 'who', value: j.who, of: ['', ...m.people], own: true, go: (e) => openPeopleFrom(j.who, { ctrlKey: e.ctrlKey, metaKey: e.metaKey, target: e.currentTarget as HTMLElement }) },
          { name: 'Usual cost', field: 'cost', as: 'number', value: j.cost === null ? '' : String(j.cost), shown: money(j.cost, m.currency) },
          { name: 'Up to', field: 'status', value: j.status, of: UPKEEP_STATUSES },
        ]}
        save={(field, v) => setField('house', 'upkeep', j.path, field, v)}
      />
      {j.worked && <p className="d-said ph-under">The next day is worked out from the last time and how often it comes round.</p>}
      <Part name="Each time it was done" count={j.done.length || undefined} acts={canEdit && <Btn kind="quiet" onClick={() => doneOn(j, m)}>Add</Btn>}>
        {!j.done.length ? <p className="d-said">Not marked done yet.</p> : (
          <Ledger
            name={`Each time “${j.name}” was done`}
            title="date"
            cols={[
              { key: 'date', name: 'Day', as: 'day', shown: (v) => day(v, m.today) },
              { key: 'by', name: 'By' },
              { key: 'cost', name: 'Cost', as: 'number', n: true, shown: (v) => money(Number(v), m.currency) },
              { key: 'notes', name: 'Notes' },
            ]}
            rows={j.done.toSorted((a, b) => (b.date ?? '').localeCompare(a.date ?? '')).map((d) => ({ row: d.row, values: { date: d.date ?? '', by: d.by, cost: d.cost === null ? '' : String(d.cost), notes: d.notes } }))}
            save={(row, field, v) => setField('house', 'done', j.path, field, v, row)}
            remove={(row) => takeOut('house', j.path, 'done', row)}
          />
        )}
      </Part>
    </PackSheet>
  );
}

export function RoomPage({ tab, m, name }: { tab: SheetProps['tab']; m: HouseView; name: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const jobsOn = usePartOn('house', 'maintenance');
  const key = name.trim().toLowerCase();
  const things = m.appliances.filter((a) => a.room.trim().toLowerCase() === key);
  const jobs = name && jobsOn ? m.jobs.filter((j) => j.room.trim().toLowerCase() === key || things.some((a) => a.path === j.appliancePath)) : [];
  const late = jobs.filter((j) => j.state === 'Overdue');
  return (
    <PackSheet
      tab={tab}
      record={{ title: name || 'Without a room', from: 'appliances' }}
      lede={name ? <>{things.length ? thing(things.length) : 'Nothing is kept here yet'}{jobs.length > 0 && ` and ${plural(jobs.length, 'job')}`}. {late.length > 0 && <span className="d-late">{listed(late.map((j) => `“${j.name}”`))} {late.length === 1 ? 'is' : 'are'} late.</span>}</> : 'Appliances with no room written on them yet.'}
      acts={canEdit && <Btn kind="main" onClick={() => newAppliance(m, name)}>Add an appliance</Btn>}
      menu={() => (name && jobsOn ? [{ label: 'Add a job for this room', icon: 'task', disabled: !canEdit, run: () => newJob(m, { room: name }) }] : [])}
    >
      {things.length > 0 && <Part name="Appliances" count={things.length}><ApplianceRows m={m} of={things} name="Appliances" /></Part>}
      {jobs.length > 0 && <Part name="Jobs" count={jobs.length}><JobRows m={m} jobs={jobs} name="Jobs" /></Part>}
      {!things.length && !jobs.length && <None title="An empty room">What you keep in it shows here, with its manual and its warranty.</None>}
    </PackSheet>
  );
}
