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

/** RGB tuples (0..1) matching Ironleaf ink tokens for vector PDF export and canvas rendering. */
export const INK_COLOR_RGB: Record<InkColorToken, readonly [number, number, number]> = {
  ink: [0.11, 0.13, 0.17],
  leaf: [0.16, 0.56, 0.34],
  amber: [0.86, 0.56, 0.08],
  rose: [0.82, 0.22, 0.34],
  blue: [0.15, 0.44, 0.85],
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

/** Export path for a marked-up PDF copy saved beside the original: `<stem> (marked up).pdf`. */
export function markedUpPdfPathFor(pdfPath: string): string {
  const clean = cleanInkSourcePath(pdfPath);
  const stem = clean.replace(/\.pdf$/i, '');
  if (/ \(marked up\)$/i.test(stem)) return `${stem}.pdf`;
  return `${stem} (marked up).pdf`;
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

function smoothstep(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

/**
 * Computes a closed variable-width calligraphic polygon outline (`[x, y][]`) for a pressure-sensitive stroke.
 * Pen strokes smoothly modulate width by per-point stylus pressure with gentle start/end tapering and rounded caps;
 * highlighter strokes produce a crisp uniform ribbon.
 */
export function strokeOutline(stroke: InkStroke, width = 1000, height = 1000): [number, number][] {
  const raw = stroke.points;
  if (!raw.length) return [];
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const baseRadius = Math.max(0.5, ((clamp(stroke.width, 1, 48) / 1000) * w) / 2);
  const isPen = stroke.tool === 'pen';

  // Convert to page pixel space and deduplicate coincident consecutive vertices.
  const scaled: [number, number, number][] = [];
  for (const pt of raw) {
    const px = pt[0] * w;
    const py = pt[1] * h;
    const pr = clamp(pt[2], 0.05, 1);
    const prev = scaled[scaled.length - 1];
    if (!prev || Math.hypot(px - prev[0], py - prev[1]) >= 0.25) {
      scaled.push([px, py, pr]);
    }
  }

  // Single-point dot -> crisp 12-point circle polygon.
  if (scaled.length <= 1) {
    const [cx, cy, pr] = scaled[0] ?? [raw[0][0] * w, raw[0][1] * h, clamp(raw[0][2], 0.05, 1)];
    const r = Math.max(0.6, baseRadius * (isPen ? 0.35 + pr * 1.15 : 1));
    const circle: [number, number][] = [];
    const steps = 12;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      circle.push([round2(cx + Math.cos(a) * r), round2(cy + Math.sin(a) * r)]);
    }
    return circle;
  }

  // Subdivide long spans slightly so pressure interpolation & curve bends stay smooth.
  const dense: [number, number, number][] = [scaled[0]!];
  const maxStep = Math.max(4, baseRadius * 2.5);
  for (let i = 1; i < scaled.length; i++) {
    const a = scaled[i - 1]!;
    const b = scaled[i]!;
    const dist = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const segs = Math.min(8, Math.max(1, Math.ceil(dist / maxStep)));
    for (let s = 1; s <= segs; s++) {
      const t = s / segs;
      dense.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
  }

  // Cumulative arc length for smooth start/end tapering.
  const cumLen: number[] = [0];
  let totalLen = 0;
  for (let i = 1; i < dense.length; i++) {
    totalLen += Math.hypot(dense[i]![0] - dense[i - 1]![0], dense[i]![1] - dense[i - 1]![1]);
    cumLen.push(totalLen);
  }
  const safeTotal = Math.max(1e-4, totalLen);

  // Smooth pressure slightly along neighbours to avoid sharp kinks.
  const radii: number[] = dense.map((pt, i) => {
    if (!isPen) return baseRadius;
    const prevP = dense[Math.max(0, i - 1)]![2];
    const nextP = dense[Math.min(dense.length - 1, i + 1)]![2];
    const pSmooth = prevP * 0.2 + pt[2] * 0.6 + nextP * 0.2;
    const progress = cumLen[i]! / safeTotal;
    const startTaper = totalLen > baseRadius * 3 ? 0.35 + 0.65 * smoothstep(progress / 0.1) : 1;
    const endTaper = totalLen > baseRadius * 3 ? 0.35 + 0.65 * smoothstep((1 - progress) / 0.14) : 1;
    const taper = Math.min(startTaper, endTaper);
    return Math.max(0.4, baseRadius * (0.35 + pSmooth * 1.15) * taper);
  });

  const left: [number, number][] = [];
  const right: [number, number][] = [];
  let lastNx = 0;
  let lastNy = 1;

  for (let i = 0; i < dense.length; i++) {
    const prev = dense[Math.max(0, i - 1)]!;
    const next = dense[Math.min(dense.length - 1, i + 1)]!;
    const dx = next[0] - prev[0];
    const dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy);
    let nx = lastNx;
    let ny = lastNy;
    if (len > 1e-4) {
      nx = -dy / len;
      ny = dx / len;
      lastNx = nx;
      lastNy = ny;
    }
    const r = radii[i]!;
    const [cx, cy] = dense[i]!;
    left.push([round2(cx + nx * r), round2(cy + ny * r)]);
    right.push([round2(cx - nx * r), round2(cy - ny * r)]);
  }

  // Rounded end-cap at tail and start-cap at head.
  const endCap: [number, number][] = [];
  const endPt = dense[dense.length - 1]!;
  const prevEnd = dense[dense.length - 2]!;
  const endAngle = Math.atan2(endPt[1] - prevEnd[1], endPt[0] - prevEnd[0]);
  const rEnd = radii[radii.length - 1]!;
  for (let k = 1; k <= 3; k++) {
    const a = endAngle + Math.PI / 2 - (k / 4) * Math.PI;
    endCap.push([round2(endPt[0] + Math.cos(a) * rEnd), round2(endPt[1] + Math.sin(a) * rEnd)]);
  }

  const startCap: [number, number][] = [];
  const startPt = dense[0]!;
  const nextStart = dense[1]!;
  const startAngle = Math.atan2(startPt[1] - nextStart[1], startPt[0] - nextStart[0]);
  const rStart = radii[0]!;
  for (let k = 1; k <= 3; k++) {
    const a = startAngle + Math.PI / 2 - (k / 4) * Math.PI;
    startCap.push([round2(startPt[0] + Math.cos(a) * rStart), round2(startPt[1] + Math.sin(a) * rStart)]);
  }

  return [...left, ...endCap, ...right.reverse(), ...startCap];
}

/** Converts a variable-width calligraphic stroke outline into a crisp closed SVG `<path>` (`fill`, no `stroke`). */
export function strokeOutlineToSvgPath(stroke: InkStroke, width = 1000, height = 1000): string {
  const poly = strokeOutline(stroke, width, height);
  if (poly.length < 3) return strokeToSvgPath(stroke, width, height);
  const first = poly[0]!;
  const parts: string[] = [`M ${first[0]} ${first[1]}`];
  for (let i = 1; i < poly.length; i++) {
    const cur = poly[i]!;
    const next = poly[(i + 1) % poly.length]!;
    const mx = round2((cur[0] + next[0]) / 2);
    const my = round2((cur[1] + next[1]) / 2);
    parts.push(`Q ${cur[0]} ${cur[1]} ${mx} ${my}`);
  }
  parts.push('Z');
  return parts.join(' ');
}

/** Generates PDF content-stream drawing operators for all ink strokes on a page (`pageWidthPt x pageHeightPt`). */
export function inkPageToPdfOperators(strokes: readonly InkStroke[], pageWidthPt = 595.28, pageHeightPt = 841.89): string {
  if (!strokes.length) return '';
  const ops: string[] = [];
  for (const stroke of strokes) {
    const poly = strokeOutline(stroke, pageWidthPt, pageHeightPt);
    if (poly.length < 3) continue;
    const [r, g, b] = INK_COLOR_RGB[stroke.colorToken] ?? INK_COLOR_RGB.ink;
    ops.push('q');
    if (stroke.tool === 'highlighter') ops.push('/GSinkHL gs');
    ops.push(`${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg`);
    const p0 = poly[0]!;
    ops.push(`${round2(p0[0])} ${round2(pageHeightPt - p0[1])} m`);
    for (let i = 1; i < poly.length; i++) {
      const pt = poly[i]!;
      ops.push(`${round2(pt[0])} ${round2(pageHeightPt - pt[1])} l`);
    }
    ops.push('f', 'Q');
  }
  return ops.join('\n') + '\n';
}

export interface MarkedUpPdfResult {
  bytes: Uint8Array;
  mode: 'incremental' | 'standalone';
  pagesAnnotated: number;
  strokeCount: number;
}

const PDF_ENC = new TextEncoder();

function concatBytes(parts: readonly Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.byteLength, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.byteLength;
  }
  return out;
}

function pdfAscii(bytes: Uint8Array): string {
  let out = '';
  const chunk = 16_384;
  for (let i = 0; i < bytes.byteLength; i += chunk) {
    out += String.fromCharCode(...bytes.subarray(i, Math.min(bytes.byteLength, i + chunk)));
  }
  return out;
}

/** Builds a clean standalone PDF 1.4 document rendering all annotated vector ink pages. */
function buildStandaloneInkPdf(doc: InkDocument): MarkedUpPdfResult {
  const pageNums = Object.keys(doc.pages)
    .map(Number)
    .filter((n) => Number.isInteger(n) && n >= 1 && (doc.pages[n]?.length ?? 0) > 0)
    .sort((a, b) => a - b);

  const pagesToEmit = pageNums.length ? pageNums : [1];
  const W = 595.28;
  const H = 841.89;
  const objects: { id: number; body: string }[] = [];
  const gsId = 3;
  const pageIds: number[] = [];
  let nextId = 4;
  let strokeCount = 0;

  for (const pNum of pagesToEmit) {
    const strokes = doc.pages[pNum] ?? [];
    strokeCount += strokes.length;
    const stream = inkPageToPdfOperators(strokes, W, H);
    const streamBytes = PDF_ENC.encode(stream);
    const contentId = nextId++;
    const pageId = nextId++;
    pageIds.push(pageId);
    objects.push({
      id: contentId,
      body: `<< /Length ${streamBytes.byteLength} >>\nstream\n${stream}endstream`,
    });
    objects.push({
      id: pageId,
      body: `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /ExtGState << /GSinkHL ${gsId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    });
  }

  const allObjects: { id: number; body: string }[] = [
    { id: 1, body: '<< /Type /Catalog /Pages 2 0 R >>' },
    { id: 2, body: `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>` },
    { id: gsId, body: '<< /Type /ExtGState /ca 0.36 /CA 0.36 /BM /Multiply >>' },
    ...objects,
  ].sort((a, b) => a.id - b.id);

  const chunks: Uint8Array[] = [PDF_ENC.encode('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')];
  let offset = chunks[0]!.byteLength;
  const offsets = new Map<number, number>();
  for (const obj of allObjects) {
    offsets.set(obj.id, offset);
    const piece = PDF_ENC.encode(`${obj.id} 0 obj\n${obj.body}\nendobj\n`);
    chunks.push(piece);
    offset += piece.byteLength;
  }

  const xrefStart = offset;
  const maxId = allObjects[allObjects.length - 1]!.id;
  const xrefLines = [`xref`, `0 ${maxId + 1}`, `0000000000 65535 f `];
  for (let id = 1; id <= maxId; id++) {
    const off = offsets.get(id) ?? 0;
    xrefLines.push(`${String(off).padStart(10, '0')} 00000 n `);
  }
  const trailer = `trailer\n<< /Size ${maxId + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  chunks.push(PDF_ENC.encode(`${xrefLines.join('\n')}\n${trailer}`));

  return {
    bytes: concatBytes(chunks),
    mode: 'standalone',
    pagesAnnotated: pageNums.length,
    strokeCount,
  };
}

/**
 * Produces a marked-up PDF with crisp vector ink overlays baked in:
 * - For classic uncompressed-xref PDFs, appends a spec-compliant incremental update preserving 100% of original pages.
 * - Falls back cleanly to a standalone vector ink PDF when the source uses compressed object streams or is absent.
 */
export function buildMarkedUpPdf(sourcePdfBytes: Uint8Array, doc: InkDocument): MarkedUpPdfResult {
  const pageNums = Object.keys(doc.pages)
    .map(Number)
    .filter((n) => Number.isInteger(n) && n >= 1 && (doc.pages[n]?.length ?? 0) > 0)
    .sort((a, b) => a - b);

  if (!sourcePdfBytes.byteLength || sourcePdfBytes.byteLength < 64) {
    return buildStandaloneInkPdf(doc);
  }

  const ascii = pdfAscii(sourcePdfBytes);
  if (!ascii.startsWith('%PDF-')) {
    return buildStandaloneInkPdf(doc);
  }

  // Detect classic startxref + trailer (incremental updates cannot mix classic xref onto XRefStm PDFs).
  const startxrefMatches = [...ascii.matchAll(/startxref\s+(\d+)\s+%%EOF/g)];
  const lastStartXref = startxrefMatches[startxrefMatches.length - 1];
  const trailerMatches = [...ascii.matchAll(/trailer\s*<<([\s\S]*?)>>/g)];
  const lastTrailer = trailerMatches[trailerMatches.length - 1];
  if (!lastStartXref || !lastTrailer) {
    return buildStandaloneInkPdf(doc);
  }

  const prevXref = Number(lastStartXref[1]);
  const trailerBody = lastTrailer[1]!;
  const sizeMatch = /\/Size\s+(\d+)/.exec(trailerBody);
  const rootMatch = /\/Root\s+(\d+\s+\d+\s+R)/.exec(trailerBody);
  if (!sizeMatch || !rootMatch || !Number.isFinite(prevXref)) {
    return buildStandaloneInkPdf(doc);
  }

  // Locate uncompressed `/Type /Page` (not `/Pages`) object definitions in document order.
  const objRe = /(\d+)\s+0\s+obj\b([\s\S]*?)endobj/g;
  const pageObjs: { id: number; dict: string }[] = [];
  let maxObjId = Number(sizeMatch[1]) - 1;
  for (const m of ascii.matchAll(objRe)) {
    const id = Number(m[1]);
    if (id > maxObjId) maxObjId = id;
    const body = m[2]!;
    if (/\/Type\s*\/Page\b(?!s)/.test(body)) {
      const idx = pageObjs.findIndex((p) => p.id === id);
      if (idx >= 0) pageObjs[idx] = { id, dict: body.trim() };
      else pageObjs.push({ id, dict: body.trim() });
    }
  }

  if (!pageObjs.length || !pageNums.some((p) => p <= pageObjs.length)) {
    return buildStandaloneInkPdf(doc);
  }

  let nextId = maxObjId + 1;
  const gsId = nextId++;
  const updates: { id: number; body: string }[] = [
    { id: gsId, body: '<< /Type /ExtGState /ca 0.36 /CA 0.36 /BM /Multiply >>' },
  ];

  let pagesAnnotated = 0;
  let strokeCount = 0;

  for (const pNum of pageNums) {
    const pageObj = pageObjs[pNum - 1];
    if (!pageObj) continue;
    const strokes = doc.pages[pNum] ?? [];
    if (!strokes.length) continue;

    const mb = /\/MediaBox\s*\[\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s*\]/.exec(pageObj.dict);
    const pw = mb ? Math.max(10, Number(mb[3]) - Number(mb[1])) : 595.28;
    const ph = mb ? Math.max(10, Number(mb[4]) - Number(mb[2])) : 841.89;

    const ops = inkPageToPdfOperators(strokes, pw, ph);
    const streamBytes = PDF_ENC.encode(ops);
    const streamId = nextId++;
    updates.push({
      id: streamId,
      body: `<< /Length ${streamBytes.byteLength} >>\nstream\n${ops}endstream`,
    });

    // Inject new ink stream into /Contents and /GSinkHL into /Resources.
    let updatedDict = pageObj.dict;
    if (/\/Contents\s*\[([\s\S]*?)\]/.test(updatedDict)) {
      updatedDict = updatedDict.replace(/\/Contents\s*\[([\s\S]*?)\]/, `/Contents [$1 ${streamId} 0 R]`);
    } else if (/\/Contents\s+(\d+\s+\d+\s+R)/.test(updatedDict)) {
      updatedDict = updatedDict.replace(/\/Contents\s+(\d+\s+\d+\s+R)/, `/Contents [$1 ${streamId} 0 R]`);
    } else {
      updatedDict = updatedDict.replace(/>>\s*$/, `/Contents ${streamId} 0 R >>`);
    }

    if (/\/ExtGState\s*<</.test(updatedDict)) {
      updatedDict = updatedDict.replace(/\/ExtGState\s*<</, `/ExtGState << /GSinkHL ${gsId} 0 R `);
    } else if (/\/Resources\s*<</.test(updatedDict)) {
      updatedDict = updatedDict.replace(/\/Resources\s*<</, `/Resources << /ExtGState << /GSinkHL ${gsId} 0 R >> `);
    } else {
      updatedDict = updatedDict.replace(/>>\s*$/, `/Resources << /ExtGState << /GSinkHL ${gsId} 0 R >> >> >>`);
    }

    updates.push({ id: pageObj.id, body: updatedDict });
    pagesAnnotated++;
    strokeCount += strokes.length;
  }

  if (!pagesAnnotated) {
    return buildStandaloneInkPdf(doc);
  }

  const sep = sourcePdfBytes[sourcePdfBytes.byteLength - 1] === 0x0a ? new Uint8Array(0) : PDF_ENC.encode('\n');
  const parts: Uint8Array[] = [sourcePdfBytes, sep];
  let offset = sourcePdfBytes.byteLength + sep.byteLength;
  const xrefEntries: { id: number; offset: number }[] = [];

  for (const upd of updates) {
    xrefEntries.push({ id: upd.id, offset });
    const piece = PDF_ENC.encode(`${upd.id} 0 obj\n${upd.body}\nendobj\n`);
    parts.push(piece);
    offset += piece.byteLength;
  }

  const xrefOffset = offset;
  xrefEntries.sort((a, b) => a.id - b.id);
  const xrefLines: string[] = ['xref'];
  for (const e of xrefEntries) {
    xrefLines.push(`${e.id} 1`, `${String(e.offset).padStart(10, '0')} 00000 n `);
  }
  const trailer = `trailer\n<< /Size ${nextId} /Root ${rootMatch[1]} /Prev ${prevXref} >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  parts.push(PDF_ENC.encode(`${xrefLines.join('\n')}\n${trailer}`));

  return {
    bytes: concatBytes(parts),
    mode: 'incremental',
    pagesAnnotated,
    strokeCount,
  };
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
