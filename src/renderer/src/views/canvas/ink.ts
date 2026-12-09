// Ink on a canvas (3.1, plan items #17 and #28): pen, highlighter and eraser strokes drawn straight on the board, kept
// pure here (tests/canvas-ink.test.mjs).
//
// A stroke is one node of our own type in the .canvas file. The open format allows node types it doesn't name, so the
// file stays valid for other readers: the standard keys (id, type, x, y, width, height, and color for the colour
// presets) are kept as every node has them, and the stroke itself sits in one key of our own, `nvInk`, with its points
// relative to the node's box. A reader that doesn't know strokes sees a plain box it can skip or show as empty.
//
//   { "id": "…", "type": "nv-ink", "x": 120, "y": 80, "width": 210, "height": 64, "color": "5",
//     "nvInk": { "tool": "pen", "size": 4, "points": [[6, 30, 0.4], [18, 22, 0.6], …] } }
//
// Points are [x, y] (mouse, touch) or [x, y, pressure] (a pen that reports it), rounded to a tenth of a pixel.

import type { CanvasNode } from '../../../../shared/project-canvas';
import { strokeOutline } from '../../../../shared/drawing';

export const INK_TYPE = 'nv-ink';
export type InkTool = 'pen' | 'highlighter';
export type InkPoint = [number, number] | [number, number, number];
export interface InkData {
  tool: InkTool;
  /** The stroke's width in board pixels. */
  size: number;
  points: InkPoint[];
}

export const PEN_SIZES = [2, 4, 8] as const;
export const HIGHLIGHT_SIZES = [14, 24] as const;
/** The highlighter's own colour unless the person picks another (the canvas preset for yellow). */
export const HIGHLIGHT_COLOUR = '3';
/** Room around the line inside its box, so a box never cuts a round end off. */
const pad = (size: number) => Math.ceil(size / 2 + 2);
const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;

export const isInk = (n: { type?: unknown } | null | undefined): boolean => !!n && n.type === INK_TYPE;

/** The most points a stroke is read with. */
export const INK_MAX_POINTS = 20_000;

/** A stroke's data as read from the file, checked; null when it isn't usable (the node is then left as it is). */
export function inkData(n: CanvasNode | null | undefined): InkData | null {
  if (!n || !isInk(n)) return null;
  const raw = (n as { nvInk?: unknown }).nvInk as Partial<InkData> | undefined;
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.points)) return null;
  // At most so many points (3.1, 10 Dec 2026): a drawn line has hundreds once simplified; a file holding millions
  // would hold the window up every time the board opened.
  const points = raw.points.slice(0, INK_MAX_POINTS).filter((p): p is InkPoint => Array.isArray(p) && (p.length === 2 || p.length === 3) && p.every((v) => typeof v === 'number' && Number.isFinite(v)));
  if (!points.length) return null;
  const size = typeof raw.size === 'number' && raw.size > 0 && raw.size < 200 ? raw.size : 4;
  return { tool: raw.tool === 'highlighter' ? 'highlighter' : 'pen', size, points };
}

/** One step of smoothing while the pen moves: the kept point eases toward the pointer (`t` of the way), so a shaky hand
 * draws a calm line without the line lagging far behind. Pressure eases the same way. */
export function smoothPoint(last: InkPoint | undefined, raw: InkPoint, t = 0.55): InkPoint {
  if (!last) return raw;
  const x = last[0] + (raw[0] - last[0]) * t;
  const y = last[1] + (raw[1] - last[1]) * t;
  if (raw.length === 3) return [x, y, (last[2] ?? raw[2]) + (raw[2] - (last[2] ?? raw[2])) * t];
  return [x, y];
}

function segDist(px: number, py: number, a: InkPoint, b: InkPoint): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / len)) : 0;
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
}

/** Fewer points for the same line (Ramer–Douglas–Peucker): any point within `tolerance` of the line between the
 * points kept either side of it goes. The ends always stay; pressure stays with the points kept. */
