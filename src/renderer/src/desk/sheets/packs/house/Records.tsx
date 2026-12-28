// An appliance, a job that comes round and a room, each on a page of its own.

import { warrantyChecklist, type Appliance, type Job } from '../../../../../../shared/house';
import { APPLIANCE_KINDS, APPLIANCE_STATUSES, UPKEEP_EVERY, UPKEEP_STATUSES } from '../../../../../../shared/personal-modules';
import { plural } from '../../../../../../shared/words';
import { openPeopleFrom } from '../../../../components/LinkParts';
import * as A from '../../../../state/actions';
import { usePartOn } from '../../../../state/modules';
import { useApp } from '../../../../state/store';
import type { SheetProps } from '../../../sheet';
import { type OnLine, WholeLife } from '../../../kit/figures';
import { LIST_KEYS, PackSheet } from '../../../kit/pack';
import { Btn, None, Part } from '../../../kit/parts';
import { DayLine } from '../dayline';
import { day, dueIn, FactList, Kept, keepFiles, Ledger, listed, money, setField, takeOut } from '../ph';
import { askDay } from '../pw/parts';
import { addHistory, comesRound, doneOn, doneToday, isGone, jobMenu, newAppliance, newJob, openAppliance, openRoom, roomsOf, warranty, type HouseView } from './house';
import { ApplianceTable, JobTable, lasts } from './tables';

const spent = (of: readonly { cost: number | null }[]) => of.reduce((n, x) => n + (x.cost ?? 0), 0);

