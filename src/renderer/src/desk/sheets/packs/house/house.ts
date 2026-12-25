// What House's pages share: the model, how a job and a warranty read, and the forms for a home, an appliance and a job
// that comes round.

import { SEASONAL_PACKS, type Appliance, type HouseModel, type Job } from '../../../../../../shared/house';
import { APPLIANCE_KINDS, OWNERSHIP, UPKEEP_EVERY } from '../../../../../../shared/personal-modules';
import { whenWords } from '../../../../../../shared/personal-records';
import type { MenuItem } from '../../../../components/Menu';
import * as A from '../../../../state/actions';
import { openModule } from '../../../../state/modules';
import { workCall, workDid } from '../../../../state/workModules';
import type { Where } from '../../../../state/workspace';
import { openRecordForm, valueFiles, valueWords } from '../../../../views/modules/RecordForm';
import { day, keepFiles, openRecord, setField, withUndo } from '../ph';

export type HouseView = HouseModel & { folder: string; currency: string; people: string[] };

export const openAppliance = (path: string, where?: Where) => openRecord('house', 'appliance', path, where);
export const openJob = (path: string, where?: Where) => openRecord('house', 'upkeep', path, where);
export const openRoom = (room: string, where?: Where) => openRecord('house', 'room', room, where);

export const isGone = (a: Appliance) => a.status === 'Replaced' || a.status === 'Sold';
export const comesRound = (j: Job) => j.state !== 'Paused' && j.state !== 'Done';
/** "Under warranty until 4 February 2027". */
export const warranty = (a: Appliance, today: string): string => {
  if (!a.warranty || a.warrantyDays === null) return '';
  const on = day(a.warranty, today).split(' ').slice(1).join(' ');
  return a.warrantyDays < 0 ? `Out of warranty since ${on}` : a.warrantyState === 'Warranty ends soon' ? `Warranty ends ${whenWords(a.warrantyDays)}` : `Under warranty until ${on}`;
};

export interface Room {
  name: string;
  things: Appliance[];
}
/** Every room the homes and the appliances name, with what is kept in it; '' for what has no room yet. */
export function roomsOf(m: HouseView): Room[] {
  const rooms = new Map<string, Room>();
  const at = (name: string) => {
    const key = name.trim().toLowerCase();
    if (!rooms.has(key)) rooms.set(key, { name: name.trim(), things: [] });
    return rooms.get(key)!;
  };
  for (const h of m.homes) for (const r of h.rooms) if (r.values.room.trim()) at(r.values.room);
  for (const a of m.appliances) if (!isGone(a)) at(a.room).things.push(a);
  return [...rooms.values()].sort((a, b) => Number(!a.name) - Number(!b.name));
}

export const doneToday = (j: Job) => void withUndo(j.path, () => workCall<string>('house', 'mark-done', j.path, {}));
export function doneOn(j: Job, m: HouseView): void {
  openRecordForm({
    title: `“${j.name}” done`,
    icon: 'check',
    line: j.every === 'Once' ? 'It doesn’t come round again.' : `It comes round ${j.every.toLowerCase()}: the next day is worked out from this one.`,
    ok: 'Mark it done',
    fields: [
      { key: 'date', label: 'Done on', kind: 'date', value: m.today },
      { key: 'by', label: 'By', kind: 'choice', options: ['', ...m.people], own: true, value: j.who },
      { key: 'cost', label: 'Cost', kind: 'money', value: j.cost !== null ? String(j.cost) : '' },
      { key: 'notes', label: 'Notes', kind: 'text', wide: true },
    ],
    submit: async (v) => void (await workDid(workCall<string>('house', 'mark-done', j.path, Object.fromEntries(['date', 'by', 'cost', 'notes'].map((k) => [k, valueWords(v, k)]))))),
  });
}
export const jobMenu = (j: Job, m: HouseView, canEdit: boolean): MenuItem[] => [
  ...(comesRound(j) ? [{ label: 'Done today', icon: 'check' as const, disabled: !canEdit, run: () => doneToday(j) }] : []),
  { label: 'Done on another day', icon: 'calendar', disabled: !canEdit, run: () => doneOn(j, m) },
  { label: comesRound(j) ? 'Pause it' : 'Start it again', icon: 'pause', disabled: !canEdit, run: () => void setField('house', 'upkeep', j.path, 'status', comesRound(j) ? 'Paused' : 'Active') },
];

export const applianceMenu = (a: Appliance, m: HouseView, canEdit: boolean): MenuItem[] => [
  { label: 'Add a manual or receipt', icon: 'paperclip', disabled: !canEdit, run: () => void keepFiles('house', a.path, a.name, 'documents') },
  { label: 'Add a job for it', icon: 'task', disabled: !canEdit, run: () => newJob(m, { appliance: a.name, room: a.room }) },
  { label: 'Add a service or repair', icon: 'settings', disabled: !canEdit, run: () => addHistory(a, m.today) },
  ...(a.room ? [{ label: `Show ${a.room}`, icon: 'grid' as const, run: () => openRoom(a.room) }] : []),
  { separator: true },
  { label: 'Open its note', icon: 'notes', run: () => A.openPath(a.path, { where: 'tab' }) },
  { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(a.path) },
];

