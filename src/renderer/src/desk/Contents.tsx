// The contents: the places at the top, your bookmarks, then your folders as they are on disk. Set as a book sets
// its contents page, the name on the left and the count on the right.

import { breakable } from '../lib/fileNames';
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type MouseEvent } from 'react';
import { MODULES, moduleFolder } from '../../../shared/module-records';
import { moduleOn, modulesOn } from '../../../shared/life-modules';
import { partOf } from '../../../shared/task-days';
import { plural } from '../../../shared/words';
import { Icon, fileIcon } from '../components/Icon';
import { openMenu, type MenuItem } from '../components/Menu';
import { useTeams, useTeamWaiting } from '../components/teams/TeamEntry';
import { isEnterKey } from '../lib/enterKey';
import { formatHotkey } from '../lib/hotkeys';
import { shownInPlace, writeLink } from '../lib/links';
import { todayData } from '../lib/todayData';
import { rememberExplorer, useExplorerMemory } from '../state/explorer';
import { useInboxCount } from '../state/inboxCount';
import * as A from '../state/actions';
import { getAreas } from '../state/areas';
import { removeBookmark, renameBookmark, useBookmarks, type Bookmark } from '../state/bookmarks';
import { useChat } from '../state/chat';
import { contentsShown, hideSide, openAsk } from '../state/fit';
import { setWorkspace, useWorkspace } from '../state/layout';
import { openInbox, openMeetings, openPeople } from '../state/life';
import { moduleOfTab, openModule, useModules } from '../state/modules';
import { fileMenu } from '../state/menus';
import { requestSearch } from '../state/modals';
import { useNotebooks } from '../state/notebooks';
import { newNoteOfType, openNotesFolder } from '../state/noteTypes';
import { setPerson } from '../state/person';
import { loadFiles, loadNotes, savePrefs, showError, useApp, usePrefs } from '../state/store';
import { readJobs, useJobs } from './work/jobs';
import { saidTitle, useNoteRows } from './work/notes';
import * as W from '../state/workspace';
import { isProjectProps } from '../../../shared/project-file';
import { prompt } from '../components/Dialogs';
import { openDesign } from './sheets/design/tab';
import { openArrange } from './sheets/arrange/tab';
import { frameOf } from './notebook/frame';
import { PATHS } from './paths';
import { datedOf } from './sheets/tasks/along';
import { useStands } from './stand';
import { readTree, treeRows, type TreeRow } from './tree';
import { useAi } from '../state/ai';
import { useGoneByCount } from '../parts/days/count';
import { usePutDownCount } from '../parts/trial/downs';

/** Opened from the contents: a fresh trail, or beside what is there with Ctrl held (or the wheel pressed). */
const whereOf = (e: { ctrlKey?: boolean; metaKey?: boolean; button?: number }): W.Where => (e.ctrlKey || e.metaKey || e.button === 1 ? 'beside' : 'fresh');
/** Over the desk (a narrow window) the contents step aside once something is chosen. */
const chosen = () => void (contentsShown() === 'over' && hideSide('left'));

/** What is late or for today, out of the one list of tasks that Today and Tasks show, so all three say the same. */
function useDue(): { n: number; late: boolean } | null {
  const { jobs, today } = useJobs();
  const revision = useApp((s) => s.revision);
  useEffect(() => {
    let live = true;
    void todayData().then((d) => live && setPerson(d.me ?? null), () => undefined);
    return () => void (live = false);
  }, [revision]);
  // Left open overnight, the day has moved on.
  useEffect(() => {
    const read = () => void readJobs();
    window.addEventListener('focus', read);
    return () => window.removeEventListener('focus', read);
  }, []);
  return useMemo(() => {
    if (!jobs) return null;
    const parts = jobs.filter((j) => j.info.ownership === 'mine').map((j) => partOf(datedOf(j), today));
    const late = parts.filter((p) => p === 'late').length;
    return { n: late + parts.filter((p) => p === 'today').length, late: late > 0 };
  }, [jobs, today]);
}

