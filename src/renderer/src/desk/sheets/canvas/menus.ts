// What a right click and the menus offer.

import type { MouseEvent } from 'react';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { updateDocCanvas } from '../../../state/docKind';
import { fileMenu } from '../../../state/menus';
import type { LineStyle } from '../../../views/canvas/geometry';
import { boardMeta, edgeIsDashed, edgeLineStyle, framesInOrder, isFrame, isSticky, isTable, nodeMeta, nodeRotation } from '../../../views/canvas/whiteboard/model';
import { addFrame, addGroup, addMenu, canPaste, duplicate, pasteClip } from './adding';
import type { Canvas } from './board';
import { arrange, canFit, canOpen, colour, copyStyle, editKind, fitToWords, groupByTheme, lock, open, order, pasteStyle, present, remove, saveAsTemplate, sortStickies, style, toNotes, toTasks, write } from './changing';
import { thingAt } from './hands';
import { END_NAMES, endOf, endPatch, INKS, kept, locked, PAPERS, type CEdge, type CNode, type Point } from './look';
import { takeOut, tidy } from './projects';

const when = (on: unknown, ...items: MenuItem[]) => (on ? items : []);
const off = (c: Canvas, items: MenuItem[]): MenuItem[] => (c.canEdit ? items : items.map((i) => ('label' in i ? { ...i, disabled: true } : i)));
export const saveMenu = (c: Canvas): MenuItem => ({ label: 'Save as a picture or PDF…', icon: 'download', disabled: !c.board?.nodes.length, run: () => c.set({ slip: { scope: c.chosenNodes().length ? 'selection' : 'all' } }) });

export const arrangeMenu = (c: Canvas): MenuItem[] => {
  const few = c.chosenNodes().length < 3;
  const go = (label: string, how: Parameters<typeof arrange>[1], disabled = false): MenuItem => ({ label, disabled, run: () => arrange(c, how) });
  return [
    go('Tidy up', 'tidy'), go('In a row', 'row'), go('In a column', 'column'), go('In a grid', 'grid', few), { separator: true },
    go('Line up left edges', 'left'), go('Line up centres', 'centre'), go('Line up right edges', 'right'), { separator: true },
    go('Line up tops', 'top'), go('Line up middles', 'middle'), go('Line up bottoms', 'bottom'), { separator: true },
    go('Space evenly across', 'x', few), go('Space evenly down', 'y', few),
  ];
};
export const stickyMenu = (c: Canvas, many: boolean): MenuItem[] => [
  { label: many ? 'Turn into tasks' : 'Turn into a task', icon: 'task', run: () => void toTasks(c) },
  { label: many ? 'Turn into notes' : 'Turn into a note', icon: 'filePlus', run: () => void toNotes(c) },
  ...when(many, { separator: true }, { label: 'Sort by colour', icon: 'palette', run: () => sortStickies(c, 'colour') }, { label: 'Sort by votes', icon: 'sort', run: () => sortStickies(c, 'votes') }, { label: 'Set out in a grid', icon: 'grid', run: () => sortStickies(c, 'grid') }, { label: 'Group by theme', icon: 'pencil', disabled: c.state.sorting, run: () => void groupByTheme(c) }),
];

export const lineMenu = (c: Canvas, e: CEdge): MenuItem[] => {
  const dashed = edgeIsDashed(e);
  const set = (patch: Partial<CEdge>, ironleaf: object) => c.change({ type: 'update-edge', id: e.id, patch, ironleaf });
  const ends = (which: 'from' | 'to') => END_NAMES.map(([end, label]) => ({ label, checked: endOf(e, which) === end, run: () => c.change({ type: 'update-edge', id: e.id, ...endPatch(which, end) }) }));
  return off(c, [
    { label: 'Name it', icon: 'edit', run: () => c.set({ naming: e.id }) },
    { label: 'Line', icon: 'flow', submenu: (['curved', 'straight', 'elbow'] as LineStyle[]).map((s) => ({ label: s === 'curved' ? 'Curved' : s === 'straight' ? 'Straight' : 'Square corners', checked: edgeLineStyle(e) === s, run: () => set({ nvLine: s === 'curved' ? undefined : s }, { line: s }) })) },
    { label: 'Dashed', icon: 'minus', checked: dashed, run: () => set({ nvDash: dashed ? undefined : true }, { dashed: !dashed }) },
    { label: 'Where it starts', icon: 'back', submenu: ends('from') },
    { label: 'Where it ends', icon: 'forward', submenu: ends('to') },
    { label: 'Ink', icon: 'palette', submenu: [{ label: 'Plain ink', run: () => colour(c) }, ...INKS.map(([k, label]) => ({ label, checked: e.color === k, run: () => colour(c, k) }))] },
    { separator: true },
    { label: 'Delete', icon: 'trash', hotkey: 'Delete', danger: true, run: () => remove(c) },
  ]);
};

