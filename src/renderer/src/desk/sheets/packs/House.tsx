// House: the jobs that come round and what is due now, the appliances room by room with their warranties and manuals,
// and the home itself with its rooms, utilities and network.

import { useMemo, useState } from 'react';
import { currentSeasonalPack, houseRecords, houseSectionViews, HOUSE_EDITABLE, planSeasonalPack, utilityBillMatch, type Home, type Job } from '../../../../../shared/house';
import { OWNERSHIP } from '../../../../../shared/personal-modules';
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
import { PackSheet, PackStart } from '../../kit/pack';
import { Btn, None, Part, PickOne } from '../../kit/parts';
import type { SheetProps } from '../../sheet';
import { addRow, Belongs, day, dueIn, FactList, Kept, keepFiles, Ledger, LineBox, listed, lower, placeIn, Reading, RecordTables, setField, takeOut, useAsTable, useTyped } from './ph';
import { addMenu, addSeason, houseOptions, isGone, newAppliance, newHome, newJob, openAppliance, openJob, openRoom, roomsOf, warranty, type HouseView } from './house/house';
import { AppliancePage, ApplianceRows, JobPage, JobRows, RoomPage } from './house/Records';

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
  const [asTable, tableTool] = useAsTable(`house-${part}`);
  const records = useMemo(() => (m && asTable ? houseRecords(m) : []), [m, asTable]);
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
  const table = part === 'maintenance' || (part === 'appliances' && m.appliances.length > 0);
  const menu = (): MenuItem[] => [
    { label: 'When it tells you', icon: 'settings', disabled: !canEdit, run: () => houseOptions(m) },
    { label: 'Show the folder', icon: 'folder', run: () => A.revealInExplorer(m.folder) },
  ];
  const main = part === 'maintenance' ? <Btn kind="main" onClick={() => newJob(m)}>Add a job</Btn> : part === 'appliances' ? <Btn kind="main" onClick={() => newAppliance(m)}>Add an appliance</Btn> : <Btn kind="main" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, addMenu(m, jobsOn))}>Add</Btn>;
  const tables = (section: string) => <RecordTables module="house" part={section} made={houseSectionViews(section)} records={records} editable={HOUSE_EDITABLE} people={m.people} open={(r) => r.path && (r.kind === 'upkeep' ? openJob(r.path) : openAppliance(r.path))} />;
  return (
    <PackSheet tab={tab} parts={empty ? [] : parts} here={part} menu={menu} tools={table && tableTool} acts={canEdit && !empty && main} lede={!empty && part === 'overview' ? <Say m={m} jobs={jobsOn} warranties={warrantiesOn} /> : undefined}>
      {empty ? (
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
      ) : asTable && table ? <>{tables(part)}{part === 'appliances' && warrantiesOn && tables('warranties')}</>
        : part === 'maintenance' ? <Jobs m={m} />
          : part === 'appliances' ? <Appliances m={m} />
            : part === 'house' ? <Homes m={m} />
              : <Due m={m} jobs={jobsOn} warranties={warrantiesOn} />}
    </PackSheet>
  );
}

function Say({ m, jobs, warranties }: { m: HouseView; jobs: boolean; warranties: boolean }) {
  const late = jobs ? m.due.filter((j) => j.state === 'Overdue') : [];
  const next = m.jobs.find((j) => j.state === 'Later');
  const ends = warranties ? m.warranties.find((a) => (a.warrantyDays ?? -1) >= 0) : undefined;
  return (
    <>
      {late.length === 1 && <span className="d-late">“{late[0].name}” is {dueIn(late[0].days!)}. </span>}
      {late.length > 1 && <span className="d-late">{late.length} jobs are late, the oldest by {plural(-late[0].days!, 'day')}. </span>}
      {jobs && !late.length && (m.due.length ? `${m.due.length === 1 ? 'One job is' : `${m.due.length} jobs are`} due in the next ${plural(m.jobDays, 'day')}. ` : m.jobs.length ? `Nothing is due${next ? `: next is “${next.name}”, ${dueIn(next.days!)}` : ''}. ` : 'No jobs come round yet. ')}
      {ends && `${ends.name}: ${lower(warranty(ends, m.today))}.`}
    </>
  );
}

