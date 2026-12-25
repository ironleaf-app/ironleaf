// The hands on the paper: press, drag, draw, rub out, stretch, turn, join, choose with a box, and two fingers at once.
// Each follows one pointer from its press to its let-go, and can be called off (a pinch arriving, another tool taken up).

import type { PointerEvent as Press } from 'react';
import { bounds, facing, INK_MIN, intersects, MIN_H, MIN_W, resizeRect, scaleInto, snapGrid, snapMove, type Handle, type Rect, type Side } from '../../../views/canvas/geometry';
import { inkHitsAlong, inkShape, isInk, rescaleInk, smoothPoint, strokeNode, type InkPoint } from '../../../views/canvas/ink';
import { pinchView, wheelIntent } from '../../../views/canvas/navigation';
import { boardMeta, commentsInsideFrame, isShape, nodesInsideFrame } from '../../../views/canvas/whiteboard/model';
import { applyChange } from '../../../views/canvas/whiteboard/ops';
import { SHAPE_BY_KIND } from '../../../views/canvas/whiteboard/shapes';
import { isImage } from '../../../lib/resolve';
import { openMenu } from '../../../components/Menu';
import { addCard, addFrame, addJoined, addShape, addWords, arrow, clones } from './adding';
import type { Canvas } from './board';
import { inkOf, locked, newId, paperOf, portOf, type CNode, type Point } from './look';
import { isBoundCard, settleColumns } from './projects';

/** What the hands need of a sheet: where its paper lies, and what the pointer is doing on it. */
export type OnPaper = Pick<Canvas, 'view' | 'gesture'>;
type Follow = { move(e: PointerEvent): void; end(kept: boolean, e?: PointerEvent): void };

export function follow(c: OnPaper, e: Press, el: HTMLElement, on: Follow) {
  c.gesture?.cancel();
  const id = e.pointerId;
  const room = c.view.surface!.parentElement!;
  try {
    el.setPointerCapture(id);
  } catch {
    // The pointer had already gone.
  }
  const stop = (kept: boolean, ev?: PointerEvent) => {
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', up);
    el.removeEventListener('pointercancel', lost);
    if (c.gesture === mine) c.gesture = null;
    delete room.dataset.busy;
    on.end(kept, ev);
  };
  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return;
    // The slip beside the chosen thing keeps out of the way until the hand is still.
    if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) >= 3) room.dataset.busy = '';
    on.move(ev);
  };
  const up = (ev: PointerEvent) => ev.pointerId === id && stop(true, ev);
  const lost = (ev: PointerEvent) => ev.pointerId === id && stop(false, ev);
  const mine = { cancel: () => stop(false) };
  c.gesture = mine;
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', lost);
}

/** The card or line under something in the page. */
export const thingAt = (c: Canvas, t: EventTarget | null) => {
  const id = (t as Element | null)?.closest?.<HTMLElement>('[data-id]')?.dataset.id;
  return { node: c.node(id), edge: id ? c.board?.edges.find((e) => e.id === id) : undefined };
};
const LIVE = 'button, a, input, textarea, select, audio, video, .cm-editor';

/** A press anywhere on the paper. */
export function press(c: Canvas, e: Press<HTMLElement>, live: SVGPathElement | null, ring: HTMLElement | null) {
  const { tool } = c.state;
  if (e.button === 1 || (e.button === 0 && (c.space || tool === 'hand' || c.state.presenting !== null))) {
    e.preventDefault();
    c.focus();
    return pan(c, e);
  }
  if (e.button !== 0 || (e.target as Element).closest(LIVE)) return;
  const { node, edge } = thingAt(c, e.target);
  if (c.state.editing && c.state.editing.id === node?.id) return;
  const at = c.view.toWorld(e.clientX, e.clientY);
  c.focus();
  if (c.canEdit) {
    if (tool === 'pen' || tool === 'highlighter') return ink(c, e, live);
    if (tool === 'eraser') return rub(c, e, ring);
    if (tool === 'line') return node && !isInk(node) ? join(c, e, node, facing(node, at)) : pan(c, e);
    if (tool === 'comment') {
      e.preventDefault();
      c.setTool('select');
      return c.set({ thread: { nodeId: node?.id, x: Math.round(at.x), y: Math.round(at.y) } });
    }
    if (tool === 'card' || tool === 'write') {
      e.preventDefault();
      c.set({ tool: 'select' });
      return void (tool === 'card' ? addCard(c, at, c.state.paper) : addWords(c, at));
    }
    if (tool === 'shape' || tool === 'frame') return drawBox(c, e, tool);
  }
  c.flush();
  if (edge) return c.choose([edge.id]);
  // The empty inside of a group is paper: it moves by its name, or once it is chosen.
  if (node && (node.type !== 'group' || c.state.chosen.has(node.id) || (e.target as Element).closest('[data-name]'))) return drag(c, e, node);
  if (e.shiftKey || e.ctrlKey || e.metaKey) return chooseBox(c, e);
  pan(c, e, () => c.set({ chosen: new Set(node ? [node.id] : []), thread: null }));
}

