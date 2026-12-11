// New boards and board upkeep (business release): one place for making a board,
// and for moving, archiving, duplicating and undoing around it. The window
// calls these; the pure rules live in src/shared/board.ts.

import { boardFolder, boardViewPath, cleanBoardName, defaultBoardView, newCardText, rewriteBoardViewFolder, uniqueBoardName } from '../../../shared/board';
import { writeViewFile } from '../../../shared/base-file';
import { defaultView } from '../../../shared/views';
import { choose, prompt } from '../components/Dialogs';
import { pick } from '../components/Pickers';
import * as A from './actions';
import { docs } from './docs';
import { getState, loadFiles, showError, toast } from './store';
import { getWorkspace, setWorkspace } from './layout';
import * as W from './workspace';

export const BOARD_WORDS = 'board, kanban, cards, columns, workflow, pipeline, sprint';

/** The board the new board opens with its first column's add box focused (read once, then cleared). */
export const BOARD_FOCUS_KEY = 'biz-board-focus-quick';

/** The board views kept in this vault (Views/Boards/*.view.json), never the archived ones. */
export function boardViews(): string[] {
  return getState()
    .files.map((f) => f.rel)
    .filter((p) => p.toLowerCase().startsWith('views/boards/') && p.toLowerCase().endsWith('.view.json') && !p.toLowerCase().startsWith('views/boards/archive/'));
}

/** Names no other board uses: the last parts of the board folders, and the board views' names. */
function takenBoardNames(): string[] {
  const folders = getState().folders.filter((f) => f === 'Boards' || f.startsWith('Boards/')).map((f) => f.split('/').pop() ?? f);
  return [...folders, ...boardViews().map((v) => A.titleOf(v))];
}

function rememberFocus(viewPath: string): void {
  try {
    sessionStorage.setItem(BOARD_FOCUS_KEY, viewPath);
  } catch {
    // Focusing the add box is a convenience.
  }
}

/**
 * "New kanban board": only a name and a starting set of columns. It makes the folder
 * Boards/<name> for its cards and the saved view, then opens it with the first
 * column's add box focused. A name already kept becomes "name 2", never a shared folder.
 */
export async function newBoard(): Promise<string | null> {
  try {
    if (!getState().canEdit) {
      toast('Boards need a vault that can be changed.');
      return null;
    }
    const { BOARD_PRESETS } = await import('../../../shared/board');
    const name = await prompt('New kanban board', {
      value: '',
      placeholder: 'For example: Sprint 12',
      ok: 'Make the board',
      message: 'A board of cards, grouped in columns. Each card is a note kept in the board’s folder.',
    });
    if (!name) return null;
    const base = cleanBoardName(name);
    if (!base) {
      toast('Give the board a name without \\ / : * ? " < > | or #.');
      return null;
    }
    const presetId = await pick({
      placeholder: 'Which columns should it start with?',
      items: (q) => {
        const words = q.trim().toLowerCase();
        return BOARD_PRESETS.filter((p) => !words || `${p.name} ${p.detail} ${p.columns.join(' ')}`.toLowerCase().includes(words)).map((p) => ({
          id: p.id,
          label: p.name,
          detail: p.detail,
        }));
      },
      footer: '↑↓ to move · Enter to make it · Esc to cancel',
    });
    if (!presetId) return null;
    const clean = uniqueBoardName(base, takenBoardNames());
    const board = defaultBoardView(clean, presetId);
    const def = { ...defaultView(board.source, 'board'), ...board };
    const viewPath = boardViewPath(clean);
    const path = await window.nv.files.create('Views/Boards', clean, '.view.json', writeViewFile(viewPath, '', def));
    await loadFiles();
    rememberFocus(path);
    A.openPath(path, { where: W.activeTab(getWorkspace()).type === 'empty' ? 'current' : 'tab' });
    toast(clean === base ? `Board “${clean}” made. Add the first card.` : `“${base}” was taken, so board “${clean}” was made. Add the first card.`);
    return path;
  } catch (err) {
    showError(err);
    return null;
  }
}

/** A board's cards moved to another board: each card's file moved, status kept, with Undo. */
export async function moveCardsToBoard(paths: string[], toFolder: string): Promise<void> {
  try {
    const moved: { from: string; to: string }[] = [];
    for (const path of paths) {
      const name = path.split('/').pop() ?? 'card.md';
      const to = `${toFolder}/${name}`;
      await window.nv.files.move(path, to, false);
      moved.push({ from: path, to });
    }
    await loadFiles();
    toast(moved.length === 1 ? 'Card moved.' : `${moved.length} cards moved.`, {
      label: 'Undo',
      run: () =>
        void (async () => {
          try {
            for (const m of moved) await window.nv.files.move(m.to, m.from, false);
            await loadFiles();
            toast(moved.length === 1 ? 'Card put back.' : `${moved.length} cards put back.`);
          } catch (err) {
            showError(err);
          }
        })(),
    });
  } catch (err) {
    showError(err);
  }
}

