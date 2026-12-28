// A site's own page (what is there, room by room) and a device's.

import { useState } from 'react';
import { DEVICE_KINDS, DEVICE_STATUSES, SITE_KINDS, SITE_STATUSES } from '../../../../../../shared/work-modules';
import type { Device, Site } from '../../../../../../shared/work-sites';
import { joinNames, plural } from '../../../../../../shared/words';
import * as A from '../../../../state/actions';
import { usePartOn } from '../../../../state/modules';
import { openPersonByName } from '../../../../state/openRef';
import { useApp } from '../../../../state/store';
import { workDid } from '../../../../state/workModules';
import type { TabState } from '../../../../state/workspace';
import { Shape, Ways, WholeLife } from '../../../kit/figures';
import { Facts, PackSheet } from '../../../kit/pack';
import { Btn, Part, Row, Rows } from '../../../kit/parts';
import { keep, kept } from '../../view/book';
import { Files } from '../files';
import { useNarrow } from '../narrow';
import { askDay, Change, day, Leads } from '../pw/parts';
import { addPhotos, call, moveToSite, newDevice, newPatch, newRoom, openAt, save, type SitesView } from './act';
import { RoomMap } from './Rooms';
import { deviceMenu, DeviceTable, PATCHES, PatchTable, RoomTable, standing } from './tables';

export function SitePage({ tab, m, s }: { tab: TabState; m: SitesView; s: Site }) {
  const canEdit = useApp((x) => x.canEdit);
  const patchOn = usePartOn('sites', 'patch');
  const points = useNarrow(PATCHES, patchOn ? s.patch : [], 'Its patch points');
  const [way, setWay] = useState(() => kept('nv-packs-rooms', 'map'));
  const all = m.devices.filter((d) => d.sitePath === s.path);
  const devices = [...all.filter((d) => d.status !== 'Retired'), ...all.filter((d) => d.status === 'Retired')];
  const todo = patchOn ? s.patch.filter((x) => x.open) : [];
  const late = todo.filter((x) => x.days !== null && x.days < 0);
  const project = m.projects.find((p) => p.name === s.project);
  const set = (field: string) => (value: string) => save({ kind: 'site', path: s.path, field, value });
  const change = (name: string, field: string, value: string, of?: readonly string[]) => <Change name={name} value={value} of={of} save={set(field)} />;
  const has = [s.rooms.length && plural(s.rooms.length, 'room'), s.devices && plural(s.devices, 'device')].filter((x) => !!x) as string[];
  return (
    <PackSheet
      tab={tab}
      record={{ title: s.name, from: 'overview', path: s.path }}
      top={points.numbers}
      lede={
        <>
          {s.status !== 'Active' && `${s.status}. `}
          {has.length ? `It has ${joinNames(has)}` : 'Nothing is kept here yet'}
          {todo.length ? <>, and {plural(todo.length, 'patch point')} to do{late.length ? <>, <span data-tone="late">{late.length === todo.length ? 'late' : `${late.length} late`}</span></> : ''}.</> : patchOn && s.patch.length ? ', and every patch point is live.' : '.'}
        </>
      }
      acts={canEdit && <Btn kind="main" onClick={() => newDevice(m, { site: s.name })}>New device</Btn>}
      menu={() => [
        { label: 'Add a room', icon: 'grid', disabled: !canEdit, run: () => newRoom(s) },
        ...(patchOn ? [{ label: 'Add a patch point', icon: 'branch' as const, disabled: !canEdit, run: () => newPatch(s, m) }] : []),
        { label: 'Add photos', icon: 'image', disabled: !canEdit, run: () => void addPhotos(s.path, s.name) },
        ...(patchOn && s.patch.length ? [{ label: 'Save the patch points as a CSV', icon: 'download' as const, run: () => void workDid(call<string | null>('export-patch-csv', s.path), (f) => (f ? `Saved ${f.split(/[\\/]/).pop()}.` : '')) }] : []),
      ]}
    >
      <Part name="Rooms" count={s.rooms.length || undefined} acts={<>{canEdit && <Btn kind="quiet" onClick={() => newRoom(s)}>Add a room</Btn>}{s.rooms.length > 0 && <Ways name="Rooms" value={way} onChange={(w) => (setWay(w), keep('nv-packs-rooms', w))} of={[{ id: 'map', label: 'Room by room', icon: 'grid' }, { id: 'list', label: 'List', icon: 'list' }]} />}</>}>
        {!s.rooms.length ? <p className="d-said">Add the comms room, the shop floor or the offices, and place devices in them.</p> : way === 'map' ? <RoomMap s={s} m={m} /> : <RoomTable s={s} m={m} />}
      </Part>
      {patchOn && s.patch.length > 0 && <Part name="Patch points" count={s.patch.length} acts={canEdit && <Btn kind="quiet" onClick={() => newPatch(s, m)}>Add one</Btn>}><PatchTable of={points.of.toSorted((a, b) => Number(b.open) - Number(a.open))} m={m} here="site" /></Part>}
      {devices.length > 0 && <Part name="Devices" count={devices.length}><DeviceTable of={devices} m={m} here /></Part>}
      <div className="d-spread pw-two pw-below">
        <Part name="The site">
          <Facts
            of={[
              ['Kind', change('Kind', 'site_kind', s.kind, SITE_KINDS)],
              ['Code', change('Code', 'code', s.code)],
              ['Address', change('Address', 'address', s.address)],
              ['Standing', change('Standing', 'status', s.status, SITE_STATUSES)],
              ['You deal with', <Leads key="c" name="Contact" value={s.contact} of={m.people.length ? ['', ...m.people] : undefined} own to={(e) => void openPersonByName(s.contact, A.whereOf(e))} save={set('contact')} />],
              ['Project', <Leads key="p" name="Project" value={s.project} of={['', ...m.projects.map((p) => p.name)]} to={project ? (e) => A.openPath(project.path, { where: A.whereOf(e) }) : undefined} save={set('project')} />],
            ]}
          />
        </Part>
        <Files name="Photos and papers" of={s.files} act="Add photos" keep={() => void addPhotos(s.path, s.name)} none="Photos of the racks, the floor plan or the shopfront can be kept here." />
      </div>
    </PackSheet>
  );
}

