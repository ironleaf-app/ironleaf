// Bookmarks: notes, files, folders, headings and searches kept to hand, in the order you put them, in groups if you like.

import { useEffect, useMemo, useState, type DragEvent, type KeyboardEvent, type MouseEvent } from 'react';
import { confirm, prompt } from '../../components/Dialogs';
import { openMenu, type MenuItem } from '../../components/Menu';
import { pickFile } from '../../components/Pickers';
import * as A from '../../state/actions';
import { addBookmark, moveBookmark, removeBookmark, renameBookmark, useBookmarks, type Bookmark } from '../../state/bookmarks';
import { requestSearch } from '../../state/modals';
import { toast, useApp } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { setBare, setGlance } from '../glance';
import { Btn, None, Part, Row, Rows, SheetPage, Tool } from '../kit/parts';
import { PATHS } from '../Sheets';
import { useNoteRows } from '../work/notes';
import { called } from './places/parts';
import { some } from './today/say';

const MINE = 'application/x-nv-bookmark';
type Kept = Exclude<Bookmark, { type: 'group' }>;
type Group = Extract<Bookmark, { type: 'group' }>;
const isGroup = (b: Bookmark): b is Group => b.type === 'group';
const pathOf = (b: Kept): string | null => ('path' in b ? b.path : null);
const fileName = (p: string) => (/\.md$/i.test(p) ? called(A.titleOf(p)) : A.nameOf(p));
const nameOf = (b: Kept): string => b.title || (b.type === 'search' ? b.query : b.type === 'heading' ? b.heading : fileName(b.path));
const KIND = { file: '', folder: 'Folder', heading: 'Heading', search: 'Search' } as const;
/** The bookmark and the group under the pointer or the keys. */
const at = (e: { target: EventTarget }) => {
  const el = e.target as HTMLElement;
  return { id: el.closest<HTMLElement>('[data-id]')?.dataset.id ?? null, group: el.closest<HTMLElement>('[data-group]')?.dataset.group ?? null };
};

