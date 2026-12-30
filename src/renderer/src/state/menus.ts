// The menus for a file or folder (in the file list, on tabs, in a note's ⋯ menu): the same choices everywhere.

import { partMenus } from '../parts/note';
import { templateFor } from '../../../shared/folder-templates';
import { openDesign } from '../desk/sheets/design/tab';
import { openArrange } from '../desk/sheets/arrange/tab';
import { pushOut } from '../desk/push';
import { POPOUT, canPopOut, popOut } from '../lib/popout';
import { isDocPath } from '../lib/docPath';
import { addQuietFolder, isQuietFolder, isQuietPath, removeQuietFolder } from '../../../shared/fewer-folders';
import { INBOX_FOLDER } from '../../../shared/inbox';
import { noteKindOf } from '../../../shared/notes-list';
import { DOC_STATUSES, readDocFacts, STATUS_WORDS, type DocStatus } from '../../../shared/doc-versions';
import { isoDay } from '../../../shared/days';
import { isViewPath, setNoteProp } from '../../../shared/views';
import { typeOfNote } from '../../../shared/note-types';
import { isPrivatePath } from '../../../shared/private';
import { isProjectProps } from '../../../shared/project-file';
import { notebookOfFile } from '../../../shared/notebook';
import type { MenuItem } from '../components/Menu';
import * as A from './actions';
import { isBookmarked, toggleBookmark } from './bookmarks';
import { docs } from './docs';
import { exportPdf } from './commands';
import { editorFor, getWorkspace, setWorkspace } from './layout';
import { openModal } from './modals';
import { canBeNotebook, notebooks } from './notebooks';
import { getNoteTypes } from './noteTypes';
import { getState, prefs, savePrefs, showError, toast } from './store';
import * as W from './workspace';
import { dayBeside, dayOfNote } from '../lib/openRules';
import { newNoteFromTemplate, saveAsTemplate } from './templates';

import { levelMenuEntry } from '../components/LevelPicker';

/** The way to lay a file beside what is on the desk. */
export function openItems(path: string): MenuItem[] {
  return [{ label: 'Open beside', icon: 'splitRight', run: () => A.openPath(path, { where: 'beside' }) }];
}

/** The page in front, pushed out to fill the window or put back. */
const pushItem = (): MenuItem => ({ label: prefs().pushOut ? 'Back to its usual width' : 'Push it out to fill the window', icon: prefs().pushOut ? 'drawIn' : 'pushOut', hotkey: 'Mod+Shift+\\', run: pushOut });

/** Whether a folder is the Inbox itself, however written (8 Nov 2026, item 1: it stays in view). */
const isInboxFolder = (folder: string): boolean => String(folder ?? '').replace(/\\/g, '/').replace(/\/{2,}/g, '/').replace(/^\/+|\/+$/g, '').toLowerCase() === INBOX_FOLDER.toLowerCase();

/** A folder or a note kept out of view, or brought back (8 Nov 2026): hidden from Notes, Today, the graph, Related and the
 *  chat, still found by search. Kept in the vault's own settings, so every PC follows. The folder never
 *  moves. The Inbox stays in view (item 1). */
export function toggleQuietFolder(folder: string): void {
  if (isInboxFolder(folder)) {
    toast('The Inbox stays in view.');
    return;
  }
  const quiet = prefs().quietFolders ?? [];
  const name = folder.slice(folder.lastIndexOf('/') + 1).replace(/\.md$/i, '');
  // Inside a kept-out folder but not itself kept: already out of view, so there is nothing to keep.
  if (!isQuietFolder(quiet, folder) && isQuietPath(folder, { quietFolders: quiet })) {
    toast(`${name} is already out of view with its folder.`);
    return;
  }
  const out = isQuietFolder(quiet, folder);
  const next = out ? removeQuietFolder(quiet, folder) : addQuietFolder(quiet, folder);
  const stillOut = out && isQuietPath(folder, { quietFolders: next });
  void savePrefs({ quietFolders: next }).then(
    () => toast(stillOut ? `${name} is still out of view with its folder.` : out ? `${name} is back in view.` : `${name} is out of view. It shows under Show everything.`),
    (err) => showError(err),
  );
}