export function DevicePage({ tab, m, d }: { tab: TabState; m: SitesView; d: Device }) {
  const canEdit = useApp((s) => s.canEdit);
  const patchOn = usePartOn('sites', 'patch');
  const set = (field: string) => (value: string) => save({ kind: 'device', path: d.path, field, value });
  const change = (name: string, field: string, value: string, of?: readonly string[]) => <Change name={name} value={value} of={of} save={set(field)} />;
  const date = (name: string, field: string, value: string | null) => <Change name={name} kind="date" value={value ?? ''} shown={value && day(value, m.today)} save={set(field)} />;
  const gone = d.warrantyDays !== null && d.warrantyDays < 0;
  const life = ([['purchased', 'Bought', d.purchased], ['warranty', gone ? 'Warranty ended' : 'Warranty ends', d.warranty], ['eol', 'Replace it by', d.eol]] as const).flatMap(([id, name, iso]) => (iso ? [{ id, name, iso }] : []));
  const left = d.eolDays ?? d.warrantyDays ?? 0;
  const same = (x: string, y: string) => !!x && x.toLowerCase() === y.toLowerCase();
  const site = m.sites.find((s) => s.path === d.sitePath);
  const points = patchOn ? (site?.patch.filter((x) => same(x.device, d.name)) ?? []) : [];
  const beside = m.devices.filter((x) => x !== d && !!d.room && x.sitePath === d.sitePath && x.status !== 'Retired' && same(x.room, d.room));
  return (
    <PackSheet
      tab={tab}
      record={{ title: d.name, from: 'inventory', path: d.path }}
      lede={
        <>
          {d.status}{d.site && ` at ${d.site}`}{d.room && `, in the ${d.room.toLocaleLowerCase('en-AU')}`}{d.assigned && `, with ${d.assigned}`}.
          {d.warranty && <> <span data-tone={gone && d.status !== 'Retired' ? 'late' : undefined}>Its warranty {gone ? 'ended' : 'ends'} on {day(d.warranty, m.today)}.</span></>}
        </>
      }
      acts={canEdit && <Btn onClick={() => moveToSite(d, m)}>Move it</Btn>}
      top={<WholeLife name={`The life of ${d.name}`} today={m.today} of={life} tone={d.status === 'Retired' ? 'none' : left < 0 ? 'bad' : left <= m.remindDays ? 'warn' : 'ok'} onPick={canEdit ? (id) => { const x = life.find((y) => y.id === id)!; askDay({ title: x.name, value: x.iso, save: set(id) }); } : undefined} />}
      menu={() => deviceMenu(d, m, canEdit).slice(1, -3)}
    >
      <div className="d-spread pw-two">
        <Part name="The device">
          <Facts
            of={[
              ['Kind', change('Kind', 'device_kind', d.kind, DEVICE_KINDS)],
              ['Make', change('Make', 'make', d.make)],
              ['Model', change('Model', 'model', d.model)],
              ['Serial', change('Serial', 'serial', d.serial)],
              ['Asset tag', change('Asset tag', 'asset_tag', d.assetTag)],
              ['Site', <Leads key="s" name="Site" value={d.site} of={['', ...m.sites.map((s) => s.name)]} to={d.sitePath ? () => openAt('site', d.sitePath!) : undefined} save={set('site')} />],
              ['Room', change('Room', 'room', d.room)],
              ['Whose', <Leads key="a" name="Whose" value={d.assigned} of={m.people.length ? ['', ...m.people] : undefined} own to={(e) => void openPersonByName(d.assigned, A.whereOf(e))} save={set('assigned')} />],
              ['Standing', change('Standing', 'status', d.status, DEVICE_STATUSES)],
              ['Bought', date('Bought', 'purchased', d.purchased)],
              ['Warranty ends', date('Warranty ends', 'warranty', d.warranty)],
              ['Replace it by', date('Replace it by', 'eol', d.eol)],
            ]}
          />
        </Part>
        <div>
          {points.length > 0 && <Part name="Where it plugs in" count={points.length > 1 ? points.length : undefined}><PatchTable of={points} m={m} here="device" /></Part>}
          <Files name="Photos and papers" of={d.files} act="Add photos" keep={() => void addPhotos(d.path, d.name)} none="A photo of it, or of its label, can be kept here." />
          {beside.length > 0 && (
            <Part name="In the same room" count={beside.length}>
              <Rows name="In the same room">{beside.map((x) => <Row key={x.path} lead={<Shape of={standing(x.status) ?? 'none'} />} name={x.name} aside={x.status === 'In use' ? x.kind : x.status} onOpen={() => openAt('device', x.path)} />)}</Rows>
            </Part>
          )}
        </div>
      </div>
    </PackSheet>
  );
}