function Due({ m, jobs, warranties }: { m: HouseView; jobs: boolean; warranties: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const season = currentSeasonalPack(m.today);
  const plan = planSeasonalPack(season.id, m.today, m.jobs.map((j) => j.name)).jobs;
  const later = m.jobs.filter((j) => j.state === 'Later').slice(0, 3);
  const rooms = roomsOf(m);
  return (
    <>
      {jobs && m.due.length > 0 && <Part name="Due now" count={m.due.length}><JobRows m={m} jobs={m.due} name="Due now" /></Part>}
      {jobs && later.length > 0 && <Part name="Next"><JobRows m={m} jobs={later} name="Next" /></Part>}
      {jobs && !m.due.length && !later.length && <None title="No jobs coming up" act={canEdit && <Btn onClick={() => newJob(m)}>Add a job</Btn>}>Add the ones that come round, like gutters and smoke alarms, and House tells you when each is due.</None>}
      {warranties && m.warranties.length > 0 && <Part name="Warranties ending" count={m.warranties.length}><ApplianceRows m={m} of={m.warranties} name="Warranties ending" /></Part>}
      {jobs && canEdit && plan.length > 0 && (
        <Part name={season.name} acts={<Btn kind="quiet" onClick={() => addSeason(season.id)}>Add {plan.length === 1 ? 'it' : `all ${plan.length}`}</Btn>}>
          <p className="d-said">The usual jobs you don’t have yet{plan[0].next_due && `, the first due ${day(plan[0].next_due, m.today)}`}: {listed(plan.map((x) => lower(x.name)))}.</p>
        </Part>
      )}
      {rooms.length > 0 && (
        <Part name="Rooms" count={rooms.filter((r) => r.name).length || undefined}>
          <p className="ph-rooms">{rooms.map((r) => <button key={r.name} type="button" className="d-link" onClick={(e) => openRoom(r.name, A.whereOf(e))}>{r.name || 'Without a room'} <small>{r.things.length || ''}</small></button>)}</p>
        </Part>
      )}
    </>
  );
}

const GROUPS: [Job['state'], string][] = [['Overdue', 'Late'], ['Due soon', 'Due soon'], ['Later', 'Later'], ['No date', 'No day yet'], ['Paused', 'Paused'], ['Done', 'Done for good']];
function Jobs({ m }: { m: HouseView }) {
  const canEdit = useApp((s) => s.canEdit);
  if (!m.jobs.length) return <None title="No jobs yet" act={canEdit && <Btn onClick={() => newJob(m)}>Add a job</Btn>}>Gutters, smoke alarms, the air conditioner’s filter: add what comes round and you are told when each is due.</None>;
  return GROUPS.map(([state, name]) => {
    const jobs = m.jobs.filter((j) => j.state === state);
    return jobs.length > 0 && <Part key={state} name={name} count={jobs.length}><JobRows m={m} jobs={jobs} name={name} /></Part>;
  });
}

function Appliances({ m }: { m: HouseView }) {
  const canEdit = useApp((s) => s.canEdit);
  const rooms = roomsOf(m).filter((r) => r.things.length);
  const gone = m.appliances.filter(isGone);
  const bare = m.appliances.filter((a) => !isGone(a) && !a.manuals.length);
  if (!m.appliances.length) return <None title="No appliances yet" act={canEdit && <Btn onClick={() => newAppliance(m)}>Add an appliance</Btn>}>Add the fridge, the washing machine and the rest, with their warranties and manuals.</None>;
  return (
    <>
      {rooms.map((r) => (
        <Part key={r.name} name={<button type="button" className="ph-set" onClick={(e) => openRoom(r.name, A.whereOf(e))}>{r.name || 'Without a room'}</button>} count={r.things.length}>
          <ApplianceRows m={m} of={r.things} name={r.name || 'Without a room'} />
        </Part>
      ))}
      {gone.length > 0 && <Part name="Replaced or sold" count={gone.length}><ApplianceRows m={m} of={gone} name="Replaced or sold" /></Part>}
      {canEdit && bare.length > 0 && (
        <Part name="No manual kept">
          <p className="ph-rooms">{bare.map((a) => <button key={a.path} type="button" className="d-link" title={`Add a manual for ${a.name}`} onClick={() => void keepFiles('house', a.path, a.name, 'documents')}>{a.name}</button>)}</p>
        </Part>
      )}
    </>
  );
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
            rows={rows(h.rooms, (r) => ({ things: String(m.appliances.filter((a) => r.values.room && a.room.toLowerCase() === r.values.room.toLowerCase()).length || '') }))}
            {...table('room', 'rooms')}
          />
        )}
        {canEdit && <LineBox name="Add a room" save={(v) => addRow('house', h.path, 'rooms', { room: v })} />}
      </Part>
      <Part name="Network and printers" count={h.network.length || undefined}>
        {h.network.length > 0 && <Ledger name="Network and printers" title="thing" cols={[{ key: 'thing', name: 'Thing' }, { key: 'details', name: 'Details' }, { key: 'notes', name: 'Notes' }]} rows={rows(h.network)} {...table('network', 'network')} />}
        {canEdit && <LineBox name="Add one, like the router or the printer" save={(v) => addRow('house', h.path, 'network', { thing: v })} />}
        <p className="d-said">Passwords go in <button type="button" className="d-link" onClick={() => A.openSecrets()}>Secrets</button>, not here.</p>
      </Part>
      <Kept module="house" rel={h.path} of={h.name} files={h.files} say="The lease or contract, plans and photos of the house." />
    </>
  );
}