/** Tabs showing a view: shut, so none is left pointing at a file that moved. */
function closeTabsShowing(viewPath: string): void {
  const ids = W.groups(getWorkspace().root)
    .flatMap((g) => g.tabs.map((t) => ({ g, t })))
    .filter(({ t }) => t.path === viewPath)
    .map(({ t }) => t.id);
  if (ids.length) setWorkspace((ws) => ids.reduce((w, id) => W.closeTab(w, id), ws));
}

/** A board archived: its folder and its view moved under Archive, its view rewritten to the new
 *  folder, kept, with Undo. Tabs and the side bar leave it alone afterwards. */
export async function archiveBoard(viewPath: string, folder: string): Promise<void> {
  try {
    const name = A.titleOf(viewPath);
    const toFolder = `Archive/Boards/${name}`;
    const toView = `Views/Boards/Archive/${name}.view.json`;
    const before = await window.nv.notes.read(viewPath).catch(() => '');
    await window.nv.files.move(folder, toFolder, false);
    await window.nv.files.move(viewPath, toView, false);
    if (before.trim()) {
      await docs.writeThrough(toView, rewriteBoardViewFolder(before, toFolder), 'board', { quietSync: true });
    }
    closeTabsShowing(viewPath);
    await loadFiles();
    toast(`Board “${name}” archived.`, {
      label: 'Undo',
      run: () =>
        void (async () => {
          try {
            await window.nv.files.move(toFolder, folder, false);
            await window.nv.files.move(toView, viewPath, false);
            if (before.trim()) {
              await docs.writeThrough(viewPath, before, 'board', { quietSync: true });
            }
            await loadFiles();
            toast(`Board “${name}” back.`);
          } catch (err) {
            showError(err);
          }
        })(),
    });
  } catch (err) {
    showError(err);
  }
}

/** A board duplicated: its cards copied into a fresh folder, and a new view over that folder
 *  opened beside the old one, with Undo. Never over the old folder. */
export async function duplicateBoard(viewPath: string, folder: string): Promise<string | null> {
  try {
    const base = cleanBoardName(`${A.titleOf(viewPath)} copy`) ?? 'Board copy';
    const clean = uniqueBoardName(base, takenBoardNames());
    const nextFolder = boardFolder(clean);
    const viewText = await window.nv.notes.read(viewPath).catch(() => '');
    const notes = getState().notes.filter((n) => n.path === folder || n.path.startsWith(`${folder}/`));
    for (const n of notes) {
      const body = await window.nv.notes.read(n.path).catch(() => '');
      const cardName = n.path.split('/').pop() ?? 'card.md';
      const title = cardName.replace(/\.md$/i, '');
      await window.nv.files.create(nextFolder, title, '.md', body || newCardText(n.title, 'To do'));
    }
    const path = await window.nv.files.create('Views/Boards', clean, '.view.json', rewriteBoardViewFolder(viewText, nextFolder));
    await loadFiles();
    A.openPath(path, { where: 'tab' });
    toast(`Board copied as “${clean}”.`, {
      label: 'Undo',
      run: () =>
        void (async () => {
          try {
            closeTabsShowing(path);
            await window.nv.files.trash(path);
            await window.nv.files.trash(nextFolder);
            await loadFiles();
            toast(`The copy “${clean}” is in Recently deleted.`);
          } catch (err) {
            showError(err);
          }
        })(),
    });
    return path;
  } catch (err) {
    showError(err);
    return null;
  }
}

/** Pick another board to move cards to. Null when cancelled. */
export async function pickBoard(exceptFolder?: string): Promise<{ view: string; folder: string } | null> {
  const views = boardViews();
  if (!views.length) {
    toast('No other board yet. Make one first.');
    return null;
  }
  const folders = [...new Set(getState().folders.filter((f) => f === 'Boards' || f.startsWith('Boards/')))];
  const choices = folders.filter((f) => f !== exceptFolder && f !== 'Boards');
  if (!choices.length) {
    toast('No other board yet. Make one first.');
    return null;
  }
  const id = await choose('Move the cards to which board?', choices.map((f) => ({ id: f, label: f.replace(/^Boards\//, '') })));
  if (!id) return null;
  const view = views.find((v) => A.titleOf(v).toLowerCase() === id.replace(/^Boards\//, '').toLowerCase()) ?? views[0];
  return { view, folder: id };
}
