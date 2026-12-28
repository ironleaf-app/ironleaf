// What can be done to things already on the paper: opened, written in, arranged, coloured, turned into tasks and notes,
// taken off.

import { fitTypedName } from '../../../../../shared/paths';
import { hiddenKey } from '../../../../../shared/project-canvas';
import { plural } from '../../../../../shared/words';
import { prompt } from '../../../components/Dialogs';
import * as A from '../../../state/actions';
import { getState, loadFiles, loadNotes, showError, toast } from '../../../state/store';
import { workCall } from '../../../state/workModules';
import { align, distribute, GRID, layout, MIN_H, snapGrid, type Alignment, type Layout } from '../../../views/canvas/geometry';
import { isInk } from '../../../views/canvas/ink';
import { boardMeta, framesInOrder, isFreeText, isShape, isSticky, isTable, type IronleafNodeMeta } from '../../../views/canvas/whiteboard/model';
import { sortStickiesByColourOp, sortStickiesByVotesOp, tidyIntoGridOp } from '../../../views/canvas/whiteboard/ops';
import { clusterStickiesOp, extractNodeStyle, pasteNodeStyleOp } from '../../../views/canvas/whiteboard/smartOps';
import type { Canvas, Editing } from './board';
import { isNotePath, locked, newId, type CNode } from './look';
import { editableWords, finishBound, itemOf, projectOf } from './projects';

// ── Writing in a card, and opening what it stands for ──

/** How a card's words are changed where it stands, if they can be. */
export function editKind(n: CNode): Editing | null {
  if (locked(n) || isTable(n) || n.dashboardSource) return null;
  if (n.type === 'text' && !n.neuralvault) return 'text';
  if (n.type === 'file' && isNotePath(n.file) && !n.neuralvault && !n.subpath && !n.dashboardPanel) return 'note';
  return editableWords(n) !== null ? 'bound' : null;
}
export function write(c: Canvas, n: CNode) {
  const kind = c.canEdit && editKind(n);
  if (!kind) return;
  const begin = () => {
    c.before = c.board;
    c.set({ chosen: new Set([n.id]), editing: { id: n.id, kind } });
  };
  // A record kept as a row has no note of its own, and a note may be gone: that opens, or writing here would make a stub.
  if (kind === 'note' && !getState().byPath?.has(n.file!)) void window.nv.notes.read(n.file!).then(begin, () => open(c, n, true));
  else begin();
}
/** Words as they are typed: the card grows with them. */
export function typed(c: Canvas, n: CNode, text: string, height: number) {
  if (!c.board) return;
  const now = c.node(n.id) ?? n;
  c.show({ ...c.board, nodes: c.board.nodes.map((x) => (x.id === n.id ? { ...x, text, height: isShape(n) ? x.height : Math.max(now.height, Math.min(1600, Math.ceil(height + 24))) } : x)) });
}
export function finish(c: Canvas, n: CNode, text: string) {
  // Something else may have been taken up already: then only its words are still to be written.
  const mine = c.state.editing?.id === n.id;
  if (n.neuralvault) {
    if (mine) c.set({ editing: null });
    finishBound(c, n, text);
  } else if (mine) {
    if (n.type === 'text' && c.board && c.node(n.id)?.text !== text) c.show({ ...c.board, nodes: c.board.nodes.map((x) => (x.id === n.id ? { ...x, text } : x)) });
    c.flush();
  }
  if (mine) c.focus();
}
export function rename(c: Canvas, id: string, name: string) {
  c.set({ naming: null });
  const edge = c.board?.edges.find((e) => e.id === id);
  if (edge) {
    if (name.trim() !== (edge.label ?? '')) c.change({ type: 'update-edge', id, patch: { label: name.trim() || undefined } });
  } else if (name !== (c.node(id)?.label ?? '')) c.change({ type: 'update-nodes', patches: [{ id, patch: { label: name } }] });
  c.focus();
}