/** A dashboard about a folder, a project or a saved view, laid out and opened. */
const dashboardAbout = (from: string): MenuItem => ({
  label: 'New dashboard about it', icon: 'grid',
  run: () => void import('../desk/sheets/dashboard/make').then(({ about, start }) => {
    const { name, board } = about(from);
    return start(name, board);
  }),
});

/** Everything that can be done with a file (or folder) from the file list. */
/** The template a folder's new notes start from, by name. */
const startsFrom = (folder: string): string => ((t) => (t ? A.titleOf(t) : 'Empty'))(templateFor(prefs().folderTemplates, folder));

export function fileMenu(path: string, options: { isFolder?: boolean; onRename?(): void; onNewNote?(): void; onNewFolder?(): void; onNewCanvas?(): void } = {}): MenuItem[] {
  const canEdit = getState().canEdit;
  const marked = isBookmarked(path);
  if (options.isFolder) {
    const quiet = isQuietFolder(prefs().quietFolders ?? [], path);
    const inbox = isInboxFolder(path);
    return [
      { label: 'New note', icon: 'filePlus', disabled: !canEdit, run: options.onNewNote },
      { label: 'New note from a template…', icon: 'template', disabled: !canEdit, run: () => void newNoteFromTemplate({ folder: path }) },
      { label: 'New notes here start from', icon: 'template', disabled: !canEdit, hint: startsFrom(path), run: () => void import('./startFrom').then((m) => m.chooseFolderTemplate(path)) },
      { label: 'New folder', icon: 'folderPlus', disabled: !canEdit, run: options.onNewFolder },
      { label: 'New canvas', icon: 'canvas', disabled: !canEdit, run: options.onNewCanvas },
      ...(canEdit && !isPrivatePath(path) ? [dashboardAbout(`folder:${path}`)] : []),
      { label: 'New view of this folder', icon: 'views', disabled: !canEdit, run: () => void import('./savedViews').then((v) => v.newView({ source: { kind: 'folder', value: path } })) },
      ...(canEdit && canBeNotebook(path) && !notebooks().includes(path) ? [{ label: 'Make it a notebook', icon: 'book' as const, run: () => void import('../desk/notebook/acts').then((n) => n.isNotebook(path, true)) }] : []),
      // Its notes and PDFs as sources: ask them, with cited answers, and make study material (desk/sheets/Notebook.tsx).
      { label: 'Study it with AI', icon: 'chat', ai: true, run: () => void import('./notebook').then((n) => n.openNotebook(path)) },
      { separator: true },
      { label: 'Rename', icon: 'edit', disabled: !canEdit, run: options.onRename ?? (() => void A.askRename(path)) },
      { label: 'Move to…', icon: 'folder', disabled: !canEdit, run: () => void A.askMove(path) },
      { label: 'Move into another area…', icon: 'folder', disabled: !canEdit, run: () => void import('./areaFold').then((m) => m.foldArea(path)) },
      { label: 'Make a copy', icon: 'copy', disabled: !canEdit, run: () => void A.duplicatePath(path) },
      { label: marked ? 'Remove the bookmark' : 'Bookmark', icon: 'bookmark', run: () => toggleBookmark(path, 'folder') },
      // The Inbox stays in view (8 Nov 2026, item 1): no door on its menu.
      ...(inbox ? [] : [{ label: quiet ? 'Bring back into view' : 'Keep out of view', icon: 'eye', run: () => toggleQuietFolder(path) } as const]),
      ...(canEdit && !isPrivatePath(path) ? [levelMenuEntry(path, true)] : []),
      { separator: true },
      { label: 'Search in this folder', icon: 'search', run: () => void import('./modals').then((m) => m.requestSearch(`path:"${path}/" `)) },
      { label: 'Copy its path', icon: 'copy', run: () => void A.copyPath(path) },
      { label: A.REVEAL, icon: 'reveal', run: () => void A.revealInSystem(path) },
      { separator: true },
      { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(path) },
    ];
  }
  const isNote = /\.md$/i.test(path);
  return [
    ...openItems(path),
    ...(canEdit && !isPrivatePath(path) && (isViewPath(path) || isProjectProps(getState().byPath.get(path)?.props)) ? [dashboardAbout(path)] : []),
    { separator: true },
    { label: 'Rename', icon: 'edit', disabled: !canEdit, run: options.onRename ?? (() => void A.askRename(path)) },
    { label: 'Move to…', icon: 'folder', disabled: !canEdit, run: () => void A.askMove(path) },
    { label: 'Make a copy', icon: 'copy', disabled: !canEdit, run: () => void A.duplicatePath(path) },
    { label: marked ? 'Remove the bookmark' : 'Bookmark', icon: 'bookmark', run: () => toast(toggleBookmark(path) ? 'Bookmarked.' : 'Bookmark removed.') },
    ...(isNote && !isPrivatePath(path) ? [{ label: isQuietFolder(prefs().quietFolders ?? [], path) ? 'Bring back into view' : 'Keep out of view', icon: 'eye', run: () => toggleQuietFolder(path) } as MenuItem] : []),
    ...(canEdit && !isPrivatePath(path) ? [levelMenuEntry(path)] : []),
    ...(isNote ? [{ label: 'Export to PDF', icon: 'download', run: () => void exportPdf(path) } as MenuItem] : []),
    ...(isNote && !isPrivatePath(path) ? [{ label: 'Arrange its parts…', icon: 'layers', run: () => openArrange(path) } as MenuItem, { label: 'Design something from it…', icon: 'palette', run: () => openDesign(path) } as MenuItem] : []),
    { separator: true },
    { label: 'Copy its path', icon: 'copy', run: () => void A.copyPath(path) },
    { label: A.REVEAL, icon: 'reveal', run: () => void A.revealInSystem(path) },
    { label: 'Open in its default app', icon: 'external', run: () => void A.openInDefaultApp(path) },
    { separator: true },
    { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(path) },
  ];
}

