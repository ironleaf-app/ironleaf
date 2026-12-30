// SPDX-License-Identifier: AGPL-3.0-or-later
// Where things stood on a page. OneNote saves parts put beside each other as a table with no lines, whose empty rows and
// columns hold each part exactly in its place. A page laid out like that comes in as a free page (shared/free-page.ts),
// its parts where they were; one written from top to bottom stays an ordinary page.

import { FIRST, inOrder, NARROWEST, type Box } from '../../../shared/free-page';
import { find, lineOf, type Part } from './tree';

/** One part of a page, in inches from the page's own corner. */
export interface Spot {
  left: number;
  top: number;
  width: number;
  height: number;
  part: Part;
}

const IN = { in: 1, pt: 72, px: 96, cm: 2.54, mm: 25.4 };
export const inches = (s: string | undefined): number => {
  const m = /^(-?[\d.]+)(in|pt|px|cm|mm)?$/.exec(s ?? '');
  return m ? Number(m[1]) / IN[(m[2] ?? 'px') as 'in'] : 0;
};
/** Pictures this small are the marks of a tag. */
const SMALL = 24;
const shows = (p: Part): boolean => !!lineOf(p) || !!find(p, (x) => x.tag === 'img' && (Number(x.attrs.width) > SMALL || Number(x.attrs.height) > SMALL));
const isGrid = (p: Part): boolean => p.tag === 'table' && 'cols' in p.attrs;
/** Nearer than this to the left edge of what is above it, a part was only set in a little. */
const APART = 1;

function gridSpots(table: Part): Spot[] {
  const rows: Part[] = [];
  const gather = (p: Part): void => p.of.forEach((x) => (x.tag === 'tr' ? rows.push(x) : /^(tbody|thead|tfoot)$/.test(x.tag) && gather(x)));
  gather(table);
  const wide: number[] = [];
  const high: number[] = [];
  /** How many more rows each column is taken by a part begun above. */
  const taken: number[] = [];
  const cells: { row: number; col: number; rows: number; cols: number; part: Part }[] = [];
  rows.forEach((r, row) => {
    let col = 0;
    for (const c of r.of.filter((x) => x.tag === 'td' || x.tag === 'th')) {
      while (taken[col] > 0) col++;
      const [down, over] = [Math.max(1, Number(c.attrs.rowspan) || 1), Math.max(1, Number(c.attrs.colspan) || 1)];
      if (over === 1) wide[col] = Math.max(wide[col] ?? 0, inches(c.style.width));
      if (down === 1) high[row] = Math.max(high[row] ?? 0, inches(c.style.height));
      for (let i = 0; i < over; i++) taken[col + i] = down;
      if (shows(c)) cells.push({ row, col, rows: down, cols: over, part: c });
      col += over;
    }
    for (let i = 0; i < taken.length; i++) if (taken[i] > 0) taken[i]--;
  });
  const sum = (of: number[], from: number, to: number): number => Array.from({ length: Math.max(0, to - from) }, (_, i) => of[from + i] ?? 0).reduce((a, b) => a + b, 0);
  return cells.map((c) => ({ left: sum(wide, 0, c.col), top: sum(high, 0, c.row), width: Math.max(sum(wide, c.col, c.col + c.cols), inches(c.part.style.width)), height: Math.max(sum(high, c.row, c.row + c.rows), inches(c.part.style.height)), part: c.part }));
}