function Row({ name, n, late, here, small, onGo, onMenu, title }: { name: string; n?: number | null; late?: boolean; here?: boolean; small?: boolean; title?: string; onGo(e: MouseEvent): void; onMenu?(e: MouseEvent): void }) {
  return (
    <button type="button" className={`d-toc-row${small ? ' is-small' : ''}`} aria-current={here ? 'page' : undefined} title={title} onClick={onGo} onAuxClick={(e) => e.button === 1 && onGo(e)} onContextMenu={onMenu}>
      <span className="d-toc-name">{name}</span>
      <span className={`d-leader${n ? ' is-drawn' : ''}`} />
      {!!n && <span className="d-toc-n" data-tone={late ? 'late' : undefined}>{n.toLocaleString('en-AU')}</span>}
    </button>
  );
}

function Places({ front }: { front: W.TabState }) {
  const notes = useApp((s) => s.notes);
  const rows = useNoteRows();
  const books = useNotebooks();
  const due = useDue();
  const inbox = useInboxCount();
  const ai = useAi();
  const asks = useChat().waiting.length;
  const team = useTeams()?.team;
  const [waiting] = useTeamWaiting(team?.id);
  const counts = useMemo(() => {
    let projects = 0;
    let people = 0;
    for (const n of notes) {
      if (isProjectProps(n.props)) projects++;
      else if (n.props?.type === 'person') people++;
    }
    return { notes: rows.filter((r) => !r.quiet).length, projects, people };
  }, [notes, rows]);
  const at = (...types: W.ViewType[]) => types.includes(front.type) && !(front.type === 'people' && front.path && front.path !== 'people:');
  const go = (run: (w: W.Where) => void) => (e: MouseEvent) => {
    run(whereOf(e));
    chosen();
  };
  return (
    <>
      <Row name="Today" here={at('today', 'home')} onGo={go(A.openToday)} />
      <Row name="Ahead" title="The next six weeks: what fits, what won’t, and the last day to start each thing" here={at('ahead')} onGo={go((w) => A.openSingle('ahead', w))} />
      {ai && <Row name="Ask AI" n={asks} title={asks ? `${plural(asks, 'thing')} waiting for your yes` : `Ask your notes anything (${formatHotkey('Mod+J')})`} here={at('ask')} onGo={go(() => openAsk())} />}
      <Row name="Inbox" n={inbox} here={at('inbox')} onGo={go((w) => openInbox(w))} />
      <Row name="Tasks" n={due?.n} late={due?.late} title={due?.n ? `${due.n} due by today` : undefined} here={at('tasks')} onGo={go(A.openTasks)} />
      <Row name="Notebooks" n={books.length || counts.notes} title={books.length ? `${plural(books.length, 'notebook')}, and all ${counts.notes.toLocaleString('en-AU')} of your notes` : 'Your notes, in notebooks or not'} here={!!frameOf(front, books, null)} onGo={go((w) => A.openBinder(w))} />
      <Row name="Projects" n={counts.projects} here={at('projects')} onGo={go(A.openProjects)} />
      <Row name="People" n={counts.people} here={at('people')} onGo={go((w) => openPeople(w))} />
      <Row name="Meetings" here={at('meetings')} onGo={go((w) => openMeetings(w))} />
      {team && <Row name={team.name} n={waiting} title={waiting ? `${plural(waiting, 'message')} to read` : undefined} here={at('team')} onGo={go((w) => A.openTeam(undefined, w))} />}
      <Row name="Map" here={front.type === 'graph' && !front.path} onGo={go((w) => void A.openGraph(w))} />
      <Row name="Design" title="Make a report, slides or a poster of a note" here={at('design')} onGo={go((w) => openDesign(front.type === 'note' ? front.path : undefined, w))} />
      <Row name="Arrange" title="Take a note apart, move its parts, make it into something else" here={at('arrange')} onGo={go((w) => openArrange(front.type === 'note' ? front.path : undefined, w))} />
    </>
  );
}

/** What keeps the notes true: the lines gone by, all of them as they stood on a day, and what was put down half done. */
function LookBack({ front }: { front: W.TabState }) {
  const [memory] = useExplorerMemory();
  const shut = memory.shut?.includes('back') ?? false;
  const gone = useGoneByCount();
  const down = usePutDownCount();
  const go = (type: 'gone-by' | 'rewind' | 'put-down') => (e: MouseEvent) => {
    A.openSingle(type, whereOf(e));
    chosen();
  };
  const row = (type: 'gone-by' | 'rewind' | 'put-down', name: string, title: string, n?: number) =>
    (!shut || front.type === type) && <Row small name={name} title={title} n={n} here={front.type === type} onGo={go(type)} />;
  return (
    <>
      <div className="d-toc-sec">
        <button type="button" className="d-toc-fold" aria-expanded={!shut} onClick={() => rememberExplorer((m) => ({ shut: shut ? (m.shut ?? []).filter((s) => s !== 'back') : [...(m.shut ?? []), 'back'] }))}>
          Look back
        </button>
      </div>
      {row('gone-by', 'Gone by', gone ? `${plural(gone, 'line')} in your notes ${gone === 1 ? 'is' : 'are'} probably no longer true` : 'Lines in your notes that are probably no longer true', gone ?? undefined)}
      {row('rewind', 'Rewind', 'All your notes as they stood on any day')}
      {row('put-down', 'Put down', 'What you left half done, and how to pick it up', down)}
    </>
  );
}

