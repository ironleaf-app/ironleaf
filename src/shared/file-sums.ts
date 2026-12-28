// What the files come to, for Files and pictures (desk/sheets/Assets.tsx): how many of each sort there are and the room
// they take, which nothing shows, the months they fall in, and how a wall of them hangs so its rows run edge to edge. Pure.

import { docType, type AssetEntry, type AssetKind, type BrandKit } from './assets';
import { monthWords } from './views';

export type FileSort = 'picture' | 'pdf' | 'sound' | 'rest';
export const FILE_SORTS: readonly FileSort[] = ['picture', 'pdf', 'sound', 'rest'];

const PICTURES: readonly AssetKind[] = ['image', 'logo', 'icon'];
export const sortOf = (a: Pick<AssetEntry, 'kind' | 'name'>): FileSort => (PICTURES.includes(a.kind) ? 'picture' : docType(a.name).family === 'pdf' ? 'pdf' : a.kind === 'media' ? 'sound' : 'rest');

/** Every logo in a brand kit: it is used by being there. */
export const inKits = (kits: readonly BrandKit[]): Set<string> => new Set(kits.flatMap((k) => Object.values(k.logos)));
/** Nothing shows it: no note, canvas or project, and no brand kit. */
export const isLoose = (a: Pick<AssetEntry, 'path' | 'uses' | 'role'>, kits: ReadonlySet<string>): boolean => !a.uses && !a.role && !kits.has(a.path);

export const roomOf = (list: readonly Pick<AssetEntry, 'size'>[]): number => list.reduce((n, a) => n + a.size, 0);

export interface MonthOfFiles {
  id: string;
  label: string;
  of: AssetEntry[];
}
/** By the month each was last changed, the newest first; inside one, the order they came in. */
export function byMonth(list: readonly AssetEntry[]): MonthOfFiles[] {
  const months = new Map<number, AssetEntry[]>();
  for (const a of list) {
    const d = new Date(a.mtime);
    const at = d.getFullYear() * 12 + d.getMonth();
    months.set(at, [...(months.get(at) ?? []), a]);
  }
  return Array.from(months).sort((a, b) => b[0] - a[0]).map(([at, of]) => ({ id: String(at), label: monthWords(Math.floor(at / 12), at % 12), of }));
}

// ── The wall ──

/** How wide a file is drawn for its height: a picture by its own shape, a paper as a page, a film as its screen, anything
 *  else square. */
export function shapeOf(a: Pick<AssetEntry, 'name' | 'kind' | 'width' | 'height'>): number {
  if (a.width && a.height) return Math.min(2.4, Math.max(0.6, a.width / a.height));
  return a.kind === 'document' ? 0.707 : docType(a.name).family === 'video' ? 1.6 : sortOf(a) === 'picture' && a.kind !== 'icon' ? 4 / 3 : 1;
}

/** One row of a wall: the files from `from` up to `to`, and the empty room at its end, as a shape. */
export interface HungRow {
  from: number;
  to: number;
  fill: number;
}

/** A wall of up to so many rows is shared out evenly, so its last row is as full as the others. */
const EVEN = 6;

/** The first `rows` rows' ends that leave every row nearest to the same length. */
function share(shapes: readonly number[], rows: number): number[] {
  const upTo = [0];
  shapes.forEach((s, i) => upTo.push(upTo[i] + s));
  const even = upTo[shapes.length] / rows;
  // best[i]: how far off the rows holding the first i are, and where the last of them begins.
  let best = upTo.map((n) => ({ off: (n - even) ** 2, ends: [] as number[] }));
  for (let r = 2; r <= rows; r++) {
    best = upTo.map((n, to) => {
      let pick = { off: Infinity, ends: [] as number[] };
      for (let from = r - 1; from < to; from++) {
        const off = best[from].off + (n - upTo[from] - even) ** 2;
        if (off < pick.off) pick = { off, ends: [...best[from].ends, from] };
      }
      return pick;
    });
  }
  return [...best[shapes.length].ends, shapes.length];
}

/** Files in rows about `high` tall, each running edge to edge at one height. A few rows are shared out evenly; a longer
 *  wall is filled from the top, and its last row keeps the height asked for, as one row alone does. */
export function rowsIn(shapes: readonly number[], width: number, high: number, gap: number): HungRow[] {
  if (!shapes.length) return [];
  const total = shapes.reduce((n, s) => n + s, 0);
  const tall = (sum: number, n: number) => (width - (n - 1) * gap) / sum;
  // More than fit in so few rows leave no height at all: never those.
  const off = (rows: number) => Math.abs(Math.log(Math.max(0, tall(total / rows, shapes.length / rows)) / high));
  const rows = Array.from({ length: Math.min(EVEN + 1, shapes.length) }, (_, i) => i + 1).reduce((a, b) => (off(b) < off(a) ? b : a), 1);
  /** The empty room that keeps a row too short to fill the width at the height asked for. */
  const spare = (sum: number, n: number) => (tall(sum, n) <= high * 1.12 ? 0 : (width - n * gap) / high - sum);
  if (rows === 1) return [{ from: 0, to: shapes.length, fill: spare(total, shapes.length) }];
  if (rows <= EVEN) return share(shapes, rows).map((to, i, ends) => ({ from: i ? ends[i - 1] : 0, to, fill: 0 }));
  const out: HungRow[] = [];
  let from = 0;
  let sum = 0;
  shapes.forEach((shape, i) => {
    const next = tall(sum + shape, i - from + 1);
    if (i > from && next < high && high - next >= tall(sum, i - from) - high) {
      out.push({ from, to: i, fill: 0 });
      from = i;
      sum = 0;
    }
    sum += shape;
  });
  out.push({ from, to: shapes.length, fill: spare(sum, shapes.length - from) });
  return out;
}

/** A part of the wall: the shapes in it and how high they hang. */
export interface ToHang {
  shapes: readonly number[];
  high: number;
}
export interface Hung {
  /** Which of the parts asked for. */
  at: number;
  width: number;
  rows: HungRow[];
}

/** The parts of a wall in lines: each has the room it needs, and ones that need little share a line. */
export function hang(parts: readonly ToHang[], width: number, gap: number, fold: number, least = 190): Hung[][] {
  const need = parts.map((p) => Math.min(width, Math.max(least, p.shapes.reduce((n, s) => n + s * p.high, 0) + (p.shapes.length - 1) * gap)));
  const lines: number[][] = [];
  let left = 0;
  need.forEach((n, at) => {
    if (lines.length && left >= n + fold) {
      lines[lines.length - 1].push(at);
      left -= n + fold;
    } else {
      lines.push([at]);
      left = width - n;
    }
  });
  return lines.map((line) => {
    const asked = line.reduce((n, at) => n + need[at], 0);
    const room = width - fold * (line.length - 1);
    return line.map((at) => {
      const wide = (room * need[at]) / asked;
      return { at, width: wide, rows: rowsIn(parts[at].shapes, wide, parts[at].high, gap) };
    });
  });
}
