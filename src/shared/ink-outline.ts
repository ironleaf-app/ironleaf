// SPDX-License-Identifier: AGPL-3.0-or-later
// A stroke as a shape with an inside: thick where it was pressed, thin where the pen came down and left, with no
// corners the hand didn't make. Lengths are the stroke's own (note-ink.ts), so one path serves every size.

import type { Dot, Stroke } from './note-ink';

type Spot = [number, number, number];
const tenth = (n: number): number => Math.round(n * 10) / 10;

/** The points with the hand's tremor and the screen's steps taken out, close enough together to bend smoothly. */
function smooth(dots: readonly Dot[], step: number): Spot[] {
  const out: Spot[] = [[...dots[0]] as Spot];
  for (let i = 0; i < dots.length - 1; i++) {
    const [a, b, c, d] = [dots[Math.max(0, i - 1)], dots[i], dots[i + 1], dots[Math.min(dots.length - 1, i + 2)]];
    const gap = Math.hypot(c[0] - b[0], c[1] - b[1]);
    if (gap < 0.01) continue;
    const parts = Math.min(24, Math.max(1, Math.ceil(gap / step)));
    // The curve's leanings at each end, held to the length between them so a far point can't throw a loop.
    const lean = (p: Dot, q: Dot, k: 0 | 1) => {
      const far = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      return ((q[k] - p[k]) / far) * gap;
    };
    const turn = (p: Dot, q: Dot, r: Dot) => {
      const [ux, uy, vx, vy] = [q[0] - p[0], q[1] - p[1], r[0] - q[0], r[1] - q[1]];
      const size = Math.hypot(ux, uy) * Math.hypot(vx, vy);
      return size ? (ux * vx + uy * vy) / size : 1;
    };
    // A sharp corner stays one: the curve arrives and leaves straight.
    const sharpB = i > 0 && turn(a, b, c) < 0.35;
    const sharpC = i < dots.length - 2 && turn(b, c, d) < 0.35;
    const [m0x, m0y] = sharpB ? [c[0] - b[0], c[1] - b[1]] : [lean(a, c, 0), lean(a, c, 1)];
    const [m1x, m1y] = sharpC ? [c[0] - b[0], c[1] - b[1]] : [lean(b, d, 0), lean(b, d, 1)];
    for (let n = 1; n <= parts; n++) {
      const t = n / parts;
      const [t2, t3] = [t * t, t * t * t];
      const [h00, h10, h01, h11] = [2 * t3 - 3 * t2 + 1, t3 - 2 * t2 + t, -2 * t3 + 3 * t2, t3 - t2];
      out.push([h00 * b[0] + h10 * m0x + h01 * c[0] + h11 * m1x, h00 * b[1] + h10 * m0y + h01 * c[1] + h11 * m1y, b[2] + (c[2] - b[2]) * t]);
    }
  }
  return out;
}

const round = (x: number, y: number, r: number): string => `M${tenth(x - r)} ${tenth(y)}a${tenth(r)} ${tenth(r)} 0 1 1 ${tenth(2 * r)} 0a${tenth(r)} ${tenth(r)} 0 1 1 ${tenth(-2 * r)} 0Z`;

