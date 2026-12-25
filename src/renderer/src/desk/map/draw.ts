// The map drawn: land under the notes as contour lines, thin paths between them, a mark and a name for each. Near, every
// name shows; from further off only the ones that matter and the regions' own. Nothing here runs by itself: the sheet
// asks for a drawing when something has changed.

import { contourDensity, type ContourMultiPolygon } from 'd3-contour';
import type { MapLayout, Place, Region } from './lay';

export interface Drawn {
  id: string;
  /** Its name, in lines. */
  lines: string[];
  w: number;
  kind: 'note' | 'project' | 'person' | 'day' | 'file' | 'missing';
  /** How much hangs on it: the size of its mark, and who gives way when names meet. */
  weight: number;
  /** 0 changed lately, 1 this season, 2 longer ago: the ink fades. */
  age: 0 | 1 | 2;
  late?: boolean;
}
export interface Line {
  a: string;
  b: string;
  strength: number;
}
export interface Scene {
  notes: Drawn[];
  by: Map<string, Drawn>;
  lines: Line[];
  near: Map<string, Set<string>>;
  layout: MapLayout;
  land: Land;
  names: string[];
}
export interface View {
  x: number;
  y: number;
  k: number;
}
export interface Marks {
  /** Under the pointer. */
  at: string | null;
  /** Chosen, with its links drawn. */
  on: string | null;
  /** The way from one to another. */
  route: string[] | null;
  /** Found: the rest step back. */
  found: ReadonlySet<string> | null;
}
export interface Ink {
  ink: string;
  ink2: string;
  ink3: string;
  ink4: string;
  rule: string;
  rule2: string;
  sheet: string;
  land: string;
  high: string;
  leaf: string;
  wash: string;
  red: string;
  head: string;
  fact: string;
}
interface Land {
  shapes: Path2D[];
}

export const NAME = 13.5;
export const LEADING = 17;

/** The land: where names stand close together, drawn as a surveyor would. */
export function surveyed(notes: readonly Drawn[], layout: MapLayout): Land {
  const all = notes.map((n) => layout.at.get(n.id)).filter((p): p is Place => !!p);
  if (!all.length) return { shapes: [] };
  const pad = 190;
  const x0 = Math.min(...all.map((p) => p.x)) - pad;
  const y0 = Math.min(...all.map((p) => p.y)) - pad;
  const w = Math.max(...notes.map((n) => (layout.at.get(n.id)?.x ?? x0) + n.w)) + pad - x0;
  const h = Math.max(...all.map((p) => p.y)) + pad - y0;
  // A cell of about ten units, or more on a very large map.
  const cell = Math.max(8, 2 ** Math.ceil(Math.log2(Math.max(w, h) / 420)));
  const points: { x: number; y: number }[] = [];
  for (const n of notes) {
    const p = layout.at.get(n.id);
    if (!p) continue;
    for (let along = 0; along <= n.w; along += 46) points.push({ x: p.x + along - x0, y: p.y - y0 });
  }
  const one = 1 / (2 * Math.PI * 46 * 46);
  const levels = [0.62, 1.5, 2.7, 4.1, 5.8, 8, 11].map((v) => v * one);
  const made = contourDensity<{ x: number; y: number }>()
    .x((p) => p.x)
    .y((p) => p.y)
    .size([w, h])
    .cellSize(cell)
    .bandwidth(46)
    .thresholds(levels)(points);
  return { shapes: made.map((c) => pathOf(c, x0, y0)) };
}

function pathOf(c: ContourMultiPolygon, x0: number, y0: number): Path2D {
  const path = new Path2D();
  for (const polygon of c.coordinates)
    for (const ring of polygon) {
      // Through the middles of the sides, so no corner shows.
      const n = ring.length - 1;
      if (n < 3) continue;
      const mid = (i: number): [number, number] => [(ring[i % n][0] + ring[(i + 1) % n][0]) / 2 + x0, (ring[i % n][1] + ring[(i + 1) % n][1]) / 2 + y0];
      path.moveTo(...mid(0));
      for (let i = 1; i <= n; i++) path.quadraticCurveTo(ring[i % n][0] + x0, ring[i % n][1] + y0, ...mid(i));
      path.closePath();
    }
  return path;
}

export const markSize = (n: Drawn): number => (n.kind === 'project' ? 6.2 : 2.3) + Math.min(3.6, Math.sqrt(n.weight) * 0.75);

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** From this near, even a note that nothing links to is named. */
const LONE = 0.86;

/** Which names are on screen after the last drawing, for the pointer: a name can be pressed as well as its mark. */
export interface Shown {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export function drawMap(ctx: CanvasRenderingContext2D, w: number, h: number, scene: Scene, view: View, marks: Marks, ink: Ink): Shown[] {
  const { k } = view;
  const { layout } = scene;
  const at = (id: string): Place => {
    const p = layout.at.get(id)!;
    return { x: p.x * k + view.x, y: p.y * k + view.y };
  };
  ctx.clearRect(0, 0, w, h);

