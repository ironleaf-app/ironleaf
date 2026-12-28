// Lists: what is kept, and the ways of changing it.

import { LIST_KINDS } from '../../../../../../shared/life-records';
import { BY_WORDS, doneStatus, LIST_COLUMNS, LIST_FLOW, listShareText, WHERE_WORDS, type ListItem, type ListKind, type ListRecord, type ListsModel } from '../../../../../../shared/lists';
import type { MenuItem } from '../../../../components/Menu';
import { linkOf, siteOf } from '../../../../lib/webLink';
import { openModule } from '../../../../state/modules';
import { openPersonByName } from '../../../../state/openRef';
import { getState, toast } from '../../../../state/store';
import { useWork, workCall, workDid } from '../../../../state/workModules';
import { openRecordForm, valueWords } from '../../../../views/modules/RecordForm';
import { renameItem } from '../self/rename';
import { changeRow, inTurn } from '../self/turns';

export type ListsState = ListsModel & { folder: string };
export const useLists = (on = true) => useWork<ListsState>('lists', 'model', [], on);

const call = (name: string, ...args: unknown[]) => inTurn(() => workDid(workCall('lists', name, ...args)));
export const openList = (path: string) => openModule('lists', `list:${encodeURIComponent(path)}`);
export const setItem = (l: { path: string }, i: ListItem, values: Record<string, string>) => void changeRow('lists', 'set-item', l.path, i, values);
export const addItem = (l: { path: string }, values: Record<string, string>) => call('add-item', l.path, values).then((said) => said !== null);
export const setList = (l: ListRecord, field: 'list_kind' | 'list_for', value: string) => void call('set-field', { kind: 'list', path: l.path, field, value });
export const tickItem = (l: { path: string }, i: ListItem, done: boolean) => setItem(l, i, { status: done ? doneStatus(i.kind) : LIST_FLOW[i.kind].statuses[0] });

/** What an item says, column by column, in the words it is written in. */
export const saysOf = (i: ListItem): Record<string, string> => ({ title: i.title, status: i.status, by: i.by, where: i.where, qty: i.qty, price: i.price === null ? '' : String(i.price), for: i.for, rating: i.rating ? String(i.rating) : '', link: i.link, note: i.note, ...(i.added ? { added: i.added } : {}) });
export const headOf = (kind: ListKind): Record<string, string> => ({ by: BY_WORDS[kind], where: WHERE_WORDS[kind], qty: 'How many', price: 'Price', for: 'For', rating: 'Rating' });
/** The columns a list shows: its kind's own, and any it has words in. */
export const columnsOf = (l: ListRecord) => ['by', 'where', 'qty', 'price', 'for', 'rating'].filter((k) => LIST_COLUMNS[l.kind].includes(k) || l.items.some((i) => saysOf(i)[k]));
/** What is still to do on a list, after its count: "to read". */
export const toDo = (kind: ListKind) => (kind === 'Shopping' ? 'to buy' : LIST_FLOW[kind].statuses[0].toLowerCase());
export const aOne = (kind: ListKind) => { const one = LIST_FLOW[kind].one; return `${/^[aeiou]/.test(one) ? 'an' : 'a'} ${one}`; };

/** Taken off, with Undo to put it back. */
export async function takeOff(l: ListRecord, items: ListItem[]): Promise<void> {
  // From the last row up, so the rows above keep their places.
  for (const i of items.toSorted((a, b) => b.row - a.row)) if ((await changeRow('lists', 'remove-item', l.path, i, undefined, '')) === null) return;
  toast(items.length === 1 ? `${items[0].title} is off the list.` : `${items.length} are off the list.`, { label: 'Undo', run: async () => { for (const i of items) await workCall('lists', 'add-item', l.path, saysOf(i)); await workDid(Promise.resolve(null), ''); } });
}

export function itemMenu(l: ListRecord, i: ListItem): MenuItem[] {
  const canEdit = getState().canEdit;
  const href = linkOf(i.link);
  return [
    ...LIST_FLOW[l.kind].statuses.map((s) => ({ label: s, checked: i.status === s, disabled: !canEdit, run: () => setItem(l, i, { status: s }) })),
    { separator: true },
    { label: 'Every detail', icon: 'pencil', disabled: !canEdit, run: () => itemForm(l, i) },
    ...(i.by ? [{ label: `Everything about ${i.by}`, icon: 'person' as const, run: () => void openPersonByName(i.by) }] : []),
    ...(href ? [{ label: `Open ${siteOf(href)}`, icon: 'external' as const, run: () => void window.open(href, '_blank') }] : []),
    { separator: true },
    { label: 'Take it off the list', icon: 'trash', danger: true, disabled: !canEdit, run: () => void takeOff(l, [i]) },
  ];
}

