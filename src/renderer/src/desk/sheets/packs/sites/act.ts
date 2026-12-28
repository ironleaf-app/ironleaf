// What Sites does: the forms for a site, a room, a device and a patch point; a device moved, or its warranty renewed;
// photos kept with a record.

import { dueWords } from '../../../../../../shared/finance';
import { todayIso } from '../../../../../../shared/health';
import { DEVICE_KINDS, DEVICE_STATUSES, PATCH_STATUSES, SITE_KINDS, SITE_STATUSES } from '../../../../../../shared/work-modules';
import type { Device, Site, SitesModel } from '../../../../../../shared/work-sites';
import { plural } from '../../../../../../shared/words';
import * as A from '../../../../state/actions';
import { openModule } from '../../../../state/modules';
import { workCall, workDid } from '../../../../state/workModules';
import { openRecordForm, valueWords } from '../../../../views/modules/RecordForm';

export type SitesView = SitesModel & { folder: string; people: string[]; projects: { path: string; name: string }[] };
export const openAt = (kind: 'site' | 'device', rel: string) => openModule('sites', `${kind}:${encodeURIComponent(rel)}`);
export const call = <T,>(name: string, ...args: unknown[]) => workCall<T>('sites', name, ...args);

/** One value changed where it shows (a property, or one cell of a table's row). */
export async function save(payload: { kind: string; path: string; field: string; value: string; row?: number; title?: string }): Promise<boolean> {
  // The job answers null when it has nothing to say: only a thrown error means it wasn't written.
  const r = await workDid(call<string | null>('set-field', { ...payload, ref: payload.row !== undefined ? { row: payload.row } : null }).then((said) => ({ said })), (x) => x.said ?? '');
  return r !== null;
}

export function newSite(m: SitesView | null): void {
  openRecordForm({
    title: 'New site',
    line: 'Its rooms, patch points, devices and photos are kept with it.',
    ok: 'Add the site',
    fields: [
      { key: 'name', label: 'Name', kind: 'text', required: true, wide: true, placeholder: 'Harbour Central' },
      { key: 'kind', label: 'Kind', kind: 'choice', options: [...SITE_KINDS], value: 'Office' },
      { key: 'code', label: 'Code', kind: 'text', placeholder: 'HC-01', hint: 'A store number or site code, if it has one.' },
      { key: 'address', label: 'Address', kind: 'text', wide: true },
      { key: 'contact', label: 'Contact', kind: 'choice', options: ['', ...(m?.people ?? [])], own: true, hint: m?.people.length ? undefined : 'Type a name: a People note can be made for them later.' },
      { key: 'status', label: 'Status', kind: 'choice', options: [...SITE_STATUSES], value: 'Active' },
      { key: 'project', label: 'Project', kind: 'choice', options: ['', ...(m?.projects.map((p) => p.name) ?? [])], hint: 'A fit-out, move or survey this site is part of.' },
    ],
    submit: async (v) => {
      const rel = await call<string>('add-site', { name: valueWords(v, 'name'), kind: valueWords(v, 'kind'), code: valueWords(v, 'code'), address: valueWords(v, 'address'), contact: valueWords(v, 'contact'), status: valueWords(v, 'status'), project: valueWords(v, 'project') });
      await workDid(Promise.resolve(rel), `Added the site ${valueWords(v, 'name')}.`, { label: 'Open', run: () => openAt('site', rel) });
    },
  });
}

export function newDevice(m: SitesView | null, prefill: { site?: string; room?: string; status?: string } = {}): void {
  const sites = m?.sites.map((s) => s.name) ?? [];
  openRecordForm({
    title: 'New device',
    line: 'Its warranty comes to Today before it ends.',
    ok: 'Add the device',
    fields: [
      { key: 'kind', label: 'Kind', kind: 'choice', options: [...DEVICE_KINDS], value: 'Laptop' },
      { key: 'status', label: 'Status', kind: 'choice', options: [...DEVICE_STATUSES], value: prefill.status ?? 'In use' },
      { key: 'make', label: 'Make', kind: 'text', placeholder: 'Brightline' },
      { key: 'model', label: 'Model', kind: 'text', placeholder: 'L14 Gen 4' },
      { key: 'serial', label: 'Serial', kind: 'text' },
      { key: 'asset_tag', label: 'Asset tag', kind: 'text' },
      { key: 'site', label: 'Site', kind: 'choice', options: ['', ...sites], value: prefill.site ?? '', hint: sites.length ? undefined : 'Add a site first to place it there.' },
      { key: 'room', label: 'Room', kind: 'text', value: prefill.room ?? '' },
      { key: 'assigned', label: 'Assigned to', kind: 'choice', options: ['', ...(m?.people ?? [])], own: true },
      { key: 'purchased', label: 'Purchased', kind: 'date' },
      { key: 'warranty', label: 'Warranty ends', kind: 'date' },
      { key: 'eol', label: 'End of life', kind: 'date', hint: 'When it should be replaced.' },
    ],
    submit: async (v) => {
      const input = Object.fromEntries(['kind', 'status', 'make', 'model', 'serial', 'asset_tag', 'site', 'room', 'assigned', 'purchased', 'warranty', 'eol'].map((k) => [k, valueWords(v, k)]));
      const rel = await call<string>('add-device', input);
      await workDid(Promise.resolve(rel), `Added ${A.titleOf(rel)}.`, { label: 'Open', run: () => openAt('device', rel) });
    },
  });
}

