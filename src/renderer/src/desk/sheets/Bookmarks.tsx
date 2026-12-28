// Bookmarks: notes, files, folders, headings and searches kept to hand, in the order you put them, in groups if you like,
// each with how it stands.

import { type DragEvent, type KeyboardEvent, type MouseEvent, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { daysApart, isoOf } from '../../../../shared/hub';
import { confirm, prompt } from '../../components/Dialogs';
import { openMenu, type MenuItem } from '../../components/Menu';
import { pickFile } from '../../components/Pickers';
import * as A from '../../state/actions';
import { addBookmark, type Bookmark, moveBookmark, putBackBookmark, removeBookmark, renameBookmark, useBookmarks } from '../../state/bookmarks';
import { requestSearch } from '../../state/modals';
import { toast, useApp } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { setBare, setGlance } from '../glance';
import { type Sum, Tally } from '../kit/figures';
import { Begin, Lately } from '../kit/Begin';
import { Btn, Cell, type Col, Find, Keys, Ledger, None, Row, SheetPage, Tool } from '../kit/parts';
import { PATHS } from '../Sheets';
import { fileName, type Kept, nameOf, pathOf, useStands } from './bookmarks/stands';
import { some } from './today/say';
import { rowsOf, standOn } from './view/walk';

const MINE = 'application/x-nv-bookmark';
type Group = Extract<Bookmark, { type: 'group' }>;
const isGroup = (b: Bookmark): b is Group => b.type === 'group';
/** The bookmark and the group under the pointer or the keys. */
const at = (e: { target: EventTarget }) => {
  const el = e.target as HTMLElement;
  return { id: el.closest<HTMLElement>('[data-id]')?.dataset.id ?? null, group: el.closest<HTMLElement>('[data-group]')?.dataset.group ?? null };
};
const COLS: Col[] = [
  { id: 'kind', w: '26px' },
  { id: 'name', label: 'Bookmark', w: 'minmax(0, 1fr)' },
  { id: 'where', label: 'Folder', w: '168px', from: 'l' },
  { id: 'how', label: 'How it stands', w: '148px', from: 'm' },
  { id: 'when', label: 'Changed', w: '72px', end: true },
];
type Which = 'all' | 'note' | 'file' | 'folder' | 'search' | 'week' | 'gone';

export function BookmarksSheet({ tab }: { tab: TabState; focused: boolean }) {
  const all = useBookmarks();
  const files = useApp((s) => s.files);
  const folders = useApp((s) => s.folders);
  const canEdit = useApp((s) => s.canEdit);
  const [over, setOver] = useState<string | null>(null);
  const [which, setWhich] = useState<Which>('all');
  const [query, setQuery] = useState('');
  const find = useRef<HTMLInputElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const there = useMemo(() => new Set([...files.map((f) => f.rel), ...folders]), [files, folders]);
  const groups = all.filter(isGroup);
  const inside = (group: string | null): Kept[] => (group ? (groups.find((g) => g.id === group)?.items ?? []) : all).filter((b): b is Kept => !isGroup(b));
  const every = useMemo(() => all.flatMap((b) => (isGroup(b) ? b.items : [b])).filter((b): b is Kept => !isGroup(b)), [all]);
  const stands = useStands(every);
  const total = every.length;
  const first = every.map(pathOf).find((p) => p !== null);
  useEffect(() => {
    setBare(tab.id, !first);
    if (first) setGlance(tab.id, { path: first });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab.id, !!first]);

  // ── What is shown ──
  const isGone = (b: Kept) => b.type !== 'search' && !there.has(b.path);
  const today = isoOf(new Date());
  const fits = (b: Kept, w: Which): boolean => {
    if (w === 'all') return true;
    if (w === 'gone') return isGone(b);
    const changed = stands(b).changed;
    if (w === 'week') return changed !== undefined && daysApart(isoOf(changed), today) < 7;
    return !isGone(b) && w === (b.type === 'search' || b.type === 'folder' ? b.type : /\.md$/i.test(b.path) ? 'note' : 'file');
  };
  const words = query.trim().toLowerCase();
  const shown = (group: string | null) => inside(group).filter((b) => fits(b, which) && (!words || `${nameOf(b)} ${pathOf(b) ?? ''}`.toLowerCase().includes(words)));
  const narrowed = which !== 'all' || !!words;
  const sums = ([['note', 'note', 'notes'], ['file', 'file', 'files'], ['folder', 'folder', 'folders'], ['search', 'search', 'searches'], ['week', 'changed this week'], ['gone', 'not there any more']] as const)
    .map(([id, one, more = one]): Sum<Which> => {
      const n = every.filter((b) => fits(b, id)).length;
      return { id, n, label: n === 1 ? one : more, tone: id === 'gone' ? 'late' : undefined };
    })
    .filter((s) => s.n);

  // ── What can be done ──
  const keep = (paths: string[], group: string | null) => paths.forEach((path) => addBookmark({ type: folders.includes(path) ? 'folder' : 'file', path }, group));
  const add = async (group: string | null = null) => {
    const path = await pickFile('Bookmark which one?', files.map((f) => f.rel), (p) => (/\.md$/i.test(p) ? fileName(p) : A.nameOf(p)));
    if (path) keep([path], group);
  };
  const named = async (title: string, value: string, then: (name: string) => void) => {
    const name = await prompt(title, { value, ok: value ? 'Rename' : 'Make it' });
    if (name) then(name);
  };
  const remove = (b: Kept, group: string | null) => {
    const list = inside(group);
    const next = list[list.findIndex((x) => x.id === b.id) + 1]?.id ?? null;
    const line = rowsOf(page.current).findIndex((x) => x.dataset.id === b.id);
    flushSync(() => removeBookmark(b.id));
    if (document.activeElement === document.body) standOn(page.current, b.id, line);
    toast(`“${nameOf(b)}” is off your bookmarks.`, { label: 'Undo', run: () => putBackBookmark(b, next, group) });
  };
  const open = (b: Kept, group: string | null, e: MouseEvent) => {
    if (isGone(b)) return toast('It isn’t there any more.', { label: 'Remove the bookmark', run: () => remove(b, group) });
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
    { label: 'Remove the bookmark', icon: 'trash', hotkey: 'Delete', run: () => remove(b, group) },
  ];
  const groupMenu = (g: Group): MenuItem[] => [
    { label: 'Add one here', icon: 'plus', disabled: !canEdit, run: () => void add(g.id) },
    { label: 'Rename the group', icon: 'edit', run: () => void named('What is the group called?', g.title, (t) => renameBookmark(g.id, t)) },
    { separator: true },
    { label: 'Remove the group', icon: 'trash', danger: true, run: async () => (!g.items.length || (await confirm(`Remove “${g.title}”?`, { message: 'Its bookmarks go with it. What they lead to stays where it is.', ok: 'Remove', danger: true }))) && removeBookmark(g.id) },
  ];
  const lines = (of: Kept[], group: string | null) =>
    of.map((b) => {
      const path = pathOf(b);
      const gone = isGone(b);
      const { lead, say, where, how, late, when } = stands(b);
      const standing = gone ? 'Not there any more' : how;
      return (
        <Row
          key={b.id}
          data={{ 'data-id': b.id, 'data-over': over === b.id ? '' : undefined }}
          lead={lead}
          name={nameOf(b)}
          say={say}
          facts={(where || standing) && <>{where && <span data-below="l">{where}</span>}{standing && <span data-below="m" data-tone={gone || late ? 'late' : undefined}>{standing}</span>}</>}
          title={path ?? undefined}
          cells={<><Cell from="l">{where}</Cell><Cell from="m" late={gone || late}>{standing}</Cell><Cell end>{when}</Cell></>}
          onOpen={(e) => open(b, group, e)}
          onNear={() => path && /\.md$/i.test(path) && setGlance(tab.id, { path })}
          menu={() => menu(b, group)}
          drag={(e) => {
            e.dataTransfer.setData(MINE, b.id);
            if (b.type === 'file') e.dataTransfer.setData(PATHS, b.path);
          }}
        />
      );
    });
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
      if ((e.target as HTMLElement).closest('input, textarea') || e.ctrlKey || e.metaKey) return;
      const on = at(e);
      const b = every.find((x) => x.id === on.id);
      if (e.key === '/' && !e.altKey && find.current) find.current.focus();
      else if (b && e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) step(b.id, on.group, e.key === 'ArrowUp' ? -1 : 1);
      else if (b && !e.altKey && e.key === 'Delete') remove(b, on.group);
      else return;
      e.preventDefault();
      e.stopPropagation();
    },
  };
  const loose = shown(null);
  const sets = groups.map((g) => ({ g, of: shown(g.id) })).filter((s) => s.of.length || !narrowed);
  const nothing = narrowed && !loose.length && !sets.length;
  const showAll = () => (setWhich('all'), setQuery(''));
  return (
    <SheetPage
      tab={tab}
      room="wide"
      className="lb-page"
      title="Bookmarks"
      lede={total ? `${some(total, 'thing', 'things', true)} you marked${total > 1 ? ', in the order you put them' : ''}.` : undefined}
      acts={total > 0 && <Btn kind="main" disabled={!canEdit} onClick={() => void add()}>Add one</Btn>}
      menu={() => [{ label: 'New group', icon: 'layers', disabled: !canEdit, run: () => void named('What is the group called?', '', (title) => addBookmark({ type: 'group', title, items: [] })) }]}
    >
      <div ref={page} className="pl-order" onKeyDownCapture={held.onKeyDown} onDragOver={held.onDragOver} onDragLeave={held.onDragLeave} onDrop={held.onDrop}>
        {total > 5 && sums.length > 1 && <div className="pl-sums"><Tally<Which> name="Your bookmarks in numbers" value={which} onChange={(id) => setWhich(id === which ? 'all' : id)} of={sums} /></div>}
        {total > 8 && <div className="d-bar"><Find value={query} onChange={setQuery} placeholder="Find a bookmark" box={find} /></div>}
        {nothing && <None title={words ? `No bookmark says “${query.trim()}”.` : 'None of those.'} act={<Btn onClick={showAll}>Show them all</Btn>} />}
        {!nothing && total > 0 && <Ledger name="Bookmarks" cols={COLS}>{loose.length > 0 && lines(loose, null)}</Ledger>}
        {sets.map(({ g, of }) => (
          <section key={g.id} className="pj-group" data-group={g.id} data-over={over === g.id ? '' : undefined}>
            <h2 className="d-sub">{g.title}{of.length > 0 && <span className="d-count">{of.length}</span>}<Tool icon="more" name={`More for ${g.title}`} onClick={(e) => openMenu(e.currentTarget, groupMenu(g))} /></h2>
            {of.length ? <Ledger name={g.title} cols={COLS} bare>{lines(of, g.id)}</Ledger> : <p className="d-said">Nothing in it yet. Drag a bookmark here.</p>}
          </section>
        ))}
        {!total && !groups.length && (
          <Begin title="No bookmarks yet." act={<Btn kind="main" disabled={!canEdit} onClick={() => void add()}>Choose a note</Btn>} say="Bookmark a page from its menu and it waits here, or drag notes in from the list. A folder, a file, a heading and a search can be kept the same way.">
            <Lately name="What you worked on last" does={{ label: 'Bookmark', run: (path) => keep([path], null) }} />
          </Begin>
        )}
        {total > 5 && <Keys of={[...(total > 8 ? [['/', 'find'] as const] : []), ['↑ ↓', 'move'], ['Enter', 'open'], ['Alt ↑ ↓', 'change the order'], ['Delete', 'take it off'], ['Right click', 'everything else']]} />}
      </div>
    </SheetPage>
  );
}