  // ── The land ──
  ctx.save();
  ctx.translate(view.x, view.y);
  ctx.scale(k, k);
  ctx.lineJoin = 'round';
  scene.land.shapes.forEach((shape, i) => {
    if (i === 0) {
      ctx.fillStyle = ink.land;
      ctx.fill(shape);
    }
    ctx.strokeStyle = i === 0 ? ink.rule : ink.rule2;
    ctx.lineWidth = (i === 0 ? 1.1 : 0.9) / k;
    ctx.stroke(shape);
  });
  ctx.restore();

  const focus = marks.on ?? marks.at;
  const lit = focus ? scene.near.get(focus) : undefined;
  const way = marks.route && marks.route.length > 1 ? new Set(marks.route) : null;
  const quiet = (id: string): boolean => (way ? !way.has(id) : marks.found ? !marks.found.has(id) : marks.on ? id !== marks.on && !scene.near.get(marks.on)?.has(id) : false);
  const out = (p: Place, room = 40) => p.x < -room || p.y < -room || p.x > w + room || p.y > h + room;

  // ── The paths: near ones in a region, and between regions only when asked for ──
  ctx.lineWidth = 0.9;
  ctx.strokeStyle = ink.rule;
  ctx.globalAlpha = marks.on || way || marks.found ? 0.45 : 1;
  ctx.beginPath();
  if (k > 0.22)
    for (const l of scene.lines) {
      if (layout.in.get(l.a) !== layout.in.get(l.b)) continue;
      const a = at(l.a);
      const b = at(l.b);
      if ((a.x < 0 && b.x < 0) || (a.y < 0 && b.y < 0) || (a.x > w && b.x > w) || (a.y > h && b.y > h)) continue;
      bow(ctx, a, b);
    }
  ctx.stroke();
  ctx.globalAlpha = 1;
  if (focus && lit) {
    ctx.strokeStyle = ink.leaf;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (const id of lit) bow(ctx, at(focus), at(id));
    ctx.stroke();
  }
  if (way) {
    ctx.strokeStyle = ink.leaf;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    for (let i = 1; i < marks.route!.length; i++) bow(ctx, at(marks.route![i - 1]), at(marks.route![i]));
    ctx.stroke();
  }

