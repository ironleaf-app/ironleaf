// What a right click offers on a notebook, a section and a page, and the list of notebooks under a notebook's name.

import { BINDER_COLOR_LABELS, BINDER_COLORS } from '../../../../shared/binder';
import { pagesIn, type Notebook, type NotebookPage, type NotebookSection } from '../../../../shared/notebooks';
import { plural } from '../../../../shared/words';
import { prompt } from '../../components/Dialogs';
import type { MenuItem } from '../../components/Menu';
import * as A from '../../state/actions';
import { setWorkspace } from '../../state/layout';
import { fileMenu } from '../../state/menus';
import { requestSearch } from '../../state/modals';
import { hideList, isFree, noList, notebook, notebooks } from '../../state/notebooks';
import { notesTabPath } from '../../state/noteTypes';
import { getState } from '../../state/store';
import * as W from '../../state/workspace';
import { noteRows } from '../work/notes';
import { colourSection, couldBe, goNotebook, isNotebook, nestPage, newNotebook, newPage, newSection, putPage, putSection, renameFolder, stepPage } from './acts';
import { APART } from './frame';
import { INK } from './ink';
import { freely } from './freely';

const barsOf = (book: Notebook): string[] => book.sections.slice(0, 5).map((s) => INK[s.colour]);
const canEdit = (): boolean => getState().canEdit;

/** The list of every note, in this very place. */
export const showAll = (where: W.Where = 'turn', apart = false): void =>
  setWorkspace((ws) => {
    const next = W.open(ws, { type: 'type', path: notesTabPath('') }, where);
    return W.setTabSection(next, W.activeTab(next).id, apart ? APART : undefined, false);
  });

export async function askNotebook(): Promise<void> {
  const name = await prompt('New notebook', { placeholder: 'What is it called?', ok: 'Make it' });
  if (name) await newNotebook(name);
}
const askName = async (folder: string, what: string): Promise<void> => {
  const name = await prompt(`Rename this ${what}`, { value: A.nameOf(folder), ok: 'Rename' });
  if (name) await renameFolder(folder, name);
};

/** Making the first notebook, and every one after it. */
export const newBookItems = (): MenuItem[] => {
  const could = couldBe();
  return [
    { label: 'New notebook', icon: 'plus', disabled: !canEdit(), run: () => void askNotebook() },
    ...(could.length ? [{ label: 'Make a folder a notebook', icon: 'folder' as const, disabled: !canEdit(), submenu: could.map((f): MenuItem => ({ label: f, run: () => void isNotebook(f, true) })) }] : []),
    { label: 'Bring one in from OneNote', icon: 'download', disabled: !canEdit(), run: () => A.openImport() },
  ];
};

/** What can be done to a whole notebook. */
export const thisBook = (folder: string): MenuItem[] => [
  { label: 'Rename', icon: 'edit', disabled: !canEdit(), run: () => void askName(folder, 'notebook') },
  { label: 'Search in it', icon: 'search', run: () => requestSearch(`path:"${folder}/" `) },
  { label: 'Ask it a question', icon: 'chat', ai: true, run: () => void import('../../state/notebook').then((n) => n.openNotebook(folder)) },
  { label: A.REVEAL, icon: 'reveal', run: () => void A.revealInSystem(folder) },
  { label: 'Only a folder again', icon: 'folder', disabled: !canEdit(), run: () => void isNotebook(folder, false) },
  { separator: true },
  { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit(), run: () => void A.trashPath(folder) },
];

/** Every notebook, then the notes that are in none, then making another. */
export function bookMenu(at: string | null, side: boolean): MenuItem[] {
  const all = notebooks().map(notebook);
  const rows = noteRows().filter((r) => !r.quiet);
  const apart = rows.filter((r) => !all.some((b) => r.path.startsWith(`${b.folder}/`))).length;
  return [
    ...all.map((b): MenuItem => ({ label: b.name, bars: barsOf(b), hint: plural(b.count, 'page'), checked: b.folder === at, run: () => goNotebook(b.folder) })),
    { separator: true },
    { label: 'All notes', hint: rows.length.toLocaleString('en-AU'), run: () => showAll() },
    ...(all.length ? [{ label: 'Not in a notebook', hint: apart.toLocaleString('en-AU'), run: () => showAll('turn', true) }] : []),
    { separator: true },
    ...newBookItems(),
    ...(at
      ? [
          { separator: true } as const,
          { label: `More for ${A.nameOf(at)}`, icon: 'more' as const, submenu: thisBook(at) },
          ...(side ? [{ label: noList() ? 'Show the pages down the side' : 'Hide the pages down the side', icon: 'sidebarLeft' as const, run: () => hideList(!noList()) }] : []),
        ]
      : []),
  ];
}

