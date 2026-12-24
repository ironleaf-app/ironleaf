// The notes, as a list you can go into: the folders here, then the notes, newest first. A folder opens in place and the
// way back stands at the top. Tick a few and they move, file or go together.

import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { filterNoteRows, groupNoteRows, isPinned, noteDayStart, shortWhen, snippetFor, snippetForDisplay, togglePinned, type NoteKindFilter, type NoteListRow, type NoteSort } from '../../../../shared/notes-list';
import { addTag, cleanTag } from '../../../../shared/tags';
import { plural } from '../../../../shared/words';
import { prompt } from '../../components/Dialogs';
import type { MenuItem } from '../../components/Menu';
import { pickFile } from '../../components/Pickers';
import { useLiveActivity } from '../../state/biz-live';
import * as A from '../../state/actions';
import { openStarterPicker } from '../../state/abilities';
import { docs } from '../../state/docs';
import { setWorkspace } from '../../state/layout';
import { fileMenu } from '../../state/menus';
import { folderOfTab, newNoteOfType, openNotesFolder, typeOfTab } from '../../state/noteTypes';
import { getState, showError, toast, useApp } from '../../state/store';
import * as W from '../../state/workspace';
import type { TabState } from '../../state/workspace';
import { Icon } from '../../components/Icon';
import { Crumbs } from '../../views/ViewHeader';
import { setBare, setGlance } from '../glance';
import { Btn, Find, None, Part, Pick, PickOne, Row, Rows, SheetPage } from '../kit/parts';
import { PATHS } from '../Sheets';
import { saidName, useNoteRows } from '../work/notes';
import { many } from './today/say';

const STEP = 60;
const KINDS: { id: NoteKindFilter; words: string }[] = [
  { id: 'all', words: 'All' },
  { id: 'notes', words: 'Notes' },
  { id: 'docs', words: 'Docs' },
  { id: 'daily', words: 'Days' },
  { id: 'records', words: 'Records' },
];
const read = <T,>(key: string, or: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T) ?? or;
  } catch {
    return or;
  }
};
const keep = (key: string, v: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    // Remembering is a convenience.
  }
};

/** The words of notes read for their first line, kept while the window is open. */
const words = new Map<string, { mtime: number; text: string }>();

const folderIn = (tab: TabState): string => (tab.section?.startsWith('folder:') ? tab.section.slice(7) : folderOfTab(tab));