/** A note's ⋯ menu in its tab. */
/** A private note's ⋯ menu: nothing that copies it out of the encrypted store (no sending, versions, copies, bookmarks). */
function privateNoteMenu(tab: W.TabState): MenuItem[] {
  const path = tab.path!;
  const mode = tab.mode ?? prefs().defaultMode;
  const canEdit = getState().canEdit;
  const setMode = (m: W.TabState['mode']) => setWorkspace((ws) => W.updateTab(ws, tab.id, { mode: m }));
  const canDictate = !!window.nv.dictation?.available && prefs().dictation;
  return [
    { label: 'Reading', icon: 'book', checked: mode === 'reading', run: () => setMode('reading') },
    { label: 'Writing', icon: 'pencil', checked: mode === 'live', run: () => setMode('live') },
    { label: 'Source', icon: 'code', checked: mode === 'source', run: () => setMode('source') },
    { separator: true },
    // Dictate left the header for the menu (5 Nov 2026, the clean header); a private note keeps Windows
    // voice typing exactly as the header did (the dictate command reads the same path).
    ...(canDictate ? [{ label: 'Dictate', icon: 'mic' as const, disabled: !canEdit || mode === 'reading', run: () => void import('./commands').then((c) => c.runCommand('dictate')) } as MenuItem] : []),
    { label: 'Add a property', icon: 'properties', disabled: !canEdit, run: () => window.dispatchEvent(new CustomEvent('nv-add-property', { detail: tab.id })) },
    { label: 'Rename', icon: 'edit', disabled: !canEdit, run: () => void A.askRename(path) },
    { separator: true },
    { label: 'Lay a copy beside it', icon: 'splitRight', run: () => setWorkspace(W.twice) },
    { separator: true },
    { label: 'Locked', icon: 'lock', run: () => A.openLocked('notes') },
    { label: 'Lock now', icon: 'lock', run: () => void import('./private').then((m) => m.lockPrivate()) },
    { separator: true },
    { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(path) },
  ];
}