export function simplify(points: InkPoint[], tolerance = 0.6): InkPoint[] {
  if (points.length < 3) return points.slice();
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let far = -1;
    let best = tolerance;
    for (let i = a + 1; i < b; i++) {
      const d = segDist(points[i][0], points[i][1], points[a], points[b]);
      // A pen's pressure that changes a lot is worth a point too (the width shows it).
      const pa = points[a][2];
      const pb = points[b][2];
      const pi = points[i][2];
      const pd = pa !== undefined && pb !== undefined && pi !== undefined ? Math.abs(pi - (pa + (pb - pa) * ((i - a) / (b - a)))) * 8 : 0;
      if (Math.max(d, pd) > best) {
        best = Math.max(d, pd);
        far = i;
      }
    }
    if (far > 0) {
      keep[far] = 1;
      stack.push([a, far], [far, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** A finished stroke as a node: simplified, its box drawn round it, its points relative to the box. */
export function strokeNode(id: string, tool: InkTool, size: number, absolute: InkPoint[], color?: string): CanvasNode | null {
  if (!absolute.length) return null;
  const pts = simplify(absolute, Math.max(0.35, size * 0.12));
  const p = pad(size);
  const xs = pts.map((q) => q[0]);
  const ys = pts.map((q) => q[1]);
  const x = Math.floor(Math.min(...xs) - p);
  const y = Math.floor(Math.min(...ys) - p);
  const width = Math.ceil(Math.max(...xs) + p) - x;
  const height = Math.ceil(Math.max(...ys) + p) - y;
  const points = pts.map((q) => (q.length === 3 ? [r1(q[0] - x), r1(q[1] - y), r2(q[2])] : [r1(q[0] - x), r1(q[1] - y)]) as InkPoint);
  const node: CanvasNode = { id, type: INK_TYPE as CanvasNode['type'], x, y, width, height, nvInk: { tool, size, points } };
  if (color) node.color = color;
  return node;
}

/** A stroke's points on the board. */
export function absolutePoints(n: CanvasNode): InkPoint[] {
  const d = inkData(n);
  if (!d) return [];
  return d.points.map((q) => (q.length === 3 ? [q[0] + n.x, q[1] + n.y, q[2]] : [q[0] + n.x, q[1] + n.y]) as InkPoint);
}

/** Does the eraser (a circle of `radius` at x, y on the board) touch this stroke? */
export function inkHit(n: CanvasNode, x: number, y: number, radius: number): boolean {
  const d = inkData(n);
  if (!d) return false;
  const reach = radius + d.size / 2;
  if (x < n.x - reach || y < n.y - reach || x > n.x + n.width + reach || y > n.y + n.height + reach) return false;
  const lx = x - n.x;
  const ly = y - n.y;
  if (d.points.length === 1) return Math.hypot(lx - d.points[0][0], ly - d.points[0][1]) <= reach;
  for (let i = 1; i < d.points.length; i++) if (segDist(lx, ly, d.points[i - 1], d.points[i]) <= reach) return true;
  return false;
}

/** The strokes an eraser's sweep (from a to b) touches, so a fast sweep misses nothing between two pointer events. */
export function inkHitsAlong(nodes: CanvasNode[], a: { x: number; y: number }, b: { x: number; y: number }, radius: number): string[] {
  const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / Math.max(1, radius)));
  const hits: string[] = [];
  for (const n of nodes) {
    if (!isInk(n)) continue;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      if (inkHit(n, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, radius)) {
        hits.push(n.id);
        break;
      }
    }
  }
  return hits;
}

/** A stroke given a new box (resizing it, or several cards at once): its points stretched to fit, its width kept. */
export function rescaleInk(n: CanvasNode, to: { x: number; y: number; width: number; height: number }): CanvasNode {
  const d = inkData(n);
  if (!d || (to.width === n.width && to.height === n.height)) return { ...n, x: to.x, y: to.y };
  const p = pad(d.size);
  // The line's own extent inside the box (the padding stays padding).
  const sx = Math.max(0.01, to.width - 2 * p) / Math.max(1, n.width - 2 * p);
  const sy = Math.max(0.01, to.height - 2 * p) / Math.max(1, n.height - 2 * p);
  const points = d.points.map((q) => {
    const x = r1(p + (q[0] - p) * sx);
    const y = r1(p + (q[1] - p) * sy);
    return (q.length === 3 ? [x, y, q[2]] : [x, y]) as InkPoint;
  });
  return { ...n, x: to.x, y: to.y, width: to.width, height: to.height, nvInk: { ...d, points } };
}

const fmt = (n: number) => String(Math.round(n * 10) / 10);

/** A smooth line through the points (quadratic curves through the midpoints), for the highlighter and the hit area. */
export function centreLine(points: InkPoint[]): string {
  if (!points.length) return '';
  if (points.length === 1) return `M${fmt(points[0][0])} ${fmt(points[0][1])}l0.01 0`;
  if (points.length === 2) return `M${fmt(points[0][0])} ${fmt(points[0][1])}L${fmt(points[1][0])} ${fmt(points[1][1])}`;
  let d = `M${fmt(points[0][0])} ${fmt(points[0][1])}`;
  for (let i = 1; i < points.length - 1; i++) d += `Q${fmt(points[i][0])} ${fmt(points[i][1])} ${fmt((points[i][0] + points[i + 1][0]) / 2)} ${fmt((points[i][1] + points[i + 1][1]) / 2)}`;
  const last = points[points.length - 1];
  return `${d}L${fmt(last[0])} ${fmt(last[1])}`;
}

/** What's drawn for a stroke, in its box's own coordinates: a pen's line as a filled outline (wider where the pen
 * pressed harder), a highlighter's as an even, wide line. */
export function inkShape(d: InkData): { kind: 'fill' | 'line'; d: string } {
  if (d.tool === 'highlighter') return { kind: 'line', d: centreLine(d.points) };
  const withPressure = d.points.map((q) => [q[0], q[1], q.length === 3 ? q[2] : 0.85] as [number, number, number]);
  return { kind: 'fill', d: strokeOutline(withPressure, d.size) };
}
