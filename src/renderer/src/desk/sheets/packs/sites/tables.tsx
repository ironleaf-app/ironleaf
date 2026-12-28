// Devices, patch points and rooms as ruled tables, across every site and on one site's page.

import { dueWords } from '../../../../../../shared/finance';
import { DEVICE_STATUSES, PATCH_STATUSES, SITE_STATUSES } from '../../../../../../shared/work-modules';
import type { Device, LifeItem, PatchPoint, Site } from '../../../../../../shared/work-sites';
import { plural } from '../../../../../../shared/words';
import type { MenuItem } from '../../../../components/Menu';
import { fileUrl } from '../../../../lib/resolve';
import * as A from '../../../../state/actions';
import { openPersonByName } from '../../../../state/openRef';
import { showError, useApp } from '../../../../state/store';
import { workDid } from '../../../../state/workModules';
import { Bricks, Life, LifeDays, lifeOver, Run } from '../../../kit/figures';
import { Drawn, Goes } from '../ledger';
import type { Kind } from '../narrow';
import { Change, type Col, Ledger, Mark, State, When } from '../pw/parts';
import { addPhotos, call, moveToSite, newDevice, newWarranty, openAt, save, type SitesView } from './act';

export const deviceMenu = (d: Device, m: SitesView, canEdit: boolean): MenuItem[] => [
  { label: 'Move it', icon: 'pin', disabled: !canEdit, run: () => moveToSite(d, m) },
  { label: d.status === 'Spare' ? 'Put it in use' : 'Keep it as a spare', icon: 'layers', disabled: !canEdit, run: () => void workDid(call<string>('move-device', d.path, d.status === 'Spare' ? { status: 'In use' } : { status: 'Spare', room: '' })) },
  { label: 'New warranty date', icon: 'clock', disabled: !canEdit, run: () => newWarranty(d) },
  { label: 'Keep a photo with it', icon: 'image', disabled: !canEdit, run: () => void addPhotos(d.path, d.name) },
  { label: 'Mark retired', icon: 'history', disabled: !canEdit || d.status === 'Retired', run: () => void save({ kind: 'device', path: d.path, field: 'status', value: 'Retired' }) },
  { label: 'Open its note', icon: 'notes', run: () => A.openPath(d.path, { where: 'tab' }) },
  { separator: true },
  { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(d.path).catch(showError) },
];

const warrantyWords = (d: Device, today: string) => d.warranty && `${(d.warrantyDays ?? 0) < 0 ? 'Ended ' : ''}${dueWords(d.warranty, today)}`;