export function noteMenu(tab: W.TabState): MenuItem[] {
  const path = tab.path!;
  if (isPrivatePath(path)) return privateNoteMenu(tab);
  const mode = tab.mode ?? prefs().defaultMode;
  const canEdit = getState().canEdit;
  const setMode = (m: W.TabState['mode']) => setWorkspace((ws) => W.updateTab(ws, tab.id, { mode: m }));
  // What the header held (5 Nov 2026, the clean header: Share, Read and … only): a daily note walks its days,
  // a project's note walks back to its page, and dictation starts here (its stop stays in the header while
  // recording). Same conditions the header read, so nothing appears where it never did.
  const entry = getState().byPath.get(path);
  const typeId = entry ? typeOfNote({ path, props: entry.props }, getNoteTypes(), prefs().templatesFolder) : null;
  const isDaily = noteKindOf({ path, title: entry?.title ?? A.titleOf(path), typeId, props: entry?.props }) === 'daily';
  const isProject = getState().byPath.get(path)?.props?.type === 'project';
  const canDictate = !!window.nv.dictation?.available && prefs().dictation;
  // Grouped, 4 Nov 2026 (the ⋯ menu ran to 35 flat rows): the view switch and the sends stay one
  // click at the top, the rest sit in four named groups, and Export to PDF is gone here (the
  // header's Share already saves a PDF; the file list keeps Export).
  const isDoc = isDocPath(path);
  const parts = partMenus({ path, tabId: tab.id, canEdit });
  const viewSub: MenuItem[] = [
    { label: 'Focus writing', icon: 'pencil', checked: prefs().focusWriting, run: () => void import('./commands').then((c) => c.runCommand('focus-writing')) },
    { label: 'Quieter as you write', icon: 'eye', checked: prefs().quietWriting, run: () => void savePrefs({ quietWriting: !prefs().quietWriting }) },
    { label: 'Present as slides', icon: 'present', run: () => openModal({ kind: 'slides', path }) },
    // Read aloud (the AI plans, 10 Dec 2026): the selection or the whole note, in Ironleaf AI's voice with a plan and
    // this PC's own voice otherwise.
    { label: 'Read aloud', icon: 'audio', run: () => void import('../lib/ironleafAi').then((r) => r.readAloudHere(path, editorFor(tab.id)?.view() ?? null, docs.text(path))) },
    ...(isDoc
      ? ([
          { label: 'Show as canvas', icon: 'canvas', run: () => void import('./docKind').then((d) => d.showDocCanvas(path)) },
          { label: 'Update canvas from doc', icon: 'refresh', disabled: !canEdit, run: () => void import('./docKind').then((d) => d.updateDocCanvas(path)) },
        ] as MenuItem[])
      : []),
    ...notebookFlat(path),
    ...parts.view,
  ];
  // A plain note becomes a document here (t239): the status lands in its front matter, and the page's facts
  // line carries it from then on.
  const docFacts = readDocFacts(entry?.props as Record<string, unknown> | undefined);
  const setDocStatus = (next: DocStatus | null) => {
    const current = docs.text(path);
    if (current === undefined) return;
    let nextText = setNoteProp(current, 'doc_status', next);
    if (next === 'signed' && !docFacts.signedOn) nextText = setNoteProp(nextText, 'signed_on', isoDay(new Date()));
    if (nextText !== current) docs.update(path, nextText, 'menu');
  };
  const noteSub: MenuItem[] = [
    { label: 'New page under this one', icon: 'plus', disabled: !canEdit, run: () => void A.newPageUnder(path) },
    ...(isDaily || isProject ? [] : [{ label: 'Start the next one like this', icon: 'forward' as const, disabled: !canEdit, run: () => void import('../parts/again/again').then((m) => m.startLike(path)) }]),
    { separator: true },
    { label: 'Put a template on it…', icon: 'template', disabled: !canEdit || mode === 'reading', run: () => void import('./commands').then((c) => c.runCommand('insert-template')) },
    ...parts.put,
    { separator: true },
    { label: 'Add a property', icon: 'properties', disabled: !canEdit, run: () => window.dispatchEvent(new CustomEvent('nv-add-property', { detail: tab.id })) },
    ...(canEdit ? [levelMenuEntry(path)] : []),
    {
      label: 'Document status',
      icon: 'doc',
      hint: docFacts.status ? STATUS_WORDS[docFacts.status] : undefined,
      disabled: !canEdit || isProject,
      submenu: [...DOC_STATUSES.map((s): MenuItem => ({ label: STATUS_WORDS[s], checked: docFacts.status === s, run: () => setDocStatus(s) })), { label: 'None', checked: !docFacts.status, run: () => setDocStatus(null) }],
    },
    ...parts.page,
    { label: isBookmarked(path) ? 'Remove the bookmark' : 'Bookmark', icon: 'bookmark', run: () => toast(toggleBookmark(path) ? 'Bookmarked.' : 'Bookmark removed.') },
  ];
  const fileSub: MenuItem[] = [
    { label: 'Rename', icon: 'edit', disabled: !canEdit, run: () => void A.askRename(path) },
    { label: 'Move to…', icon: 'folder', disabled: !canEdit, run: () => void A.askMove(path) },
    { label: 'Merge into another note…', icon: 'merge', disabled: !canEdit, run: () => void import('./commands').then((c) => c.runCommand('merge')) },
    { label: 'Make a copy', icon: 'copy', disabled: !canEdit, run: () => void A.duplicatePath(path) },
    { label: 'Save as template…', icon: 'template', disabled: !canEdit, run: () => void saveAsTemplate(path) },
    ...(isProjectProps(getState().byPath.get(path)?.props)
      ? [{ label: 'Turn into a doc…', icon: 'doc', disabled: !canEdit, run: () => void import('./docKind').then((d) => d.turnIntoDoc(path)) } as MenuItem]
      : []),
    ...(isDoc ? [{ label: 'Turn into a project…', icon: 'layers', disabled: !canEdit, run: () => void import('./docKind').then((d) => d.turnIntoProject(path)) } as MenuItem] : []),
    { label: 'Show in the file list', icon: 'files', run: () => A.revealInExplorer(path) },
    { label: A.REVEAL, icon: 'reveal', run: () => void A.revealInSystem(path) },
    { label: 'Copy its path', icon: 'copy', run: () => void A.copyPath(path) },
  ];
  return [
    { label: 'Reading', icon: 'book', checked: mode === 'reading', run: () => setMode('reading') },
    { label: 'Writing', icon: 'pencil', checked: mode === 'live', run: () => setMode('live') },
    { label: 'Source', icon: 'code', checked: mode === 'source', run: () => setMode('source') },
    { separator: true },
    // 3.2: Publish lives in Share now, beside the clean-copy ways, never as its own top row.
    ...(isDaily ? dailyWalk(path, entry?.title ?? A.titleOf(path)) : []),
    ...(isProject ? [{ label: 'Project page', icon: 'layers' as const, run: () => setWorkspace((ws) => W.updateTab(ws, tab.id, { mode: 'page' })) } as MenuItem] : []),
    ...(canDictate ? [{ label: 'Dictate', icon: 'mic' as const, disabled: !canEdit || mode === 'reading', run: () => void import('./commands').then((c) => c.runCommand('dictate')) } as MenuItem] : []),
    { label: 'View', icon: 'eye', submenu: viewSub },
    { label: 'Note', icon: 'notes', submenu: noteSub },
    { label: 'File', icon: 'file', submenu: fileSub },
    {
      label: 'Sheet',
      icon: 'newTab',
      submenu: [
        pushItem(),
        { label: 'Lay a copy beside it', icon: 'splitRight', run: () => setWorkspace(W.twice) },
        { label: tab.pinned ? 'Unpin it' : 'Pin it to the desk', icon: 'pin', run: () => setWorkspace((ws) => W.setPinned(ws, tab.id, !tab.pinned)) },
      ],
    },
    { separator: true },
    { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(path) },
  ];
}

