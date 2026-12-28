// The files as a list: what each is, where it is used, how much room it takes and when it changed, in the order of the
// heading pressed. Its kind and its tags are changed where they stand, and where it is used is a way there.

import type { MouseEvent } from 'react';
import { docType, sizeWords, type AssetEntry } from '../../../../../shared/assets';
import { sortOf } from '../../../../../shared/file-sums';
import { shortWhen } from '../../../../../shared/notes-list';
import { openMenu, type MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { showError } from '../../../state/store';
import { insertIntoNote, noteTarget } from '../../../views/assets/insert';
import { Btn, Cell, type Col, Ledger, type Order, Part, Row } from '../../kit/parts';
import { called, opens } from '../places/parts';
import { Art, bareName, dragAsset, KINDS } from './Art';
import { labelMenu, saveFile } from './facts';
import { type FileGroup, places } from './Wall';

const COLS: Col[] = [
  { id: 'lead', w: '56px' },
  { id: 'name', label: 'File', w: 'minmax(0, 1fr)', sort: true },
  { id: 'what', label: 'What it is', w: '80px', from: 'm', sort: true },
  { id: 'tags', label: 'Tags', w: 'minmax(140px, .35fr)', from: 'l' },
  { id: 'uses', label: 'Used in', w: '72px', from: 'm', sort: true },
  { id: 'size', label: 'Size', w: '68px', from: 'm', end: true, sort: true },
  { id: 'changed', label: 'Changed', w: '92px', end: true, sort: true },
];

/** What it is in a word: a picture's kind, a paper's or a recording's own letters. */
export const wordOf = (a: AssetEntry): string => (sortOf(a) === 'picture' ? KINDS.find((k) => k.id === a.kind)!.one : docType(a.name).word);
export const inOrder = (list: readonly AssetEntry[], order: Order): AssetEntry[] => {
  const name = (a: AssetEntry, b: AssetEntry) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  const by: Record<string, (a: AssetEntry, b: AssetEntry) => number> = { name, what: (a, b) => wordOf(a).localeCompare(wordOf(b)), uses: (a, b) => b.uses - a.uses, size: (a, b) => b.size - a.size, changed: (a, b) => b.mtime - a.mtime };
  return list.toSorted((a, b) => (order.up ? -1 : 1) * (by[order.by] ?? name)(a, b) || name(a, b));
};

/** The notes, canvases and projects that show it, each a way there; then the note it can go in. */
async function offerUses(at: HTMLElement, a: AssetEntry, canEdit: boolean): Promise<void> {
  const known = await window.nv.assets.details(a.path).catch((err: unknown) => (showError(err), null));
  if (!known) return;
  const target = noteTarget();
  openMenu(at, [
    ...known.usedIn.map((u): MenuItem => ({ label: called(u.title), hint: u.kind === 'canvas' ? 'Canvas' : u.kind === 'project' ? 'Project' : undefined, run: () => A.openPath(u.path, { where: 'tab', reuse: true }) })),
    { separator: true },
    { label: target ? `Put in “${called(A.titleOf(target.path))}”` : 'Put in a note', icon: 'plus', disabled: !canEdit, run: () => void insertIntoNote(a) },
  ]);
}

export function Kept({ groups, chosen, tags, order, onOrder, canEdit, menu, onOpen }: { groups: readonly FileGroup[]; chosen?: AssetEntry; tags: readonly string[]; order?: Order; onOrder(next: Order): void; canEdit: boolean; menu(a: AssetEntry): MenuItem[]; onOpen(a: AssetEntry): void }) {
  const line = (a: AssetEntry) => (
    <Row
      key={a.path}
      data={{ 'data-id': a.path }}
      on={a === chosen}
      lead={<Art a={a} />}
      name={bareName(a.name)}
      title={a.name}
      say={a.description}
      facts={<><span data-below="m">{wordOf(a)}</span><span data-below="m">{sizeWords(a.size)}</span>{a.uses > 0 && <span data-below="m">{places(a.uses)}</span>}{a.tags.length > 0 && <span data-below="l">{a.tags.join(', ')}</span>}</>}
      cells={
        <>
          <Cell from="m"><button type="button" className="g-press" disabled={!canEdit} title="What it is" onClick={(e) => openMenu(e.currentTarget, KINDS.map((k) => ({ label: k.one, hint: k.id === a.inferred ? 'By its name' : undefined, checked: k.id === a.kind, run: () => void saveFile(a, { kind: k.id }) })))}>{wordOf(a)}</button></Cell>
          <Cell from="l"><button type="button" className="g-press" data-nought={!a.tags.length || undefined} disabled={!canEdit} title="Its tags" onClick={(e) => openMenu(e.currentTarget, labelMenu(a, 'tags', tags))}>{a.tags.join(', ') || 'Add a tag'}</button></Cell>
          <Cell from="m"><button type="button" className="g-press" data-nought={!a.uses || undefined} aria-haspopup="menu" onClick={(e) => void offerUses(e.currentTarget, a, canEdit)}>{a.uses ? `${a.uses} ${a.uses === 1 ? 'place' : 'places'}` : a.role ? 'Brand kit' : 'Nothing'}</button></Cell>
          <Cell from="m" end>{sizeWords(a.size)}</Cell>
          <Cell end>{shortWhen(a.mtime)}</Cell>
        </>
      }
      drag={(e) => dragAsset(e, a)}
      onOpen={(e: MouseEvent) => opens(e) && onOpen(a)}
      menu={() => menu(a)}
    />
  );
  return (
    <div className="pl-kept">
      <Ledger name="Files" cols={COLS} order={order} onOrder={onOrder}>{order && groups.flatMap((g) => g.of.map(line))}</Ledger>
      {!order && groups.map((g) => (
        <Part key={g.id} name={g.name} count={g.n} acts={g.most && g.n > g.most && <Btn kind="quiet" onClick={g.all}>All {g.n}</Btn>}>
          <Ledger name={g.name} cols={COLS} bare>{g.of.slice(0, g.most).map(line)}</Ledger>
        </Part>
      ))}
    </div>
  );
}
