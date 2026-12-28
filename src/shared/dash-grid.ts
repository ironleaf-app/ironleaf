// Pure 12-column dashboard grid engine: clamping, collision pushing (other widgets move out of
// the way), compaction, keyboard moves/resizes, duplicate, remove, and undo/redo history.

import { GRID_COLS, WIDGET_KIND_INFO, newWidgetId, type DashboardWidget } from './dash-widgets';

export interface GridRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function rectsOverlap(a: GridRect, b: GridRect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/** Clamp a widget's geometry to the 12-column grid and its widget kind's minimum size. */
export function clampWidget(widget: DashboardWidget): DashboardWidget {
  const info = WIDGET_KIND_INFO[widget.kind] ?? { minW: 2, minH: 2 };
  const w = Math.max(info.minW, Math.min(GRID_COLS, Math.round(widget.w)));
  const h = Math.max(info.minH, Math.min(20, Math.round(widget.h)));
  const x = Math.max(0, Math.min(GRID_COLS - w, Math.round(widget.x)));
  const y = Math.max(0, Math.round(widget.y));
  return { ...widget, x, y, w, h };
}

/** Sort widgets in natural reading order (top to bottom, left to right). */
export function sortWidgetsReading(widgets: readonly DashboardWidget[]): DashboardWidget[] {
  return [...widgets].sort((a, b) => a.y - b.y || a.x - b.x || a.id.localeCompare(b.id));
}

/**
 * Push colliding widgets downward out of the way of an active/moved widget, cascading smoothly
 * so no two widgets ever overlap.
 */
export function resolveGridCollisions(widgets: readonly DashboardWidget[], pinnedId?: string): DashboardWidget[] {
  const list = widgets.map(clampWidget);
  const byId = new Map(list.map((w) => [w.id, w]));

  // Process the pinned widget first, then every other widget in reading order.
  const queue: string[] = [];
  if (pinnedId && byId.has(pinnedId)) queue.push(pinnedId);
  for (const w of sortWidgetsReading(list)) {
    if (w.id !== pinnedId) queue.push(w.id);
  }

  let changed = true;
  let guard = 0;
  while (changed && guard < 200) {
    changed = false;
    guard++;
    for (let i = 0; i < queue.length; i++) {
      const a = byId.get(queue[i])!;
      for (let j = i + 1; j < queue.length; j++) {
        const b = byId.get(queue[j])!;
        if (rectsOverlap(a, b)) {
          // Move b below a (unless b is pinned, in which case move a below b).
          if (b.id === pinnedId) {
            byId.set(a.id, { ...a, y: b.y + b.h });
          } else {
            byId.set(b.id, { ...b, y: a.y + a.h });
          }
          changed = true;
        }
      }
    }
  }

  // Keep original array order with updated coordinates for stable React keys/transitions.
  return widgets.map((w) => byId.get(w.id)!);
}

/**
 * Gently compact vertical gaps by floating widgets upward when nothing blocks them above,
 * except for an optionally pinned widget (kept where the user just placed it).
 */
export function compactGridVertical(widgets: readonly DashboardWidget[], pinnedId?: string): DashboardWidget[] {
  const resolved = resolveGridCollisions(widgets, pinnedId);
  const placed: DashboardWidget[] = [];
  const ordered = sortWidgetsReading(resolved);

  // If a widget is pinned, place it first so others flow around it.
  const pinned = pinnedId ? ordered.find((w) => w.id === pinnedId) : undefined;
  if (pinned) placed.push(pinned);

  for (const w of ordered) {
    if (w.id === pinnedId) continue;
    let y = w.y;
    while (y > 0) {
      const candidate = { ...w, y: y - 1 };
      if (placed.some((other) => rectsOverlap(candidate, other))) break;
      y--;
    }
    placed.push({ ...w, y });
  }

  const byId = new Map(placed.map((w) => [w.id, w]));
  return widgets.map((w) => byId.get(w.id)!);
}

/** Move a widget to (x, y), clamping to the 12-column grid and pushing others out of the way. */
export function moveWidget(widgets: readonly DashboardWidget[], id: string, nextX: number, nextY: number): DashboardWidget[] {
  const moved = widgets.map((w) => (w.id === id ? clampWidget({ ...w, x: nextX, y: nextY }) : w));
  return compactGridVertical(resolveGridCollisions(moved, id), id);
}

/** Resize a widget to (w, h), clamping to its min size and 12 columns, pushing others out of the way. */
export function resizeWidget(widgets: readonly DashboardWidget[], id: string, nextW: number, nextH: number): DashboardWidget[] {
  const resized = widgets.map((w) => {
    if (w.id !== id) return w;
    const info = WIDGET_KIND_INFO[w.kind] ?? { minW: 2, minH: 2 };
    const clampedW = Math.max(info.minW, Math.min(GRID_COLS - w.x, Math.round(nextW)));
    const clampedH = Math.max(info.minH, Math.min(20, Math.round(nextH)));
    return { ...w, w: clampedW, h: clampedH };
  });
  return compactGridVertical(resolveGridCollisions(resized, id), id);
}

/** Keyboard edit helper: arrow keys move by 1 grid cell; Shift+arrows resize by 1 grid cell. */
export function nudgeWidgetByKey(
  widgets: readonly DashboardWidget[],
  id: string,
  key: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown',
  shiftKey: boolean,
): DashboardWidget[] {
  const target = widgets.find((w) => w.id === id);
  if (!target) return [...widgets];
  const dx = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0;
  const dy = key === 'ArrowUp' ? -1 : key === 'ArrowDown' ? 1 : 0;
  if (shiftKey) {
    return resizeWidget(widgets, id, target.w + dx, target.h + dy);
  }
  return moveWidget(widgets, id, target.x + dx, target.y + dy);
}

/** Find the first open spot on the 12-column grid that fits (w, h) cleanly without overlapping. */
export function findOpenSpot(widgets: readonly DashboardWidget[], w: number, h: number): { x: number; y: number } {
  const maxY = widgets.reduce((bottom, item) => Math.max(bottom, item.y + item.h), 0);
  const clampedW = Math.max(1, Math.min(GRID_COLS, w));
  for (let y = 0; y <= maxY; y++) {
    for (let x = 0; x <= GRID_COLS - clampedW; x++) {
      const candidate: GridRect = { x, y, w: clampedW, h };
      if (!widgets.some((other) => rectsOverlap(candidate, other))) {
        return { x, y };
      }
    }
  }
  return { x: 0, y: maxY };
}

/** Add a new widget into the first free slot on the grid. */
export function addWidgetToGrid(widgets: readonly DashboardWidget[], widget: DashboardWidget): DashboardWidget[] {
  const clean = clampWidget(widget);
  const spot = findOpenSpot(widgets, clean.w, clean.h);
  return [...widgets, { ...clean, x: spot.x, y: spot.y }];
}

/** Duplicate a widget right beside or under the original, pushing others cleanly if needed. */
export function duplicateWidgetInGrid(widgets: readonly DashboardWidget[], id: string): { widgets: DashboardWidget[]; created: DashboardWidget | null } {
  const source = widgets.find((w) => w.id === id);
  if (!source) return { widgets: [...widgets], created: null };
  const copyBase: DashboardWidget = {
    ...structuredClone(source),
    id: newWidgetId(),
    title: `${source.title} (copy)`,
  };
  // Try directly to the right if it fits on the same row, otherwise directly underneath.
  const canRight = source.x + source.w + source.w <= GRID_COLS;
  const wantX = canRight ? source.x + source.w : source.x;
  const wantY = canRight ? source.y : source.y + source.h;
  const created = clampWidget({ ...copyBase, x: wantX, y: wantY });
  const next = compactGridVertical(resolveGridCollisions([...widgets, created], created.id), created.id);
  return { widgets: next, created: next.find((w) => w.id === created.id) ?? created };
}

/** Remove a widget and gently compact vertical gaps. */
export function removeWidgetFromGrid(widgets: readonly DashboardWidget[], id: string): DashboardWidget[] {
  return compactGridVertical(widgets.filter((w) => w.id !== id));
}

/** Total rows currently occupied on the grid. */
export function gridRowCount(widgets: readonly DashboardWidget[]): number {
  return widgets.reduce((bottom, w) => Math.max(bottom, w.y + w.h), 0);
}

// ── Undo / Redo stack ───────────────────────────────────────────────────────────────────────────────────────────────

export interface DashHistory<T> {
  past: T[];
  present: T;
  future: T[];
}

const MAX_HISTORY = 60;

export function createHistory<T>(initial: T): DashHistory<T> {
  return { past: [], present: initial, future: [] };
}

export function pushHistory<T>(history: DashHistory<T>, next: T): DashHistory<T> {
  const past = [...history.past, history.present].slice(-MAX_HISTORY);
  return { past, present: next, future: [] };
}

export function undoHistory<T>(history: DashHistory<T>): DashHistory<T> {
  if (!history.past.length) return history;
  const previous = history.past[history.past.length - 1];
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future].slice(0, MAX_HISTORY),
  };
}

export function redoHistory<T>(history: DashHistory<T>): DashHistory<T> {
  if (!history.future.length) return history;
  const [next, ...rest] = history.future;
  return {
    past: [...history.past, history.present].slice(-MAX_HISTORY),
    present: next,
    future: rest,
  };
}
