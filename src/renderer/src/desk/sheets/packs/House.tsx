// House: the jobs that come round and what is due now, the appliances room by room with their warranties and manuals,
// and the home itself with its rooms, utilities and network.

import { useMemo, useState } from 'react';
import { currentSeasonalPack, houseRecords, houseSectionViews, HOUSE_EDITABLE, planSeasonalPack, utilityBillMatch, type Appliance, type Home, type Job } from '../../../../../shared/house';
import { paidByYear } from '../../../../../shared/pack-sums';
import { OWNERSHIP } from '../../../../../shared/personal-modules';
import { addToDay } from '../../../../../shared/personal-records';
import { isProjectProps } from '../../../../../shared/project-file';
import { addLink } from '../../../../../shared/relation-links';
import { projectsInRoom } from '../../../../../shared/room-links';
import { plural } from '../../../../../shared/words';
import { openPeopleFrom } from '../../../components/LinkParts';
import { openMenu, type MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { openModule, usePartOn } from '../../../state/modules';
import { setProp } from '../../../state/savedViews';
import { useApp } from '../../../state/store';
import { useWork } from '../../../state/workModules';
import { Bars, type OnLine } from '../../kit/figures';
import { LIST_KEYS, Numbers, PackSheet, PackStart } from '../../kit/pack';
import { Btn, None, Part, PickOne, Word } from '../../kit/parts';
import type { SheetProps } from '../../sheet';
import { DayLine } from './dayline';
import { Diary } from './Diary';
import { addMenu, addSeason, comesRound, houseOptions, isGone, newAppliance, newHome, newJob, openAppliance, openJob, roomsOf, warranty, type HouseView } from './house/house';
import { AppliancePage, JobPage, RoomPage } from './house/Records';
import { RoomMap } from './house/Rooms';
import { ApplianceTable, APPLIANCES, JOBS, JobTable } from './house/tables';
import { useNarrow } from './narrow';
import { addRow, AS_TABLE, Belongs, day, dueIn, FactList, Kept, Ledger, LineBox, listed, lower, money, placeIn, Reading, RecordTables, setField, takeOut, useTyped, useWay } from './ph';

const LIST = { id: 'list', label: 'List', icon: 'list' } as const;
/** Parts that share a page now. */
const AT: Record<string, string> = { maintenance: 'maintenance', appliances: 'appliances', warranties: 'appliances', manuals: 'appliances', house: 'house' };

export function HousePack({ tab }: SheetProps) {
  const canEdit = useApp((s) => s.canEdit);
  const jobsOn = usePartOn('house', 'maintenance');
  const warrantiesOn = usePartOn('house', 'warranties');
  const { data: m, error, reload } = useWork<HouseView>('house');
  const parts = [{ id: 'overview', label: 'Due' }, ...(jobsOn ? [{ id: 'maintenance', label: 'Maintenance' }] : []), { id: 'appliances', label: 'Appliances' }, { id: 'house', label: 'The house' }];
  const place = placeIn(tab);
  const part = parts.some((p) => p.id === AT[place.part]) ? AT[place.part] : 'overview';
  const [way, ways] = useWay(`house-${part}`, part === 'appliances' ? [LIST, { id: 'rooms', label: 'Room by room', icon: 'grid' }, AS_TABLE] : [LIST, AS_TABLE]);
  const records = useMemo(() => (m && way === 'table' ? houseRecords(m) : []), [m, way]);
  const narrowJobs = useNarrow(m ? JOBS(m) : [], m?.jobs ?? []);
  const narrowThings = useNarrow(APPLIANCES(warrantiesOn), m?.appliances ?? []);
  if (!m) return <PackSheet tab={tab} parts={parts} here={part}><Reading error={error} again={reload} /></PackSheet>;
  const a = place.part === 'appliance' && m.appliances.find((x) => x.path === place.key);
  const j = place.part === 'upkeep' && m.jobs.find((x) => x.path === place.key);
  if (a) return <AppliancePage key={a.path} tab={tab} m={m} a={a} />;
  if (j) return <JobPage key={j.path} tab={tab} m={m} j={j} />;
  if (place.part === 'room') return <RoomPage tab={tab} m={m} name={place.key ?? ''} />;
  if (place.key !== undefined)
    return (
      <PackSheet tab={tab} record={{ title: 'Not here any more', from: place.part === 'upkeep' ? 'maintenance' : 'appliances' }}>
        <None title="That isn’t here any more" act={<Btn onClick={() => openModule('house')}>House</Btn>}>It may have been renamed, moved or deleted.</None>
      </PackSheet>
    );
  const empty = !m.homes.length && !m.appliances.length && !m.jobs.length;
  const many = part === 'maintenance' ? m.jobs.length : part === 'appliances' ? m.appliances.length : 0;
  const table = way === 'table' && many > 0;
  const menu = (): MenuItem[] => [
    { label: 'When it tells you', icon: 'settings', disabled: !canEdit, run: () => houseOptions(m) },
    { label: 'Show the folder', icon: 'folder', run: () => A.revealInExplorer(m.folder) },
  ];
  const main = part === 'maintenance' ? <Btn kind="main" onClick={() => newJob(m)}>Add a job</Btn> : part === 'appliances' ? <Btn kind="main" onClick={() => newAppliance(m)}>Add an appliance</Btn> : <Btn kind="main" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, addMenu(m, jobsOn))}>Add</Btn>;
  const tables = (section: string) => <RecordTables module="house" part={section} made={houseSectionViews(section)} records={records} editable={HOUSE_EDITABLE} people={m.people} open={(r) => r.path && (r.kind === 'upkeep' ? openJob(r.path) : openAppliance(r.path))} />;
  return (
    <PackSheet
      tab={tab}
      parts={empty ? [] : parts}
      here={part}
      menu={menu}
      ways={many > 0 && ways}
      acts={canEdit && !empty && main}
      lede={empty ? undefined : <Say m={m} jobs={jobsOn} warranties={warrantiesOn} part={part} />}
      top={!table && (part === 'maintenance' ? narrowJobs.numbers : part === 'appliances' && way === 'list' && narrowThings.numbers)}
      keys={!empty && !table && way !== 'rooms' && (part === 'overview' || many > 0) && LIST_KEYS}
    >
      {empty ? <>
        <PackStart
          id="house"
          title="Your home, what is in it, and the jobs that come round"
          line="Rooms and utilities, each appliance with its manual and warranty, and a word on Today when something is due."
          starters={[
            ...(jobsOn ? [{ title: 'Add a job that comes round', line: 'Gutters, smoke alarms, filters.', run: () => newJob(m) }] : []),
            { title: 'Add an appliance', line: 'Where it is, when you bought it, its warranty.', run: () => newAppliance(m) },
            { title: 'Add your home', line: 'Its rooms, utilities and network notes.', run: newHome },
            ...(jobsOn ? [{ title: 'Add the usual jobs', line: `${currentSeasonalPack(m.today).name}: ${listed(currentSeasonalPack(m.today).jobs.map((x) => lower(x.what)))}.`, run: () => addSeason(currentSeasonalPack(m.today).id) }] : []),
          ]}
        />
        <Diary of="house" today={m.today} />
      </> : table ? <>{tables(part)}{part === 'appliances' && warrantiesOn && tables('warranties')}</>
        : part === 'maintenance' ? <Jobs m={m} of={narrowJobs.of} all={!narrowJobs.on} />
          : part === 'appliances' ? <Appliances m={m} of={narrowThings.of} rooms={way === 'rooms'} jobs={jobsOn} />
            : part === 'house' ? <Homes m={m} />
              : <Due m={m} jobs={jobsOn} warranties={warrantiesOn} />}
    </PackSheet>
  );
}