/** The paper follows the pointer. A press that doesn't move is a click. */
export function pan(c: OnPaper, e: Press, click?: () => void) {
  const from = c.view.at;
  let moved = false;
  c.view.halt();
  c.view.surface!.dataset.held = '';
  follow(c, e, c.view.surface!, {
    move(ev) {
      const dx = ev.clientX - e.clientX;
      const dy = ev.clientY - e.clientY;
      moved ||= Math.hypot(dx, dy) >= 3;
      if (moved) c.view.set({ ...from, x: from.x + dx, y: from.y + dy });
    },
    end(kept) {
      delete c.view.surface?.dataset.held;
      if (kept && !moved) click?.();
    },
  });
}

/** Cards to line up with: those in the window that aren't moving. */
const others = (c: Canvas, moving: Set<string>) => {
  const seen = c.view.seen(0.2);
  return c.board!.nodes.filter((n) => !moving.has(n.id) && !isInk(n) && intersects(n, seen));
};

function drag(c: Canvas, e: Press, node: CNode) {
  const base = c.board!;
  const before = c.state.chosen;
  const more = e.shiftKey || e.ctrlKey || e.metaKey;
  let chosen = before.has(node.id) ? (more ? new Set([...before].filter((id) => id !== node.id)) : before) : new Set(more ? [...before, node.id] : [node.id]);
  c.set({ chosen, thread: null });
  if (!c.canEdit) return;
  // Alt and drag: copies come away, the originals stay.
  let from = base;
  if (e.altKey && !isBoundCard(node)) {
    const ids = new Set([...chosen].filter((id) => !locked(c.node(id))));
    for (const id of [...ids]) if (c.node(id)?.type === 'group') for (const n of nodesInsideFrame(base.nodes, c.node(id)!)) if (!locked(n)) ids.add(n.id);
    const made = clones(c, base.nodes.filter((n) => ids.has(n.id)), base.edges, 0);
    if (made.nodes.length) {
      from = applyChange(base, { type: 'batch', ops: [{ type: 'add-nodes', nodes: made.nodes }, { type: 'add-edges', edges: made.edges }] });
      chosen = new Set(made.nodes.map((n) => n.id));
    }
  }
  const copied = from !== base;
  const byId = new Map(from.nodes.map((n) => [n.id, n]));
  // A frame or group carries what is inside it, comments too. Locked things stay put.
  const ids = new Set([...chosen].filter((id) => byId.has(id) && !locked(byId.get(id))));
  const notes = new Set<string>();
  for (const id of [...ids]) {
    const g = byId.get(id)!;
    if (g.type !== 'group') continue;
    for (const n of nodesInsideFrame(from.nodes, g)) if (!locked(n)) ids.add(n.id);
    for (const n of commentsInsideFrame(boardMeta(from).comments ?? [], g)) notes.add(n.id);
  }
  if (!ids.size) return;
  const start = c.view.toWorld(e.clientX, e.clientY);
  const box = bounds(from.nodes.filter((n) => ids.has(n.id)));
  const near = others(c, ids);
  let moved = false;
  const back = () => {
    c.set({ chosen: before, guides: [] });
    c.show(base);
  };
  follow(c, e, e.target as HTMLElement, {
    move(ev) {
      const p = c.view.toWorld(ev.clientX, ev.clientY);
      const dx = p.x - start.x;
      const dy = p.y - start.y;
      if (!moved && Math.hypot(dx, dy) * c.view.at.k < 3) return;
      if (!moved && copied) c.choose(chosen);
      moved = true;
      const s = ev.altKey && !copied ? { dx: Math.round(dx), dy: Math.round(dy), guides: [] } : snapMove(box, dx, dy, near, 6 / c.view.at.k, c.state.snap);
      const by = (id: string) => ({ id, dx: s.dx, dy: s.dy });
      c.show(applyChange(from, { type: 'move-nodes', shifts: [...ids].map(by), commentShifts: [...notes].map(by) }));
      if (s.guides.length || c.state.guides.length) c.set({ guides: s.guides });
    },
    end(kept) {
      if (!kept) return back();
      c.set({ guides: [] });
      if (!moved) return;
      const final = { ...c.board! };
      void settleColumns(c, from, final, ids).then((ok) => (ok ? c.commit(final, true, base) : c.commit(base, false)));
    },
  });
}

