// SPDX-License-Identifier: AGPL-3.0-or-later
// Where a group of strokes stands on a page, from where its words stand there now. The same sums say how a stroke just
// drawn is written down, so what is drawn is what comes back, at any width and any size of letters.

import { frameOf } from './ink-outline';
import type { Dot, InkGroup, InkOn, Stroke } from './note-ink';

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** What a page says about the letters some ink is tied to, in its own pixels. */
export interface Stand {
  /** The letters under the ink, a box for each row they stand on. For a picture, the picture; for a free page, its corner. */
  rows: Box[];
  /** The size of the line's letters. */
  em: number;
  /** Where the words of the page begin and end. */
  column: { left: number; right: number };
  /** As far as ink may go and still be seen. */
  edge: { left: number; right: number };
  /** The foot of the last line a bracket stands beside. */
  foot?: number;
  /** A picture that looks the same by day and by night, so the ink on it does too. */
  day?: boolean;
}

/** Some strokes and where they go: a point (x, y) is drawn at (left + x * across, top + y * down). */
export interface Piece {
  strokes: readonly Stroke[];
  left: number;
  top: number;
  across: number;
  down: number;
}

const middle = (b: Box): number => (b.top + b.bottom) / 2;

/** Where ink on these letters is measured from, before anything is moved to fit. */
export function origin(on: InkOn, stand: Stand): { left: number; top: number } {
  const row = stand.rows[0];
  if (on === 'picture' || on === 'page') return { left: row.left, top: row.top };
  if (on === 'left' || on === 'lines') return { left: stand.column.left, top: middle(row) };
  if (on === 'right') return { left: stand.column.right, top: middle(row) };
  return { left: row.left, top: middle(row) };
}

/** Pixels to one hundredth of a letter's height; on a picture ink grows with the picture. */
export function unitOf(on: InkOn, stand: Stand, wide: number): number {
  return on === 'picture' && wide > 0 ? (stand.rows[0].right - stand.rows[0].left) / wide : stand.em / 100;
}

