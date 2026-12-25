// The keyboard on a canvas: a letter for each tool, and everything the hands can do.

import type { KeyboardEvent } from 'react';
import { GRID, type Side } from '../../../views/canvas/geometry';
import { isInk } from '../../../views/canvas/ink';
import { arrowPan } from '../../../views/canvas/navigation';
import { isSticky, isTable } from '../../../views/canvas/whiteboard/model';
import type { BoardOp } from '../../../views/canvas/whiteboard/ops';
import { isDiagramNode, mindMapChildOp, mindMapSiblingOp, nextFlowShapeOp, nextStickyNode } from '../../../views/canvas/whiteboard/smartOps';
import { addCard, addFrame, addGroup, addShape, addWords, duplicate } from './adding';
import type { Canvas, Tool } from './board';
import { copyStyle, enter, pasteStyle, present, remove, write } from './changing';
import { newId, type CNode } from './look';
import { isBoundCard } from './projects';

export const TOOL_KEYS: Record<string, Tool> = { v: 'select', h: 'hand', t: 'write', n: 'card', s: 'card', r: 'shape', l: 'line', p: 'pen', e: 'eraser', f: 'frame', c: 'comment' };
const ARROWS: Record<string, [number, number, Side]> = { ArrowLeft: [-1, 0, 'left'], ArrowRight: [1, 0, 'right'], ArrowUp: [0, -1, 'top'], ArrowDown: [0, 1, 'bottom'] };
export const isTyping = (t: EventTarget | null) => !!(t as Element | null)?.closest?.('input, textarea, select, [contenteditable="true"], .cm-editor');

/** Enter with a tool in hand puts one down where there is room. */
const PUT: Partial<Record<Tool, (c: Canvas) => void>> = {
  card: (c) => (c.set({ tool: 'select' }), addCard(c, undefined, c.state.paper)),
  write: (c) => (c.set({ tool: 'select' }), addWords(c)),
  shape: (c) => (c.set({ tool: 'select' }), addShape(c)),
  frame: (c) => (c.set({ tool: 'select' }), addFrame(c)),
};
/** The nearest card that way (or to the middle of the window), chosen and brought into view. */
function goTo(c: Canvas, from?: CNode, way?: [number, number, Side]) {
  const at = from ? { x: from.x + from.width / 2, y: from.y + from.height / 2 } : c.view.centre();
  let best: { n: CNode; far: number } | undefined;
  for (const n of c.board!.nodes) {
    if (isInk(n) || n.type === 'group' || n.id === from?.id) continue;
    const [dx, dy] = [n.x + n.width / 2 - at.x, n.y + n.height / 2 - at.y];
    const [along, aside] = way && from ? [dx * way[0] + dy * way[1], Math.abs(dx * way[1] + dy * way[0])] : [Math.hypot(dx, dy), 0];
    if (along <= 0 && from) continue;
    const far = along + aside * 2;
    if (!best || far < best.far) best = { n, far };
  }
  if (!best) return;
  const { n } = best;
  c.choose([n.id]);
  const s = c.view.seen();
  if (n.x < s.x || n.y < s.y || n.x + n.width > s.x + s.width || n.y + n.height > s.y + s.height) c.view.set((v) => ({ ...v, x: c.view.size.width / 2 - (n.x + n.width / 2) * v.k, y: c.view.size.height / 2 - (n.y + n.height / 2) * v.k }), true);
}

/** The next one along, ready to write in. */
const next = (c: Canvas, op: BoardOp, n: CNode) => {
  c.change(op);
  write(c, c.node(n.id)!);
};

