// Everything that puts something new on the paper: the tools, the menus, pasting and dropping.

import { droppedTarget } from '../../../../../shared/canvas-refs';
import { appendDashboard } from '../../../../../shared/dashboard';
import { isDrawingPath } from '../../../../../shared/drawing';
import { fileCard } from '../../../../../shared/project-canvas';
import { plural } from '../../../../../shared/words';
import { prompt } from '../../../components/Dialogs';
import type { MenuItem } from '../../../components/Menu';
import { pickFile } from '../../../components/Pickers';
import { pastedPictureName } from '../../../lib/attach';
import { fileUrl, isImage, resolveAny } from '../../../lib/resolve';
import { readTaskDrag, taskCardNode, TASK_CARD_MIME } from '../../../lib/taskCards';
import * as A from '../../../state/actions';
import { getState, loadFiles, showError, toast } from '../../../state/store';
import { bounds, facing, snapGrid, type Rect, type Side } from '../../../views/canvas/geometry';
import { createFrameNode, createFreeTextNode, createShapeNode, createTableNode, expandWithFrameChildren, framesInOrder, isShape, nodeMeta, parsePastedList, pastedStickies, type ShapeKind } from '../../../views/canvas/whiteboard/model';
import { SHAPE_BY_KIND, SHAPE_LIST } from '../../../views/canvas/whiteboard/shapes';
import { DRAG_MIME as VIEW_ROW } from '../../../views/saved/common';
import type { Canvas } from './board';
import { isNotePath, locked, newId, PAPERS, portOf, type CEdge, type CNode, type Point } from './look';
import { projectOf } from './projects';

const PATHS = 'application/x-nv-paths';
const BOARD = 'application/x-ironleaf-board';
export const TAKES = [PATHS, VIEW_ROW, TASK_CARD_MIME, 'Files', 'text/plain'];