export function AppliancePage({ tab, m, a }: { tab: SheetProps['tab']; m: HouseView; a: Appliance }) {
  const canEdit = useApp((s) => s.canEdit);
  const jobsOn = usePartOn('house', 'maintenance');
  const jobs = jobsOn ? m.jobs.filter((j) => a.jobs.includes(j.path)) : [];
  const set = (field: string) => (v: string) => setField('house', 'appliance', a.path, field, v);
  const repairs = spent(a.history);
  const life = [
    ...(a.purchased ? [{ id: 'purchased', name: 'Bought', iso: a.purchased }] : []),
    ...(a.warranty ? [{ id: 'warranty', name: (a.warrantyDays ?? 0) < 0 ? 'Warranty ended' : 'Warranty ends', iso: a.warranty }] : []),
  ];
  return (
    <PackSheet
      tab={tab}
      record={{ title: a.name, from: 'appliances', path: a.path }}
      lede={[a.warranty && life.length < 2 && `${warranty(a, m.today)}.`, (a.supplier || a.price !== null) && `Bought ${[a.supplier && `from ${a.supplier}`, a.price !== null && `for ${money(a.price, m.currency)}`].filter(Boolean).join(' ')}.`, repairs > 0 && `Looking after it has cost ${money(repairs, m.currency)}.`].filter(Boolean).join(' ') || undefined}
      acts={canEdit && <Btn kind={a.manuals.length ? undefined : 'main'} onClick={() => void keepFiles('house', a.path, a.name, 'documents')}>Add a manual</Btn>}
      menu={() => [
        { label: 'Add a service or repair', icon: 'settings', disabled: !canEdit, run: () => addHistory(a, m.today) },
        { label: 'Add a job for it', icon: 'task', disabled: !canEdit, run: () => newJob(m, { appliance: a.name, room: a.room }) },
      ]}
      top={life.length > 1 && <WholeLife name={`${a.name}, from the day it was bought to the end of its warranty`} of={life} today={m.today} tone={lasts(a, m)} onPick={canEdit ? (id) => askDay({ title: life.find((d) => d.id === id)!.name, value: life.find((d) => d.id === id)!.iso, save: set(id) }) : undefined} />}
    >
      <Part name="The appliance">
        <FactList
          of={[
            { name: 'Up to', field: 'status', value: a.status, of: APPLIANCE_STATUSES },
            { name: 'Room', field: 'room', value: a.room, of: roomsOf(m).map((r) => r.name).filter(Boolean), own: true, go: (e) => openRoom(a.room, A.whereOf(e)) },
            { name: 'Kind', field: 'appliance_kind', value: a.kind, of: APPLIANCE_KINDS },
            { name: 'Make', field: 'make', value: a.make },
            { name: 'Model', field: 'model', value: a.model },
            { name: 'Serial', field: 'serial', value: a.serial },
            { name: 'Bought on', field: 'purchased', as: 'day', value: a.purchased ?? '', shown: day(a.purchased, m.today) },
            { name: 'Bought from', field: 'supplier', value: a.supplier },
            { name: 'Price', field: 'price', as: 'number', value: a.price === null ? '' : String(a.price), shown: money(a.price, m.currency) },
            { name: 'Warranty ends', field: 'warranty', as: 'day', value: a.warranty ?? '', shown: day(a.warranty, m.today) },
          ]}
          save={(field, v) => set(field)(v)}
        />
      </Part>
      <Kept module="house" rel={a.path} of={a.name} files={a.files} kind="documents" name="Manual and receipt" say="Keep its manual, the receipt and the warranty card here, so they are there when it breaks." />
      {jobs.length > 0 && <Part name="Its jobs" count={jobs.length} acts={canEdit && <Btn kind="quiet" onClick={() => newJob(m, { appliance: a.name, room: a.room })}>Add</Btn>}><JobTable m={m} of={jobs} name="Its jobs" /></Part>}
      {a.history.length > 0 && (
        <Part name="What has been done to it" count={a.history.length} acts={canEdit && <Btn kind="quiet" onClick={() => addHistory(a, m.today)}>Add</Btn>}>
          <Ledger
            name={`What has been done to ${a.name}`}
            title="what"
            cols={[
              { key: 'what', name: 'What' },
              { key: 'date', name: 'Day', as: 'day', shown: (v) => day(v, m.today) },
              { key: 'cost', name: 'Cost', as: 'number', n: true, shown: (v) => money(Number(v), m.currency) },
              { key: 'by', name: 'By' },
              { key: 'notes', name: 'Notes', from: 'l' },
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
  const paid = spent(j.done);
  const said = !comesRound(j) ? `${j.state === 'Done' ? 'It is done, and doesn’t come round again' : 'It is paused'}.` : j.days === null ? 'It has no day yet.' : late ? <span className="d-late">It is {dueIn(j.days)}.</span> : `It is due ${dueIn(j.days)}.`;
  const days: OnLine[] = [
    ...j.done.filter((d) => d.date).map((d) => ({ id: `done ${d.row}`, iso: d.date!, name: d.by ? `Done by ${d.by === 'Me' ? 'me' : d.by}` : 'Done', is: 'done' as const })),
    ...(comesRound(j) && j.nextDue ? [{ id: 'next', iso: j.nextDue, name: 'Next due', is: late ? ('late' as const) : ('next' as const) }] : []),
  ];
  const put = (id: string, v: string) => {
    const d = j.done.find((x) => id === `done ${x.row}`);
    return d ? setField('house', 'done', j.path, 'date', v, { row: d.row, title: d.date ?? '' }) : setField('house', 'upkeep', j.path, 'next_due', v);
  };
  return (
    <PackSheet
      tab={tab}
      record={{ title: j.name, from: 'maintenance', path: j.path }}
      lede={<>{said}{j.every !== 'Once' && comesRound(j) && ` It comes round ${j.every.toLowerCase()}.`}{paid > 0 && ` It has cost ${money(paid, m.currency)} so far.`}</>}
      acts={canEdit && comesRound(j) && <Btn kind="main" onClick={() => doneToday(j)}>Done today</Btn>}
      menu={() => jobMenu(j, m, canEdit)}
      top={days.length > 1 && <DayLine name={`Each time “${j.name}” was done, and the next`} today={m.today} of={days} onOpen={(id) => canEdit && askDay({ title: id === 'next' ? 'Next due' : 'Done on', value: days.find((d) => d.id === id)!.iso, save: (v) => put(id, v) })} onMove={canEdit ? (id, v) => void put(id, v) : undefined} />}
    >
      <Part name="The job">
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
      </Part>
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
  const things = m.appliances.filter((a) => !isGone(a) && a.room.trim().toLowerCase() === key);
  const jobs = name && jobsOn ? m.jobs.filter((j) => j.room.trim().toLowerCase() === key || things.some((a) => a.path === j.appliancePath)) : [];
  const late = jobs.filter((j) => j.state === 'Overdue');
  const home = m.homes.find((h) => h.rooms.some((r) => r.values.room.trim().toLowerCase() === key));
  const row = home?.rooms.find((r) => r.values.room.trim().toLowerCase() === key);
  return (
    <PackSheet
      tab={tab}
      parts={[{ id: 'house', label: 'The house' }]}
      record={{ title: name || 'Without a room', from: 'house' }}
      lede={name ? <>{things.length ? plural(things.length, 'appliance') : 'Nothing is kept here yet'}{jobs.length > 0 && ` and ${plural(jobs.length, 'job')}`}. {late.length > 0 && <span className="d-late">{listed(late.map((j) => `“${j.name}”`))} {late.length === 1 ? 'is' : 'are'} late.</span>}</> : 'Appliances with no room written on them yet.'}
      acts={canEdit && <Btn kind="main" onClick={() => newAppliance(m, name)}>Add an appliance</Btn>}
      menu={() => (name && jobsOn ? [{ label: 'Add a job for this room', icon: 'task', disabled: !canEdit, run: () => newJob(m, { room: name }) }] : [])}
      keys={things.length + jobs.length > 0 && LIST_KEYS}
    >
      <div>
        {name && home && row && (
          <FactList
            of={[
              { name: 'Floor', field: 'floor', value: row.values.floor },
              { name: 'Notes', field: 'notes', as: 'line', value: row.values.notes },
            ]}
            save={(field, v) => setField('house', 'room', home.path, field, v, { row: row.row, title: row.values.room })}
          />
        )}
        {things.length > 0 && <Part name="Appliances" count={things.length}><ApplianceTable m={m} of={things} here /></Part>}
        {jobs.length > 0 && <Part name="Jobs" count={jobs.length}><JobTable m={m} of={jobs} /></Part>}
        {!things.length && !jobs.length && <None title="An empty room">What you keep in it shows here, with its manual and its warranty.</None>}
      </div>
    </PackSheet>
  );
}