export function onKey(c: Canvas, e: KeyboardEvent<HTMLElement>) {
  // A slip lying over the canvas has its own keys.
  if (isTyping(e.target) || (e.target as Element).closest('dialog') || !c.board) return;
  const { chosen, tool, presenting } = c.state;
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();
  const nodes = c.board.nodes;
  const one = chosen.size === 1 ? c.node([...chosen][0]) : undefined;
  const own = one && c.canEdit && !isBoundCard(one) && one.type !== 'group' ? one : undefined;
  const arrow = ARROWS[e.key];
  const onPaper = e.target === c.view.surface;
  const run = (() => {
    if (presenting !== null) {
      if (e.key === 'Escape') return () => c.set({ presenting: null });
      const to = arrow ? presenting + arrow[0] + arrow[1] : e.key === ' ' || e.key === 'PageDown' ? presenting + 1 : e.key === 'PageUp' ? presenting - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? Infinity : null;
      return to === null ? undefined : () => present(c, to);
    }
    if (mod && e.altKey) return key === 'c' && one ? () => copyStyle(c) : key === 'v' && c.state.style && chosen.size && c.canEdit ? () => pasteStyle(c) : undefined;
    if (mod) {
      if (key === 'z') return e.shiftKey ? c.redo : c.undo;
      if (key === 'y') return c.redo;
      if (key === 'a') return () => c.choose(nodes.map((n) => n.id));
      if (key === 'd') return () => duplicate(c);
      if (key === 'f') return () => c.set({ finding: c.state.finding ?? { words: '', at: 0 } });
      if (e.code === 'Digit0' || e.code === 'Numpad0') return () => c.view.fit(nodes, true);
    }
    if (key === '=' || key === '+' || e.code === 'NumpadAdd') return () => c.view.zoom(1.25, undefined, undefined, true);
    if (key === '-' || key === '_' || e.code === 'NumpadSubtract') return () => c.view.zoom(0.8, undefined, undefined, true);
    if (e.shiftKey && e.code === 'Digit0') return () => c.view.zoomTo(1);
    if (e.shiftKey && e.code === 'Digit1') return () => c.view.fit(nodes, true);
    if (e.shiftKey && e.code === 'Digit2') return () => c.chosenNodes().length && c.view.fit(c.chosenNodes(), true, 2);
    if (e.key === 'Escape') return () => (tool !== 'select' ? c.setTool('select') : c.set({ chosen: new Set(), thread: null, finding: null }));
    if (mod) return arrow && onPaper ? () => goTo(c, one, arrow) : undefined;
    if (e.key === 'Delete' || e.key === 'Backspace') return chosen.size ? () => remove(c) : undefined;
    if (key === '?') return () => c.set({ slip: 'keys' });
    // From here the keys belong to the paper, not to a button beside it.
    if (!onPaper) return undefined;
    if (e.key === ' ')
      return () => {
        c.space = true;
        c.view.surface!.dataset.space = '';
      };
    if (e.key === 'Tab' && own) {
      if (isSticky(own)) return () => { const n = nextStickyNode(own, nodes, newId, e.shiftKey ? 'left' : 'right'); next(c, { type: 'add-nodes', nodes: [n] }, n); };
      if (isDiagramNode(own, c.board!)) return () => { const m = mindMapChildOp(own, c.board!, newId); next(c, m.op, m.node); };
    }
    if (e.key === 'Enter' && e.shiftKey && own) {
      if (isSticky(own)) return () => { const n = nextStickyNode(own, nodes, newId, 'down'); next(c, { type: 'add-nodes', nodes: [n] }, n); };
      if (isDiagramNode(own, c.board!)) return () => { const m = mindMapSiblingOp(own, c.board!, newId); next(c, m.op, m.node); };
    }
    if (e.key === 'Enter' && tool in PUT && c.canEdit) return () => PUT[tool]!(c);
    if (e.key === 'Enter') return () => (one ? enter(c, one) : goTo(c));

    if (arrow && e.altKey) return own && !isTable(own) ? () => { const m = nextFlowShapeOp(own, nodes, arrow[2], newId); next(c, m.op, m.node); } : undefined;
    if (arrow && chosen.size) {
      const step = (e.shiftKey ? 2 : 1) * (c.state.snap || e.shiftKey ? GRID : 1);
      return () => c.change({ type: 'move-nodes', shifts: c.chosenNodes().filter((n) => !n.nvLocked).map((n) => ({ id: n.id, dx: arrow[0] * step, dy: arrow[1] * step })) });
    }
    if (arrow) return () => { const p = arrowPan(e.key, e.shiftKey, c.view.size); if (p) c.view.pan(p.dx, p.dy, true); };
    if (e.altKey) return undefined;
    if (e.shiftKey) return key === 'l' ? () => c.set({ slip: 'all' }) : key === 'h' && c.canEdit ? () => c.setTool('highlighter') : undefined;
    if (key === 'g') return c.canEdit ? () => addGroup(c) : undefined;
    const to = TOOL_KEYS[key];
    if (!to || (!c.canEdit && to !== 'select' && to !== 'hand')) return undefined;
    return () => {
      if (to === 'card') c.set({ paper: key === 'n' ? '' : c.state.paper || '3' });
      c.setTool(tool === to && to !== 'card' ? 'select' : to);
    };
  })();
  if (!run) return;
  e.preventDefault();
  e.stopPropagation();
  run();
}

export function onKeyUp(c: Canvas, key: string) {
  if (key !== ' ' && key !== 'blur') return;
  c.space = false;
  delete c.view.surface?.dataset.space;
}