const at = (c: Canvas, p: Point, width: number, height: number): Rect => ({ x: snapGrid(p.x - width / 2, c.state.snap), y: snapGrid(p.y - height / 2, c.state.snap), width, height });
const card = (n: Omit<CNode, 'id'>) => ({ id: newId(), ...n }) as CNode;
const link = (url: string) => (/^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`);
const fileSize = (file: string) => (isImage(file) ? { width: 360, height: 260 } : isNotePath(file) ? { width: 400, height: 340 } : isDrawingPath(file) ? { width: 420, height: 300 } : { width: 320, height: 120 });

/** Puts it down, chosen; `edit` opens it for writing. */
export function put(c: Canvas, n: CNode, edit?: 'text' | 'note'): CNode {
  c.change({ type: 'add-nodes', nodes: [n], prepend: n.type === 'group' });
  c.before = edit ? c.board : null;
  c.set({ chosen: new Set([n.id]), editing: edit ? { id: n.id, kind: edit } : null, naming: n.type === 'group' ? n.id : null });
  return n;
}
/** Several at once, with the lines between them. */
function putAll(c: Canvas, nodes: CNode[], edges: CEdge[] = []) {
  c.change({ type: 'batch', ops: [{ type: 'add-nodes', nodes }, { type: 'add-edges', edges }] });
  c.choose(nodes.map((n) => n.id));
}

const paperCard = (c: Canvas, p: Point | undefined, colour: string, text = '') => {
  const [w, h] = colour ? [220, 170] : [280, 100];
  return card({ type: 'text', text, ...at(c, p ?? c.free(w, h), w, h), ...(colour ? { color: colour, nvSticky: true } : {}) });
};
/** A plain card, or with a colour a sticky. */
export const addCard = (c: Canvas, p?: Point, colour = '') => put(c, paperCard(c, p, colour), 'text');
export const addWords = (c: Canvas, p?: Point) => {
  const to = p ?? c.free(240, 52);
  return put(c, createFreeTextNode(newId(), { x: snapGrid(to.x - 8, c.state.snap), y: snapGrid(to.y - 26, c.state.snap) }), 'text');
};
export const addShape = (c: Canvas, kind = c.state.shape, p?: Point, size = SHAPE_BY_KIND[kind].defaultSize) => put(c, createShapeNode(newId(), kind, at(c, p ?? c.free(size.width, size.height), size.width, size.height)), 'text');
const addTable = (c: Canvas, p?: Point) => put(c, createTableNode(newId(), at(c, p ?? c.free(450, 180), 450, 180)));

const round = (r: Rect, side: number, top: number): Rect => ({ x: r.x - side, y: r.y - top, width: r.width + side * 2, height: r.height + side + top });
/** A frame (a page to present or save) or a group, drawn where asked, else round what is chosen. */
export function addFrame(c: Canvas, box?: Rect) {
  const chosen = c.chosenNodes();
  const n = framesInOrder(c.board!).length + 1;
  return put(c, createFrameNode(newId(), `Frame ${n}`, box ?? (chosen.length ? round(bounds(chosen), 40, 48) : at(c, c.view.centre(), 640, 420)), { order: n }));
}
export function addGroup(c: Canvas, p?: Point) {
  const chosen = c.chosenNodes();
  return put(c, card({ type: 'group', label: 'Group', ...(chosen.length ? round(bounds(chosen), 40, 40) : at(c, p ?? c.view.centre(), 600, 400)) }));
}

/** A picture is as tall as its own shape asks at the usual width. */
async function pictureSize(file: string) {
  const size = fileSize(file);
  if (!isImage(file)) return size;
  const img = new Image();
  img.src = fileUrl(file);
  await img.decode().catch(() => {});
  return img.naturalWidth ? { width: size.width, height: Math.round(Math.min(620, Math.max(60, (size.width * img.naturalHeight) / img.naturalWidth)) / 20) * 20 } : size;
}
const fileNode = async (c: Canvas, file: string, p?: Point) => {
  const { width, height } = await pictureSize(file);
  return card({ type: 'file', file, ...at(c, p ?? c.free(width, height), width, height) });
};

type Kind = 'note' | 'media' | 'drawing';
async function chooseFile(kind: Kind): Promise<string | null> {
  const files = getState().files.filter((f) => (kind === 'note' ? f.kind === 'note' : kind === 'drawing' ? isDrawingPath(f.rel) : f.kind !== 'note' && f.kind !== 'canvas' && !isDrawingPath(f.rel)));
  return pickFile(kind === 'note' ? 'Which note?' : kind === 'drawing' ? 'Which drawing?' : 'Which picture or file?', files.map((f) => f.rel), kind === 'media' ? A.nameOf : A.titleOf);
}
export async function addFile(c: Canvas, kind: Kind, p?: Point) {
  const file = await chooseFile(kind);
  if (file) put(c, await fileNode(c, file, p));
}
/** Pictures and files chosen from this PC, copied into the notes. */
export function addFromPc(c: Canvas, p?: Point) {
  const box = document.createElement('input');
  Object.assign(box, { type: 'file', multiple: true });
  box.onchange = () => void bringIn(c, [...(box.files ?? [])].map((f) => window.nv.files.pathOf(f)).filter(Boolean), p);
  box.click();
}
async function addNew(c: Canvas, kind: 'note' | 'drawing', p?: Point) {
  try {
    const rel = await window.nv.files.create(A.folderOf(c.path), kind === 'note' ? 'Untitled' : 'Untitled canvas', kind === 'note' ? '.md' : '.nvdraw', kind === 'note' ? '' : undefined);
    void loadFiles();
    put(c, await fileNode(c, rel, p), kind === 'note' ? 'note' : undefined);
    if (kind === 'drawing') A.openPath(rel, { where: 'right' });
  } catch (e) {
    showError(e);
  }
}
const askLink = async () => (await prompt('Add a web link', { placeholder: 'https://…', ok: 'Add' }))?.trim();
async function addLink(c: Canvas, p?: Point) {
  const url = await askLink();
  if (url) put(c, card({ type: 'link', url: link(url), ...at(c, p ?? c.free(340, 92), 340, 92) }));
}
async function addSource(c: Canvas, p?: Point) {
  try {
    const more = await (await import('../../../state/dashboardBuilder')).pickDashboardSource();
    if (more && c.board) c.change({ type: 'replace-board', board: appendDashboard(c.board, more, `${newId()}-`, p ?? c.view.centre()) });
  } catch (e) {
    showError(e);
  }
}

/** Everything that can be put down, at `p` or wherever there is room. */
export function addMenu(c: Canvas, p?: Point): MenuItem[] {
  return [
    { label: 'Card', icon: 'text', run: () => addCard(c, p) },
    { label: 'Sticky', icon: 'notes', hotkey: 'S', submenu: PAPERS.map(([k, name]) => ({ label: name, run: () => addCard(c, p, k) })) },
    { label: 'Words', icon: 'pencil', hotkey: 'T', run: () => addWords(c, p) },
    { label: 'Shape', icon: 'diagram', hotkey: 'R', submenu: SHAPE_LIST.map((s) => ({ label: s.label, run: () => (c.set({ shape: s.kind }), addShape(c, s.kind, p)) })) },
    { label: 'Table', icon: 'table', run: () => addTable(c, p) },
    { separator: true },
    { label: 'Note', icon: 'filePlus', submenu: [{ label: 'A new note', run: () => void addNew(c, 'note', p) }, { label: 'A note already here…', run: () => void addFile(c, 'note', p) }] },
    { label: 'Picture or file', icon: 'image', submenu: [{ label: 'From this PC…', run: () => addFromPc(c, p) }, { label: 'From your notes…', run: () => void addFile(c, 'media', p) }] },
    { label: 'Drawing', icon: 'edit', submenu: [{ label: 'A new drawing', run: () => void addNew(c, 'drawing', p) }, { label: 'A drawing already here…', run: () => void addFile(c, 'drawing', p) }] },
    { label: 'Web link…', icon: 'link', run: () => void addLink(c, p) },
    { separator: true },
    { label: 'Frame', icon: 'frame', hotkey: 'F', run: () => addFrame(c, p && at(c, p, 640, 420)) },
    { label: 'Group', icon: 'layers', hotkey: 'G', run: () => addGroup(c, p) },
    { label: 'Comment', icon: 'chat', hotkey: 'C', run: () => (p ? c.set({ thread: { x: Math.round(p.x), y: Math.round(p.y) } }) : c.setTool('comment')) },
    { label: 'Figures from a dashboard…', icon: 'grid', run: () => void addSource(c, p) },
  ];
}

// ── Joined to another card ──

/** Something new at `p`, joined by an arrow from `side` of the card it was drawn from. */
export async function addJoined(c: Canvas, from: CNode, side: Side, p: Point, kind: 'shape' | 'sticky' | 'text' | 'link' | Kind) {
  let made: CNode | null = null;
  if (kind === 'shape') {
    const like = nodeMeta(from);
    const shape: ShapeKind = like?.shape ?? c.state.shape;
    const size = isShape(from) ? from : SHAPE_BY_KIND[shape].defaultSize;
    made = createShapeNode(newId(), shape, at(c, p, size.width, size.height), { fill: like?.fill, fillMode: like?.fillMode, stroke: like?.stroke, strokeStyle: like?.strokeStyle, textSize: isShape(from) ? like?.textSize : undefined, textAlign: isShape(from) ? like?.textAlign : undefined });
  } else if (kind === 'sticky' || kind === 'text') made = paperCard(c, p, kind === 'sticky' ? c.state.paper || '3' : '');
  else if (kind === 'link') {
    const url = await askLink();
    if (url) made = card({ type: 'link', url: link(url), ...at(c, p, 340, 92) });
  } else {
    const file = await chooseFile(kind);
    if (file) made = await fileNode(c, file, p);
  }
  if (!made || !c.node(from.id)) return;
  putAll(c, [made], [arrow(from, side, made)]);
  if (made.type === 'text') {
    c.before = c.board;
    c.set({ editing: { id: made.id, kind: 'text' } });
  }
}
export const arrow = (from: CNode, side: Side, to: CNode): CEdge => ({ id: newId(), fromNode: from.id, fromSide: side, toNode: to.id, toSide: facing(to, portOf(from, side)), ironleaf: { toEnd: 'arrow', fromEnd: 'none' } });

// ── Copies, the clipboard and drops ──

/** Cards copied, for this canvas or another; `plain` is what other apps get. */
let clip: { nodes: CNode[]; edges: CEdge[]; plain: string } | null = null;

/** Copies of cards and the lines between them, free of any project and not locked. */
export function clones(c: Canvas, nodes: CNode[], edges: CEdge[], to: Point | number): { nodes: CNode[]; edges: CEdge[] } {
  const box = bounds(nodes);
  const by = typeof to === 'number' ? { x: to, y: to } : { x: snapGrid(to.x - box.width / 2, c.state.snap) - box.x, y: snapGrid(to.y - box.height / 2, c.state.snap) - box.y };
  const ids = new Map(nodes.map((n) => [n.id, newId()]));
  return {
    nodes: nodes.map((n) => ({ ...structuredClone(n), id: ids.get(n.id)!, x: n.x + by.x, y: n.y + by.y, neuralvault: undefined, nvLocked: undefined })),
    edges: edges.filter((e) => ids.has(e.fromNode) && ids.has(e.toNode)).map((e) => ({ ...structuredClone(e), id: newId(), fromNode: ids.get(e.fromNode)!, toNode: ids.get(e.toNode)!, neuralvault: undefined })),
  };
}
const putClones = (c: Canvas, from: { nodes: CNode[]; edges: CEdge[] }, to: Point | number) => {
  const made = clones(c, from.nodes, from.edges, to);
  putAll(c, made.nodes, made.edges);
};
/** What is chosen with what its frames and groups hold, and the lines between them. */
function gathered(c: Canvas, lockedToo: boolean) {
  const ids = expandWithFrameChildren(c.board!.nodes, c.state.chosen, lockedToo);
  return { nodes: c.board!.nodes.filter((n) => ids.has(n.id)), edges: c.board!.edges.filter((e) => ids.has(e.fromNode) && ids.has(e.toNode)) };
}
export function duplicate(c: Canvas) {
  if (!c.board || !c.canEdit) return;
  const from = gathered(c, false);
  if (from.nodes.length) putClones(c, from, 40);
}
export const canPaste = () => !!clip;
export const pasteClip = (c: Canvas, p: Point) => clip && putClones(c, clip, p);

export function copy(c: Canvas, data: DataTransfer): number {
  const from = c.board ? gathered(c, true) : { nodes: [], edges: [] };
  if (!from.nodes.length) return 0;
  const plain = from.nodes.map((n) => (n.type === 'text' ? n.text : n.type === 'file' ? `[[${n.file}]]` : n.type === 'link' ? n.url : n.label) ?? '').filter(Boolean).join('\n\n') || ' ';
  const packed = JSON.stringify(from);
  clip = { ...structuredClone(from), plain };
  data.setData('text/plain', plain);
  data.setData(BOARD, packed);
  data.setData('text/html', `<div data-ironleaf-board="${encodeURIComponent(packed)}"></div>`);
  return from.nodes.length;
}
function readCopied(data: DataTransfer): { nodes: CNode[]; edges: CEdge[] } | null {
  try {
    const packed = data.getData(BOARD) || decodeURIComponent(/data-ironleaf-board="([^"]+)"/.exec(data.getData('text/html'))?.[1] ?? '');
    const b = JSON.parse(packed) as { nodes?: CNode[]; edges?: CEdge[] };
    return Array.isArray(b.nodes) && b.nodes.length ? { nodes: b.nodes, edges: Array.isArray(b.edges) ? b.edges : [] } : null;
  } catch {
    return null;
  }
}

export async function paste(c: Canvas, data: DataTransfer) {
  if (!c.board || !c.canEdit) return;
  const to = c.pointer ?? c.view.centre();
  const text = data.getData('text/plain').trim();
  const files = [...data.files];
  const copied = readCopied(data) ?? (clip && text === clip.plain.trim() ? clip : null);
  if (copied) return putClones(c, copied, to);
  if (files.length) {
    const saved: string[] = [];
    for (const f of files) {
      const name = f.name && !/^image\.(png|jpe?g|gif|webp)$/i.test(f.name) ? f.name : pastedPictureName((f.type.split('/')[1] || 'png').replace('jpeg', 'jpg'));
      try {
        saved.push(await window.nv.files.saveAttachment(name, new Uint8Array(await f.arrayBuffer()), c.path));
      } catch (e) {
        showError(e);
      }
    }
    await loadFiles();
    return putFiles(c, saved, to);
  }
  if (!text) return;
  if (/^https?:\/\/\S+$/i.test(text)) return void put(c, card({ type: 'link', url: text, ...at(c, to, 340, 92) }));
  const list = parsePastedList(text);
  if (list) {
    putAll(c, pastedStickies(list, to, newId, c.state.paper || '3', (v) => snapGrid(v, c.state.snap)));
    return toast(`Made ${plural(list.length, 'sticky', 'stickies')} from the list.`);
  }
  put(c, card({ type: 'text', text, ...at(c, to, 300, Math.min(600, 60 + Math.ceil(text.length / 36) * 24)) }));
}

async function putFiles(c: Canvas, files: string[], to: Point) {
  const nodes = await Promise.all(files.map((f, i) => fileNode(c, f, { x: to.x + i * 30, y: to.y + i * 30 })));
  if (nodes.length) putAll(c, nodes);
}

/** Files from this PC: into the project's folder on a project's canvas, else in with the notes' attachments. */
async function bringIn(c: Canvas, from: string[], p?: Point) {
  const to = p ?? c.view.centre();
  const project = c.state.project?.project;
  if (!from.length) return;
  try {
    if (projectOf(c) && project?.folder) {
      const made = await window.nv.projects.addFiles(projectOf(c)!, from);
      if (made.length) putAll(c, made.map((rel, i) => fileCard(rel, { x: snapGrid(to.x - 150 + i * 24, c.state.snap), y: snapGrid(to.y - 40 + i * 24, c.state.snap) }, i)));
      return toast(`Copied ${made.length === 1 ? made[0] : `${made.length} files`} into ${project.name}’s folder. ${made.length === 1 ? 'The original is where it was.' : 'The originals are where they were.'}`, undefined, 6500);
    }
    const made = await window.nv.files.importPaths(from, null, c.path);
    await loadFiles();
    await putFiles(c, made, to);
  } catch (e) {
    showError(e);
  }
}

export async function drop(c: Canvas, data: DataTransfer, to: Point) {
  if (!c.board || !c.canEdit) return;
  const task = readTaskDrag(data);
  if (task) {
    const n = taskCardNode(task, to);
    return void put(c, card({ ...n, x: snapGrid(n.x, c.state.snap), y: snapGrid(n.y, c.state.snap) }));
  }
  let paths = data.getData(PATHS).split('\n').filter(Boolean);
  if (!paths.length && data.files.length) return bringIn(c, [...data.files].map((f) => window.nv.files.pathOf(f)).filter(Boolean), to);
  if (!paths.length) {
    // Words: a row of a view, a link from beside, a PDF's highlight. One link becomes its note's card, others a card of words.
    const text = data.getData('text/plain').trim();
    let row: string | undefined;
    try {
      row = (JSON.parse(data.getData(VIEW_ROW) || '{}') as { path?: string }).path;
    } catch {
      row = undefined;
    }
    const one = /^!?\[\[([^\]|#]+)(#[^\]|]*)?(?:\|[^\]]*)?\]\]$/.exec(text) ?? /^!?\[[^\]]*\]\(([^)#\s]+)(#[^)\s]*)?\)$/.exec(text);
    const target = one ? droppedTarget(text, one[1]) : '';
    const linked = row || (one ? (resolveAny(target.replace(/\.md$/i, ''), c.path) ?? resolveAny(target, c.path)) : null);
    if (!linked) return text ? void put(c, card({ type: 'text', text, ...at(c, to, 320, Math.min(480, 72 + Math.ceil(text.length / 38) * 24)) })) : undefined;
    paths = [linked];
  }
  // Dropped on an empty card: the first file fills it, where it is.
  const blank = c.board.nodes.findLast((n) => n.type === 'text' && !n.neuralvault && !locked(n) && !n.ironleaf && !(n.text ?? '').trim() && to.x >= n.x && to.x <= n.x + n.width && to.y >= n.y && to.y <= n.y + n.height);
  if (!blank) return putFiles(c, paths, to);
  const size = await pictureSize(paths[0]);
  c.change({ type: 'update-nodes', patches: [{ id: blank.id, patch: { type: 'file', file: paths[0], text: undefined, width: Math.max(blank.width, size.width), height: Math.max(blank.height, size.height) } }] });
  c.choose([blank.id]);
  await putFiles(c, paths.slice(1), { x: to.x + 30, y: to.y + 30 });
}