/** The part of a stroke between two uprights, cut where it crosses them. */
function between(dots: readonly Dot[], from: number, to: number): Dot[][] {
  const out: Dot[][] = [];
  let run: Dot[] = [];
  const cross = (a: Dot, b: Dot, x: number): Dot => {
    const t = (x - a[0]) / (b[0] - a[0]);
    return [x, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  };
  dots.forEach((d, i) => {
    const was = dots[i - 1];
    const inside = d[0] >= from && d[0] < to;
    if (was) {
      const cuts = [from, to].filter((x) => (was[0] < x) !== (d[0] < x)).sort((m, n) => (m - n) * Math.sign(d[0] - was[0]));
      for (const x of cuts) {
        const at = cross(was, d, x);
        if (run.length) out.push([...run, at]), (run = []);
        else run = [at];
      }
    }
    if (inside) run.push(d);
  });
  if (run.length) out.push(run);
  return out.filter((r) => r.length > 1 || dots.length === 1);
}

const press = 0.5;

/** A ring, a line under or through, or a highlighter's sweep, over one row of words. In hundredths, from the row's middle at its left. */
function overRow(mark: Stroke['mark'], w: number, h: number): Dot[] {
  if (mark === 'ring') {
    const [rx, ry] = [w / 2 + 21, h / 2 + 10];
    // Squarer than an oval, so a ring round a long word clears its first and last letters.
    const power = 2 / 2.5;
    return Array.from({ length: 49 }, (_, i): Dot => {
      const a = -Math.PI * 0.6 + (i / 48) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      return [w / 2 + Math.sign(c) * Math.abs(c) ** power * rx, Math.sign(s) * Math.abs(s) ** power * ry, press];
    });
  }
  const y = mark === 'underline' ? h / 2 - 4 : mark === 'strike' ? 5 : 0;
  const over = mark === 'mark' ? 0 : 6;
  return [[-over, y, press], [w + over, y, press]];
}

/** How a group is drawn on a page, in pieces: one for most, one for each row for ink that lies along words that have wrapped. */
export function piecesOf(group: InkGroup, on: InkOn, stand: Stand): Piece[] {
  const unit = unitOf(on, stand, group.wide);
  const { left, top } = origin(on, stand);
  const mark = group.strokes[0].mark;

  if (mark === 'bracket' && stand.foot !== undefined) {
    const xs = group.strokes[0].dots.map((d) => d[0]);
    const [lip, edge] = on === 'left' ? [Math.max(...xs), Math.min(...xs)] : [Math.min(...xs), Math.max(...xs)];
    const [from, to] = [(stand.rows[0].top - top) / unit, (stand.foot - top) / unit];
    const dots: Dot[] = [[lip, from, press], [edge, from, press], [edge, to, press], [lip, to, press]];
    return [fitted({ strokes: [{ ...group.strokes[0], dots }], left, top, across: unit, down: unit }, stand, on)];
  }
  if (mark && mark !== 'bracket') {
    return stand.rows.map((row) => {
      const [w, h] = [(row.right - row.left) / unit, (row.bottom - row.top) / unit];
      return { strokes: group.strokes.map((s) => ({ ...s, wide: mark === 'mark' ? h * 0.94 : s.wide, dots: overRow(mark, w, h) })), left: row.left, top: middle(row), across: unit, down: unit };
    });
  }

  if (on === 'words' && group.wide > 20) {
    const now = stand.rows.reduce((n, r) => n + r.right - r.left, 0) / unit;
    const by = Math.max(0.5, Math.min(2, now / group.wide)) || 1;
    if (stand.rows.length > 1) {
      let from = -1e6;
      let done = 0;
      return stand.rows.map((row, i) => {
        const start = done;
        done += (row.right - row.left) / unit;
        const to = i === stand.rows.length - 1 ? 1e6 : done / by;
        const strokes = group.strokes.flatMap((s) => between(s.dots, from, to).map((dots) => ({ ...s, dots: dots.map(([x, y, p]): Dot => [x - start / by, y, p]) })));
        from = to;
        return { strokes, left: row.left, top: middle(row), across: unit * by, down: unit };
      });
    }
    return [{ strokes: group.strokes, left, top, across: unit * by, down: unit }];
  }
  return [fitted({ strokes: group.strokes, left, top, across: unit, down: unit }, stand, on)];
}

/** Ink beside the words, or over many lines, brought in from past the edge of a narrower page; made smaller when a margin is too thin for it. */
function fitted(piece: Piece, stand: Stand, on: InkOn): Piece {
  if (on === 'picture' || on === 'words' || on === 'page') return piece;
  const f = frameOf(piece.strokes);
  const wide = (f.right - f.left) * piece.across;
  const room = on === 'left' ? stand.column.left - stand.edge.left : on === 'right' ? stand.edge.right - stand.column.right : stand.edge.right - stand.edge.left;
  const by = wide > room && on !== 'lines' ? Math.max(0.5, room / wide) : wide > room ? room / wide : 1;
  const across = piece.across * by;
  let left = piece.left;
  if (left + f.right * across > stand.edge.right) left = stand.edge.right - f.right * across;
  if (left + f.left * across < stand.edge.left) left = stand.edge.left - f.left * across;
  return { ...piece, left, across, down: piece.down * by };
}

/** Points on the page, written down against the letters they are tied to. */
export const inward = (dots: readonly Dot[], at: { left: number; top: number }, unit: number): Dot[] => dots.map(([x, y, p]) => [(x - at.left) / unit, (y - at.top) / unit, p]);

/** Written points back on the page. */
export const outward = (dots: readonly Dot[], piece: Piece): Dot[] => dots.map(([x, y, p]) => [piece.left + x * piece.across, piece.top + y * piece.down, p]);