function Say({ m, jobs, warranties, part }: { m: HouseView; jobs: boolean; warranties: boolean; part: string }) {
  const late = jobs ? m.due.filter((j) => j.state === 'Overdue') : [];
  const next = m.jobs.find((j) => j.state === 'Later');
  const ends = warranties ? m.warranties.find((a) => (a.warrantyDays ?? -1) >= 0) : undefined;
  const broken = m.appliances.filter((a) => a.status === 'Needs repair');
  const things = m.appliances.filter((a) => !isGone(a));
  const worth = things.reduce((n, a) => n + (a.price ?? 0), 0);
  if (part === 'house') return null;
  if (part === 'appliances')
    return (
      <>
        {broken.length > 0 && <span className="d-late">{listed(broken.map((a) => a.name))} {broken.length === 1 ? 'needs' : 'need'} repair. </span>}
        {things.length > 0 ? `${plural(things.length, 'appliance')}${worth > 0 ? `, bought for ${money(worth, m.currency, false)}` : ''}.` : 'None are kept yet.'}
      </>
    );
  return (
    <>
      {late.length === 1 && <span className="d-late">“{late[0].name}” is {dueIn(late[0].days!)}. </span>}
      {late.length > 1 && <span className="d-late">{late.length} jobs are late, the oldest by {plural(-late[0].days!, 'day')}. </span>}
      {jobs && !late.length && (m.due.length ? `${m.due.length === 1 ? 'One job is' : `${m.due.length} jobs are`} due in the next ${plural(m.jobDays, 'day')}. ` : m.jobs.length ? `Nothing is due${next ? `: next is “${next.name}”, ${dueIn(next.days!)}` : ''}. ` : 'No jobs come round yet. ')}
      {part === 'overview' && ends && `${ends.name}: ${lower(warranty(ends, m.today))}.`}
    </>
  );
}