export const DEVICES: readonly Kind<Device>[] = [
  { id: 'repair', label: 'in repair', tone: 'late', is: (d) => d.status === 'In repair' },
  { id: 'use', label: 'in use', is: (d) => d.status === 'In use' },
  { id: 'spare', label: 'spare', is: (d) => d.status === 'Spare' },
  { id: 'order', label: 'on order', is: (d) => d.status === 'On order' },
  { id: 'over', label: 'out of warranty', is: (d) => d.status !== 'Retired' && (d.warrantyDays ?? 0) < 0 },
  { id: 'retired', label: 'retired', is: (d) => d.status === 'Retired' },
];
/** From the day it was bought to the day it should be replaced, or its warranty ends; the warranty marked on the way. */
const lifeOf = (d: Device) => ({ from: d.purchased, to: d.eol ?? d.warranty, mark: d.eol && d.warranty !== d.eol ? d.warranty : null });
/** The column that draws it, over the years all of them share. */
function lifeCol<T>(of: readonly T[], device: (x: T) => Device, m: SitesView): Col<T>[] {
  const lives = of.map((x) => lifeOf(device(x))).filter((l) => l.to);
  if (!lives.length) return [];
  const over = lifeOver(lives, m.today);
  return [{
    name: 'Its life',
    from: 'm',
    under: false,
    w: 'minmax(180px, 1.8fr)',
    head: <LifeDays today={m.today} over={over} />,
    cell: (x) => {
      const d = device(x);
      const life = lifeOf(d);
      const left = d.eolDays ?? d.warrantyDays ?? 0;
      return life.to && <Life {...life} today={m.today} over={over} tone={d.status === 'Retired' ? 'none' : left < 0 ? 'bad' : left <= m.remindDays ? 'warn' : 'ok'} name={[d.purchased && `Bought ${dueWords(d.purchased, m.today)}`, d.warranty && `warranty ${(d.warrantyDays ?? 0) < 0 ? 'ended' : 'ends'} ${dueWords(d.warranty, m.today)}`, d.eol && `replace it by ${dueWords(d.eol, m.today)}`].filter(Boolean).join(', ')} />;
    },
  }];
}
export function DeviceTable({ of, m, here }: { of: Device[]; m: SitesView; here?: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const set = (d: Device, field: string) => (value: string) => save({ kind: 'device', path: d.path, field, value });
  return (
    <Ledger
      name="Devices"
      first="Device"
      w="minmax(min(170px, 42%), 2.2fr)"
      of={of}
      id={(d) => d.path}
      title={(d) => d.name}
      say={(d) => [d.kind, d.serial && `serial ${d.serial}`, d.assetTag && `tag ${d.assetTag}`]}
      past={(d) => d.status === 'Retired'}
      near={(d) => d.path}
      open={(d) => openAt('device', d.path)}
      menu={(d) => deviceMenu(d, m, canEdit)}
      cols={[
        ...(here ? [] : [{ name: 'Site', w: 'minmax(92px, max-content)', by: (d: Device) => d.site, cell: (d: Device) => <Change name="Site" value={d.site} of={['', ...m.sites.map((s) => s.name)]} save={set(d, 'site')} /> }]),
        { name: 'Room', from: here ? undefined : 'l', w: 'minmax(92px, max-content)', by: (d) => d.room, cell: (d) => <Change name="Room" value={d.room} of={m.sites.find((s) => s.path === d.sitePath)?.rooms.map((r) => r.name)} own save={set(d, 'room')} /> },
        { name: 'Whose', from: 'l', w: 'minmax(92px, max-content)', by: (d) => d.assigned, cell: (d) => <Change name="Whose" value={d.assigned} of={m.people.length ? ['', ...m.people] : undefined} own save={set(d, 'assigned')} /> },
        { name: 'Standing', w: 'minmax(90px, max-content)', by: (d) => d.status, cell: (d) => <Change name="Standing" value={d.status} shown={<State tone={standing(d.status)} words={d.status} />} of={DEVICE_STATUSES} save={set(d, 'status')} /> },
        ...lifeCol(of, (d) => d, m),
        { name: 'Warranty', from: 'l', under: 'warranty', w: 'minmax(110px, max-content)', by: (d) => d.warranty, cell: (d) => <Change name="Warranty ends" kind="date" value={d.warranty ?? ''} shown={warrantyWords(d, m.today)} save={set(d, 'warranty')} /> },
      ]}
    />
  );
}
export const standing = (s: string) => (s === 'In use' ? 'ok' : s === 'In repair' ? 'bad' : undefined);

export const PATCHES: readonly Kind<PatchPoint>[] = [
  { id: 'late', label: 'late', tone: 'late', is: (x) => x.open && (x.days ?? 0) < 0 },
  { id: 'todo', label: 'to patch', tone: 'soon', is: (x) => x.open },
  { id: 'live', label: 'live', is: (x) => x.status === 'Live' },
];
/** How many are live, drawn and said. */
export const Patched = ({ of }: { of: readonly PatchPoint[] }) => {
  const live = of.filter((x) => x.status === 'Live').length;
  const all = of.filter((x) => x.open).length + live;
  return all > 0 && <span className="pk-line"><Drawn><Run part={live / all} tone="ok" name={`${live} of ${all} patch points live`} /></Drawn>{live ? `${live} of ${all}` : `${all} to do`}</span>;
};

/** Patched and working: live, and dated today when it had no day. */
export const markLive = async (x: PatchPoint, today: string) => {
  const cell = { kind: 'patch', path: x.site, row: x.row, title: x.point };
  return (await save({ ...cell, field: 'status', value: 'Live' })) && (!!x.date || (await save({ ...cell, field: 'date', value: today })));
};

/** `here`: the page it stands on, which says the site, or the device, itself. */
export function PatchTable({ of, m, here }: { of: PatchPoint[]; m: SitesView; here?: 'site' | 'device' }) {
  const canEdit = useApp((s) => s.canEdit);
  const cell = (x: PatchPoint, name: string, field: string, value: string, choices?: readonly string[]) => <Change name={name} value={value} of={choices} own save={(v) => save({ kind: 'patch', path: x.site, row: x.row, title: x.point, field, value: v })} />;
  const live = (x: PatchPoint) => x.status === 'Live';
  return (
    <Ledger
      name="Patch points"
      first="Point"
      of={of}
      id={(x) => `${x.site}:${x.row}`}
      tick={(x) => <Mark on={live(x)} name={`${x.point} is live`} disabled={!canEdit} job={() => markLive(x, m.today)} />}
      title={(x) => x.point}
      say={(x) => x.notes}
      open={here ? undefined : (x) => openAt('site', x.site)}
      menu={(x) => [
        { label: live(x) ? 'Still to patch' : 'Mark it live', icon: 'check', disabled: !canEdit, run: () => void (live(x) ? save({ kind: 'patch', path: x.site, row: x.row, title: x.point, field: 'status', value: 'To patch' }) : markLive(x, m.today)) },
        ...(here ? [] : [{ label: `Open ${x.siteName}`, icon: 'pin' as const, run: () => openAt('site', x.site) }]),
        { separator: true },
        { label: 'Take it out', icon: 'trash', danger: true, disabled: !canEdit, run: () => void workDid(call<string>('remove-row', x.site, 'patch', x.row, x.point)) },
      ]}
      cols={[
        ...(here ? [] : [{ name: 'Site', by: (x: PatchPoint) => x.siteName, cell: (x: PatchPoint) => x.siteName }]),
        { name: 'Room', wide: !here, by: (x) => x.room, cell: (x) => cell(x, 'Room', 'room', x.room, ['', ...(m.sites.find((s) => s.path === x.site)?.rooms.map((r) => r.name) ?? [])]) },
        { name: 'Switch', from: 'xl', by: (x) => x.switch, cell: (x) => cell(x, 'Switch', 'switch', x.switch) },
        { name: 'Port', wide: true, under: 'port', w: 'minmax(56px, max-content)', by: (x) => Number(x.port) || null, cell: (x) => cell(x, 'Port', 'port', x.port) },
        { name: 'VLAN', wide: true, under: 'VLAN', w: 'minmax(56px, max-content)', by: (x) => Number(x.vlan) || null, cell: (x) => cell(x, 'VLAN', 'vlan', x.vlan) },
        ...(here === 'device' ? [] : [{ name: 'Device', by: (x: PatchPoint) => x.device, cell: (x: PatchPoint) => cell(x, 'Device', 'device', x.device, ['', ...m.devices.filter((d) => d.sitePath === x.site && d.status !== 'Retired').map((d) => d.name)]) }]),
        { name: 'State', from: 'm', w: 'minmax(84px, max-content)', by: (x) => x.status, cell: (x) => cell(x, 'State', 'status', x.status, PATCH_STATUSES) },
        { name: 'Day', w: 'minmax(110px, max-content)', by: (x) => x.date, cell: (x) => <Change name="Day" kind="date" value={x.date ?? ''} shown={live(x) ? dueWords(x.date!, m.today) : <When iso={x.date} today={m.today} />} none={x.dateWords || 'Add'} save={(v) => save({ kind: 'patch', path: x.site, row: x.row, title: x.point, field: 'date', value: v })} /> },
      ]}
    />
  );
}

export function RoomTable({ s, m }: { s: Site; m: SitesView }) {
  const canEdit = useApp((x) => x.canEdit);
  const at = (x: { room: string }, name: string) => !!name && x.room.toLowerCase() === name.toLowerCase();
  const points = (r: Site['rooms'][number]) => s.patch.filter((x) => at(x, r.name)).length || null;
  const cell = (r: Site['rooms'][number], name: string, field: string, value: string) => <Change name={name} value={value} save={(v) => save({ kind: 'room', path: s.path, row: r.row, title: r.name, field, value: v })} />;
  return (
    <Ledger
      name="Rooms"
      first="Room"
      of={s.rooms}
      id={(r) => String(r.row)}
      title={(r) => cell(r, 'Room', 'title', r.name)}
      say={(r) => m.devices.filter((d) => d.sitePath === s.path && d.status !== 'Retired' && at(d, r.name)).map((d) => d.name)}
      menu={(r) => [
        { label: 'Add a device here', icon: 'plus', disabled: !canEdit, run: () => newDevice(m, { site: s.name, room: r.name }) },
        { separator: true },
        { label: 'Take the room out', icon: 'trash', danger: true, disabled: !canEdit, run: () => void workDid(call<string>('remove-row', s.path, 'rooms', r.row, r.name)) },
      ]}
      cols={[
        { name: 'Floor', cell: (r) => cell(r, 'Floor', 'floor', r.floor) },
        { name: 'What for', cell: (r) => cell(r, 'What for', 'purpose', r.purpose) },
        { name: 'Patch points', n: true, wide: true, by: points, under: (r) => plural(points(r)!, 'patch point'), cell: points },
      ]}
    />
  );
}

export const SITES = (m: SitesView, patch: boolean, life: boolean): Kind<Site>[] => [
  ...(patch ? [
    { id: 'late', label: 'with patching late', tone: 'late' as const, is: (s: Site) => s.patch.some((x) => x.open && (x.days ?? 0) < 0) },
    { id: 'patch', label: 'with patching to do', tone: 'soon' as const, is: (s: Site) => s.toPatch > 0 },
  ] : []),
  { id: 'repair', label: 'with something in repair', is: (s) => m.devices.some((d) => d.sitePath === s.path && d.status === 'In repair') },
  ...(life ? [{ id: 'ends', label: 'with a warranty ending', is: (s: Site) => m.lifecycle.some((l) => l.device.sitePath === s.path) }] : []),
  { id: 'active', label: 'active', is: (s) => s.status === 'Active' },
];
export function SiteTable({ of, m, patch }: { of: Site[]; m: SitesView; patch: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <Ledger
      name="Sites"
      first="Site"
      of={of}
      id={(s) => s.path}
      title={(s) => s.name}
      say={(s) => [s.kind, s.code]}
      lead={of.some((s) => s.photos.length) ? (s) => (s.photos[0] ? <img className="ph-thumb" src={fileUrl(s.photos[0])} alt="" loading="lazy" /> : <span className="ph-thumb" />) : undefined}
      past={(s) => s.status === 'Closed'}
      near={(s) => s.path}
      open={(s) => openAt('site', s.path)}
      menu={(s) => [
        { label: 'New device here', icon: 'computer', disabled: !canEdit, run: () => newDevice(m, { site: s.name }) },
        { label: 'Open its note', icon: 'notes', run: () => A.openPath(s.path, { where: 'tab' }) },
        { separator: true },
        { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(s.path) },
      ]}
      cols={[
        { name: 'Where', from: 'l', w: 'minmax(120px, 1.8fr)', by: (s) => s.address, cell: (s) => <Change name="Address" value={s.address} save={(v) => save({ kind: 'site', path: s.path, field: 'address', value: v })} /> },
        { name: 'You deal with', from: 'l', w: 'minmax(92px, max-content)', by: (s) => s.contact, cell: (s) => s.contact && <Goes onClick={(e) => void openPersonByName(s.contact, A.whereOf(e))}>{s.contact}</Goes> },
        { name: 'Rooms', n: true, from: 'l', by: (s) => s.rooms.length || null, under: (s) => plural(s.rooms.length, 'room'), cell: (s) => s.rooms.length || '' },
        { name: 'Devices', w: 'minmax(110px, .8fr)', by: (s) => s.devices, cell: (s) => {
          const repair = m.devices.filter((d) => d.sitePath === s.path && d.status === 'In repair').length;
          return s.devices > 0 && <span className="pk-line" title={[`${s.inUse} in use`, s.spare && `${s.spare} spare`, repair && `${repair} in repair`].filter(Boolean).join(', ')}><Bricks done={s.inUse} open={s.devices - s.inUse - repair} late={repair} most={14} />{s.devices}</span>;
        } },
        ...(patch && of.some((s) => s.patch.length) ? [{ name: 'Patched', under: 'patched', w: 'minmax(150px, 1.2fr)', by: (s: Site) => s.toPatch, cell: (s: Site) => <Patched of={s.patch} /> }] : []),
        { name: 'Standing', from: 'm', w: 'minmax(84px, max-content)', by: (s) => s.status, cell: (s) => <Change name="Standing" value={s.status} of={SITE_STATUSES} save={(v) => save({ kind: 'site', path: s.path, field: 'status', value: v })} /> },
      ]}
    />
  );
}

export const LIVES: readonly Kind<LifeItem>[] = [
  { id: 'over', label: 'already over', tone: 'late', is: (l) => l.days < 0 },
  { id: 'soon', label: 'ending within a month', tone: 'soon', is: (l) => l.days >= 0 && l.days <= 30 },
  { id: 'later', label: 'ending after that', is: (l) => l.days > 30 },
];
export function LifeTable({ of, m }: { of: LifeItem[]; m: SitesView }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <Ledger
      name="Warranty and end of life"
      first="Device"
      of={of}
      id={(l) => `${l.device.path}:${l.what}`}
      title={(l) => l.device.name}
      say={(l) => [l.device.kind, l.device.serial && `serial ${l.device.serial}`]}
      near={(l) => l.device.path}
      open={(l) => openAt('device', l.device.path)}
      menu={(l) => deviceMenu(l.device, m, canEdit)}
      cols={[
        { name: 'Site', from: 'l', by: (l) => l.device.site, cell: (l) => l.device.site },
        ...lifeCol(of, (l) => l.device, m),
        { name: 'What', w: 'minmax(150px, max-content)', by: (l) => l.date, cell: (l) => <span className={l.days < 0 ? 'd-late' : undefined}>{l.words}</span> },
        { name: '', w: 'max-content', cell: (l) => canEdit && l.what === 'warranty' && <button type="button" className="d-link" onClick={() => newWarranty(l.device)}>New date</button> },
      ]}
    />
  );
}
