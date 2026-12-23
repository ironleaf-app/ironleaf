// SPDX-License-Identifier: AGPL-3.0-or-later
// Pure vector ink annotation model for PDFs, stored in `<pdfPath> (ink).json` sidecar files.
// Coordinates are normalized to [0..1] against each page's dimensions so strokes scale crisply
// at every zoom level without mutating the source PDF.

import { isPrivatePath } from './private';

export const INK_DOC_VERSION = 1 as const;

export const INK_TOOLS = ['pen', 'highlighter'] as const;
export type InkTool = (typeof INK_TOOLS)[number];

export const INK_COLOR_TOKENS = ['ink', 'leaf', 'amber', 'rose', 'blue'] as const;
export type InkColorToken = (typeof INK_COLOR_TOKENS)[number];

export const INK_COLOR_LABELS: Record<InkColorToken, string> = {
  ink: 'Ink',
  leaf: 'Leaf',
  amber: 'Amber',
  rose: 'Rose',
  blue: 'Blue',
};

/** Normalized stroke vertex: `[x, y, pressure]`, each in `0..1`. */
export type InkPoint = [number, number, number];

export interface InkStroke {
  id: string;
  tool: InkTool;
  colorToken: InkColorToken;
  /** Stroke thickness in normalized 1/1000 page-width units (e.g. 2..28). */
  width: number;
  points: InkPoint[];
  createdAt?: number;
}

export interface InkDocument {
  version: 1;
  source: string;
  pages: Record<number, InkStroke[]>;
}

const MAX_PAGES = 2000;
const MAX_STROKES_PER_PAGE = 2000;
const MAX_POINTS_PER_STROKE = 5000;

export function isInkTool(value: unknown): value is InkTool {
  return typeof value === 'string' && (INK_TOOLS as readonly string[]).includes(value);
}

export function isInkColorToken(value: unknown): value is InkColorToken {
  return typeof value === 'string' && (INK_COLOR_TOKENS as readonly string[]).includes(value);
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return n < min ? min : n > max ? max : n;
}

function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Validates a vault-relative source path and rejects traversal, absolute, drive, or private paths. */
export function cleanInkSourcePath(raw: string): string {
  const s = String(raw ?? '').replace(/\\/g, '/').trim();
  if (!s || s.length > 600 || s.includes('\0')) throw new Error('Invalid source path for ink annotations.');
  if (s.startsWith('/') || /^[a-z]:/i.test(s)) throw new Error('Ink source path must be inside the vault.');
  const segments = s.split('/');
  if (segments.some((seg) => !seg || seg === '.' || seg === '..')) {
    throw new Error('Ink source path cannot contain traversal segments.');
  }
  if (isPrivatePath(s)) throw new Error('Ink annotations are not allowed inside private notes.');
  return segments.join('/');
}

/** Sidecar JSON path for a PDF's vector ink annotations: `<pdfPath> (ink).json`. */
export function inkSidecarPathFor(pdfPath: string): string {
  const clean = cleanInkSourcePath(pdfPath);
  if (/ \(ink\)\.json$/i.test(clean)) return clean;
  return `${clean} (ink).json`;
}

export function emptyInkDocument(source: string): InkDocument {
  return {
    version: INK_DOC_VERSION,
    source: String(source ?? '').replace(/\\/g, '/').replace(/^\/+/, ''),
    pages: {},
  };
}

export function newInkStrokeId(taken: Iterable<string> = [], random: () => number = Math.random): string {
  const used = new Set(taken);
  const chars = '0123456789abcdefghijklmnopqrstuvwxyz';
  for (;;) {
    let id = 's';
    for (let i = 0; i < 7; i++) id += chars[Math.floor(random() * chars.length)];
    if (!used.has(id)) return id;
  }
}

/** Normalizes screen/page coordinates into `[0..1, 0..1, pressure]`. */
export function normalizeInkPoint(x: number, y: number, width: number, height: number, pressure = 0.5): InkPoint {
  const nx = round4(clamp(x / Math.max(1, width), 0, 1));
  const ny = round4(clamp(y / Math.max(1, height), 0, 1));
  const np = round4(clamp(Number.isFinite(pressure) && pressure > 0 ? pressure : 0.5, 0.05, 1));
  return [nx, ny, np];
}

/** Perpendicular distance from point P to segment AB. */
export function pointToSegmentDistance(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) return Math.hypot(px - ax, py - ay);
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1);
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  return Math.hypot(px - projX, py - projY);
}

/**
 * Ramer-Douglas-Peucker simplification on normalized `[x, y, pressure]` points.
 * Keeps endpoints and preserves each retained vertex's pressure while keeping sidecar JSON compact.
 */
export function simplifyInkPoints(points: readonly InkPoint[], epsilon = 0.0018): InkPoint[] {
  if (points.length <= 2) return points.map((p): InkPoint => [p[0], p[1], p[2]]);
  const eps = Math.max(0, epsilon);
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;

  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop()!;
    if (end <= start + 1) continue;
    const [ax, ay] = points[start];
    const [bx, by] = points[end];
    let maxDist = -1;
    let maxIdx = -1;
    for (let i = start + 1; i < end; i++) {
      const d = pointToSegmentDistance(points[i][0], points[i][1], ax, ay, bx, by);
      if (d > maxDist) {
        maxDist = d;
        maxIdx = i;
      }
    }
    if (maxDist > eps && maxIdx > start && maxIdx < end) {
      keep[maxIdx] = 1;
      stack.push([start, maxIdx], [maxIdx, end]);
    }
  }

  const out: InkPoint[] = [];
  for (let i = 0; i < points.length; i++) {
    if (keep[i]) out.push([points[i][0], points[i][1], points[i][2]]);
  }
  return out;
}