/** What can be done with a card, or with all that are chosen. */
export function cardMenu(c: Canvas, n: CNode): MenuItem[] {
  const b = n.neuralvault;
  const chosen = c.chosenNodes();
  const many = chosen.length > 1;
  const free = c.canEdit && !locked(n);
  const table = (label: string, action: 'add-row' | 'add-col' | 'remove-row' | 'remove-col' | 'toggle-headers'): MenuItem => ({ label, disabled: !free, run: () => c.change({ type: 'table-edit', id: n.id, action }) });
  return [
    ...when(editKind(n) && !many, { label: n.type === 'file' ? 'Write in the note here' : 'Write', icon: 'edit', hotkey: 'Enter', disabled: !free, run: () => write(c, n) }),
    ...when(n.type === 'group' && !many, { label: 'Rename', icon: 'edit', hotkey: 'Enter', disabled: !free, run: () => c.set({ naming: n.id }) }),
    ...when(canOpen(n) && !many, { label: b?.part === 'project' || b?.part === 'portfolio-project' ? 'Open the project’s page' : b?.part === 'section' ? `Open the document at ${b.heading}` : 'Open', icon: 'external', run: () => open(c, n) }),
    ...when(n.type === 'file' && n.file && !b && !many, ...(n.file && !b ? fileMenu(n.file).slice(1, 2) : [])),
    ...when(isFrame(n) && !many, { label: 'Present from here', icon: 'present', run: () => present(c, framesInOrder(c.board!).findIndex((f) => f.id === n.id)) }, { label: 'Save this frame as a picture or PDF…', icon: 'download', run: () => c.set({ slip: { scope: 'frame', frameId: n.id } }) }),
    ...when(isTable(n) && !many, { label: 'Rows and columns', icon: 'table', submenu: [table('Add a row', 'add-row'), table('Add a column', 'add-col'), { separator: true }, table('Take off the last row', 'remove-row'), table('Take off the last column', 'remove-col'), { separator: true }, { ...table('First row is a heading', 'toggle-headers'), checked: !!nodeMeta(n)?.table?.headers } as MenuItem] }),
    { separator: true },
    ...off(c, [
      ...when(chosen.every(isSticky) || isSticky(n), ...stickyMenu(c, many)),
      ...when(many, { label: 'Arrange', icon: 'layers', submenu: arrangeMenu(c) }, { label: 'Put in a frame', icon: 'frame', hotkey: 'F', run: () => void addFrame(c) }, { label: 'Put in a group', icon: 'folder', hotkey: 'G', run: () => void addGroup(c) }),
      { label: 'Comment', icon: 'chat', run: () => c.set({ thread: { nodeId: n.id, x: n.x + n.width, y: n.y } }) },
      { separator: true },
      { label: 'Colour', icon: 'palette', submenu: [{ label: 'Plain', run: () => colour(c) }, ...PAPERS.map(([k, label]) => ({ label, checked: n.color === k, run: () => colour(c, k) }))] },
      { label: 'Copy its look', icon: 'highlight', hotkey: 'Mod+Alt+C', run: () => copyStyle(c) },
      ...when(c.state.style, { label: 'Give it the copied look', icon: 'highlight', hotkey: 'Mod+Alt+V', run: () => pasteStyle(c) }),
      ...when(chosen.some(canFit), { label: 'As tall as its words', icon: 'expand', run: () => fitToWords(c) }),
      ...when(nodeRotation(n), { label: 'Straighten', icon: 'refresh', run: () => style(c, { rotation: undefined }) }),
      { label: 'Order', icon: 'layers', submenu: [{ label: 'To the front', run: () => order(c, 'front') }, { label: 'Forward', run: () => order(c, 'forward') }, { label: 'Back', run: () => order(c, 'backward') }, { label: 'To the back', run: () => order(c, 'back') }] },
      { label: 'Locked in place', icon: 'lock', checked: locked(n), run: () => lock(c, !locked(n)) },
      { label: 'Duplicate', icon: 'copy', hotkey: 'Mod+D', run: () => duplicate(c) },
    ]),
    { label: 'Look closer', icon: 'fit', hotkey: 'Shift+2', run: () => c.view.fit(c.chosenNodes(), true, 2) },
    ...when(many, saveMenu(c)),
    { separator: true },
    ...off(c, [
      ...when(b?.part === 'item', { label: 'Take it out of the project…', icon: 'scissors', danger: true, run: () => void takeOut(c, n) }),
      { label: b && b.part !== 'file' ? 'Take off the canvas' : 'Delete', icon: 'trash', danger: !b, hotkey: 'Delete', run: () => remove(c) },
    ]),
  ];
}