/** A notebook's own notes (notebook mode, 21 Oct 2026): flashcards to review and a script to read aloud. */
function notebookFlat(path: string): MenuItem[] {
  const kind = getState().byPath.get(path)?.props?.['notebook-kind'];
  const folder = notebookOfFile(path);
  const items: MenuItem[] = [];
  if (kind === 'flashcards') items.push({ label: 'Review flashcards', icon: 'layers', run: () => openModal({ kind: 'review-cards', path }) });
  if (kind === 'audio') items.push({ label: 'Read aloud (or stop)', icon: 'play', run: () => void import('./notebook').then((n) => n.readAloud(path)) });
  if (folder !== null && kind) items.push({ label: 'Open its sources', icon: 'book', run: () => void import('./notebook').then((n) => n.openNotebook(folder, 'tab')) });
  return items;
}

/** A sheet's own menu (its edge, right-clicked). */
export function tabMenu(tab: W.TabState): MenuItem[] {
  return [
    { label: 'Close', icon: 'close', run: () => setWorkspace((ws) => W.closeTab(ws, tab.id)) },
    { label: 'Close the others', run: () => setWorkspace((ws) => W.closeOthers(ws, tab.id)) },
    { separator: true },
    { label: tab.pinned ? 'Unpin' : 'Pin to the desk', icon: 'pin', run: () => setWorkspace((ws) => W.setPinned(ws, tab.id, !tab.pinned)) },
    ...(W.activeTab(getWorkspace()).id === tab.id ? [pushItem()] : []),
    { label: 'Lay a copy beside it', icon: 'splitRight', run: () => setWorkspace(W.twice) },
    /* wave C: the page in its own window (lib/popout.ts). */
    ...(canPopOut(tab) && !POPOUT ? [{ label: 'Open in a new window', icon: 'external', run: () => popOut(tab) } as MenuItem] : []),
    ...(tab.path
      ? [
          { separator: true } as MenuItem,
          { label: 'Show in the file list', icon: 'files', run: () => A.revealInExplorer(tab.path!) } as MenuItem,
          { label: 'Copy its path', icon: 'copy', run: () => void A.copyPath(tab.path!) } as MenuItem,
        ]
      : []),
  ];
}

/** A daily note's walk (3.1 links): Yesterday and Tomorrow count from the note's own day, never from today (on the
 *  3 Dec note, Yesterday is 2 Dec), and the day opens in Today with its meetings and what was due. */
function dailyWalk(path: string, title: string): MenuItem[] {
  const day = dayOfNote(title, path);
  if (!day) return [{ label: 'Yesterday', icon: 'back', run: () => void A.openDailyOffset(-1) }, { label: 'Tomorrow', icon: 'forward', run: () => void A.openDailyOffset(1) }];
  const before = dayBeside(day, -1);
  const after = dayBeside(day, 1);
  return [
    ...(before ? [{ label: 'Yesterday', icon: 'back', run: () => void A.openDailyFor(before) } as MenuItem] : []),
    ...(after ? [{ label: 'Tomorrow', icon: 'forward', run: () => void A.openDailyFor(after) } as MenuItem] : []),
    { label: 'Open this day in Today', icon: 'calendar', run: () => A.openDay(day) },
  ];
}