export function stretch(c: Canvas, e: Press<HTMLElement>, handle: Handle) {
  const base = c.board;
  const these = c.chosenNodes().filter((n) => !locked(n));
  if (!base || !these.length || e.button !== 0) return;
  e.stopPropagation();
  const one = these.length === 1 && !isInk(these[0]) ? these[0] : null;
  const start = c.view.toWorld(e.clientX, e.clientY);
  const box = one ? { x: one.x, y: one.y, width: one.width, height: one.height } : bounds(these);
  const near = others(c, new Set(these.map((n) => n.id)));
  const picture = one?.type === 'file' && isImage(one.file ?? '');
  const least = one?.type === 'group' ? [160, 100] : these.every(isInk) ? [INK_MIN, INK_MIN] : [MIN_W, MIN_H];
  follow(c, e, e.currentTarget, {
    move(ev) {
      const p = c.view.toWorld(ev.clientX, ev.clientY);
      const { rect, guides } = resizeRect(box, handle, p.x - start.x, p.y - start.y, { keepRatio: ev.shiftKey !== picture, grid: c.state.snap && !ev.altKey, others: ev.altKey ? [] : near, threshold: 6 / c.view.at.k, minW: least[0], minH: least[1] });
      const sized = new Map((one ? [{ ...one, ...rect }] : scaleInto(these, box, rect, isInk)).map((n) => [n.id, isInk(n) ? rescaleInk(these.find((m) => m.id === n.id)!, n) : n]));
      c.show({ ...base, nodes: base.nodes.map((n) => sized.get(n.id) ?? n) });
      c.set({ guides });
    },
    end(kept) {
      c.set({ guides: [] });
      if (!kept) c.show(base);
      else if (c.board !== base) c.commit(c.board!, true, base);
    },
  });
}

/** Turns one card about its middle; Shift goes in steps of 15 degrees. */
export function turn(c: Canvas, e: Press<HTMLElement>, node: CNode) {
  const base = c.board!;
  e.stopPropagation();
  follow(c, e, e.currentTarget, {
    move(ev) {
      const p = c.view.toWorld(ev.clientX, ev.clientY);
      const raw = (Math.atan2(p.y - node.y - node.height / 2, p.x - node.x - node.width / 2) * 180) / Math.PI + 450;
      const deg = (ev.shiftKey ? Math.round(raw / 15) * 15 : Math.round(raw)) % 360;
      c.show(applyChange(base, { type: 'update-nodes', patches: [{ id: node.id, ironleaf: { rotation: deg || undefined } }] }));
    },
    end: (kept) => (kept && c.board !== base ? c.commit(c.board!, true, base) : c.show(base)),
  });
}

/** An arrow drawn from a card: let go on another to join them, or on bare paper to make what comes next. */
export function join(c: Canvas, e: Press<HTMLElement>, node: CNode, side: Side) {
  e.stopPropagation();
  const from = portOf(node, side);
  c.set({ linking: { from: node.id, side, to: from } });
  follow(c, e, c.view.surface!, {
    move: (ev) => c.set({ linking: { from: node.id, side, to: c.view.toWorld(ev.clientX, ev.clientY) } }),
    end(kept, ev) {
      c.set({ linking: null });
      if (!kept || !ev || !c.board) return;
      if (c.state.tool === 'line') c.set({ tool: 'select' });
      const p = c.view.toWorld(ev.clientX, ev.clientY);
      const under = c.board.nodes.filter((n) => n.id !== node.id && !isInk(n) && p.x >= n.x && p.x <= n.x + n.width && p.y >= n.y && p.y <= n.y + n.height);
      const hit = under.findLast((n) => n.type !== 'group') ?? under.at(-1);
      const far = Math.hypot(p.x - from.x, p.y - from.y);
      if (hit) {
        const edge = arrow(node, side, hit);
        c.change({ type: 'add-edges', edges: [edge] });
        c.choose([edge.id]);
      } else if (isShape(node) && (far > 30 || far <= 12)) {
        // From a shape comes the next one like it: where the arrow ended, or (a click) one step along.
        const out = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] }[side];
        void addJoined(c, node, side, far > 30 ? p : { x: node.x + node.width / 2 + out[0] * (node.width + 80), y: node.y + node.height / 2 + out[1] * (node.height + 80) }, 'shape');
      } else if (far > 40)
        openMenu(ev, [
          { heading: 'Joined to it' },
          { label: 'Card', icon: 'text', run: () => void addJoined(c, node, side, p, 'text') },
          { label: 'Sticky', icon: 'notes', run: () => void addJoined(c, node, side, p, 'sticky') },
          { label: 'Shape', icon: 'diagram', run: () => void addJoined(c, node, side, p, 'shape') },
          { label: 'Note…', icon: 'filePlus', run: () => void addJoined(c, node, side, p, 'note') },
          { label: 'Picture or file…', icon: 'image', run: () => void addJoined(c, node, side, p, 'media') },
          { label: 'Web link…', icon: 'link', run: () => void addJoined(c, node, side, p, 'link') },
        ]);
    },
  });
}