export function BookmarksSheet({ tab }: { tab: TabState; focused: boolean }) {
  const all = useBookmarks();
  const files = useApp((s) => s.files);
  const folders = useApp((s) => s.folders);
  const canEdit = useApp((s) => s.canEdit);
  const notes = useNoteRows();
  const [over, setOver] = useState<string | null>(null);
  const says = useMemo(() => new Map(notes.map((r) => [r.path, r.snippet])), [notes]);
  const there = useMemo(() => new Set([...files.map((f) => f.rel), ...folders]), [files, folders]);
  const groups = all.filter(isGroup);
  const inside = (group: string | null): Kept[] => (group ? (groups.find((g) => g.id === group)?.items ?? []) : all).filter((b): b is Kept => !isGroup(b));
  const loose = inside(null);
  const total = loose.length + groups.reduce((n, g) => n + g.items.length, 0);
  const first = [...loose, ...groups.flatMap((g) => inside(g.id))].map(pathOf).find((p) => p !== null);
  useEffect(() => {
    setBare(tab.id, !first);
    if (first) setGlance(tab.id, { path: first });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab.id, !!first]);

  const keep = (paths: string[], group: string | null) => paths.forEach((path) => addBookmark({ type: folders.includes(path) ? 'folder' : 'file', path }, group));
  const add = async (group: string | null = null) => {
    const path = await pickFile('Bookmark which one?', files.map((f) => f.rel), fileName);
    if (path) keep([path], group);
  };
  const named = async (title: string, value: string, then: (name: string) => void) => {
    const name = await prompt(title, { value, ok: value ? 'Rename' : 'Make it' });
    if (name) then(name);
  };
  const open = (b: Kept, e: MouseEvent) => {
    const path = pathOf(b);
    if (path && !there.has(path)) return toast('It isn’t there any more.', { label: 'Remove the bookmark', run: () => removeBookmark(b.id) });
    if (b.type === 'search') requestSearch(b.query);
    else if (b.type === 'folder') A.revealInExplorer(b.path);
    else A.openPath(b.path, { where: A.whereOf(e), ...(b.type === 'heading' ? { heading: b.heading } : {}) });
  };
  const step = (id: string, group: string | null, by: 1 | -1) => {
    const list = inside(group);
    const to = list.findIndex((b) => b.id === id) + by;
    if (to >= 0 && to < list.length) moveBookmark(id, (by > 0 ? list[to + 1] : list[to])?.id ?? null, group);
  };
  const menu = (b: Kept, group: string | null): MenuItem[] => [
    ...(b.type === 'file' || b.type === 'heading' ? [{ label: 'Open beside', icon: 'splitRight', run: () => A.openPath(b.path, { where: 'beside' }) } as MenuItem] : []),
    { label: 'Call it something else', icon: 'edit', run: () => void named('What should it be called?', nameOf(b), (t) => renameBookmark(b.id, t)) },
    { separator: true },
    { label: 'Move up', icon: 'chevronUp', hotkey: 'Alt+Up', run: () => step(b.id, group, -1) },
    { label: 'Move down', icon: 'chevronDown', hotkey: 'Alt+Down', run: () => step(b.id, group, 1) },
    ...(groups.length ? [{ label: 'Put in', icon: 'layers', submenu: [{ label: 'No group', checked: !group, run: () => moveBookmark(b.id, null) }, ...groups.map((g) => ({ label: g.title, checked: g.id === group, run: () => moveBookmark(b.id, null, g.id) }))] } as MenuItem] : []),
    { separator: true },
    { label: 'Remove the bookmark', icon: 'trash', run: () => removeBookmark(b.id) },
  ];
  const groupMenu = (g: Group): MenuItem[] => [
    { label: 'Add one here', icon: 'plus', disabled: !canEdit, run: () => void add(g.id) },
    { label: 'Rename the group', icon: 'edit', run: () => void named('What is the group called?', g.title, (t) => renameBookmark(g.id, t)) },
    { separator: true },
    { label: 'Remove the group', icon: 'trash', danger: true, run: async () => (!g.items.length || (await confirm(`Remove “${g.title}”?`, { message: 'Its bookmarks go with it. What they lead to stays where it is.', ok: 'Remove', danger: true }))) && removeBookmark(g.id) },
  ];
  const list = (group: string | null, name: string) => (
    <Rows name={name}>
      {inside(group).map((b) => {
        const path = pathOf(b);
        const gone = path !== null && !there.has(path);
        const facts = [KIND[b.type], b.type === 'heading' && `In ${fileName(b.path)}`, path?.split('/').slice(0, -1).join(' / ')].filter(Boolean) as string[];
        return (
          <Row
            key={b.id}
            data={{ 'data-id': b.id, 'data-over': over === b.id ? '' : undefined }}
            name={nameOf(b)}
            say={b.type === 'file' ? says.get(b.path) : undefined}
            facts={facts.map((f) => <span key={f}>{f}</span>)}
            aside={gone && 'Not there any more'}
            late={gone}
            onOpen={(e) => open(b, e)}
            onNear={() => path && setGlance(tab.id, { path })}
            menu={() => menu(b, group)}
            drag={(e) => {
              e.dataTransfer.setData(MINE, b.id);
              if (b.type === 'file') e.dataTransfer.setData(PATHS, b.path);
            }}
          />
        );
      })}
    </Rows>
  );
  const held = {
    onDragOver: (e: DragEvent) => {
      if (!canEdit || !(e.dataTransfer.types.includes(MINE) || e.dataTransfer.types.includes(PATHS))) return;
      e.preventDefault();
      e.stopPropagation();
      const to = at(e);
      setOver(to.id ?? to.group);
    },
    onDragLeave: (e: DragEvent) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(null),
    onDrop: (e: DragEvent) => {
      const to = at(e);
      const id = e.dataTransfer.getData(MINE);
      e.preventDefault();
      e.stopPropagation();
      setOver(null);
      if (!id) keep(e.dataTransfer.getData(PATHS).split('\n').filter(Boolean), to.group);
      else if (id !== to.id) moveBookmark(id, to.id, to.group);
    },
    onKeyDown: (e: KeyboardEvent) => {
      const on = at(e);
      if (!e.altKey || !on.id || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      e.preventDefault();
      e.stopPropagation();
      step(on.id, on.group, e.key === 'ArrowUp' ? -1 : 1);
    },
  };
  return (
    <SheetPage
      tab={tab}
      title="Bookmarks"
      lede={total ? `${some(total, 'thing', 'things', true)} you marked${total > 1 ? ', in the order you put them' : ''}.` : undefined}
      acts={total > 0 && <Btn kind="main" disabled={!canEdit} onClick={() => void add()}>Add one</Btn>}
      menu={() => [{ label: 'New group', icon: 'layers', disabled: !canEdit, run: () => void named('What is the group called?', '', (title) => addBookmark({ type: 'group', title, items: [] })) }]}
    >
      <div className="pl-order" onKeyDownCapture={held.onKeyDown} onDragOver={held.onDragOver} onDragLeave={held.onDragLeave} onDrop={held.onDrop}>
        {loose.length > 0 && list(null, 'Bookmarks')}
        {groups.map((g) => (
          <div key={g.id} data-group={g.id} data-over={over === g.id ? '' : undefined}>
            <Part name={g.title} count={g.items.length || undefined} acts={<Tool icon="more" name={`More for ${g.title}`} onClick={(e) => openMenu(e.currentTarget, groupMenu(g))} />}>
              {g.items.length ? list(g.id, g.title) : <p className="d-said">Nothing in it yet. Drag a bookmark here.</p>}
            </Part>
          </div>
        ))}
        {!total && !groups.length && <None title="No bookmarks yet." act={<Btn kind="main" disabled={!canEdit} onClick={() => void add()}>Choose a note</Btn>}>Bookmark a page from its menu and it waits here, or drag notes in from the list.</None>}
      </div>
    </SheetPage>
  );
}