/** The stroke's outline as an SVG path. `even`: the same width all along, as a ruler or a highlighter gives. */
export function strokePath(dots: readonly Dot[], wide: number, even = false): string {
  if (!dots.length) return '';
  const half = Math.max(0.5, wide / 2);
  const heavy = (p: number) => half * (even ? 1 : 0.45 + 1.1 * Math.max(0, Math.min(1, p)));
  const spots = smooth(dots, Math.max(3, half * 1.2));
  if (spots.length < 2) return round(dots[0][0], dots[0][1], heavy(dots[0][2]) * (even ? 1 : 1.15));
  const along: number[] = [0];
  for (let i = 1; i < spots.length; i++) along.push(along[i - 1] + Math.hypot(spots[i][0] - spots[i - 1][0], spots[i][1] - spots[i - 1][1]));
  const length = along[along.length - 1];
  const taper = Math.min(length * 0.3, wide * 2.2);
  const radius = spots.map((s, i) => {
    const r = heavy((spots[Math.max(0, i - 1)][2] + 2 * s[2] + spots[Math.min(spots.length - 1, i + 1)][2]) / 4);
    if (even || taper < 1) return r;
    const [inn, out] = [Math.min(1, along[i] / taper), Math.min(1, (length - along[i]) / taper)];
    return r * (0.55 + 0.45 * Math.sin((Math.PI / 2) * inn)) * (0.3 + 0.7 * Math.sin((Math.PI / 2) * out));
  });
  const left: string[] = [];
  const right: string[] = [];
  const joins: string[] = [];
  let [lx, ly] = [0, 0];
  spots.forEach((s, i) => {
    const [p, q] = [spots[Math.max(0, i - 1)], spots[Math.min(spots.length - 1, i + 1)]];
    let [dx, dy] = [q[0] - p[0], q[1] - p[1]];
    const size = Math.hypot(dx, dy);
    if (size > 1e-6) [dx, dy] = [dx / size, dy / size];
    else [dx, dy] = [lx, ly];
    // Where the hand turned back on itself the two sides part: a round join fills it.
    if (i > 0 && i < spots.length - 1) {
      const [ax, ay, bx, by] = [s[0] - p[0], s[1] - p[1], q[0] - s[0], q[1] - s[1]];
      const bend = Math.hypot(ax, ay) * Math.hypot(bx, by);
      if (bend && (ax * bx + ay * by) / bend < 0.6) joins.push(round(s[0], s[1], radius[i]));
    }
    [lx, ly] = [dx, dy];
    const r = radius[i];
    left.push(`${tenth(s[0] + dy * r)} ${tenth(s[1] - dx * r)}`);
    right.push(`${tenth(s[0] - dy * r)} ${tenth(s[1] + dx * r)}`);
  });
  const end = radius[radius.length - 1];
  const start = radius[0];
  const cap = (r: number, to: string) => (even && half > 30 ? `L${to}` : `A${tenth(r)} ${tenth(r)} 0 0 1 ${to}`);
  return `M${left.join('L')}${cap(end, right[right.length - 1])}L${right.reverse().slice(1).join('L')}${cap(start, left[0])}Z${joins.join('')}`;
}

/** How hard a pen that can't feel is taken to press: a slow hand leaves more ink than a quick one. `speed` is in letter heights a second. */
export function pressOf(speed: number, last: number): number {
  const want = Math.max(0.18, Math.min(0.86, 0.86 - speed / 42));
  return last + (want - last) * 0.28;
}

/** The dots worth keeping: the shape to within `slack`, and where the pressing changed. */
export function thin(dots: readonly Dot[], slack = 2.2): Dot[] {
  if (dots.length < 3) return [...dots];
  const keep = new Uint8Array(dots.length);
  keep[0] = keep[dots.length - 1] = 1;
  const todo: [number, number][] = [[0, dots.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop()!;
    let [far, at] = [slack, -1];
    const [p, q] = [dots[a], dots[b]];
    const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
    const size = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      const d = dots[i];
      const t = size ? Math.max(0, Math.min(1, ((d[0] - p[0]) * dx + (d[1] - p[1]) * dy) / size)) : 0;
      const off = Math.hypot(d[0] - p[0] - t * dx, d[1] - p[1] - t * dy) + Math.abs(d[2] - p[2] - t * (q[2] - p[2])) * 5;
      if (off > far) [far, at] = [off, i];
    }
    if (at > 0) {
      keep[at] = 1;
      todo.push([a, at], [at, b]);
    }
  }
  return dots.filter((_, i) => keep[i]);
}

export interface Frame {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
/** The smallest frame round some strokes. */
export function frameOf(strokes: readonly Pick<Stroke, 'dots'>[]): Frame {
  const f = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (const s of strokes)
    for (const [x, y] of s.dots) {
      if (x < f.left) f.left = x;
      if (x > f.right) f.right = x;
      if (y < f.top) f.top = y;
      if (y > f.bottom) f.bottom = y;
    }
  return f;
}

/** How near a stroke comes to a place. */
export function reach(dots: readonly Dot[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 0; i < dots.length; i++) {
    const [p, q] = [dots[i], dots[Math.min(dots.length - 1, i + 1)]];
    const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
    const size = dx * dx + dy * dy;
    const t = size ? Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / size)) : 0;
    best = Math.min(best, Math.hypot(x - p[0] - t * dx, y - p[1] - t * dy));
  }
  return best;
}