export function listMenu(l: ListRecord): MenuItem[] {
  const canEdit = getState().canEdit;
  const f = LIST_FLOW[l.kind];
  const done = l.items.filter((i) => i.state === 'done');
  return [
    { label: 'Add with every detail', icon: 'plus', disabled: !canEdit, run: () => itemForm(l) },
    renameItem(l.path, l.name, openList),
    { label: 'Copy as plain words', icon: 'copy', run: () => void navigator.clipboard.writeText(listShareText(l)).then(() => toast(`${l.name} is copied.`)) },
    { separator: true },
    { label: `Take off what is ${f.done[0].toLowerCase()}`, icon: 'check', disabled: !canEdit || !done.length, run: () => void clearDone(l, done) },
    { label: 'Start it again', icon: 'refresh', disabled: !canEdit || !l.items.some((i) => i.status !== f.statuses[0]), run: () => void call('restart', l.path) },
  ];
}
async function clearDone(l: ListRecord, done: ListItem[]) {
  if ((await inTurn(() => workDid(workCall('lists', 'clear-done', l.path), ''))) === null) return;
  toast(`${done.length} taken off ${l.name}.`, { label: 'Undo', run: async () => { for (const i of done) await workCall('lists', 'add-item', l.path, saysOf(i)); await workDid(Promise.resolve(null), ''); } });
}

/** A list begun in one press, then opened so its first thing can go in. */
export async function startList(name: string, kind: ListKind): Promise<void> {
  const path = await workDid(workCall<string>('lists', 'add-list', { name, kind }), '');
  if (path) openList(path);
}

export function listForm(): void {
  openRecordForm({
    title: 'New list',
    icon: 'list',
    line: 'Books to read, films to watch, the shopping, or anything of your own.',
    ok: 'Start the list',
    fields: [
      { key: 'name', label: 'Name', kind: 'text', required: true, wide: true, placeholder: 'Films to watch' },
      { key: 'kind', label: 'Kind', kind: 'choice', options: [...LIST_KINDS], value: 'Reading' },
      { key: 'for', label: 'Whose it is', kind: 'text', placeholder: 'Yours, if this is empty', hint: 'A wish list for someone, or the family’s shopping.' },
    ],
    submit: async (v) => {
      const path = await workCall<string>('lists', 'add-list', { name: valueWords(v, 'name'), kind: valueWords(v, 'kind'), for: valueWords(v, 'for') });
      await workDid(Promise.resolve(path), `${valueWords(v, 'name')} is started.`, { label: 'Open', run: () => openList(path) });
    },
  });
}

/** Every detail of an item: adding one, or changing one that is there. */
function itemForm(l: ListRecord, i?: ListItem): void {
  const f = LIST_FLOW[l.kind];
  const now: Record<string, string> = i ? saysOf(i) : {};
  const head = headOf(l.kind);
  openRecordForm({
    title: i ? i.title : `Add to ${l.name}`,
    icon: 'list',
    ok: i ? 'Save' : 'Add it',
    fields: [
      { key: 'title', label: 'Name', kind: 'text', required: true, wide: true, value: now.title },
      { key: 'status', label: 'It is', kind: 'choice', options: f.statuses, value: now.status || f.statuses[0] },
      ...columnsOf(l).map((key) => ({ key, label: key === 'rating' ? 'Rating, 1 to 5' : head[key], kind: key === 'price' ? ('money' as const) : key === 'rating' ? ('number' as const) : ('text' as const), value: now[key] })),
      { key: 'link', label: 'Link', kind: 'text', wide: true, value: now.link, placeholder: 'https://' },
      { key: 'note', label: 'Note', kind: 'text', wide: true, value: now.note },
    ],
    submit: async (v) => {
      const said = Object.fromEntries(['title', 'status', ...columnsOf(l), 'link', 'note'].map((k) => [k, valueWords(v, k)]));
      if (i) await workCall('lists', 'set-item', l.path, i.row, i.title, said);
      else await workCall('lists', 'add-item', l.path, said);
      await workDid(Promise.resolve(null), '');
    },
  });
}
