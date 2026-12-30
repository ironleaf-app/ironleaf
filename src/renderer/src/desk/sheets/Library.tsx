// The notes: how many and how fresh, what they are made of, and the notes themselves as a list, cards or a table. A folder
// is the same page narrowed to it, with its own folders to go into. Pick a few and they move, file or go together.

import { type KeyboardEvent, type MouseEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { filterNoteRows, isPinned, type NoteListRow } from '../../../../shared/notes-list';
import { changedThisWeek, fitsPicks, groupNotes, kindIdOf, mostlyOf, NO_PICKS, NOTE_SHELVES, type NotePicks, type NotesBy, type NoteSet, rowTime, weekStart } from '../../../../shared/note-shelf';
import { notebookOf } from '../../../../shared/notebooks';
import { byWeek } from '../../../../shared/pace';
import { isoOf } from '../../../../shared/hub';
import type { ViewRow } from '../../../../shared/views';
import { plural } from '../../../../shared/words';
import type { MenuItem } from '../../components/Menu';
import type { IconName } from '../../components/Icon';
import { useLiveActivity } from '../../state/biz-live';
import * as A from '../../state/actions';
import { openStarterPicker } from '../../state/abilities';
import { searchWords } from '../../state/fileSearch';
import { setWorkspace } from '../../state/layout';
import { fileMenu } from '../../state/menus';
import { useNotebooks } from '../../state/notebooks';
import { folderOfTab, newNoteOfType, typeOfTab } from '../../state/noteTypes';
import { useApp } from '../../state/store';
import * as W from '../../state/workspace';
import type { TabState } from '../../state/workspace';
import { Crumbs } from '../../views/ViewHeader';
import { setBare, setGlance, setWhole } from '../glance';
import { type Sum, Tally, Ways, Weeks } from '../kit/figures';
import { Btn, Find, Keys, None, type Order, Pick, SheetPage, useMore, Word } from '../kit/parts';
import { APART } from '../notebook/frame';
import { PATHS } from '../paths';
import { saidName, useNoteRows } from '../work/notes';
import { usePast } from '../work/past';
import { useKeptApart } from './library/apart';
import { Cards } from './library/Cards';
import { Folders } from './library/Folders';
import { useJoined } from './library/joined';
import { useKinds } from './library/kinds';
import { folderOf, type Hand, List } from './library/List';
import { Picked } from './library/Picked';
import { flipPin, usePins } from './library/pins';
import { saysNotes } from './library/say';
import { ShelfPicks, Shelves, useShelves } from './library/Shelves';
import { Table } from './library/Table';
import { useInside, useWords } from './library/words';
import { many } from './today/say';
import { keep, kept } from './view/book';
import { useCommon } from './view/Common';

type Way = 'list' | 'cards' | 'table';
const WAYS: { id: Way; label: string; icon: IconName }[] = [{ id: 'list', label: 'List', icon: 'list' }, { id: 'cards', label: 'Cards', icon: 'grid' }, { id: 'table', label: 'Table', icon: 'table' }];
/** What a number at the top narrows the page to. */
type Which = 'all' | 'week' | 'loose' | 'apart' | 'alone' | 'unread';
const WHICH: Record<Which, string> = { all: '', week: 'changed this week', loose: 'not in a folder', apart: 'not in a notebook', alone: 'joined to nothing', unread: 'changed since you looked' };
const BYS: Record<Exclude<NotesBy, 'name'>, string> = { when: 'By when they changed', folder: 'By folder', kind: 'By kind', project: 'By project' };
/** A folder with only a few in it shows them large. */
const FEW = 6;

const NO_THINGS: ViewRow[] = [];
/** What a folder of one kind of thing counts beside the rest. */
const OF_THINGS = ['late', 'soon', 'quiet', 'over'] as const;
type Counted = Which | (typeof OF_THINGS)[number];
const isThings = (id: Counted): id is (typeof OF_THINGS)[number] => (OF_THINGS as readonly string[]).includes(id);

const folderIn = (tab: TabState): string => (tab.section?.startsWith('folder:') ? tab.section.slice(7) : folderOfTab(tab));

export function LibrarySheet({ tab, focused }: { tab: TabState; focused: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const listed = useNoteRows();
  const { unread } = useLiveActivity();
  const type = typeOfTab(tab);
  const folder = folderIn(tab);
  const apart = useKeptApart(folder);
  const all = useMemo<typeof listed>(() => (apart.length ? [...listed, ...apart].sort((a, b) => b.mtime - a.mtime) : listed), [listed, apart]);
  const pinned = usePins();
  const joined = useJoined();
  const past = usePast();
  const kind = useKinds();
  const books = useNotebooks();
  const [query, setQuery] = useState('');
  const [which, setWhich] = useState<Which>(tab.section === APART ? 'apart' : 'all');
  const [picks, setPicks] = useState<NotePicks>(() => (type === 'doc' || type === 'daily' ? { ...NO_PICKS, kind: [type] } : NO_PICKS));
  const [asked, setWay] = useState<Way | null>(() => kept<Way | null>('nv-notes-way', null));
  const [by, setBy] = useState<Exclude<NotesBy, 'name'>>(() => kept('nv-notes-by', 'when'));
  const [order, setOrder] = useState<Order | undefined>(() => kept<Order | null>('nv-notes-order', kept<string>('d-notes-sort', '') === 'name' ? { by: 'name' } : null) ?? undefined);
  const [everything, setEverything] = useState<boolean>(() => kept('d-notes-all', false));
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const last = useRef<string | null>(null);
  const find = useRef<HTMLInputElement>(null);
  const now = useMemo(() => new Date(), [all]);

  const here = useMemo(() => filterNoteRows(everything ? all : all.filter((r) => !r.quiet || (folder && r.path.startsWith(`${folder}/`))), { folder: folder || null, includeRecords: true }), [all, everything, folder]);
  const is = useMemo<Record<Which, (r: NoteListRow) => boolean>>(() => ({
    all: () => true,
    week: (r) => changedThisWeek(r, now),
    loose: (r) => !r.path.includes('/'),
    apart: (r) => !notebookOf(r.path, books),
    // A day stands on its own: that is no fault in it.
    alone: (r) => r.kind !== 'daily' && !r.record && !joined.has(r.path),
    unread: (r) => unread.includes(r.path),
  }), [now, joined, unread, books]);

  // A folder of one kind of thing, goals or bills, is headed by what they have in common, as the kind's own page is.
  const alike = useMemo(() => (folder ? mostlyOf(here) : null), [here, folder]);
  const things = useMemo(() => (alike ? here.filter((r) => kindIdOf(r) === alike).map((r): ViewRow => ({ path: r.path, title: r.title, folder: folderOf(r, ''), mtime: r.mtime, tags: r.tags ?? [], props: r.props ?? {} })) : NO_THINGS), [here, alike]);
  const [one, more] = alike ? [kind(alike).one.toLowerCase(), kind(alike).many.toLowerCase()] : ['note', 'notes'];
  const same = useCommon({ rows: things, words: [one, more], type: alike ?? '' });
  const those = useMemo(() => (same.only.by === 'all' ? null : new Set(things.filter(same.fits).map((r) => r.path))), [things, same.only]);

  // ── What is shown: a number at the top, what was typed, then the shelves ──
  const typed = query.trim();
  const inside = useInside(query);
  const words = useMemo(() => searchWords(typed), [typed]);
  const { named, found } = useMemo(() => {
    const base = here.filter((r) => is[which](r) && (!those || those.has(r.path)));
    if (!typed) return { named: null, found: base };
    const named = new Set(filterNoteRows(base, { query: typed, includeRecords: true }).map((r) => r.path));
    return { named, found: base.filter((r) => named.has(r.path) || inside.has(r.path)) };
  }, [here, is, which, those, typed, inside]);
  const rows = useMemo(() => found.filter((r) => fitsPicks(r, picks, folder)), [found, picks, folder]);
  const narrowed = which !== 'all' || !!those || !!typed || NOTE_SHELVES.some((s) => picks[s].length);
  const clear = () => (setQuery(''), setWhich('all'), setPicks(NO_PICKS), same.setOnly({ by: 'all' }));

  const several = here.length > FEW;
  const way: Way = asked ?? (folder && !several ? 'cards' : 'list');
  const sets = useMemo<NoteSet[]>(() => {
    if (named) {
      const called = rows.filter((r) => named.has(r.path));
      const newest = (list: NoteListRow[]) => list.toSorted((a, b) => rowTime(b) - rowTime(a));
      return [{ id: 'named', label: 'In the name or the first line', rows: newest(called) }, { id: 'inside', label: 'Further in', rows: newest(rows.filter((r) => !named.has(r.path))) }].filter((s) => s.rows.length);
    }
    if (order && way === 'list') {
      const [name, where] = [(r: NoteListRow) => saidName(r), (r: NoteListRow) => folderOf(r, folder)];
      const text = (of: (r: NoteListRow) => string) => (a: NoteListRow, b: NoteListRow) => of(a).localeCompare(of(b), undefined, { numeric: true });
      const put = order.by === 'name' ? text(name) : order.by === 'folder' ? text(where) : (a: NoteListRow, b: NoteListRow) => rowTime(b) - rowTime(a);
      return [{ id: 'all', label: 'Notes', rows: rows.toSorted((a, b) => (order.up ? -1 : 1) * (put(a, b) || text(name)(a, b))) }];
    }
    if (!several && way === 'cards') return [{ id: 'all', label: 'Notes', rows: rows.toSorted((a, b) => rowTime(b) - rowTime(a)) }];
    const label = (s: NoteSet): string => {
      if (s.label) return s.label;
      if (by === 'project') return s.id ? A.titleOf(s.id) : 'In no project';
      if (by === 'kind') return kind(s.id).many;
      return s.id || (folder ? 'In this folder' : 'Not in a folder');
    };
    return groupNotes(rows, by, { now, pinned, within: folder }).map((s) => ({ ...s, label: label(s) }));
  }, [rows, named, several, order, way, by, now, pinned, folder, kind]);
  const flat = useMemo(() => sets.flatMap((s) => s.rows), [sets]);
  const [shown, foot] = useMore(flat.length, [folder, which, typed, by, way, order?.by, JSON.stringify(picks)].join('\n'));
  const drawn = useMemo(() => flat.slice(0, shown), [flat, shown]);
  const inSight = useMemo(() => {
    let left = shown;
    return sets.flatMap((s) => {
      const some = s.rows.slice(0, Math.max(0, left));
      left -= s.rows.length;
      return some.length ? [{ ...s, rows: some }] : [];
    });
  }, [sets, shown]);
  useWords(drawn);

  // ── Picking a few, opening one, the look beside ──
  useEffect(() => setChosen(new Set()), [folder, which]);
  useEffect(() => setWhich(tab.section === APART ? 'apart' : 'all'), [tab.section]);
  useEffect(() => {
    setBare(tab.id, !flat.length, !!query.trim());
    // The first with something in it: a note just made has nothing to show.
    if (focused && flat[0]) setGlance(tab.id, { path: (flat.find((r) => r.snippet) ?? flat[0]).path });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folder, which, picks, tab.id, !!flat.length]);
  // A table has the whole desk: its facts are what it is for.
  useEffect(() => (setWhole(tab.id, way === 'table'), () => setWhole(tab.id, false)), [tab.id, way]);
  const into = useCallback((next: string) => (setPicks(NO_PICKS), setWhich('all'), setQuery(''), setWorkspace((ws) => W.setTabSection(ws, tab.id, `folder:${next}`))), [tab.id]);
  const near = useCallback((path: string) => setGlance(tab.id, { path }), [tab.id]);
  const choose = (path: string, run = false) => {
    const from = last.current ? flat.findIndex((r) => r.path === last.current) : -1;
    const to = flat.findIndex((r) => r.path === path);
    setChosen((was) => {
      const next = new Set(was);
      if (run && from >= 0) for (const r of flat.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(r.path);
      else if (!next.delete(path)) next.add(path);
      return next;
    });
    last.current = path;
  };
  const picked = useMemo(() => [...chosen].filter((p) => flat.some((r) => r.path === p)), [chosen, flat]);
  const hand: Hand = {
    within: folder, chosen, choose, pinned, pin: flipPin, unread, words: typed ? words : [], inside, kind, into,
    open: (e: MouseEvent, r) => (e.shiftKey ? choose(r.path, true) : picked.length && (e.ctrlKey || e.metaKey) ? choose(r.path) : A.openPath(r.path, { where: e.button === 1 ? 'beside' : A.whereOf(e) })),
    near: (r) => near(r.path),
    lift: (e, r) => {
      const these = chosen.has(r.path) ? picked : [r.path];
      e.dataTransfer.setData(PATHS, these.join('\n'));
      e.dataTransfer.setData('text/plain', these.map((p) => `[[${A.titleOf(p)}]]`).join('\n'));
    },
    menu: (r) => [
      { label: chosen.has(r.path) ? 'Unselect' : 'Select', icon: 'check', hint: 'Shift+click', run: () => choose(r.path) },
      { label: isPinned(pinned, r.path) ? 'Take off the top' : 'Keep at the top', icon: 'pin', run: () => flipPin(r.path) },
      { separator: true },
      ...fileMenu(r.path),
    ],
  };
  /** The note whose line or card this is in. A table picks its own. */
  const noteAt = (el: HTMLElement) => el.closest<HTMLElement>(':is(.d-row, .lb-card)[data-path]')?.dataset.path;
  // Shift on a box picks the run up to it, as Shift on a line does.
  const onRun = (e: MouseEvent<HTMLElement>) => {
    const box = e.shiftKey && (e.target as HTMLElement).closest<HTMLElement>('.d-tick');
    const path = box && noteAt(box);
    if (path) (e.stopPropagation(), choose(path, true));
  };
  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    const el = e.target as HTMLElement;
    if (el.closest('input, textarea, [contenteditable]')) return;
    if (e.key === '/') (e.preventDefault(), find.current?.focus());
    else if (e.key === 'Escape' && picked.length) setChosen(new Set());
    else if (e.key === 'x' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const path = noteAt(el);
      if (path) (e.preventDefault(), choose(path));
    }
  };

  // ── The page ──
  const shelves = useShelves(found, picks, folder, into);
  const n = (w: Which) => here.filter(is[w]).length;
  const weeks = useMemo(() => {
    if (!past || folder) return [];
    return byWeek(Object.entries(past.wrote).map(([iso, n]) => ({ iso, n })), isoOf(now.getTime()), 8, past.since);
  }, [past, folder, now]);
  const ofThings = (...ids: Counted[]) => same.sums.filter((s) => ids.includes(s.id as Counted)) as Sum<Counted>[];
  const sums = [
    { id: 'all', n: here.length, label: `${here.length === 1 ? one : more}${folder ? ' here' : ''}` },
    ...ofThings('late', 'soon'),
    { id: 'week', n: n('week'), label: 'changed this week', draw: weeks.length > 1 && <Weeks of={weeks} height={38} name="Notes written in" />, title: `Since ${new Date(weekStart(now)).toLocaleDateString('en-AU', { weekday: 'long' })}` },
    ...ofThings('quiet', 'over'),
    ...(folder ? [] : books.length ? [{ id: 'apart' as const, n: n('apart'), label: 'not in a notebook' }] : [{ id: 'loose' as const, n: n('loose'), label: 'not in a folder' }]),
    { id: 'alone', n: n('alone'), label: 'joined to nothing', title: 'No links in them or to them. The days are left out.' },
    { id: 'unread', n: n('unread'), label: 'changed by others', title: 'Since you last looked' },
  ].filter((s) => s.id === 'all' || (s.id === 'week' && weeks.length > 1) || s.n) as Sum<Counted>[];
  const parts = folder ? folder.split('/') : [];
  const name = folder ? parts[parts.length - 1] : 'All notes';
  const make = (type = alike ?? 'note') => void newNoteOfType(type, folder ? { folder } : {});
  const menu = (): MenuItem[] => [
    ...(alike ? [{ label: 'New note', icon: 'plus' as const, disabled: !canEdit, run: () => make('note') }] : []),
    { label: 'New note from a template', icon: 'template', disabled: !canEdit, run: () => openStarterPicker() },
    { label: 'New folder', icon: 'folderPlus', disabled: !canEdit, run: () => void A.newFolder(folder) },
    { separator: true },
    { label: everything ? 'Leave out packs’ records and hidden folders' : 'Show packs’ records and hidden folders', icon: 'eye', run: () => (keep('d-notes-all', !everything), setEverything(!everything)) },
    { label: 'Tidy up', icon: 'check', run: () => A.openTidy() },
    ...(folder ? [{ separator: true } as const, ...fileMenu(folder, { isFolder: true, onNewNote: () => make('note'), onNewFolder: () => void A.newFolder(folder), onNewCanvas: () => void A.newCanvas(folder) })] : []),
  ];
  const aside = several && shelves.length > 0;
  const group = (k: Exclude<NotesBy, 'name'>) => (setBy(k), setOrder(undefined), keep('nv-notes-by', k), keep('nv-notes-order', null));
  const chosenWords = [which !== 'all' && WHICH[which], same.said, ...shelves.flatMap((s) => (picks[s.id].length ? [`${s.id === 'tag' ? 'tagged' : s.id === 'kind' ? 'kept as' : 'in'} ${picks[s.id].map((id) => s.of.find((x) => x.id === id)?.name ?? id).join(' or ')}`] : []))].filter(Boolean).join(', ');
  return (
    <SheetPage
      tab={tab}
      room="wide"
      className="lb-page"
      title={name}
      lede={saysNotes(here, folder, now, [one, more], same.says) || undefined}
      crumb={folder ? <Crumbs trail={[{ key: '', label: 'All notes', onClick: () => into('') }, ...parts.slice(0, -1).map((label, i) => ({ key: parts.slice(0, i + 1).join('/'), label, onClick: () => into(parts.slice(0, i + 1).join('/')) }))]} /> : undefined}
      acts={here.length > 0 && <Btn kind="main" disabled={!canEdit} onClick={() => make()}>New {one}</Btn>}
      menu={menu}
    >
      {!here.length ? (
        <None title={folder ? 'Nothing in this folder yet.' : 'No notes yet.'} act={<><Btn kind="main" disabled={!canEdit} onClick={() => make()}>Write the first one</Btn>{!folder && <Btn disabled={!canEdit} onClick={(e) => A.openImport(A.whereOf(e))}>Bring some in</Btn>}</>}>
          {!folder && 'Each one is a plain text file in a folder of yours. If you have been writing in another app, its notes can come too.'}
        </None>
      ) : (
        <div onKeyDown={onKey} onClickCapture={onRun}>
          {several && sums.length > 1 && <Tally<Counted> name="Your notes in numbers" value={which !== 'all' ? which : isThings(same.only.by as Counted) ? (same.only.by as Counted) : ('' as Counted)} onChange={(id) => (clear(), isThings(id) ? id !== same.only.by && same.setOnly({ by: id }) : id !== 'all' && id !== which && setWhich(id))} of={sums} />}
          {same.band}
          {folder && !typed && which === 'all' && <Folders rows={here} within={folder} into={into} />}
          <div className="lb-spread" data-aside={aside || undefined}>
            <div>
              {picked.length ? (
                <Picked paths={picked} all={flat.length} canEdit={canEdit} onAll={() => setChosen(new Set(flat.map((r) => r.path)))} onDone={() => setChosen(new Set())} />
              ) : (
                <div className="d-bar">
                  {!several && <h2 className="d-sub">{alike && name.toLowerCase() === more ? `All ${many(here.length)}` : <>{alike ? kind(alike).many : 'Notes'}<span className="d-count">{here.length}</span></>}</h2>}
                  {several && <Find value={query} onChange={setQuery} placeholder={folder ? `Find in ${name}` : 'Find in your notes'} box={find} />}
                  {several && way !== 'table' && !typed && <Pick name="In groups" menu={() => (Object.keys(BYS) as (keyof typeof BYS)[]).filter((k) => k !== 'project' || here.some((r) => r.project)).map((k) => ({ label: BYS[k], checked: by === k && !(order && way === 'list'), run: () => group(k) }))}>{order && way === 'list' ? 'In one list' : BYS[by]}</Pick>}
                  {aside && <ShelfPicks of={shelves} picks={picks} onChange={(s, next) => setPicks({ ...picks, [s]: next })} />}
                  <span className="d-gap" />
                  <Ways<Way> value={way} onChange={(v) => (setWay(v), keep('nv-notes-way', v))} of={WAYS} />
                </div>
              )}
              {narrowed && rows.length > 0 && <p className="lb-now" role="status">{plural(rows.length, one, more)} of {here.length}{chosenWords && `, ${chosenWords}`}{typed && `, that ${rows.length === 1 ? 'says' : 'say'} “${typed}”`}. <Word onClick={clear}>Show them all</Word></p>}
              {!rows.length ? (
                <None title={typed ? `Nothing here says “${typed}”.` : 'None of them are all of that.'} act={<>{typed && <Btn onClick={() => setWorkspace((ws) => W.open(ws, { type: 'find', path: `find:${typed}` }))}>Look everywhere</Btn>}<Btn onClick={clear}>Show them all</Btn></>} />
              ) : way === 'table' ? (
                <Table rows={rows} chosen={chosen} onChoose={setChosen} near={near} />
              ) : way === 'cards' ? (
                <><Cards sets={inSight} hand={hand} big={!several} />{foot}</>
              ) : (
                <><List sets={inSight} whole={!!named} order={named ? undefined : order} onOrder={(next) => (setOrder(next), keep('nv-notes-order', next))} hand={hand} />{foot}</>
              )}
            </div>
            {aside && <Shelves of={shelves} picks={picks} onChange={(s, next) => setPicks({ ...picks, [s]: next })} />}
          </div>
          <Keys of={way === 'table' ? [['↑ ↓ ← →', 'move'], ['Enter', 'change a cell'], ['Space', 'pick'], ['Shift+Space', 'pick a run'], ['/', 'find'], ['Right click', 'everything else']] : [...(several ? [['/', 'find'] as const] : []), [way === 'cards' ? '← → ↑ ↓' : '↑ ↓', 'move'], ['Enter', 'open'], ['X', 'pick'], ['Shift+click', 'pick a run'], ['Right click', 'everything else']]} />
        </div>
      )}
    </SheetPage>
  );
}
