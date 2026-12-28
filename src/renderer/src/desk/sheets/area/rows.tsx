// The things an area holds, a line for each: a note, a person, a file, a picture.

import { useState, type MouseEvent, type ReactNode } from 'react';
import { changedWords, shortWhen, type NoteListRow } from '../../../../../shared/notes-list';
import type { NoteMeta } from '../../../../../shared/types';
import { fileIcon, Icon } from '../../../components/Icon';
import { sizeWords } from '../../../lib/projectLook';
import { fileUrl } from '../../../lib/resolve';
import * as A from '../../../state/actions';
import { getAreas, type ItemRow } from '../../../state/areas';
import { fileMenu } from '../../../state/menus';
import { Who } from '../../kit/figures';
import { Btn, Cell, type Col, Row } from '../../kit/parts';
import { saidName } from '../../work/notes';
import { sayOf } from '../library/List';

const PICTURE = /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i;
/** A note's folders without its area: "Work/Docs" is "Docs". */
export const foldersOf = (path: string): string[] => {
  const parts = path.split('/').slice(0, -1);
  return getAreas()?.areas.some((a) => a.folder === parts[0]) ? parts.slice(1) : parts;
};
const within = (path: string) => foldersOf(path).join(', ');
const open = (path: string) => (e: MouseEvent) => A.openPath(path, { where: A.whereOf(e) });
const day = (r: ItemRow) => changedWords(r.mtime);
const NOWHERE: ReadonlyMap<string, string> = new Map();

export const NOTE_COLS: Col[] = [{ id: 'name', w: 'minmax(0, 1fr)' }, { id: 'folder', w: '148px', from: 'l' }, { id: 'changed', w: '72px', end: true }];
export const NoteRow = ({ r, row }: { r: ItemRow; row?: NoteListRow }) => (
  <Row
    name={saidName(row ?? { title: r.title })}
    say={(row && sayOf(row, NOWHERE)) || undefined}
    facts={within(r.path) ? <span data-below="l">{within(r.path)}</span> : undefined}
    cells={<><Cell from="l">{within(r.path)}</Cell><Cell end>{shortWhen(r.mtime)}</Cell></>}
    onOpen={open(r.path)}
    menu={() => fileMenu(r.path)}
  />
);

export function PersonRow({ r, note }: { r: ItemRow; note?: NoteMeta }) {
  const does = [note?.props?.role, note?.props?.organisation ?? note?.props?.company].filter((x): x is string => typeof x === 'string').map((x) => x.replace(/^\[\[|\]\]$/g, ''));
  return <Row lead={<Who name={r.title} />} name={r.title} facts={does.length ? does.map((x) => <span key={x}>{x}</span>) : undefined} onOpen={open(r.path)} menu={() => fileMenu(r.path)} />;
}

export function FileRow({ r }: { r: ItemRow }) {
  const where = r.project ? r.project.split('/').pop() : within(r.path);
  return <Row lead={<Icon name={fileIcon(r.path)} size={18} />} name={r.title} facts={<>{r.size !== undefined && <span>{sizeWords(r.size)}</span>}{where && <span>{where}</span>}</>} aside={day(r)} onOpen={open(r.path)} menu={() => fileMenu(r.path)} />;
}

export function Pictures({ of }: { of: readonly ItemRow[] }): ReactNode {
  const [every, setEvery] = useState(false);
  return (
    <>
      <ul className="pj-pics">
        {of.slice(0, every ? undefined : 24).map((r) => (
          <li key={r.path}>
            <button type="button" title={r.title} onClick={open(r.path)}>
              {PICTURE.test(r.path) ? <img src={fileUrl(r.path)} alt="" loading="lazy" draggable={false} /> : <span><Icon name={fileIcon(r.path)} size={22} /></span>}
              <b>{r.title}</b>
            </button>
          </li>
        ))}
      </ul>
      {of.length > 24 && !every && <Btn kind="quiet" onClick={() => setEvery(true)}>All {of.length}</Btn>}
    </>
  );
}