export function LibrarySheet({ tab, focused }: { tab: TabState; focused: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const all = useNoteRows();
  const { unread } = useLiveActivity();
  const type = typeOfTab(tab);
  const [kind, setKind] = useState<NoteKindFilter>(type === 'doc' ? 'docs' : type === 'daily' ? 'daily' : 'all');
  const folder = folderIn(tab);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<NoteSort>(() => read('d-notes-sort', 'changed'));
  const [everything, setEverything] = useState<boolean>(() => read('d-notes-all', false));
  const [pinned, setPinned] = useState<string[]>([]);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [shown, setShown] = useState(STEP);
  const [, landed] = useState(0);
  const last = useRef<string | null>(null);
  const find = useRef<HTMLInputElement>(null);
  const foot = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void window.nv.state.load<{ pinned?: string[] }>('notes-pinned').then((s) => Array.isArray(s?.pinned) && setPinned(s.pinned.filter((p) => typeof p === 'string')), () => undefined);
  }, []);
  const pin = (next: string[]) => {
    setPinned(next);
    void window.nv.state.save('notes-pinned', { pinned: next }).catch(showError);
  };

  const inReach = useMemo(() => (everything ? all : all.filter((r) => !r.quiet || (folder && r.path.startsWith(`${folder}/`)))), [all, everything, folder]);
  const here = useMemo(() => filterNoteRows(inReach, { folder: folder || null, includeRecords: true }), [inReach, folder]);
  const rows = useMemo(() => {
    const typed = query.trim();
    const from = typed ? here.map((r) => (words.has(r.path) ? { ...r, snippet: snippetFor(r, words.get(r.path)!.text) } : r)) : here;
    return filterNoteRows(from, { kind, includeRecords: true, query: typed });
  }, [here, kind, query]);
  const counts = useMemo(() => {
    const n: Record<NoteKindFilter, number> = { all: here.length, notes: 0, docs: 0, daily: 0, records: 0 };
    for (const r of here) n[r.record ? 'records' : r.kind === 'note' ? 'notes' : r.kind === 'doc' ? 'docs' : 'daily']++;
    return n;
  }, [here]);
  // The folders just inside this one, with what is in each. The top of the notes leaves them to the contents.
  const folders = useMemo(() => {
    if (!folder || query.trim()) return [];
    const inside = new Map<string, number>();
    for (const r of here) {
      const [name, ...rest] = r.path.slice(folder.length + 1).split('/');
      if (rest.length) inside.set(name, (inside.get(name) ?? 0) + 1);
    }
    return [...inside].sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));
  }, [here, folder, query]);
  const groups = useMemo(() => groupNoteRows(rows, new Date(), { sort, pinned }), [rows, sort, pinned]);
  const flat = useMemo(() => groups.flatMap((g) => g.rows), [groups]);
  const drawn = flat.slice(0, shown);

  useEffect(() => setShown(STEP), [folder, kind, query, sort]);
  useEffect(() => setChosen(new Set()), [folder, kind]);
  // More rows as the end comes near.
  useEffect(() => {
    const el = foot.current;
    if (!el) return;
    const watch = new IntersectionObserver((e) => e[0].isIntersecting && setShown((n) => n + STEP), { rootMargin: '600px' });
    watch.observe(el);
    return () => watch.disconnect();
  }, [flat.length > shown]);
  // The first line of each note in sight, read once.
  useEffect(() => {
    const want = drawn.filter((r) => words.get(r.path)?.mtime !== r.mtime);
    if (!want.length) return;
    let live = true;
    void Promise.all(want.map(async (r) => words.set(r.path, { mtime: r.mtime, text: await window.nv.notes.read(r.path).catch(() => '') }))).then(() => live && landed((n) => n + 1));
    return () => void (live = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flat, shown]);
  // A list opened shows its first note beside it.
  useEffect(() => {
    setBare(tab.id, !flat.length);
    if (focused && flat[0]) setGlance(tab.id, { path: flat[0].path });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folder, kind, tab.id, !!flat.length]);

  const into = useCallback((next: string) => setWorkspace((ws) => W.setTabSection(ws, tab.id, `folder:${next}`)), [tab.id]);
  const choose = (path: string, shift: boolean) => {
    const from = last.current ? flat.findIndex((r) => r.path === last.current) : -1;
    const to = flat.findIndex((r) => r.path === path);
    setChosen((was) => {
      const next = new Set(was);
      if (shift && from >= 0) for (const r of flat.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(r.path);
      else if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
    last.current = path;
  };
  const picked = [...chosen].filter((p) => flat.some((r) => r.path === p));

  // ── What a few together can do ──
  const tagAll = async () => {
    const tag = cleanTag((await prompt('Add a tag', { message: `To ${plural(picked.length, 'note')}, beside the tags already there.`, ok: 'Add' })) ?? '');
    if (!tag) return;
    let n = 0;
    for (const p of picked) {
      try {
        await docs.writeThrough(p, addTag(await docs.readThrough(p), tag), 'notes-bulk-tag');
        n++;
      } catch (e) {
        showError(e);
        break;
      }
    }
    if (n) toast(`${plural(n, 'note')} tagged ${tag}.`);
    setChosen(new Set());
  };
  const moveAll = async () => {
    const places = [...new Set(getState().notes.map((n) => n.path.split('/').slice(0, -1).join('/')).filter(Boolean))].sort();
    const to = await pickFile(`Move ${plural(picked.length, 'note')} where?`, places, (f) => f);
    if (!to) return;
    const back: [string, string][] = [];
    for (const p of picked) {
      const next = `${to}/${p.split('/').pop()}`;
      if (next !== p && (await A.movePath(p, next))) back.push([next, p]);
    }
    if (back.length) toast(`${plural(back.length, 'note')} moved to ${to}.`, { label: 'Undo', run: () => void (async () => { for (const [now, was] of back) await A.movePath(now, was); })() });
    setChosen(new Set());
  };
  const binAll = async () => {
    const n = await A.trashPaths(picked);
    if (n) toast(`${plural(n, 'note')} moved to Recently deleted.`, { label: 'Open it', run: () => A.openBin() });
    setChosen(new Set());
  };

  const row = (r: NoteListRow) => {
    const text = words.get(r.path)?.text;
    const say = snippetForDisplay(text === undefined ? r.snippet : snippetFor(r, text), r.project?.name);
    const inFolder = folder && r.path.slice(0, r.path.lastIndexOf('/')) !== folder ? r.path.slice(folder.length + 1, r.path.lastIndexOf('/')).replaceAll('/', ' / ') : '';
    const facts = [r.record || r.kind === 'doc' ? r.kindLabel : '', r.project?.name ?? inFolder ?? r.area].filter(Boolean);
    const day = r.kind === 'daily' ? noteDayStart(r) : null;
    return (
      <Row
        key={r.path}
        name={<>{saidName(r)}{unread.includes(r.path) && <i className="l-new" title="Changed since you looked" />}</>}
        say={say || undefined}
        facts={facts.length ? facts.map((f) => <span key={f}>{f}</span>) : undefined}
        aside={shortWhen(day ?? r.mtime)}
        title={r.path}
        on={chosen.has(r.path)}
        onNear={() => setGlance(tab.id, { path: r.path })}
        onOpen={(e: MouseEvent) => (e.shiftKey ? choose(r.path, true) : picked.length && (e.ctrlKey || e.metaKey) ? choose(r.path, false) : A.openPath(r.path, { where: e.button === 1 ? 'tab' : A.whereOf(e) }))}
        drag={(e) => {
          const these = chosen.has(r.path) ? picked : [r.path];
          e.dataTransfer.setData(PATHS, these.join('\n'));
          e.dataTransfer.setData('text/plain', these.map((p) => `[[${A.titleOf(p)}]]`).join('\n'));
        }}
        menu={() => [
          { label: chosen.has(r.path) ? 'Unselect' : 'Select', icon: 'check', hint: 'Shift+click', run: () => choose(r.path, false) },
          { label: isPinned(pinned, r.path) ? 'Take off the top' : 'Keep at the top', icon: 'pin', run: () => pin(togglePinned(pinned, r.path)) },
          { separator: true },
          ...fileMenu(r.path),
        ]}
      />
    );
  };

  const parts = folder ? folder.split('/') : [];
  const name = folder ? parts[parts.length - 1] : 'Notes';
  const today = here.filter((r) => new Date(r.mtime).toDateString() === new Date().toDateString()).length;
  const make = () => void newNoteOfType('note', folder ? { folder } : {});
  const menu = (): MenuItem[] => [
    { label: 'New note from a template', icon: 'template', disabled: !canEdit, run: () => openStarterPicker() },
    { label: 'New folder', icon: 'folderPlus', disabled: !canEdit, run: () => void A.newFolder(folder) },
    { separator: true },
    { label: everything ? 'Leave out packs’ records and hidden folders' : 'Show packs’ records and hidden folders', icon: 'eye', run: () => (keep('d-notes-all', !everything), setEverything(!everything)) },
    { label: 'Write as a book', icon: 'book', run: () => A.openBinder() },
    { label: 'Tidy up', icon: 'check', run: () => A.openTidy() },
    ...(folder ? [{ separator: true } as const, ...fileMenu(folder, { isFolder: true, onNewNote: make, onNewFolder: () => void A.newFolder(folder), onNewCanvas: () => void A.newCanvas(folder) })] : []),
  ];

  let left = shown;
  return (
    <SheetPage
      tab={tab}
      title={name}
      lede={here.length ? `${many(here.length, true)} ${here.length === 1 ? 'note' : 'notes'}${today ? `, ${today === here.length && today > 1 ? 'all' : many(today)} changed today` : ''}.` : undefined}
      crumb={folder ? <Crumbs trail={[{ key: '', label: 'Notes', onClick: () => into('') }, ...parts.slice(0, -1).map((label, i) => ({ key: parts.slice(0, i + 1).join('/'), label, onClick: () => into(parts.slice(0, i + 1).join('/')) }))]} /> : undefined}
      acts={(flat.length > 0 || folders.length > 0 || !!query.trim()) && <Btn kind="main" disabled={!canEdit} onClick={make}>New note</Btn>}
      menu={menu}
    >
      <div onKeyDown={(e) => {
        if (e.key === '/' && !(e.target as HTMLElement).closest('input')) {
          e.preventDefault();
          find.current?.focus();
        } else if (e.key === 'Escape' && picked.length) setChosen(new Set());
      }}>
        {picked.length ? (
          <div className="d-bar" role="toolbar" aria-label={`${picked.length} selected`} data-picked>
            <b>{picked.length} selected</b>
            <Btn kind="quiet" onClick={() => picked.forEach((p) => A.openPath(p, { where: 'tab' }))}>Open</Btn>
            <Btn kind="quiet" disabled={!canEdit} onClick={() => void tagAll()}>Tag</Btn>
            <Btn kind="quiet" disabled={!canEdit} onClick={() => void moveAll()}>Move</Btn>
            <Btn kind="quiet" onClick={() => (pin([...pinned, ...picked.filter((p) => !pinned.includes(p))]), setChosen(new Set()))}>Keep at the top</Btn>
            <Btn kind="quiet" disabled={!canEdit} onClick={() => void binAll()}>Delete</Btn>
            <span className="d-gap" />
            <Btn kind="quiet" onClick={() => setChosen(new Set(flat.map((r) => r.path)))}>All {flat.length}</Btn>
            <Btn kind="quiet" onClick={() => setChosen(new Set())}>None</Btn>
          </div>
        ) : (
          here.length > 6 && (
            <div className="d-bar">
              <Find value={query} onChange={setQuery} placeholder={folder ? `Find in ${name}` : 'Find a note'} box={find} />
              <PickOne<NoteKindFilter> name="Which notes" value={kind} onChange={setKind} of={KINDS.filter((k) => k.id === 'all' || counts[k.id]).map((k) => ({ id: k.id, label: k.words, count: k.id === 'all' ? undefined : counts[k.id] }))} />
              <span className="d-gap" />
              <Pick name="Order" menu={() => [{ label: 'Newest first', icon: sort === 'changed' ? 'check' : undefined, run: () => (keep('d-notes-sort', 'changed'), setSort('changed')) }, { label: 'By name', icon: sort === 'name' ? 'check' : undefined, run: () => (keep('d-notes-sort', 'name'), setSort('name')) }]}>{sort === 'name' ? 'By name' : 'Newest first'}</Pick>
            </div>
          )
        )}
        {folders.length > 0 && (
          <Part name="Folders">
            <Rows name="Folders" className="l-folders">
              {folders.map(([f, n]) => (
                <Row key={f} lead={<Icon name="folder" size={16} />} name={f} aside={n} onOpen={(e) => (e.ctrlKey || e.metaKey ? openNotesFolder(`${folder}/${f}`, 'tab') : into(`${folder}/${f}`))} menu={() => fileMenu(`${folder}/${f}`, { isFolder: true, onNewNote: () => void newNoteOfType('note', { folder: `${folder}/${f}` }), onNewFolder: () => void A.newFolder(`${folder}/${f}`), onNewCanvas: () => void A.newCanvas(`${folder}/${f}`) })} />
              ))}
            </Rows>
          </Part>
        )}
        {groups.map((g) => {
          const some = g.rows.slice(0, Math.max(0, left));
          left -= g.rows.length;
          return some.length > 0 && <Part key={g.id} name={g.label === 'Pinned' ? 'Kept at the top' : g.label} count={g.rows.length}><Rows name={g.label}>{some.map(row)}</Rows></Part>;
        })}
        {flat.length > shown && <div ref={foot} style={{ height: 1 }} />}
        {!flat.length && !folders.length && (
          <None title={query.trim() ? `Nothing here says “${query.trim()}”.` : folder ? 'Nothing in this folder yet.' : 'No notes yet.'} act={query.trim() ? <Btn onClick={() => setWorkspace((ws) => W.open(ws, { type: 'find', path: `find:${query.trim()}` }))}>Look everywhere</Btn> : <><Btn kind="main" disabled={!canEdit} onClick={make}>Write the first one</Btn>{!folder && <Btn disabled={!canEdit} onClick={(e) => A.openImport(A.whereOf(e))}>Bring some in</Btn>}</>}>
            {!query.trim() && !folder && 'Each one is a plain text file in a folder of yours. If you have been writing in another app, its notes can come too.'}
          </None>
        )}
      </div>
    </SheetPage>
  );
}