function Kept({ front }: { front: W.TabState }) {
  const kept = useBookmarks();
  const byPath = useApp((s) => s.byPath);
  const files = useApp((s) => s.files);
  const folders = useApp((s) => s.folders);
  const nameOf = (b: Bookmark): string => (b.type === 'group' ? b.title : b.title ? saidTitle(b.title) : b.type === 'search' ? `“${b.query}”` : b.type === 'heading' ? b.heading : saidTitle(byPath.get(b.path)?.title ?? A.displayName(b.path)));
  // One whose note or folder has gone is kept on its own page, where it can be put right, not here.
  const here = (b: Bookmark): boolean => b.type === 'search' || (b.type !== 'group' && (byPath.has(b.path) || files.some((f) => f.rel === b.path) || folders.includes(b.path)));
  const open = (b: Bookmark, e: MouseEvent) => {
    const where = whereOf(e);
    if (b.type === 'file') A.openPath(b.path, { where });
    else if (b.type === 'folder') openNotesFolder(b.path, where);
    else if (b.type === 'heading') A.openPath(b.path, { heading: b.heading, where });
    else if (b.type === 'search') requestSearch(b.query);
    chosen();
  };
  const menu = (b: Bookmark, e: MouseEvent) => {
    e.preventDefault();
    openMenu(e, [
      { label: 'Rename here…', icon: 'edit', run: () => void prompt('What should it be called here?', { value: nameOf(b) }).then((t) => t && renameBookmark(b.id, t)) },
      { label: 'Remove the bookmark', icon: 'bookmark', run: () => removeBookmark(b.id) },
    ]);
  };
  const shown = kept.flatMap((b): Bookmark[] => (b.type === 'group' ? b.items : [b])).filter(here).slice(0, 24);
  if (!shown.length) return null;
  const one = (b: Bookmark) => <Row key={b.id} small name={nameOf(b)} here={b.type === 'file' && b.path === front.path} onGo={(e) => open(b, e)} onMenu={(e) => menu(b, e)} />;
  return (
    <>
      <h2 className="d-toc-sec">Bookmarks</h2>
      {shown.map(one)}
    </>
  );
}

/** What has been switched on, each one page. */
function Packs({ front }: { front: W.TabState }) {
  const packs = modulesOn(useModules()).filter((m) => m.id !== 'meetings');
  const [memory] = useExplorerMemory();
  if (!packs.length) return null;
  const shut = memory.shut?.includes('packs') ?? false;
  const here = moduleOfTab(front);
  return (
    <>
      <div className="d-toc-sec" onContextMenu={(e) => { e.preventDefault(); openMenu(e, [{ label: 'Choose packs', run: () => A.openSettings('packs') }]); }}>
        <button type="button" className="d-toc-fold" aria-expanded={!shut} onClick={() => rememberExplorer((m) => ({ shut: shut ? (m.shut ?? []).filter((s) => s !== 'packs') : [...(m.shut ?? []), 'packs'] }))}>
          Packs
        </button>
        <span className="d-head-gap" />
        <button type="button" className="d-toc-add" title="Choose packs" aria-label="Choose packs" onClick={() => { A.openSettings('packs'); chosen(); }}>
          <Icon name="plus" size={14} />
        </button>
      </div>
      {packs.filter((m) => !shut || m.id === here).map((m) => (
        <Row key={m.id} small name={m.name} here={m.id === here} onGo={(e) => { openModule(m.id, undefined, whereOf(e)); chosen(); }} />
      ))}
    </>
  );
}