/** Everything about the canvas itself. */
export function canvasMenu(c: Canvas): MenuItem[] {
  const m = c.board?.neuralvault;
  const voting = boardMeta(c.board).voting;
  const empty = !c.board?.nodes.length;
  const toggle = (key: 'snap' | 'map') => () => {
    kept.set(`nv.canvas.${key}`, !c.state[key]);
    c.set({ [key]: !c.state[key] });
  };
  return [
    ...off(c, [
      { label: 'Add', icon: 'plus', submenu: addMenu(c) },
      { label: 'Templates…', icon: 'template', run: () => c.set({ slip: 'templates' }) },
      { label: 'Save as a template…', icon: 'bookmark', disabled: empty, run: () => void saveAsTemplate(c) },
      ...when(m?.kind === 'doc', { label: 'Update from the document', icon: 'refresh', run: () => m?.kind === 'doc' && void updateDocCanvas(m.doc) }),
      ...when(m?.kind === 'project', { label: 'Tidy up the project’s cards', icon: 'refresh', run: () => tidy(c) }),
      ...when(m?.kind === 'portfolio', { label: 'Lay it out again', icon: 'refresh', run: () => tidy(c) }),
    ]),
    { separator: true },
    { label: 'Everything on it', icon: 'list', hotkey: 'Shift+L', disabled: empty, run: () => c.set({ slip: 'all' }) },
    { label: 'Find on it', icon: 'search', hotkey: 'Mod+F', disabled: empty, run: () => c.set({ finding: { words: '', at: 0 } }) },
    { label: 'Present', icon: 'present', disabled: empty, run: () => present(c) },
    saveMenu(c),
    { label: 'Working together', icon: 'people', submenu: [
      { label: c.state.timer ? 'Put the timer away' : 'Timer', icon: 'clock', run: () => c.set({ timer: !c.state.timer }) },
      ...off(c, [{ label: voting?.active ? 'Finish voting' : 'Vote with dots', icon: 'check', run: () => c.change({ type: 'voting', action: voting?.active ? 'end' : 'start', limit: voting?.votesPerPerson ?? 3, hidden: true }) }, { separator: true }, ...stickyMenu(c, true)]),
      { separator: true },
      { label: 'Show settled comments', icon: 'chat', checked: c.state.resolved, run: () => c.set({ resolved: !c.state.resolved }) },
    ] },
    { separator: true },
    { label: 'Line things up as they move', icon: 'grid', checked: c.state.snap, run: toggle('snap') },
    { label: 'Show the map', icon: 'graph', checked: c.state.map, run: toggle('map') },
    { label: 'Keys', icon: 'keyboard', hotkey: '?', run: () => c.set({ slip: 'keys' }) },
    { separator: true },
    { label: 'This file', icon: 'file', submenu: fileMenu(c.path) },
  ];
}

export function onContextMenu(c: Canvas, e: MouseEvent) {
  if ((e.target as Element).closest('input, textarea, .cm-editor') || c.state.presenting !== null) return;
  e.preventDefault();
  if (['pen', 'highlighter', 'eraser'].includes(c.state.tool)) return c.setTool('select');
  const at: Point = c.view.toWorld(e.clientX, e.clientY);
  // From the keyboard it is about what is chosen, and opens beside it.
  const byKey = (e.nativeEvent as PointerEvent).pointerType === '' && c.state.chosen.size > 0;
  const { node, edge } = byKey ? { node: c.chosenNodes()[0], edge: undefined } : thingAt(c, e.target);
  if (byKey && node) {
    const { x, y, k } = c.view.at;
    const r = c.view.surface!.getBoundingClientRect();
    return openMenu({ clientX: r.left + (node.x + node.width) * k + x, clientY: r.top + node.y * k + y }, cardMenu(c, node));
  }
  const id = (node ?? edge)?.id;
  if (id && !c.state.chosen.has(id)) c.choose([id]);
  if (edge) return openMenu(e, lineMenu(c, edge));
  if (node) return openMenu(e, cardMenu(c, node));
  openMenu(e, [
    { heading: 'Put here' },
    ...off(c, addMenu(c, at)),
    ...when(canPaste() && c.canEdit, { separator: true }, { label: 'Paste', icon: 'copy', hotkey: 'Mod+V', run: () => pasteClip(c, at) }),
    { separator: true },
    { label: 'Choose everything', icon: 'check', hotkey: 'Mod+A', run: () => c.choose(c.board?.nodes.map((n) => n.id) ?? []) },
    { label: 'Show everything', icon: 'fit', hotkey: 'Shift+1', run: () => c.board && c.view.fit(c.board.nodes, true) },
  ]);
}