  // ── The marks ──
  const near = clamp((k - 0.6) / 0.14, 0, 1);
  const scale = clamp(k, 0.55, 1.25);
  const far = k < 0.3;
  for (const n of scene.notes) {
    const p = at(n.id);
    if (out(p)) continue;
    const r = Math.max(1.4, markSize(n) * scale);
    const strong = n.id === focus || way?.has(n.id) || lit?.has(n.id) || marks.found?.has(n.id);
    // Far off, the places step back behind the names of the countries.
    ctx.globalAlpha = quiet(n.id) ? 0.35 : strong ? 1 : 0.42 + 0.58 * near;
    ctx.fillStyle = strong ? ink.leaf : n.late ? ink.red : [ink.ink, ink.ink2, ink.ink4][n.age];
    ctx.strokeStyle = ctx.fillStyle;
    ctx.beginPath();
    if (n.kind === 'project') {
      ctx.rect(p.x - r, p.y - r, r * 2, r * 2);
      ctx.fill();
    } else if (n.kind === 'person' && !far) {
      ctx.lineWidth = 1.7;
      ctx.arc(p.x, p.y, r + 0.6, 0, 7);
      ctx.fillStyle = ink.sheet;
      ctx.fill();
      ctx.stroke();
    } else if (n.kind === 'missing') {
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 2]);
      ctx.arc(p.x, p.y, r + 0.8, 0, 7);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (n.kind === 'day') {
      ctx.lineWidth = 1.5;
      ctx.moveTo(p.x, p.y - r - 0.6);
      ctx.lineTo(p.x, p.y + r + 0.6);
      ctx.stroke();
    } else {
      ctx.arc(p.x, p.y, r, 0, 7);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  // ── The names ──
  const taken = new Taken(w, h);
  const shown: Shown[] = [];
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  // From far off a region goes by one name, set large. As it nears, its notes take over.
  if (k < LONE && !marks.on && !way && !marks.found) regionNames(ctx, scene, view, ink, 1 - near, taken, w, h);
  const wanted = (n: Drawn): number => (n.id === focus ? 1e9 : way?.has(n.id) ? 1e8 : lit?.has(n.id) || marks.found?.has(n.id) ? 1e7 : 0) + (n.kind === 'project' ? 40 : 0) + n.weight;
  const order = scene.notes.filter((n) => !out(at(n.id), 260)).sort((a, b) => wanted(b) - wanted(a) || (a.id < b.id ? -1 : 1));
  const size = NAME * clamp(k, 0.9, 1.12);
  for (const n of order) {
    const strong = n.id === focus || way?.has(n.id) || lit?.has(n.id) || marks.found?.has(n.id);
    // How far off a name can be read from grows with how much hangs on it.
    if (!strong && (near === 0 || (k < LONE && n.weight < (LONE - k) * 20 && n.kind !== 'project'))) continue;
    const p = at(n.id);
    const r = markSize(n) * scale;
    const wide = (n.w * size) / NAME;
    const tall = n.lines.length * LEADING * (size / NAME);
    const box = { x: p.x + r + 6, y: p.y - tall / 2, w: wide, h: tall };
    if (!taken.free(box.x - 3, box.y, box.w + 6, box.h) && n.id !== focus) continue;
    taken.take(box.x - 3, box.y, box.w + 6, box.h);
    shown.push({ id: n.id, ...box });
    ctx.globalAlpha = quiet(n.id) ? 0.4 : strong ? 1 : 0.45 + 0.55 * near;
    ctx.font = `${n.kind === 'project' || n.id === focus ? 650 : strong ? 600 : 500} ${size}px ${ink.head}`;
    ctx.fillStyle = n.id === focus ? ink.leaf : [ink.ink, ink.ink2, ink.ink3][n.age];
    if (n.kind === 'missing') ctx.fillStyle = ink.ink3;
    // Paper behind the name, so a line passing under it never strikes it out.
    ctx.strokeStyle = ink.land;
    ctx.lineWidth = 4;
    n.lines.forEach((line, i) => {
      const y = box.y + (i + 0.5) * LEADING * (size / NAME) + 0.5;
      ctx.strokeText(line, box.x, y);
      ctx.fillText(line, box.x, y);
    });
  }
  ctx.globalAlpha = 1;
  return shown;
}

function regionNames(ctx: CanvasRenderingContext2D, scene: Scene, view: View, ink: Ink, alpha: number, taken: Taken, w: number, h: number): void {
  const { k } = view;
  const big = [...scene.layout.regions.keys()].sort((a, b) => scene.layout.regions[b].ids.length - scene.layout.regions[a].ids.length);
  for (const i of big) {
    const r: Region = scene.layout.regions[i];
    const name = scene.names[i];
    // Notes nothing links to are named last of all, so where they stand keeps its own name until then.
    const seen = r.hub === null ? clamp((LONE - k) / 0.06, 0, 1) : alpha;
    if (!name || !seen) continue;
    const size = clamp(12 + Math.sqrt(r.ids.length) * 2.3, 14, 27);
    ctx.font = `650 ${size}px ${ink.head}`;
    const lines = wrap(ctx, name, clamp(r.w * k * 0.95, 130, 260));
    const wide = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const tall = lines.length * size * 1.14;
    const x = r.x * k + view.x;
    const y = r.y * k + view.y;
    const box = { x: x - wide / 2 - 5, y: y - tall / 2 - 2, w: wide + 10, h: tall + 4 };
    if (box.x > w || box.y > h || box.x + box.w < 0 || box.y + box.h < 0 || !taken.free(box.x, box.y, box.w, box.h)) continue;
    taken.take(box.x, box.y, box.w, box.h);
    ctx.globalAlpha = seen;
    ctx.textAlign = 'center';
    ctx.strokeStyle = ink.land;
    ctx.lineWidth = 6;
    ctx.fillStyle = r.hub === null ? ink.ink3 : ink.ink;
    lines.forEach((line, j) => {
      const ly = box.y + 2 + (j + 0.5) * size * 1.14;
      ctx.strokeText(line, x, ly);
      ctx.fillText(line, x, ly);
    });
    ctx.textAlign = 'start';
  }
  ctx.globalAlpha = 1;
}

/** A name in lines no wider than `room`, never cut. */
export function wrap(ctx: CanvasRenderingContext2D, name: string, room: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of name.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > room) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/** A path that bows a little, so two between the same places never lie on each other. */
function bow(ctx: CanvasRenderingContext2D, a: Place, b: Place): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  ctx.moveTo(a.x, a.y);
  ctx.quadraticCurveTo((a.x + b.x) / 2 - dy * 0.09, (a.y + b.y) / 2 + dx * 0.09, b.x, b.y);
}

/** What part of the screen has words on it, in small squares: quick to ask, quick to mark. */
class Taken {
  private readonly cols: number;
  private readonly rows: number;
  private readonly on: Uint8Array;
  constructor(w: number, h: number) {
    this.cols = Math.ceil(w / 7) + 2;
    this.rows = Math.ceil(h / 7) + 2;
    this.on = new Uint8Array(this.cols * this.rows);
  }
  private each(x: number, y: number, w: number, h: number, see: (i: number) => boolean): boolean {
    const x0 = Math.max(0, Math.floor(x / 7));
    const x1 = Math.min(this.cols - 1, Math.floor((x + w) / 7));
    const y0 = Math.max(0, Math.floor(y / 7));
    const y1 = Math.min(this.rows - 1, Math.floor((y + h) / 7));
    for (let r = y0; r <= y1; r++) for (let c = x0; c <= x1; c++) if (!see(r * this.cols + c)) return false;
    return true;
  }
  free(x: number, y: number, w: number, h: number): boolean {
    return this.each(x, y, w, h, (i) => this.on[i] === 0);
  }
  take(x: number, y: number, w: number, h: number): void {
    this.each(x, y, w, h, (i) => ((this.on[i] = 1), true));
  }
}
