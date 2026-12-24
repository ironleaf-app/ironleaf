// Devices, patch points and rooms as ruled tables, across every site and on one site's page.

import { dueWords } from '../../../../../../shared/finance';
import { DEVICE_STATUSES, PATCH_STATUSES } from '../../../../../../shared/work-modules';
import type { Device, PatchPoint, Site } from '../../../../../../shared/work-sites';
import type { MenuItem } from '../../../../components/Menu';
import * as A from '../../../../state/actions';
import { showError, useApp } from '../../../../state/store';
import { workDid } from '../../../../state/workModules';
import { Change, Ledger, Mark, When } from '../pw/parts';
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

export const warrantyWords = (d: Device, today: string) => (d.warranty ? <span className={d.warrantyDays !== null && d.warrantyDays < 0 ? 'd-late' : undefined}>{d.warrantyDays !== null && d.warrantyDays < 0 ? 'Ended ' : ''}{dueWords(d.warranty, today)}</span> : '');

export function DeviceTable({ of, m, here }: { of: Device[]; m: SitesView; here?: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const set = (d: Device, field: string) => (value: string) => save({ kind: 'device', path: d.path, field, value });
  return (
    <Ledger
      name="Devices"
      first="Device"
      of={of}
      id={(d) => d.path}
      title={(d) => d.name}
      say={(d) => [d.kind, d.serial && `serial ${d.serial}`, d.assetTag && `tag ${d.assetTag}`].filter(Boolean).join(', ')}
      done={(d) => d.status === 'Retired'}
      open={(d) => openAt('device', d.path)}
      menu={(d) => deviceMenu(d, m, canEdit)}
      cols={[
        ...(here ? [] : [{ name: 'Site', cell: (d: Device) => <Change name="Site" value={d.site} of={['', ...m.sites.map((s) => s.name)]} save={set(d, 'site')} /> }]),
        { name: 'Room', wide: !here, cell: (d) => <Change name="Room" value={d.room} of={m.sites.find((s) => s.path === d.sitePath)?.rooms.map((r) => r.name)} own save={set(d, 'room')} /> },
        { name: 'Whose', wide: true, cell: (d) => <Change name="Whose" value={d.assigned} of={m.people.length ? ['', ...m.people] : undefined} own save={set(d, 'assigned')} /> },
        { name: 'Standing', cell: (d) => <Change name="Standing" value={d.status} of={DEVICE_STATUSES} save={set(d, 'status')} /> },
        { name: 'Warranty', wide: true, cell: (d) => <Change name="Warranty ends" kind="date" value={d.warranty ?? ''} shown={warrantyWords(d, m.today)} save={set(d, 'warranty')} /> },
      ]}
    />
  );
}

/** Patched and working: live, and dated today when it had no day. */
export const markLive = async (x: PatchPoint, today: string) => {
  const cell = { kind: 'patch', path: x.site, row: x.row, title: x.point };
  return (await save({ ...cell, field: 'status', value: 'Live' })) && (!!x.date || (await save({ ...cell, field: 'date', value: today })));
};

export function PatchTable({ of, m, here }: { of: PatchPoint[]; m: SitesView; here?: boolean }) {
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
      done={live}
      open={here ? undefined : (x) => openAt('site', x.site)}
      menu={(x) => [
        { label: live(x) ? 'Still to patch' : 'Mark it live', icon: 'check', disabled: !canEdit, run: () => void (live(x) ? save({ kind: 'patch', path: x.site, row: x.row, title: x.point, field: 'status', value: 'To patch' }) : markLive(x, m.today)) },
        ...(here ? [] : [{ label: `Open ${x.siteName}`, icon: 'pin' as const, run: () => openAt('site', x.site) }]),
        { separator: true },
        { label: 'Take it out', icon: 'trash', danger: true, disabled: !canEdit, run: () => void workDid(call<string>('remove-row', x.site, 'patch', x.row, x.point)) },
      ]}
      cols={[
        ...(here ? [] : [{ name: 'Site', cell: (x: PatchPoint) => x.siteName }]),
        { name: 'Room', wide: !here, cell: (x) => cell(x, 'Room', 'room', x.room, ['', ...(m.sites.find((s) => s.path === x.site)?.rooms.map((r) => r.name) ?? [])]) },
        { name: 'Switch', wide: true, cell: (x) => cell(x, 'Switch', 'switch', x.switch) },
        { name: 'Port', wide: true, cell: (x) => cell(x, 'Port', 'port', x.port) },
        { name: 'VLAN', wide: true, cell: (x) => cell(x, 'VLAN', 'vlan', x.vlan) },
        { name: 'Device', cell: (x) => cell(x, 'Device', 'device', x.device, ['', ...m.devices.filter((d) => d.sitePath === x.site && d.status !== 'Retired').map((d) => d.name)]) },
        { name: 'State', wide: true, cell: (x) => cell(x, 'State', 'status', x.status, PATCH_STATUSES) },
        { name: 'Day', cell: (x) => <Change name="Day" kind="date" value={x.date ?? ''} shown={live(x) ? dueWords(x.date!, m.today) : <When iso={x.date} today={m.today} />} none={x.dateWords || 'Add'} save={(v) => save({ kind: 'patch', path: x.site, row: x.row, title: x.point, field: 'date', value: v })} /> },
      ]}
    />
  );
}

export function RoomTable({ s, m }: { s: Site; m: SitesView }) {
  const canEdit = useApp((x) => x.canEdit);
  const at = (x: { room: string }, name: string) => !!name && x.room.toLowerCase() === name.toLowerCase();
  const cell = (r: Site['rooms'][number], name: string, field: string, value: string) => <Change name={name} value={value} save={(v) => save({ kind: 'room', path: s.path, row: r.row, title: r.name, field, value: v })} />;
  return (
    <Ledger
      name="Rooms"
      first="Room"
      of={s.rooms}
      id={(r) => String(r.row)}
      title={(r) => cell(r, 'Room', 'title', r.name)}
      say={(r) => m.devices.filter((d) => d.sitePath === s.path && d.status !== 'Retired' && at(d, r.name)).map((d) => d.name).join(', ')}
      menu={(r) => [
        { label: 'Add a device here', icon: 'plus', disabled: !canEdit, run: () => newDevice(m, { site: s.name, room: r.name }) },
        { separator: true },
        { label: 'Take the room out', icon: 'trash', danger: true, disabled: !canEdit, run: () => void workDid(call<string>('remove-row', s.path, 'rooms', r.row, r.name)) },
      ]}
      cols={[
        { name: 'Floor', cell: (r) => cell(r, 'Floor', 'floor', r.floor) },
        { name: 'What for', cell: (r) => cell(r, 'What for', 'purpose', r.purpose) },
        { name: 'Patch points', n: true, wide: true, cell: (r) => s.patch.filter((x) => at(x, r.name)).length || '' },
      ]}
    />
  );
}
