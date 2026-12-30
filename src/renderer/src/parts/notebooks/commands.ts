// Notebooks by name and by key.

import { sectionOf } from '../../../../shared/notebooks';
import { setNoteProp } from '../../../../shared/views';
import { prompt } from '../../components/Dialogs';
import * as A from '../../state/actions';
import type { Command, CommandContext } from '../../state/commands';
import { docs } from '../../state/docs';
import { isFree, lastNotebook, notebook, notebookAt, sectionToOpen } from '../../state/notebooks';
import { newNoteWriteFirst } from '../../state/noteTypes';
import { getState } from '../../state/store';
import { newPage, newSection, openNotebooks, pageAlong } from '../../desk/notebook/acts';
import { freely } from '../../desk/notebook/freely';
import { askNotebook } from '../../desk/notebook/menus';

const canEdit = (): boolean => getState().canEdit;
/** The notebook a new page or section goes in: the one in front, else the one open last. */
const bookNow = (path: string | undefined) => notebookAt(path) ?? lastNotebook();

async function freePage(path: string | undefined): Promise<void> {
  const folder = bookNow(path);
  const book = folder ? notebook(folder) : null;
  const section = book && ((path && sectionOf(path, book)) || sectionToOpen(book));
  if (section) return void (await newPage(section, { free: true }));
  // No notebook to put it in: where any new note goes.
  const made = await newNoteWriteFirst();
  if (made) await docs.writeThrough(made, setNoteProp(await docs.readThrough(made), 'page', 'free'), 'freely');
}

const along = (by: 1 | -1) => ({ path }: CommandContext) => {
  const to = path && pageAlong(path, by);
  if (to) A.openPath(to, { where: 'turn' });
};
const inBook = ({ path }: CommandContext) => !!path && !!notebookAt(path);

export const NOTEBOOK_COMMANDS: Command[] = [
  { id: 'binder', name: 'Open your notebooks', keywords: 'notebook sections tabs pages onenote binder write as a book', icon: 'book', run: () => openNotebooks() },
  { id: 'new-notebook', name: 'New notebook…', keywords: 'onenote sections tabs binder book', icon: 'book', when: canEdit, run: () => askNotebook() },
  {
    id: 'new-section', name: 'New section…', keywords: 'notebook tab chapter onenote', icon: 'folderPlus', when: ({ path }) => canEdit() && !!bookNow(path),
    run: async ({ path }) => {
      const folder = bookNow(path);
      const name = folder && (await prompt('New section', { message: `In ${A.nameOf(folder)}.`, placeholder: 'What is it called?', ok: 'Make it' }));
      if (name) await newSection(notebook(folder), name);
    },
  },
  { id: 'new-free-page', name: 'New free page', keywords: 'onenote click anywhere and type box blocks blank loose canvas', icon: 'freePage', when: canEdit, run: ({ path }) => freePage(path) },
  { id: 'free-page', name: 'Free page, or lines again', keywords: 'make this note a free page ordinary page onenote click anywhere type', icon: 'freePage', note: true, editor: false, when: ({ path }) => canEdit() && !!path && /\.md$/i.test(path), run: ({ path }) => path && freely(path, !isFree(path)) },
  { id: 'page-next', name: 'Next page in the notebook', keywords: 'page down forward turn over', hotkey: 'Mod+PageDown', icon: 'chevronDown', when: inBook, run: along(1) },
  { id: 'page-before', name: 'Page before in the notebook', keywords: 'previous page up back turn', hotkey: 'Mod+PageUp', icon: 'chevronUp', when: inBook, run: along(-1) },
];