export const canOpen = (n: CNode) => n.type === 'file' || n.type === 'link' || ['project', 'portfolio-project', 'task', 'file'].includes(n.neuralvault?.part ?? '') || (n.neuralvault?.part === 'item' && n.neuralvault.section === 'documents');
export function open(c: Canvas, n: CNode, beside = false) {
  const where = beside ? 'tab' : 'current';
  const b = n.neuralvault;
  const project = projectOf(c);
  if (b?.part === 'project' || b?.part === 'portfolio-project') A.openPath(b.project, { where, mode: 'page' });
  else if (b?.part === 'task') A.openPath(b.path, { line: b.line, span: 0, where });
  else if (b?.part === 'file') project && A.openFolderFile(project, b.rel, where);
  else if (b?.part === 'item' && b.section === 'documents') project && A.openFolderFile(project, (itemOf(n)!.item as { path: string }).path, where);
  else if (n.type === 'link' && n.url) window.open(n.url, '_blank');
  else if (n.type === 'file' && n.file) {
    const file = n.file;
    const heading = n.subpath?.replace(/^#/, '') || undefined;
    const go = (row?: string | null) => A.openPath(row ?? file, row ? { where } : { where, heading });
    // A name with no file of its own may be a record's row; what is truly gone opens as the missing file it is.
    if (getState().byPath?.has(file) || getState().files.some((f) => f.rel === file)) go();
    else void workCall<string | null>('systems', 'resolve-row', A.titleOf(file)).then(go, () => go());
  }
}
/** Double-click and Enter: write in it if it can be written in, else open it. */
export function enter(c: Canvas, n: CNode, beside = false) {
  if (n.type === 'group') return c.canEdit && !locked(n) ? c.set({ naming: n.id }) : undefined;
  if (isTable(n)) return;
  if (editKind(n) && c.canEdit && n.neuralvault?.part !== 'doc') write(c, n);
  else open(c, n, beside);
}

// ── Changes to what is chosen ──

export const style = (c: Canvas, ironleaf: Partial<IronleafNodeMeta>, patch?: Partial<CNode>) => c.change({ type: 'update-nodes', patches: [...c.state.chosen].map((id) => ({ id, ironleaf, patch })) });
export const colour = (c: Canvas, color?: string) => c.change({ type: 'set-colour', ids: [...c.state.chosen], color });
export const lock = (c: Canvas, on: boolean) => c.change({ type: 'update-nodes', patches: c.chosenNodes().map((n) => ({ id: n.id, patch: { nvLocked: on || undefined } })) });
export const order = (c: Canvas, to: 'front' | 'back' | 'forward' | 'backward') => c.change({ type: 'reorder-nodes', ids: [...c.state.chosen], to });

export function remove(c: Canvas) {
  const b = c.board;
  if (!b || !c.state.chosen.size || !c.canEdit) return;
  const stays = (n: CNode) => ['project', 'column', 'doc'].includes(n.neuralvault?.part ?? '') || locked(n);
  const chosen = c.chosenNodes();
  const going = chosen.filter((n) => !stays(n));
  const edges = b.edges.filter((e) => c.state.chosen.has(e.id)).map((e) => e.id);
  if (!going.length && !edges.length) return toast(chosen.some(locked) ? 'It’s locked: unlock it to take it off.' : chosen.some((n) => n.neuralvault?.part === 'doc') ? 'The document’s own card stays on its canvas.' : 'The project’s own card stays on its canvas.');
  const kept = going.filter((n) => n.neuralvault && hiddenKey(n.neuralvault)).length;
  c.change({ type: 'remove-nodes', ids: going.map((n) => n.id), edgeIds: edges, hideBound: true });
  c.choose([]);
  const home = b.neuralvault?.kind === 'doc' ? 'document' : 'project';
  if (kept) toast(kept === 1 ? `Taken off the canvas. It’s still in the ${home}.` : `${kept} cards taken off the canvas. They’re still in the ${home}.`, { label: 'Undo', run: c.undo });
}

const holds = (g: CNode, n: CNode) => n.id !== g.id && n.x >= g.x && n.y >= g.y && n.x + n.width <= g.x + g.width && n.y + n.height <= g.y + g.height;
/** Lines up, spaces out or lays out. A chosen group moves as one block with what it holds; ink stays on what it marks. */
export function arrange(c: Canvas, how: Alignment | 'x' | 'y' | Layout) {
  const all = c.board!.nodes;
  const free = c.chosenNodes().filter((n) => !locked(n));
  const lays = how === 'row' || how === 'column' || how === 'grid' || how === 'tidy';
  const units = lays ? free.filter((n) => !isInk(n) && !free.some((g) => g.type === 'group' && holds(g, n))) : free;
  const placed = lays ? layout(units, how, 40) : how === 'x' || how === 'y' ? distribute(units, how) : align(units, how);
  const shifts = new Map<string, { id: string; dx: number; dy: number }>();
  for (const p of placed) {
    const was = c.node(p.id)!;
    const by = { dx: p.x - was.x, dy: p.y - was.y };
    if (!by.dx && !by.dy) continue;
    shifts.set(p.id, { id: p.id, ...by });
    if (lays && was.type === 'group') for (const n of all) if (!locked(n) && holds(was, n) && !shifts.has(n.id)) shifts.set(n.id, { id: n.id, ...by });
  }
  if (shifts.size) c.change({ type: 'move-nodes', shifts: [...shifts.values()] });
}

export const canFit = (n: CNode) => (n.type === 'text' && !isShape(n) && !isTable(n) && !isFreeText(n) && !n.neuralvault) || (n.type === 'file' && isNotePath(n.file));
/** As tall as what is in it. */
export function fitToWords(c: Canvas) {
  const patches = c.chosenNodes().filter(canFit).flatMap((n) => {
    const box = c.view.surface?.querySelector<HTMLElement>(`[data-id="${CSS.escape(n.id)}"] .cv-in:not(.cv-sticky)`);
    if (!box) return [];
    const spare = n.height - box.clientHeight;
    const was = box.style.height;
    box.style.height = '0';
    const height = Math.min(2400, Math.max(MIN_H, box.scrollHeight + spare));
    box.style.height = was;
    return [{ id: n.id, patch: { height: snapGrid(height + (c.state.snap ? GRID / 2 - 1 : 0), c.state.snap) } }];
  });
  if (patches.length) c.change({ type: 'update-nodes', patches });
}

export function copyStyle(c: Canvas) {
  const [n] = c.chosenNodes();
  if (!n) return;
  c.set({ style: extractNodeStyle(n) });
  toast('Its look is copied. Choose others and press Ctrl+Alt+V.');
}
export function pasteStyle(c: Canvas) {
  const op = c.state.style && pasteNodeStyleOp(c.chosenNodes(), c.state.style);
  if (op) c.change(op);
  else toast('They’re locked: unlock them to change how they look.');
}

// ── Stickies ──

const stickies = (c: Canvas) => {
  const chosen = c.chosenNodes().filter(isSticky);
  return chosen.length ? chosen : (c.board?.nodes ?? []).filter(isSticky);
};
export function sortStickies(c: Canvas, by: 'colour' | 'votes' | 'grid') {
  const op = (by === 'colour' ? sortStickiesByColourOp : by === 'votes' ? sortStickiesByVotesOp : tidyIntoGridOp)(c.board!, c.state.chosen);
  if (op) c.change(op);
  else toast('It takes at least two stickies.');
}
export async function toTasks(c: Canvas) {
  const words = stickies(c).map((n) => (n.text ?? '').trim().replace(/\s*\n+\s*/g, ' ')).filter(Boolean);
  if (!words.length) return toast('Choose stickies with words on them first.');
  let at: string | null = null;
  let made = 0;
  for (const w of words)
    try {
      at = (await window.nv.waveB.addTask(w, null)) || at;
      made++;
    } catch (e) {
      showError(e);
    }
  void loadNotes();
  if (made) toast(`${plural(made, 'sticky is a task', 'stickies are tasks')} now.`, at ? { label: 'Open', run: () => A.openPath(at!) } : undefined);
}
/** Each becomes a note in the canvas's own folder, and its card shows that note. */
export async function toNotes(c: Canvas) {
  const from = stickies(c).filter((n) => (n.text ?? '').trim());
  if (!from.length) return toast('Choose stickies with words on them first.');
  const patches: { id: string; patch: Partial<CNode> }[] = [];
  for (const n of from) {
    const [first, ...rest] = n.text!.trim().split(/\r?\n/);
    const title = first.replace(/^#+\s*/, '').trim() || 'Sticky';
    try {
      const file = await window.nv.files.create(A.folderOf(c.path), fitTypedName(title.slice(0, 60)).name, '.md', `# ${title}\n\n${rest.length ? rest.join('\n') : n.text!.trim()}\n`);
      patches.push({ id: n.id, patch: { type: 'file', file, text: undefined, nvSticky: undefined, width: Math.max(n.width, 320), height: Math.max(n.height, 220) } });
    } catch (e) {
      showError(e);
    }
  }
  if (!patches.length) return;
  void loadFiles();
  c.change({ type: 'update-nodes', patches });
  toast(`${plural(patches.length, 'sticky is a note', 'stickies are notes')} now.`, { label: 'Open', run: () => A.openPath(patches[0].patch.file!) });
}
/** Asks the person's own assistant to put stickies in themes, only when they press for it. */
export async function groupByTheme(c: Canvas) {
  const chosen = c.chosenNodes().filter((n) => isSticky(n) && !locked(n));
  const from = chosen.length > 1 ? chosen : (c.board?.nodes ?? []).filter((n) => isSticky(n) && !locked(n));
  if (from.length < 2) return toast('It takes at least two stickies.');
  if (!getState().settings?.ai?.ready) return toast('Connect the assistant in Settings to group stickies by theme.');
  c.set({ sorting: true });
  toast(`Reading ${plural(from.length, 'sticky', 'stickies')}…`, undefined, 30_000);
  try {
    const { themes, error, left } = await window.nv.canvas.themes(c.path, from.map((n) => ({ id: n.id, text: n.text ?? '' })));
    if (error) return toast(error);
    const op = c.board && clusterStickiesOp(c.board, themes, newId);
    if (!op) return toast('No clear themes in those. Try again, or sort them by colour.');
    c.change(op);
    toast([`Grouped into ${plural(themes.length, 'theme', 'themes')}.`, left?.words].filter(Boolean).join(' '), { label: 'Undo', run: c.undo });
    requestAnimationFrame(() => c.board && c.view.fit(c.board.nodes, true));
  } catch (e) {
    showError(e);
  } finally {
    c.set({ sorting: false });
  }
}

// ── The whole canvas ──

export async function saveAsTemplate(c: Canvas) {
  const name = (await prompt('Save as a template', { value: c.name, placeholder: 'Its name', ok: 'Save' }))?.trim();
  if (!name || !c.board) return;
  const fit = fitTypedName(name).name;
  try {
    await window.nv.files.create('Templates/Whiteboards', fit, '.canvas', JSON.stringify({ nodes: c.board.nodes, edges: c.board.edges, ironleaf: { ...boardMeta(c.board), isTemplate: true, voting: undefined } }, null, '\t'));
    void loadFiles();
    toast(`Saved “${fit}” with your templates.`);
  } catch (e) {
    showError(e);
  }
}

/** Shows its frames one at a time, or all of it when it has none. */
export function present(c: Canvas, at = 0) {
  const frames = c.board ? framesInOrder(c.board) : [];
  if (!c.board?.nodes.length) return;
  if (c.state.presenting === null) c.setTool('select');
  c.flush();
  const i = Math.max(0, Math.min(frames.length - 1, at));
  c.set({ chosen: new Set(), thread: null, finding: null, slip: null, presenting: i });
  // The first frame gives the paper its new size, the next fits to it.
  requestAnimationFrame(() => requestAnimationFrame(() => c.board && c.view.fit(frames[i] ? [frames[i]] : c.board.nodes, true, frames[i] ? 4 : 2)));
}