function Folders({ front }: { front: W.TabState }) {
  const files = useApp((s) => s.files);
  const folders = useApp((s) => s.folders);
  const canEdit = useApp((s) => s.canEdit);
  const prefs = usePrefs();
  const books = useNotebooks();
  const [memory, read] = useExplorerMemory();
  const [dropOn, setDropOn] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);

  const shut = memory.shut?.includes('folders') ?? false;
  const daily = useApp((s) => s.settings?.dailyFolder) ?? 'Daily';
  // Templates, attachments, the packs' own folders: kept out of sight until everything is asked for.
  const hide = useMemo(() => {
    const areas = getAreas()?.areas ?? [];
    return { notebookFolders: books, templatesFolder: prefs.templatesFolder, assetsFolder: prefs.assetsFolder, attachmentsFolder: prefs.attachmentsFolder, dailyFolder: daily, areas, moduleFolders: MODULES.filter((m) => moduleOn(prefs.modules, m.id)).map((m) => moduleFolder(m.id, areas.length ? areas : null)).filter(Boolean), quietFolders: prefs.quietFolders ?? [] };
    // The areas are read outside React: the files changing is the sign to read them again.
  }, [files, prefs, daily, books]);
  const tree = useMemo(() => readTree(files, folders, { all: prefs.showAllFiles, books, hide: memory.everything ? undefined : hide }), [files, folders, prefs.showAllFiles, memory.everything, hide, books]);
  const open = useMemo(() => new Set(memory.expanded ?? []), [memory.expanded]);
  const rows = useMemo(() => (shut ? [] : treeRows(tree, open)), [tree, open, shut]);
  const setOpen = useCallback((path: string, on: boolean) => rememberExplorer((m) => ({ expanded: on ? [...new Set([...(m.expanded ?? []), path])] : (m.expanded ?? []).filter((p) => p !== path) })), []);

  // "Show in the contents": the folders down to it open, and it comes into view.
  const reveal = useCallback((path: string) => {
    const up = path.split('/').slice(0, -1).map((_, i, all) => all.slice(0, i + 1).join('/'));
    rememberExplorer((m) => ({ expanded: [...new Set([...(m.expanded ?? []), ...up])], shut: (m.shut ?? []).filter((s) => s !== 'folders') }));
    setFocus(path);
    setTimeout(() => list.current?.querySelector(`[data-path="${CSS.escape(path)}"]`)?.scrollIntoView({ block: 'center' }), 60);
  }, []);
  useEffect(() => {
    A.onRevealInExplorer(reveal);
    return () => A.onRevealInExplorer(null);
  }, [reveal]);

  const moveInto = async (paths: string[], folder: string) => {
    for (const p of paths) {
      if (p === folder || folder.startsWith(`${p}/`) || (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '') === folder) continue;
      await A.movePath(p, folder ? `${folder}/${A.nameOf(p)}` : A.nameOf(p));
    }
    if (folder) setOpen(folder, true);
  };
  const drop = (folder: string) => ({
    onDragOver: (e: DragEvent) => {
      const ours = e.dataTransfer.types.includes(PATHS);
      if (!canEdit || (!ours && !e.dataTransfer.types.includes('Files'))) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = ours ? 'move' : 'copy';
      setDropOn(folder);
    },
    onDragLeave: () => setDropOn((d) => (d === folder ? null : d)),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setDropOn(null);
      const ours = e.dataTransfer.getData(PATHS).split('\n').filter(Boolean);
      if (ours.length) return void moveInto(ours, folder);
      const outside = [...e.dataTransfer.files].map((f) => window.nv.files.pathOf(f)).filter(Boolean);
      if (outside.length) void window.nv.files.importPaths(outside, folder).then(() => Promise.all([loadFiles(), loadNotes()])).then(() => folder && setOpen(folder, true)).catch(showError);
    },
  });
  const make = async (kind: 'note' | 'folder' | 'canvas', folder: string) => {
    if (folder) setOpen(folder, true);
    if (kind === 'note') return void (await newNoteOfType(undefined, { folder }));
    if (kind === 'canvas') return void (await A.newCanvas(folder));
    const made = await A.newFolder(folder);
    if (made) {
      reveal(made);
      setRenaming(made);
    }
  };
  const menu = (path: string, isFolder: boolean, e: MouseEvent) => {
    e.preventDefault();
    setFocus(path);
    openMenu(e, fileMenu(path, { isFolder, onRename: () => setRenaming(path), onNewNote: () => void make('note', path), onNewFolder: () => void make('folder', path), onNewCanvas: () => void make('canvas', path) }));
  };
  const rename = (path: string, isFolder: boolean, value: string) => {
    setRenaming(null);
    const name = value.trim();
    if (name && name !== (isFolder ? A.nameOf(path) : A.titleOf(path))) void A.renamePath(path, name);
  };

  const go = (row: TreeRow, where: W.Where) => {
    if (row.kind === 'folder' || row.kind === 'run') return setOpen(row.at.path, !row.open);
    if (row.kind === 'more') openNotesFolder(row.folder, where);
    else A.openPath(row.at.path, { where });
    chosen();
  };
  const keyOf = (r: TreeRow) => (r.kind === 'more' ? `more:${r.folder}:${r.deep}` : r.at.path);
  const onKeyDown = (e: KeyboardEvent) => {
    if (renaming || !rows.length) return;
    const i = Math.max(0, rows.findIndex((r) => keyOf(r) === (focus ?? (e.target as HTMLElement).dataset.path)));
    const row = rows[i];
    const to = (n: number) => {
      const next = rows[Math.max(0, Math.min(rows.length - 1, n))];
      setFocus(keyOf(next));
      list.current?.querySelector<HTMLElement>(`[data-path="${CSS.escape(keyOf(next))}"]`)?.focus();
    };
    if (e.key === 'ArrowDown') to(i + 1);
    else if (e.key === 'ArrowUp') to(i - 1);
    else if (e.key === 'ArrowRight' && (row.kind === 'folder' || row.kind === 'run')) row.open ? to(i + 1) : setOpen(row.at.path, true);
    else if (e.key === 'ArrowLeft') {
      if ((row.kind === 'folder' || row.kind === 'run') && row.open) setOpen(row.at.path, false);
      else to(rows.slice(0, i).findLastIndex((r) => r.deep < row.deep));
    } else if (e.key === 'F2' && row.kind !== 'more' && row.kind !== 'run' && canEdit) setRenaming(row.at.path);
    else if (e.key === 'Delete' && row.kind !== 'more' && row.kind !== 'run' && canEdit) void A.trashPath(row.at.path);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const head: MenuItem[] = [
    { label: 'New note', icon: 'filePlus', disabled: !canEdit, run: () => void make('note', '') },
    { label: 'New folder', icon: 'folderPlus', disabled: !canEdit, run: () => void make('folder', '') },
    { separator: true },
    { label: 'Show pictures and other files', checked: prefs.showAllFiles, run: () => void savePrefs({ showAllFiles: !prefs.showAllFiles }) },
    { label: 'Show the app’s own folders', checked: !!memory.everything, run: () => rememberExplorer({ everything: !memory.everything }) },
    { label: 'Fold every folder', run: () => rememberExplorer({ expanded: [] }) },
    { separator: true },
    { label: 'Show the notes on this PC', icon: 'reveal', run: () => void A.revealInSystem('') },
  ];
  if (!read) return null;
  return (
    <>
      <div className={`d-toc-sec${dropOn === '' ? ' is-drop' : ''}`} {...drop('')} onContextMenu={(e) => { e.preventDefault(); openMenu(e, head); }}>
        <button type="button" className="d-toc-fold" aria-expanded={!shut} onClick={() => rememberExplorer((m) => ({ shut: shut ? (m.shut ?? []).filter((s) => s !== 'folders') : [...(m.shut ?? []), 'folders'] }))}>
          Folders
        </button>
        <span className="d-head-gap" />
        <button type="button" className="d-toc-add" title="New note, new folder and more" aria-label="New note, new folder and more" onClick={(e) => openMenu(e.currentTarget, head)}>
          <Icon name="plus" size={14} />
        </button>
      </div>
      <div ref={list} role="tree" aria-label="Your folders" data-own-keys onKeyDown={onKeyDown}>
        {rows.map((r, i) => {
          const key = keyOf(r);
          const isFolder = r.kind === 'folder';
          const isRun = r.kind === 'run';
          const here = r.kind === 'file' && r.at.path === front.path;
          const tab = key === focus || (!focus && i === 0) ? 0 : -1;
          if (r.kind !== 'more' && !isRun && renaming === r.at.path)
            return (
              <div key={key} className="d-toc-row is-small" style={{ paddingLeft: 8 + r.deep * 15 }}>
                <input autoFocus defaultValue={isFolder ? r.at.name : A.titleOf(r.at.path)} aria-label="New name" onFocus={(e) => e.target.select()} onBlur={(e) => rename(r.at.path, isFolder, e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (isEnterKey(e)) e.currentTarget.blur(); if (e.key === 'Escape') setRenaming(null); }} />
              </div>
            );
          return (
            <button
              key={key}
              type="button"
              role="treeitem"
              tabIndex={tab}
              className={`d-toc-row is-small${isFolder && dropOn === r.at.path ? ' is-drop' : ''}`}
              style={{ paddingLeft: 8 + r.deep * 15 }}
              data-path={key}
              title={r.kind === 'more' ? undefined : isRun ? `${plural(r.at.files.length, 'note')} that come again and again` : r.at.path}
              aria-current={here ? 'page' : undefined}
              aria-expanded={isFolder || isRun ? r.open : undefined}
              aria-level={r.deep + 1}
              draggable={r.kind !== 'more' && !isRun}
              onFocus={() => setFocus(key)}
              onDragStart={(e) => {
                if (r.kind === 'more' || isRun) return;
                e.dataTransfer.setData(PATHS, r.at.path);
                e.dataTransfer.setData('text/plain', writeLink(r.at.path, undefined, { embed: shownInPlace(r.at.path) }));
                e.dataTransfer.effectAllowed = 'copyMove';
              }}
              onClick={(e) => go(r, whereOf(e))}
              onDoubleClick={() => isFolder && openNotesFolder(r.at.path, 'fresh')}
              onAuxClick={(e) => e.button === 1 && go(r, 'beside')}
              onContextMenu={(e) => r.kind !== 'more' && !isRun && menu(r.at.path, isFolder, e)}
              {...(isFolder ? drop(r.at.path) : {})}
            >
              {isFolder || isRun ? <span className="d-twist" data-open={r.open || undefined}><Icon name="chevron" size={10} /></span> : r.kind === 'file' && r.at.ext ? <span className="d-twist"><Icon name={r.at.ext === 'canvas' ? 'canvas' : fileIcon(r.at.path)} size={13} /></span> : <span className="d-twist" />}
              <span className="d-toc-name">{r.kind === 'more' ? `${r.left} more` : breakable(r.at.name)}</span>
              <span className="d-leader" />
              {isFolder && r.at.notes > 0 && <span className="d-toc-n">{r.at.notes}</span>}
              {isRun && !r.open && <span className="d-toc-n">{r.at.files.length}</span>}
            </button>
          );
        })}
      </div>
    </>
  );
}