/** What was done to an appliance: a service or a repair, and what it cost. */
export function addHistory(a: Appliance, today: string): void {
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

export function newHome(): void {
  openRecordForm({
    title: 'Your home',
    icon: 'home',
    line: 'Its rooms, who supplies its power and water, and notes on the network and printers.',
    ok: 'Add it',
    fields: [
      { key: 'name', label: 'Name', kind: 'text', value: 'Home', required: true, hint: 'What you call it, like “Home” or “The beach house”.' },
      { key: 'ownership', label: 'Owned or renting', kind: 'segment', options: [...OWNERSHIP], value: 'Owned' },
      { key: 'address', label: 'Address', kind: 'text', wide: true },
      { key: 'moved_in', label: 'Moved in', kind: 'date' },
    ],
    submit: async (v) => {
      const rel = await workCall<string>('house', 'add-home', Object.fromEntries(['name', 'ownership', 'address', 'moved_in'].map((k) => [k, valueWords(v, k)])));
      await workDid(Promise.resolve(rel), `Added ${A.titleOf(rel)}.`);
      openModule('house', 'house');
    },
  });
}

export function newAppliance(m: HouseView, room = ''): void {
  openRecordForm({
    title: 'Add an appliance',
    icon: 'bolt',
    line: 'You are told before its warranty ends, and its manual stays with it.',
    ok: 'Add it',
    fields: [
      { key: 'kind', label: 'Kind', kind: 'choice', options: [...APPLIANCE_KINDS], value: 'Other' },
      { key: 'room', label: 'Room', kind: 'choice', options: ['', ...new Set([...roomsOf(m).map((r) => r.name), room].filter(Boolean))], own: true, value: room },
      { key: 'make', label: 'Make', kind: 'text' },
      { key: 'model', label: 'Model', kind: 'text' },
      { key: 'serial', label: 'Serial', kind: 'text' },
      { key: 'supplier', label: 'Bought from', kind: 'text' },
      { key: 'purchased', label: 'Bought on', kind: 'date' },
      { key: 'price', label: 'Price', kind: 'money' },
      { key: 'warranty', label: 'Warranty ends', kind: 'date' },
      { key: 'name', label: 'Name, if you like', kind: 'text', hint: 'Its make and kind when left empty.' },
      { key: 'files', label: 'Manual or receipt', kind: 'files', wide: true },
    ],
    submit: async (v) => {
      const rel = await workCall<string>('house', 'add-appliance', Object.fromEntries(['kind', 'room', 'make', 'model', 'serial', 'supplier', 'purchased', 'price', 'warranty', 'name'].map((k) => [k, valueWords(v, k)])));
      const files = valueFiles(v, 'files');
      if (files.length) await workCall('house', 'keep-files', rel, files);
      await workDid(Promise.resolve(rel), `Added ${A.titleOf(rel)}.`, { label: 'Open', run: () => openAppliance(rel) });
    },
  });
}

export function newJob(m: HouseView, prefill: { appliance?: string; room?: string } = {}): void {
  openRecordForm({
    title: 'Add a job',
    icon: 'task',
    line: 'It comes to Today when it is due, and moves on each time you mark it done.',
    ok: 'Add it',
    fields: [
      { key: 'name', label: 'Job', kind: 'text', required: true, wide: true, placeholder: 'Clean the gutters' },
      { key: 'every', label: 'How often', kind: 'choice', options: [...UPKEEP_EVERY], value: 'Yearly' },
      { key: 'last_done', label: 'Last done', kind: 'date', hint: 'The next day is worked out from it.' },
      { key: 'next_due', label: 'Next due', kind: 'date', hint: 'Or set it yourself.' },
      { key: 'appliance', label: 'Appliance', kind: 'choice', options: ['', ...m.appliances.map((a) => a.name)], value: prefill.appliance ?? '' },
      { key: 'room', label: 'Room', kind: 'text', value: prefill.room ?? '' },
      { key: 'who', label: 'Who does it', kind: 'choice', options: ['', ...m.people], own: true },
      { key: 'cost', label: 'Usual cost', kind: 'money' },
    ],
    submit: async (v) => {
      const rel = await workCall<string>('house', 'add-job', Object.fromEntries(['name', 'every', 'last_done', 'next_due', 'appliance', 'room', 'who', 'cost'].map((k) => [k, valueWords(v, k)])));
      await workDid(Promise.resolve(rel), `Added “${A.titleOf(rel)}”.`, { label: 'Open', run: () => openJob(rel) });
    },
  });
}
export const addSeason = (id: string) => void workDid(workCall<string>('house', 'add-seasonal-pack', id));

/** What can be added to House, for its one button. */
export const addMenu = (m: HouseView, jobs: boolean): MenuItem[] => [
  ...(jobs ? [{ label: 'A job that comes round', icon: 'task' as const, run: () => newJob(m) }] : []),
  { label: 'An appliance', icon: 'bolt', run: () => newAppliance(m) },
  { label: m.homes.length ? 'Another home' : 'Your home', icon: 'home', run: newHome },
  ...(jobs ? [{ separator: true as const }, { heading: 'The usual jobs for a season' }, ...SEASONAL_PACKS.map((p) => ({ label: p.name, run: () => addSeason(p.id) }))] : []),
];

export function houseOptions(m: HouseView): void {
  openRecordForm({
    title: 'When House tells you',
    icon: 'settings',
    ok: 'Save',
    fields: [
      { key: 'jobs', label: 'Days before a job is due', kind: 'number', value: String(m.jobDays) },
      { key: 'remind', label: 'Days before a warranty ends', kind: 'number', value: String(m.remindDays) },
    ],
    submit: async (v) => {
      const n = (k: string, most: number) => Math.max(0, Math.min(most, Math.round(Number(valueWords(v, k)) || 0)));
      await workDid(workCall('house', 'options', { remindDays: n('remind', 365), jobDays: n('jobs', 90) }), 'Saved.');
    },
  });
}