/** True when a normalized point `(x, y)` falls within `radius` of any segment of `stroke`. */
export function strokeHitsPoint(stroke: InkStroke, x: number, y: number, radius = 0.02): boolean {
  const pts = stroke.points;
  if (!pts.length) return false;
  const r = Math.max(0.0005, radius);
  if (pts.length === 1) {
    return Math.hypot(x - pts[0][0], y - pts[0][1]) <= r;
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    if (pointToSegmentDistance(x, y, ax, ay, bx, by) <= r) return true;
  }
  return false;
}

/** Pure hit-test eraser: returns the remaining strokes that do not intersect `(x, y)` within `radius`. */
export function eraseStrokesNear(strokes: readonly InkStroke[], x: number, y: number, radius = 0.02): InkStroke[] {
  return strokes.filter((stroke) => !strokeHitsPoint(stroke, x, y, radius));
}

/** Smooth SVG path (`d` attribute) for a normalized stroke scaled to `width x height`. */
export function strokeToSvgPath(stroke: InkStroke, width = 1000, height = 1000): string {
  const pts = stroke.points;
  if (!pts.length) return '';
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const x0 = round2(pts[0][0] * w);
  const y0 = round2(pts[0][1] * h);
  if (pts.length === 1) {
    return `M ${x0} ${y0} L ${round2(x0 + 0.01)} ${y0}`;
  }
  if (pts.length === 2) {
    return `M ${x0} ${y0} L ${round2(pts[1][0] * w)} ${round2(pts[1][1] * h)}`;
  }
  const parts: string[] = [`M ${x0} ${y0}`];
  for (let i = 1; i < pts.length - 1; i++) {
    const cx = pts[i][0] * w;
    const cy = pts[i][1] * h;
    const nx = pts[i + 1][0] * w;
    const ny = pts[i + 1][1] * h;
    const mx = round2((cx + nx) / 2);
    const my = round2((cy + ny) / 2);
    parts.push(`Q ${round2(cx)} ${round2(cy)} ${mx} ${my}`);
  }
  const last = pts[pts.length - 1];
  parts.push(`L ${round2(last[0] * w)} ${round2(last[1] * h)}`);
  return parts.join(' ');
}

/** Effective rendered stroke width in CSS pixels for a page of `pageWidth` pixels. */
export function renderedStrokeWidth(stroke: InkStroke, pageWidth: number): number {
  const base = (clamp(stroke.width, 1, 48) / 1000) * Math.max(1, pageWidth);
  if (stroke.tool === 'highlighter' || !stroke.points.length) return Math.max(1.5, round2(base));
  let totalP = 0;
  for (const pt of stroke.points) totalP += clamp(pt[2], 0.05, 1);
  const avgP = totalP / stroke.points.length;
  // Stylus pressure modulates width smoothly around nominal thickness (0.65x..1.45x).
  return Math.max(1, round2(base * (0.65 + avgP * 0.8)));
}

/** Validates and sanitizes an untrusted ink document payload read from disk or IPC. */
export function sanitizeInkDocument(raw: unknown, fallbackSource = ''): InkDocument {
  const base = emptyInkDocument(fallbackSource);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const obj = raw as Record<string, unknown>;
  const pagesRaw = obj.pages;
  if (!pagesRaw || typeof pagesRaw !== 'object' || Array.isArray(pagesRaw)) return base;

  const pages: Record<number, InkStroke[]> = {};
  let pageCount = 0;
  for (const [k, v] of Object.entries(pagesRaw as Record<string, unknown>)) {
    const pageNum = Number(k);
    if (!Number.isInteger(pageNum) || pageNum < 1 || pageNum > MAX_PAGES) continue;
    if (!Array.isArray(v)) continue;
    const strokes: InkStroke[] = [];
    for (const item of v.slice(0, MAX_STROKES_PER_PAGE)) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const s = item as Record<string, unknown>;
      const id = typeof s.id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(s.id) ? s.id : newInkStrokeId();
      const tool: InkTool = isInkTool(s.tool) ? s.tool : 'pen';
      const colorToken: InkColorToken = isInkColorToken(s.colorToken) ? s.colorToken : 'ink';
      const width = round2(clamp(typeof s.width === 'number' ? s.width : tool === 'highlighter' ? 18 : 3.5, 1, 48));
      if (!Array.isArray(s.points) || !s.points.length) continue;
      const points: InkPoint[] = [];
      for (const pt of s.points.slice(0, MAX_POINTS_PER_STROKE)) {
        if (!Array.isArray(pt) || pt.length < 2) continue;
        const x = Number(pt[0]);
        const y = Number(pt[1]);
        const p = pt.length >= 3 ? Number(pt[2]) : 0.5;
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        points.push([round4(clamp(x, 0, 1)), round4(clamp(y, 0, 1)), round4(clamp(Number.isFinite(p) && p > 0 ? p : 0.5, 0.05, 1))]);
      }
      if (!points.length) continue;
      const createdAt = typeof s.createdAt === 'number' && Number.isFinite(s.createdAt) ? Math.floor(s.createdAt) : undefined;
      strokes.push({ id, tool, colorToken, width, points, ...(createdAt ? { createdAt } : {}) });
    }
    if (strokes.length) {
      pages[pageNum] = strokes;
      pageCount++;
      if (pageCount >= MAX_PAGES) break;
    }
  }

  return {
    version: INK_DOC_VERSION,
    source: fallbackSource ? base.source : typeof obj.source === 'string' ? obj.source.replace(/\\/g, '/').replace(/^\/+/, '').slice(0, 600) : '',
    pages,
  };
}