/** A page's parts, each lot of them under the one before it; null for a page written from top to bottom. */
export function spotsOn(page: Part): Spot[][] | null {
  const bands: Spot[][] = [];
  const walk = (p: Part, left: number): void => {
    let own: Part[] = [];
    const flush = (): void => {
      const part = { ...p, of: own };
      if (shows(part)) bands.push([{ left, top: 0, width: inches(p.style.width), height: 0, part }]);
      own = [];
    };
    for (const x of p.of) {
      if (!find(x, isGrid) && !isGrid(x)) {
        // A part of its own, beside a grid: what is in it stays together.
        if (x.tag === 'div' && x.style.width && shows(x)) flush(), bands.push([{ left: left + inches(x.style['margin-left']), top: 0, width: inches(x.style.width), height: 0, part: x }]);
        else own.push(x);
        continue;
      }
      flush();
      if (isGrid(x)) bands.push(gridSpots(x).map((s) => ({ ...s, left: s.left + left + inches(x.style['margin-left']) })));
      else walk(x, left + inches(x.style['margin-left']));
    }
    flush();
  };
  if (!find(page, isGrid)) return null;
  walk(page, 0);
  const all = bands.flat();
  const first = Math.min(...all.map((s) => s.left));
  return all.length > 1 && all.some((s) => s.left - first >= APART) ? bands.filter((b) => b.length) : null;
}

/** Our letters are this much bigger than the ones OneNote starts with, so a part is given that much more room. */
const LARGER = 17 / 14.67;
const PX = 96 * LARGER;
/** Between one part and what was under it. */
const GAP = 16;

/** How tall a part will be, near enough: a little more than it needs is only air, a little less is one part over another. */
export function tall(text: string, width: number, part: Part): number {
  const across = (n: number, letter: number) => Math.max(1, Math.ceil((n * letter) / Math.max(60, width)));
  let high = 16;
  for (const raw of text.split('\n')) {
    // A picture is counted by its size below, and a link by its words.
    const line = raw.replace(/!?\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/\]\([^)]*\)/g, ']').replace(/<[^>]*>/g, '');
    if (/^\|( --- \|)+$/.test(line)) continue;
    if (line.startsWith('|')) {
      const cells = line.split(/(?<!\\)\|/).slice(1, -1);
      const each = Math.max(40, width / cells.length - 26);
      high += Math.max(...raw.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.split('<br>').reduce((n, l) => n + Math.max(1, Math.ceil((l.replace(/<[^>]*>/g, '').length * 8.4) / each)), 0))) * 26 + 16;
    } else if (!line.trim()) high += 14;
    else if (/^#{1,6} /.test(line)) high += across(line.length, 12) * 32 + 14;
    else high += across(line.length + (/^\s*(?:[-*]|\d+\.) /.test(line) ? 4 : 0), 8.4) * 28;
  }
  const pictures = (p: Part): void => {
    const [w, h] = [Number(p.attrs.width), Number(p.attrs.height)];
    if (p.tag === 'img' && h > SMALL) high += Math.round(h * Math.min(1, width / (w || width))) + 12;
    p.of.forEach(pictures);
  };
  pictures(part);
  return high;
}

/** Each part put where it stood, as it is written; what grew with the bigger letters pushes down what was under it. */
export function boxesOf(bands: Spot[][], write: (part: Part) => string): Box[] {
  const first = Math.min(...bands.flat().map((s) => s.left));
  const out: Box[] = [];
  let from = FIRST.top;
  for (const band of bands) {
    const put: { box: Box; spot: Spot; foot: number }[] = [];
    for (const spot of [...band].sort((a, b) => a.top - b.top || a.left - b.left)) {
      const text = write(spot.part);
      if (!text) continue;
      const left = Math.round(FIRST.left + (spot.left - first) * PX);
      const width = Math.round(Math.max(NARROWEST, spot.width ? spot.width * PX : FIRST.width));
      const over = put.filter((p) => p.spot.top + p.spot.height <= spot.top + 0.05 && p.box.left < left + width && left < p.box.left + p.box.width);
      const top = Math.round(Math.max(from + spot.top * PX, ...over.map((p) => p.foot + GAP)));
      put.push({ box: { left, top, width, text }, spot, foot: top + tall(text, width, spot.part) });
    }
    out.push(...put.map((p) => p.box));
    if (put.length) from = Math.max(...put.map((p) => p.foot)) + GAP * 2;
  }
  return inOrder(out);
}
