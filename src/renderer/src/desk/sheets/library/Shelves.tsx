// What the notes are made of, down the right of a wide sheet: folders, kinds, tags and projects, each pressed to show
// just those. On a narrow one the same choices are short lists in the bar.

import { type ReactNode, useLayoutEffect, useMemo, useRef } from 'react';
import type { NoteListRow } from '../../../../../shared/notes-list';
import { NO_PICKS, NOTE_SHELVES, type NotePicks, type NoteShelf, shelfSums } from '../../../../../shared/note-shelf';
import type { MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { newNoteOfType } from '../../../state/noteTypes';
import { fileMenu } from '../../../state/menus';
import { useApp } from '../../../state/store';
import { type OnShelf, Shelf } from '../../kit/figures';
import { Pick } from '../../kit/parts';
import { saidTitle } from '../../work/notes';
import { useKinds } from './kinds';

const NAMES: Record<NoteShelf, [many: string, one: string]> = { folder: ['Folders', 'Folder'], kind: ['Kinds', 'Kind'], tag: ['Tags', 'Tag'], project: ['Projects', 'Project'] };

export const folderMenu = (path: string, into: (folder: string) => void): MenuItem[] => [
  { label: 'Open the folder', icon: 'folderOpen', run: () => into(path) },
  { separator: true },
  ...fileMenu(path, { isFolder: true, onNewNote: () => void newNoteOfType('note', { folder: path }), onNewFolder: () => void A.newFolder(path), onNewCanvas: () => void A.newCanvas(path) }),
];

type Named = OnShelf & { name: string };
export interface OneShelf {
  id: NoteShelf;
  of: Named[];
  /** The most any of them holds with nothing chosen. */
  top: number;
}
/** The shelves with something to choose between. In a folder, its own folders stand on the page as places to go into. */
export function useShelves(rows: readonly NoteListRow[], picks: NotePicks, within: string, into: (folder: string) => void): OneShelf[] {
  const kinds = useKinds();
  const byPath = useApp((s) => s.byPath);
  return useMemo(() => {
    const written = new Map(rows.flatMap((r) => (r.tags ?? []).map((t) => [t.toLowerCase(), t] as const)));
    const show = (shelf: NoteShelf, id: string): Omit<Named, 'id' | 'n'> => {
      if (shelf === 'folder') return { name: id, menu: () => folderMenu(id, into) };
      if (shelf === 'kind') return { name: kinds(id).many };
      if (shelf === 'tag') return { name: written.get(id) ?? id, menu: () => [{ label: 'Open the tag’s page', icon: 'tag', run: () => A.openTag(written.get(id) ?? id) }] };
      const note = byPath.get(id);
      return { name: note ? saidTitle(note.title, note.label) : A.titleOf(id), menu: () => [{ label: 'Open the project', icon: 'forward', run: () => A.openPath(id) }] };
    };
    return NOTE_SHELVES.flatMap((id) => {
      // Every line keeps its place while others are pressed: only its number changes.
      const all = id === 'folder' && within ? [] : shelfSums(rows, id, NO_PICKS, within);
      const now = new Map(shelfSums(rows, id, picks, within).map((s) => [s.id, s.n]));
      const of = [...all.map((s) => s.id), ...picks[id].filter((p) => !all.some((s) => s.id === p))].map((x) => ({ id: x, n: now.get(x) ?? 0, ...show(id, x) }));
      return of.length > 1 ? [{ id, of, top: all[0]?.n ?? 1 }] : [];
    });
  }, [rows, picks, within, into, kinds, byPath]);
}

/** One shelf of a page: what it is called for many and for one, what is on it, and what is chosen. */
export interface Choice {
  id: string;
  many: string;
  one: string;
  of: readonly Named[];
  top?: number;
  value: readonly string[];
  onChange(next: string[]): void;
}
/** It goes along with the page, and one taller than the window stops at its own end: it never scrolls beside the page. */
function useRise() {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const page = el?.closest<HTMLElement>('.d-scroll');
    if (!el || !page) return;
    const seen = new ResizeObserver(() => el.style.setProperty('--rise', `${Math.min(0, page.clientHeight - el.offsetHeight - 16)}px`));
    seen.observe(el);
    seen.observe(page);
    return () => seen.disconnect();
  }, []);
  return ref;
}

/** Down the right of a wide sheet, after any figure of the page's own; `foot` is what is said under them. */
export function ShelfAside({ name, of, children, foot }: { name: string; of: readonly Choice[]; children?: ReactNode; foot?: ReactNode }) {
  const rise = useRise();
  return (
    <aside ref={rise} className="lb-shelves" aria-label={name}>
      {children}
      {of.map((s) => <Shelf key={s.id} name={s.many} of={s.of} top={s.top} value={s.value} onChange={s.onChange} />)}
      {foot}
    </aside>
  );
}
/** The same as short lists, for a sheet with no room at its right. */
export function ShelfBar({ of }: { of: readonly Choice[] }) {
  return (
    <span className="lb-picks">
      {of.map(({ id, many, one, of: all, value: on, onChange }) => {
        const flip = (x: string) => onChange(on.includes(x) ? on.filter((v) => v !== x) : [...on, x]);
        const said = !on.length ? one : on.length === 1 ? all.find((x) => x.id === on[0])?.name : `${on.length} ${many.toLowerCase()}`;
        return <Pick key={id} name={one} data-on={on.length ? '' : undefined} menu={() => [{ label: 'Any', checked: !on.length, run: () => onChange([]) }, { separator: true }, ...all.filter((x) => x.n || on.includes(x.id)).map((x): MenuItem => ({ label: x.name, hint: String(x.n), checked: on.includes(x.id), run: () => flip(x.id) }))]}>{said}</Pick>;
      })}
    </span>
  );
}

const choices = (of: readonly OneShelf[], picks: NotePicks, onChange: (shelf: NoteShelf, next: string[]) => void): Choice[] => of.map((s) => ({ ...s, many: NAMES[s.id][0], one: NAMES[s.id][1], value: picks[s.id], onChange: (next) => onChange(s.id, next) }));
type Given = { of: readonly OneShelf[]; picks: NotePicks; onChange(shelf: NoteShelf, next: string[]): void };
export const Shelves = ({ of, picks, onChange }: Given) => <ShelfAside name="What they are made of" of={choices(of, picks, onChange)} />;
export const ShelfPicks = ({ of, picks, onChange }: Given) => <ShelfBar of={choices(of, picks, onChange)} />;