export function Contents({ over }: { over?: boolean }) {
  const ws = useWorkspace();
  const front = useStands()(W.activeTab(ws));
  const files = useApp((s) => s.files.length);
  const list = useRef<HTMLDivElement>(null);
  // More packs and folders than fit: the page in front is never the one under the edge.
  useEffect(() => {
    const row = list.current?.querySelector<HTMLElement>('[aria-current="page"]');
    row?.scrollIntoView({ block: 'nearest' });
  }, [front.id, front.type, front.section, front.path, files]);
  return (
    <nav className={`d-contents${over ? ' d-contents-over' : ''}`} aria-label="Contents">
      <div ref={list} className="d-toc d-scroll">
        <Places front={front} />
        <LookBack front={front} />
        <Kept front={front} />
        <Packs front={front} />
        {files > 0 && <Folders front={front} />}
      </div>
      <div className="d-toc-foot">
        <Row small name="New in 10" title="Each new thing, to play with" here={front.type === 'new'} onGo={(e) => { A.openSingle('new', whereOf(e)); chosen(); }} />
        <Row small name="Index" title="Everything Ironleaf can do, A to Z" here={front.type === 'index'} onGo={(e) => { setWorkspace((w) => W.open(w, { type: 'index' }, whereOf(e))); chosen(); }} />
        <Row small name="Look" title="Change how Ironleaf looks" here={front.type === 'look'} onGo={(e) => { setWorkspace((w) => W.open(w, { type: 'look' }, e.ctrlKey || e.metaKey ? 'beside' : 'tab')); chosen(); }} />
        <Row small name="Settings" title="Settings (Ctrl+,)" here={front.type === 'settings'} onGo={(e) => { A.openSettings(undefined, whereOf(e)); chosen(); }} />
      </div>
    </nav>
  );
}