export function sectionMenu(book: Notebook, section: NotebookSection, rename: () => void): MenuItem[] {
  const at = book.sections.indexOf(section);
  const off = !canEdit();
  const others = notebooks().filter((b) => b !== book.folder);
  return [
    { label: 'New page', icon: 'filePlus', disabled: off, run: () => void newPage(section) },
    { label: 'New free page', icon: 'freePage', disabled: off, run: () => void newPage(section, { free: true }) },
    { separator: true },
    ...(section.loose ? [] : [{ label: 'Rename', icon: 'edit' as const, hotkey: 'F2', disabled: off, run: rename }]),
    { label: 'Colour', icon: 'palette', disabled: off, submenu: BINDER_COLORS.map((c): MenuItem => ({ label: BINDER_COLOR_LABELS[c], swatch: INK[c], checked: c === section.colour, run: () => void colourSection(section, c) })) },
    { label: 'Move left', icon: 'back', hotkey: 'Alt+ArrowLeft', disabled: off || at < 1, run: () => void putSection(book, section, book.sections[at - 1]) },
    { label: 'Move right', icon: 'forward', hotkey: 'Alt+ArrowRight', disabled: off || at === book.sections.length - 1, run: () => void putSection(book, section, book.sections[at + 2] ?? null) },
    ...(others.length && !section.loose ? [{ label: 'Move to another notebook', icon: 'book' as const, disabled: off, submenu: others.map((b): MenuItem => ({ label: A.nameOf(b), run: () => void A.movePath(section.folder, `${b}/${A.nameOf(section.folder)}`) })) }] : []),
    { separator: true },
    { label: 'New section', icon: 'plus', disabled: off, run: () => void prompt('New section', { placeholder: 'What is it called?', ok: 'Make it' }).then((name) => name && newSection(book, name)) },
    { label: 'Search in it', icon: 'search', run: () => requestSearch(`path:"${section.folder}/" `) },
    { label: A.REVEAL, icon: 'reveal', run: () => void A.revealInSystem(section.folder) },
    ...(section.loose ? [] : [{ separator: true } as const, { label: 'Delete', icon: 'trash' as const, danger: true, disabled: off, run: () => void A.trashPath(section.folder) }]),
  ];
}

const toSection = (page: NotebookPage, s: NotebookSection): MenuItem => ({ label: s.name, swatch: INK[s.colour], disabled: s.folder === page.folder, run: () => void putPage(page, s) });

export function pageMenu(book: Notebook, section: NotebookSection, page: NotebookPage, rename: () => void): MenuItem[] {
  const off = !canEdit();
  const isNote = /\.md$/i.test(page.path);
  const free = isFree(page.path);
  const all = pagesIn(section);
  const mother = all.find((p) => p.children.includes(page));
  const peers = mother?.children ?? section.pages;
  const others = notebooks().filter((b) => b !== book.folder);
  const rest = fileMenu(page.path, { onRename: rename }).filter((m) => !('label' in m) || m.label !== 'Move to…');
  return [
    ...(isNote ? [{ label: 'New page under this one', icon: 'filePlus' as const, disabled: off, run: () => void newPage(section, { under: page }) }] : []),
    { label: 'Move up', icon: 'chevronUp', hotkey: 'Alt+ArrowUp', disabled: off, run: () => void stepPage(page, book, -1) },
    { label: 'Move down', icon: 'chevronDown', hotkey: 'Alt+ArrowDown', disabled: off, run: () => void stepPage(page, book, 1) },
    ...(isNote && peers.indexOf(page) > 0 ? [{ label: 'Put under the page above', icon: 'chevron' as const, hotkey: 'Alt+ArrowRight', disabled: off, run: () => void nestPage(page, section, true) }] : []),
    ...(mother ? [{ label: 'A page of its own again', icon: 'back' as const, hotkey: 'Alt+ArrowLeft', disabled: off, run: () => void nestPage(page, section, false) }] : []),
    {
      label: 'Move to',
      icon: 'folder',
      disabled: off,
      submenu: [
        ...book.sections.map((s) => toSection(page, s)),
        ...(others.length ? [{ separator: true } as const] : []),
        ...others.map((b): MenuItem => ({ label: A.nameOf(b), icon: 'book', submenu: notebook(b).sections.map((s) => toSection(page, s)) })),
        { separator: true },
        { label: 'A folder…', icon: 'folder', run: () => void A.askMove(page.path) },
      ],
    },
    ...(isNote ? [{ label: free ? 'Make it an ordinary page' : 'Make it a free page', icon: free ? ('file' as const) : ('freePage' as const), disabled: off, run: () => void freely(page.path, !free) }] : []),
    { separator: true },
    ...rest,
  ];
}