const boxOf = (a: Point, b: Point): Rect => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) });

/** A box that chooses what it touches; a group only when it is all inside. */
function chooseBox(c: Canvas, e: Press) {
  const from = c.view.toWorld(e.clientX, e.clientY);
  const keep = c.state.chosen;
  follow(c, e, c.view.surface!, {
    move(ev) {
      const r = boxOf(from, c.view.toWorld(ev.clientX, ev.clientY));
      const hits = c.board!.nodes.filter((n) => (n.type === 'group' ? n.x >= r.x && n.y >= r.y && n.x + n.width <= r.x + r.width && n.y + n.height <= r.y + r.height : intersects(n, r)));
      c.set({ box: { kind: 'choose', ...r }, chosen: new Set([...keep, ...hits.map((n) => n.id)]) });
    },
    end: () => c.set({ box: null }),
  });
}

/** A shape or a frame drawn to size (Shift keeps it square); a click puts down the usual one. */
function drawBox(c: Canvas, e: Press, kind: 'shape' | 'frame') {
  const from = c.view.toWorld(e.clientX, e.clientY);
  let r: Rect = { ...from, width: 0, height: 0 };
  e.preventDefault();
  follow(c, e, c.view.surface!, {
    move(ev) {
      const p = c.view.toWorld(ev.clientX, ev.clientY);
      const side = Math.max(Math.abs(p.x - from.x), Math.abs(p.y - from.y));
      r = boxOf(from, ev.shiftKey ? { x: from.x + Math.sign(p.x - from.x || 1) * side, y: from.y + Math.sign(p.y - from.y || 1) * side } : p);
      c.set({ box: { kind, ...r } });
    },
    end(kept) {
      c.set({ box: null });
      if (!kept) return;
      c.set({ tool: 'select' });
      const drawn = r.width >= 24 && r.height >= 24;
      if (kind === 'shape') addShape(c, c.state.shape, drawn ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : from, drawn ? { width: Math.round(r.width), height: Math.round(r.height) } : SHAPE_BY_KIND[c.state.shape].defaultSize);
      else addFrame(c, drawn ? { x: snapGrid(r.x, c.state.snap), y: snapGrid(r.y, c.state.snap), width: Math.round(r.width), height: Math.round(r.height) } : { x: snapGrid(from.x - 320, c.state.snap), y: snapGrid(from.y - 210, c.state.snap), width: 640, height: 420 });
    },
  });
}

// ── Ink ──

/** Once a pen has touched the screen a finger moves the paper instead of drawing (the hand rests there). */
let penSeen = false;
export const isPalm = (e: Press) => ((penSeen ||= e.pointerType === 'pen'), penSeen && e.pointerType === 'touch');