type Which = '' | 'late' | 'soon' | 'ends' | 'broken';
function Due({ m, jobs, warranties }: { m: HouseView; jobs: boolean; warranties: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const [which, setWhich] = useState<Which>('');
  const season = currentSeasonalPack(m.today);
  const plan = planSeasonalPack(season.id, m.today, m.jobs.map((j) => j.name)).jobs;
  const round = jobs ? m.jobs.filter(comesRound) : [];
  const late = round.filter((j) => j.state === 'Overdue');
  const soon = round.filter((j) => j.state === 'Due soon');
  const next = round.filter((j) => j.state === 'Later').slice(0, Math.max(3, 7 - late.length - soon.length));
  const ends = warranties ? m.warranties : [];
  const broken = m.appliances.filter((a) => a.status === 'Needs repair');
  const has = { late: late.length, soon: soon.length, ends: ends.length, broken: broken.length };
  const at = which && has[which] ? which : '';
  const table = at === 'late' ? late : at === 'soon' ? soon : at ? [] : [...late, ...soon, ...next];
  const year = addToDay(m.today, { years: 1 });
  const days: OnLine[] = [
    ...round.filter((j) => j.nextDue && j.nextDue <= year).map((j) => ({ id: `job ${j.path}`, iso: j.nextDue!, name: j.name, is: j.state === 'Overdue' ? ('late' as const) : ('next' as const) })),
    ...(warranties ? m.appliances.filter((a) => !isGone(a) && a.warranty && a.warranty >= m.today && a.warranty <= year).map((a) => ({ id: `thing ${a.path}`, iso: a.warranty!, name: `${a.name}: warranty`, is: 'end' as const })) : []),
  ];
  const [kind, path] = [(id: string) => id.split(' ')[0], (id: string) => id.slice(id.indexOf(' ') + 1)];
  return (
    <>
      <div className="pk-top">
        <Numbers<Which>
          name="What needs doing"
          value={at || undefined}
          onChange={(id) => setWhich(id === which ? '' : id)}
          of={[
            late.length > 0 && { id: 'late', n: late.length, label: late.length === 1 ? 'job late' : 'jobs late', tone: 'late' },
            soon.length > 0 && { id: 'soon', n: soon.length, label: `due within ${plural(m.jobDays, 'day')}`, tone: 'soon' },
            ends.length > 0 && { id: 'ends', n: ends.length, label: ends.length === 1 ? 'warranty ending' : 'warranties ending', tone: 'soon' },
            broken.length > 0 && { id: 'broken', n: broken.length, label: 'to be repaired', tone: 'late' },
          ]}
        />
        {!at && days.length > 1 && <DayLine name="The year ahead" today={m.today} of={days} onOpen={(id) => (kind(id) === 'job' ? openJob(path(id)) : openAppliance(path(id)))} onMove={canEdit ? (id, to) => { if (kind(id) === 'job') void setField('house', 'upkeep', path(id), 'next_due', to); } : undefined} />}
      </div>
      <div>
        {table.length > 0 && <Part name={at === 'late' ? 'Late' : at === 'soon' ? 'Due soon' : 'Jobs coming up'} count={table.length} acts={!at && round.length > table.length && <Btn kind="quiet" onClick={() => openModule('house', 'maintenance')}>All {m.jobs.length}</Btn>}><JobTable m={m} of={table} name="Jobs coming up" /></Part>}
        {jobs && !round.length && <None title="No jobs coming up" act={canEdit && <Btn onClick={() => newJob(m)}>Add a job</Btn>}>Add the ones that come round, like gutters and smoke alarms, and House tells you when each is due.</None>}
        {(!at || at === 'broken') && broken.length > 0 && <Part name="To be repaired" count={broken.length}><ApplianceTable m={m} of={broken} /></Part>}
        {(!at || at === 'ends') && ends.length > 0 && <Part name="Warranties ending" count={ends.length}><ApplianceTable m={m} of={ends} /></Part>}
        {!at && jobs && canEdit && plan.length > 0 && (
          <Part name={season.name} acts={<Btn kind="quiet" onClick={() => addSeason(season.id)}>Add {plan.length === 1 ? 'it' : `all ${plan.length}`}</Btn>}>
            <p className="d-said">The usual jobs you don’t have yet{plan[0].next_due && `, the first due ${day(plan[0].next_due, m.today)}`}: {listed(plan.map((x) => lower(x.name)))}.</p>
          </Part>
        )}
        {!at && roomsOf(m).some((r) => r.name) && <Part name="Rooms" count={roomsOf(m).filter((r) => r.name).length}><RoomMap m={m} jobs={jobs} /></Part>}
        {!at && <Diary of="house" today={m.today} />}
      </div>
    </>
  );
}

function Jobs({ m, of, all }: { m: HouseView; of: Job[]; all: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const paid = paidByYear([...m.jobs.flatMap((j) => j.done), ...m.appliances.flatMap((a) => a.history)], m.today);
  if (!m.jobs.length) return <None title="No jobs yet" act={canEdit && <Btn onClick={() => newJob(m)}>Add a job</Btn>}>Gutters, smoke alarms, the air conditioner’s filter: add what comes round and you are told when each is due.</None>;
  return (
    <div>
      <JobTable m={m} of={of.toSorted((a, b) => Number(!comesRound(a)) - Number(!comesRound(b)))} />
      {all && paid.length > 1 && <Part name="What it has cost each year"><Bars name="What jobs, services and repairs have cost each year" say={(n) => money(n, m.currency)} short={(n) => money(n, m.currency, false)} of={paid.map((y) => ({ id: y.id, label: y.id, n: y.n, part: y.part, note: y.part ? 'so far' : undefined }))} /></Part>}
    </div>
  );
}

function Appliances({ m, of, rooms, jobs }: { m: HouseView; of: Appliance[]; rooms: boolean; jobs: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  if (!m.appliances.length) return <None title="No appliances yet" act={canEdit && <Btn onClick={() => newAppliance(m)}>Add an appliance</Btn>}>Add the fridge, the washing machine and the rest, with their warranties and manuals.</None>;
  return rooms ? <RoomMap m={m} jobs={jobs} /> : <ApplianceTable m={m} of={of} />;
}

function Homes({ m }: { m: HouseView }) {
  const canEdit = useApp((s) => s.canEdit);
  const [path, setPath] = useState('');
  const projects = useTyped((p) => isProjectProps(p));
  const h = m.homes.find((x) => x.path === path) ?? m.homes[0];
  const mine = projectsInRoom(projects, 'house');
  return (
    <>
      {m.homes.length > 1 && <PickOne name="Homes" value={h.path} onChange={setPath} of={m.homes.map((x) => ({ id: x.path, label: x.name }))} />}
      {h ? <HomeBody key={h.path} m={m} h={h} /> : <None title="Your home isn’t written down yet" act={canEdit && <Btn onClick={newHome}>Add your home</Btn>}>Its rooms, who supplies the power and water, and notes on the network and printers.</None>}
      <Belongs name="Projects at home" of={mine} others={projects.filter((p) => !mine.includes(p))} say="A project can belong to House: a renovation, the garden." open={(p, e) => A.openPath(p.path, { where: A.whereOf(e) })} add={(p) => void setProp(p.path, 'rooms', addLink(p.props.rooms ?? null, 'House'))} />
    </>
  );
}

function HomeBody({ m, h }: { m: HouseView; h: Home }) {
  const canEdit = useApp((s) => s.canEdit);
  const bills = new Map(h.utilities.map((u) => [u.row, utilityBillMatch(u.values, m.bills)]));
  const table = (kind: string, id: 'rooms' | 'utilities' | 'network') => ({ save: (row: { row: number; title: string }, field: string, v: string) => setField('house', kind, h.path, field, v, row), remove: (row: { row: number; title: string }) => takeOut('house', h.path, id, row) });
  const rows = <T extends string>(of: { row: number; values: Record<T, string> }[], also: (x: { row: number; values: Record<T, string> }) => Record<string, string> = () => ({})) => of.map((r) => ({ row: r.row, values: { ...r.values, ...also(r) } }));
  return (
    <>
      <Part name={h.name} acts={<Btn kind="quiet" onClick={(e) => A.openPath(h.path, { where: A.whereOf(e) })}>Open its note</Btn>}>
        <FactList
          of={[
            { name: 'Address', field: 'address', value: h.address },
            { name: 'Owned or renting', field: 'ownership', value: h.ownership, of: ['', ...OWNERSHIP] },
            { name: 'Moved in', field: 'moved_in', as: 'day', value: h.movedIn ?? '', shown: day(h.movedIn, m.today) },
            { name: h.ownership === 'Renting' ? 'Agent' : 'Who to call', field: 'contact', value: h.contact, of: ['', ...m.people], own: true, go: (e) => openPeopleFrom(h.contact, { ctrlKey: e.ctrlKey, metaKey: e.metaKey, target: e.currentTarget as HTMLElement }) },
          ]}
          save={(field, v) => setField('house', 'house', h.path, field, v)}
        />
      </Part>
      <Part name="Utilities" count={h.utilities.length || undefined}>
        {h.utilities.length > 0 && (
          <Ledger
            name="Utilities"
            title="utility"
            cols={[
              { key: 'utility', name: 'Utility' },
              { key: 'provider', name: 'Provider' },
              { key: 'plan', name: 'Plan' },
              { key: 'account', name: 'Account' },
              { key: 'phone', name: 'Phone' },
              { key: 'notes', name: 'Notes' },
              ...([...bills.values()].some(Boolean) ? [{ key: 'bill', name: 'Bill', fixed: true, shown: (v: string) => v && <button type="button" className="d-link" onClick={() => openModule('finance')}>{v}</button> }] : []),
            ]}
            rows={rows(h.utilities, (u) => { const b = bills.get(u.row); return { bill: b ? (b.due ? `Due ${day(b.due, m.today)}` : 'In Money') : '' }; })}
            {...table('utility', 'utilities')}
          />
        )}
        {canEdit && <LineBox name="Add one, like Electricity or Internet" save={(v) => addRow('house', h.path, 'utilities', { utility: v })} />}
      </Part>
      <Part name="Rooms" count={h.rooms.length || undefined}>
        {h.rooms.length > 0 && (
          <Ledger
            name="Rooms"
            title="room"
            cols={[
              { key: 'room', name: 'Room' },
              { key: 'floor', name: 'Floor' },
              { key: 'things', name: 'Appliances', n: true, fixed: true },
              { key: 'notes', name: 'Notes' },
            ]}
            rows={rows(h.rooms, (r) => ({ things: String(m.appliances.filter((a) => !isGone(a) && r.values.room && a.room.toLowerCase() === r.values.room.toLowerCase()).length || '') }))}
            {...table('room', 'rooms')}
          />
        )}
        {canEdit && <LineBox name="Add a room" save={(v) => addRow('house', h.path, 'rooms', { room: v })} />}
      </Part>
      <Part name="Network and printers" count={h.network.length || undefined}>
        {h.network.length > 0 && <Ledger name="Network and printers" title="thing" cols={[{ key: 'thing', name: 'Thing' }, { key: 'details', name: 'Details' }, { key: 'notes', name: 'Notes' }]} rows={rows(h.network)} {...table('network', 'network')} />}
        {canEdit && <LineBox name="Add one, like the router or the printer" save={(v) => addRow('house', h.path, 'network', { thing: v })} />}
        <p className="d-said">Passwords go in <Word onClick={() => A.openSecrets()}>Secrets</Word>, not here.</p>
      </Part>
      <Kept module="house" rel={h.path} of={h.name} files={h.files} say="The lease or contract, plans and photos of the house." />
    </>
  );
}