export function newRoom(s: Site): void {
  openRecordForm({
    title: `New room at ${s.name}`,
    ok: 'Add the room',
    fields: [
      { key: 'room', label: 'Room', kind: 'text', required: true, placeholder: 'Comms room' },
      { key: 'floor', label: 'Floor', kind: 'text', placeholder: 'Ground' },
      { key: 'purpose', label: 'Purpose', kind: 'text', wide: true, placeholder: 'Network rack and the alarm panel' },
      { key: 'notes', label: 'Notes', kind: 'text', wide: true },
    ],
    submit: async (v) => {
      await call('add-room', s.path, { title: valueWords(v, 'room'), floor: valueWords(v, 'floor'), purpose: valueWords(v, 'purpose'), notes: valueWords(v, 'notes') });
      await workDid(Promise.resolve(null), `Added the room ${valueWords(v, 'room')} at ${s.name}.`, { label: 'Open', run: () => openAt('site', s.path) });
    },
  });
}

export function newPatch(at: Site | null, m: SitesView | null): void {
  const sites = m?.sites ?? [];
  const s = at ?? sites[0];
  if (!s) return newSite(m);
  const devices = (m?.devices ?? []).filter((d) => (at ? d.sitePath === at.path : true) && d.status !== 'Retired').map((d) => d.name);
  const rooms = [...new Set((at ? [at] : sites).flatMap((x) => x.rooms.map((r) => r.name)).filter(Boolean))];
  openRecordForm({
    title: at ? `New patch point at ${at.name}` : 'New patch point',
    line: 'One outlet or panel port: where it goes on the switch, and when it is to be patched.',
    ok: 'Add the patch point',
    fields: [
      ...(at ? [] : [{ key: 'site', label: 'Site', kind: 'choice' as const, options: sites.map((x) => x.name), value: s.name, wide: true }]),
      { key: 'point', label: 'Point', kind: 'text', required: true, placeholder: 'A-01' },
      { key: 'room', label: 'Room', kind: 'choice', options: ['', ...rooms], own: true },
      { key: 'switch', label: 'Switch', kind: 'text', placeholder: 'SW1' },
      { key: 'port', label: 'Port', kind: 'text', placeholder: '12' },
      { key: 'vlan', label: 'VLAN', kind: 'text', placeholder: '20' },
      { key: 'device', label: 'Device', kind: 'choice', options: ['', ...devices], own: true },
      { key: 'status', label: 'Status', kind: 'choice', options: [...PATCH_STATUSES], value: 'To patch' },
      { key: 'date', label: 'Date', kind: 'date', hint: 'When it is to be patched (or was).' },
      { key: 'notes', label: 'Notes', kind: 'text', wide: true },
    ],
    submit: async (v) => {
      const values = { title: valueWords(v, 'point'), ...Object.fromEntries(['room', 'switch', 'port', 'vlan', 'device', 'status', 'date', 'notes'].map((k) => [k, valueWords(v, k)])) };
      const where = at ?? sites.find((x) => x.name === valueWords(v, 'site')) ?? s;
      await call('add-patch', where.path, values);
      await workDid(Promise.resolve(null), `Added patch point ${values.title}.`);
    },
  });
}

export async function addPhotos(rel: string, name: string): Promise<void> {
  const files = await workDid(call<string[]>('pick-photos', `Photos to keep with ${name}`), '');
  if (files?.length) await workDid(call<string>('keep-photos', rel, files));
}

export function newWarranty(d: Device): void {
  openRecordForm({
    title: `New warranty date for ${d.name}`,
    line: 'When the warranty was extended or renewed, the day it now ends.',
    ok: 'Save it',
    fields: [{ key: 'warranty', label: 'Warranty ends', kind: 'date', required: true, value: d.warranty ?? '' }],
    submit: async (v) => {
      await call('set-field', { kind: 'device', path: d.path, field: 'warranty', value: valueWords(v, 'warranty') });
      await workDid(Promise.resolve(null), `${d.name}’s warranty now ends ${dueWords(valueWords(v, 'warranty'), todayIso())}.`);
    },
  });
}

export function moveToSite(d: Device, m: SitesView | null): void {
  openRecordForm({
    title: `Move ${d.name}`,
    ok: 'Move it',
    fields: [
      { key: 'site', label: 'Site', kind: 'choice', options: ['', ...(m?.sites.map((s) => s.name) ?? [])], value: d.site },
      { key: 'room', label: 'Room', kind: 'text', value: d.room },
      { key: 'status', label: 'Status', kind: 'choice', options: [...DEVICE_STATUSES], value: d.status },
    ],
    submit: async (v) => {
      await workDid(call<string>('move-device', d.path, { site: valueWords(v, 'site'), room: valueWords(v, 'room'), status: valueWords(v, 'status') }));
    },
  });
}

export function sitesOptions(remind: number): void {
  openRecordForm({
    title: 'When to remind me',
    ok: 'Save',
    fields: [{ key: 'remind', label: 'Days ahead', kind: 'number', value: String(remind), hint: 'A warranty or an end of life comes up this many days before.' }],
    submit: async (v) => {
      const n = Math.max(0, Math.min(365, Math.round(Number(valueWords(v, 'remind')) || 0)));
      await workDid(call('options', { remindDays: n }), `Warranties and ends of life now come up ${plural(n, 'day')} ahead.`);
    },
  });
}