/** The line follows the pointer, smoothed, written straight to the page; let go and it is one stroke on the canvas. */
function ink(c: Canvas, e: Press, live: SVGPathElement | null) {
  if (isPalm(e)) return c.gesture ? undefined : pan(c, e);
  e.preventDefault();
  const tool = c.state.tool === 'highlighter' ? 'highlighter' : 'pen';
  const { colour, size } = tool === 'pen' ? c.state.pen : c.state.marker;
  const points: InkPoint[] = [];
  let last: InkPoint | undefined;
  let frame = 0;
  const add = (ev: { clientX: number; clientY: number; pressure: number }) => {
    const p = c.view.toWorld(ev.clientX, ev.clientY);
    last = e.pointerType === 'pen' ? [p.x, p.y, ev.pressure || 0.5] : [p.x, p.y];
    const was = points.at(-1);
    if (!was || Math.hypot(last[0] - was[0], last[1] - was[1]) >= 0.75 / c.view.at.k) points.push(smoothPoint(was, last));
  };
  const draw = () => {
    frame = 0;
    live?.setAttribute('d', inkShape({ tool, size, points }).d);
  };
  if (live) {
    live.dataset.tool = tool;
    live.style.setProperty('--ink-now', (tool === 'pen' ? inkOf(colour) : paperOf(colour)) ?? 'var(--draw-ink)');
    live.setAttribute('stroke-width', String(tool === 'pen' ? 0 : size));
  }
  add(e);
  draw();
  follow(c, e, c.view.surface!, {
    move(ev) {
      // Every point the pointer passed through since the last event: a fast pen gives several a frame.
      const all = ev.getCoalescedEvents?.() ?? [];
      for (const p of all.length ? all : [ev]) add(p);
      frame ||= requestAnimationFrame(draw);
    },
    end(kept) {
      cancelAnimationFrame(frame);
      live?.removeAttribute('d');
      if (!kept) return;
      // It ends where the pen lifted: the smoothing trails a little behind.
      const tail = points.at(-1);
      if (last && tail && (last[0] !== tail[0] || last[1] !== tail[1])) points.push(last);
      const node = strokeNode(newId(), tool, size, points, colour);
      if (node) c.change({ type: 'add-nodes', nodes: [node] });
    },
  });
}

/** The ring that shows what the rubber will touch. */
export function placeRing(c: OnPaper, ring: HTMLElement | null, e: { clientX: number; clientY: number }) {
  const r = c.view.surface?.getBoundingClientRect();
  if (!ring || !r) return;
  ring.style.transform = `translate(${e.clientX - r.left}px, ${e.clientY - r.top}px)`;
  ring.hidden = false;
}
/** Every stroke it passes over goes, locked ones stay; one Undo brings them all back. */
function rub(c: Canvas, e: Press, ring: HTMLElement | null) {
  const base = c.board!;
  let from = c.view.toWorld(e.clientX, e.clientY);
  const over = (p: Point) => {
    const hits = inkHitsAlong(c.board!.nodes.filter((n) => isInk(n) && !locked(n)), from, p, 10 / c.view.at.k);
    from = p;
    if (hits.length) c.show(applyChange(c.board!, { type: 'remove-nodes', ids: hits }));
  };
  over(from);
  follow(c, e, c.view.surface!, {
    move(ev) {
      placeRing(c, ring, ev);
      over(c.view.toWorld(ev.clientX, ev.clientY));
    },
    end(kept) {
      if (c.board === base) return;
      if (kept) c.commit(c.board!, true, base);
      else c.show(base);
    },
  });
}

// ── The wheel, and two fingers ──

/** Two fingers or a wheel move the paper, with Ctrl (or a pinch) they zoom; the chosen card scrolls first. */
export function wheel(c: OnPaper, e: WheelEvent) {
  const box = (e.target as Element).closest?.('.cv-card[data-on] .cv-in, .cm-scroller');
  if (box && !e.ctrlKey && !e.metaKey && Math.abs(e.deltaY) > Math.abs(e.deltaX) && (e.deltaY > 0 ? box.scrollHeight - box.clientHeight - box.scrollTop : box.scrollTop) > 1) return;
  const w = wheelIntent(e);
  if (w.kind === 'zoom') c.view.zoom(w.factor, e.clientX, e.clientY, w.step);
  else c.view.pan(-w.dx, -w.dy);
}

export function twoFingers(c: OnPaper, el: HTMLElement): () => void {
  const fingers = new Map<number, Point>();
  let pinch: { from: typeof c.view.at; a: Point; b: Point; ids: number[] } | null = null;
  const local = (e: PointerEvent) => {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const down = (e: PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    fingers.set(e.pointerId, local(e));
    if (fingers.size < 2) return;
    e.stopPropagation();
    e.preventDefault();
    if (pinch) return;
    c.gesture?.cancel();
    c.view.halt();
    const [[ia, a], [ib, b]] = [...fingers];
    pinch = { from: c.view.at, a, b, ids: [ia, ib] };
  };
  const move = (e: PointerEvent) => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, local(e));
    const [a, b] = pinch?.ids.map((id) => fingers.get(id)) ?? [];
    if (pinch && a && b) c.view.set(pinchView(pinch.from, pinch.a, pinch.b, a, b));
  };
  const up = (e: PointerEvent) => {
    fingers.delete(e.pointerId);
    if (pinch?.ids.includes(e.pointerId)) pinch = null;
  };
  const all = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up } as const;
  for (const [name, fn] of Object.entries(all)) el.addEventListener(name, fn as EventListener, true);
  return () => {
    for (const [name, fn] of Object.entries(all)) el.removeEventListener(name, fn as EventListener, true);
  };
}
