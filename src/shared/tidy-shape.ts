// SPDX-License-Identifier: AGPL-3.0-or-later
// The shape a wobbly stroke was meant to be, when it is plain which one: a line, an arrow, a circle, an oval, a box, a
// triangle, a tick or a bracket. Unsure is null, and the stroke stays as it was drawn.

export type XY = readonly [number, number];

export type Shape =
  | { kind: 'line'; a: XY; b: XY }
  | { kind: 'arrow'; a: XY; b: XY; at: 'end' | 'start' | 'both' }
  | { kind: 'oval'; x: number; y: number; rx: number; ry: number }
  | { kind: 'box'; left: number; top: number; right: number; bottom: number }
  | { kind: 'triangle'; points: readonly [XY, XY, XY] }
  | { kind: 'tick'; points: readonly [XY, XY, XY] }
  | { kind: 'bracket'; side: 'left' | 'right'; x: number; top: number; bottom: number; deep: number };

export type ShapeKind = Shape['kind'];

const far = (a: XY, b: XY): number => Math.hypot(b[0] - a[0], b[1] - a[1]);
const offLine = (p: XY, a: XY, b: XY): number => {
  const size = far(a, b);
  return size ? Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / size : far(p, a);
};

/** The stroke with its points evenly spaced, so a slow corner counts no more than a quick side. */
function even(points: readonly XY[], count = 72): XY[] {
  let length = 0;
  for (let i = 1; i < points.length; i++) length += far(points[i - 1], points[i]);
  const step = length / (count - 1);
  if (!step) return [];
  const out: XY[] = [points[0]];
  let left = step;
  for (let i = 1; i < points.length; i++) {
    let from = points[i - 1];
    let gap = far(from, points[i]);
    while (gap >= left && out.length < count - 1) {
      const t = left / gap;
      from = [from[0] + (points[i][0] - from[0]) * t, from[1] + (points[i][1] - from[1]) * t];
      out.push(from);
      gap -= left;
      left = step;
    }
    left -= gap;
  }
  out.push(points[points.length - 1]);
  return out;
}

/** The corners of a stroke: the fewest points that keep its shape to within `slack`. */
function corners(points: readonly XY[], slack: number): number[] {
  const keep = new Set([0, points.length - 1]);
  const todo: [number, number][] = [[0, points.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop()!;
    let [most, at] = [slack, -1];
    for (let i = a + 1; i < b; i++) {
      const off = far(points[a], points[b]) < slack ? far(points[i], points[a]) : offLine(points[i], points[a], points[b]);
      if (off > most) [most, at] = [off, i];
    }
    if (at > 0) keep.add(at), todo.push([a, at], [at, b]);
  }
  return [...keep].sort((a, b) => a - b);
}

/** The angle between two ways of going, 0 (the same) to 180 (back again). */
const turn = (a: XY, b: XY, c: XY, d: XY): number => {
  const [ux, uy, vx, vy] = [b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]];
  const size = Math.hypot(ux, uy) * Math.hypot(vx, vy);
  return size ? (Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / size))) * 180) / Math.PI : 0;
};

/** Those corners without the ones a long side only bends at. */
function turns(points: readonly XY[], at: readonly number[]): number[] {
  const kept = [...at];
  for (let i = 1; i < kept.length - 1; ) {
    if (turn(points[kept[i - 1]], points[kept[i]], points[kept[i]], points[kept[i + 1]]) < 28) kept.splice(i, 1);
    else i++;
  }
  return kept;
}

/** A stroke gone right round and a bit over, cut where it met its beginning. Null when it never came back. */
function closed(p: readonly XY[], size: number): readonly XY[] | null {
  let at = -1;
  let near = size * 0.3;
  for (let i = Math.floor(p.length * 0.62); i < p.length; i++) {
    const gap = far(p[i], p[0]);
    if (gap < near) [near, at] = [gap, i];
  }
  if (at < 0) return null;
  // What was drawn past there has to go over the beginning again, or it is a tail, and the shape something else.
  const first = p.slice(0, Math.ceil(p.length * 0.45));
  for (let i = at; i < p.length; i++) if (Math.min(...first.map((q) => far(p[i], q))) > size * 0.17) return null;
  return p.slice(0, at + 1);
}

/** How far the points stray from a line drawn through the ends, as a share of its length. */
const strays = (points: readonly XY[]): number => {
  const [a, b] = [points[0], points[points.length - 1]];
  const size = far(a, b);
  return size ? Math.max(...points.map((p) => offLine(p, a, b))) / size : 1;
};

const level = (a: XY, b: XY): [XY, XY] => {
  // Meant to be level, or upright: within five degrees it is.
  const slope = (Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0])) * 180) / Math.PI;
  if (slope < 5 || slope > 175) return [[a[0], (a[1] + b[1]) / 2], [b[0], (a[1] + b[1]) / 2]];
  if (Math.abs(slope - 90) < 5) return [[(a[0] + b[0]) / 2, a[1]], [(a[0] + b[0]) / 2, b[1]]];
  return [a, b];
};

/** An arrow drawn without lifting: a long shaft, then a head at one end or at both, gone over like a "7" or a "Z". */
function arrow(p: readonly XY[], at: readonly number[], length: number): Shape | null {
  const legs = at.slice(1).map((end, i) => ({ from: p[at[i]], to: p[end], size: far(p[at[i]], p[end]) }));
  if (legs.length < 2 || legs.length > 7) return null;
  const long = legs.reduce((a, b) => (b.size > a.size ? b : a));
  const which = legs.indexOf(long);
  if (long.size < length * 0.42) return null;
  const head = (some: typeof legs, tip: XY): boolean => some.length > 0 && some.length <= 3 && some.every((l) => l.size < long.size * 0.45 && far(l.from, tip) < long.size * 0.42 && far(l.to, tip) < long.size * 0.42);
  const [first, last] = [legs.slice(0, which), legs.slice(which + 1)];
  const back = (l: { from: XY; to: XY }, from: XY, to: XY) => turn(l.from, l.to, from, to);
  const ending = head(last, long.to) && back(last[0], long.from, long.to) > 105 && back(last[0], long.from, long.to) < 172;
  const starting = head(first, long.from) && back(first[first.length - 1], long.from, long.to) > 105 && back(first[first.length - 1], long.from, long.to) < 172;
  // One short leg back is as likely a tick as half a head: an arrow has both barbs.
  if (ending && last.length < 2 && !starting) return null;
  if (starting && first.length < 2 && !ending) return null;
  if ((last.length && !ending) || (first.length && !starting) || (!ending && !starting)) return null;
  const [a, b] = level(long.from, long.to);
  return { kind: 'arrow', a, b, at: ending && starting ? 'both' : ending ? 'end' : 'start' };
}

const round = (points: readonly XY[]) => {
  const [xs, ys] = [points.map((q) => q[0]), points.map((q) => q[1])];
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return { left, right, top, bottom, w: right - left, h: bottom - top };
};

/** A stroke that came back to where it began: a ring, a box or a triangle. */
function closedShape(whole: readonly XY[], size: number): Shape | null {
  const { left, right, top, bottom, w, h } = round(whole);
  const [cx, cy] = [(left + right) / 2, (top + bottom) / 2];
  const [rx, ry] = [w / 2, h / 2];
  const off = whole.map((q) => Math.abs(Math.hypot((q[0] - cx) / rx, (q[1] - cy) / ry) - 1));
  const ovalOff = off.reduce((s, n) => s + n, 0) / off.length;
  let area = 0;
  for (let i = 0; i < whole.length; i++) {
    const [m, q] = [whole[i], whole[(i + 1) % whole.length]];
    area += m[0] * q[1] - q[0] * m[1];
  }
  const full = Math.abs(area) / 2 / (w * h);
  const points = corners(whole, size * 0.075).map((n) => whole[n]);
  // The end is the beginning again; so is a corner cut a little short of it.
  const sides = points.filter((q, i) => points.slice(0, i).every((m) => far(q, m) > size * 0.18));
  const onBox = whole.reduce((s, q) => s + Math.min(Math.abs(q[0] - left) / w, Math.abs(q[0] - right) / w, Math.abs(q[1] - top) / h, Math.abs(q[1] - bottom) / h), 0) / whole.length;
  if (full > 0.84 && onBox < 0.05 && ovalOff > 0.075) return { kind: 'box', left, top, right, bottom };
  if (sides.length === 3 && full > 0.36 && full < 0.66 && ovalOff > 0.14) {
    const base = sides.toSorted((m, n) => n[1] - m[1]);
    // A base meant to be level is.
    const flat = Math.abs(base[0][1] - base[1][1]) < h * 0.12 ? (base[0][1] + base[1][1]) / 2 : null;
    const three = sides.map((q): XY => (flat !== null && q !== base[2] ? [q[0], flat] : q));
    return { kind: 'triangle', points: [three[0], three[1], three[2]] };
  }
  if (ovalOff < 0.15 && full > 0.62 && full < 0.9) {
    const same = Math.abs(rx - ry) < Math.max(rx, ry) * 0.14;
    const r = (rx + ry) / 2;
    return { kind: 'oval', x: cx, y: cy, rx: same ? r : rx, ry: same ? r : ry };
  }
  return null;
}

/** What a stroke was meant to be, or null when that isn't plain. `letter` is how tall the letters round it are. */
export function shapeOf(drawn: readonly XY[], letter: number): Shape | null {
  if (drawn.length < 4) return null;
  const p = even(drawn);
  if (p.length < 8) return null;
  const { top, bottom, w, h } = round(p);
  const size = Math.hypot(w, h);
  if (size < letter * 0.55) return null;
  let length = 0;
  for (let i = 1; i < p.length; i++) length += far(p[i - 1], p[i]);
  const [a, z] = [p[0], p[p.length - 1]];

  if (far(a, z) > length * 0.93 && strays(p) < 0.07) {
    const [from, to] = level(a, z);
    return { kind: 'line', a: from, b: to };
  }

  const whole = length > size * 1.7 && length < size * 4.4 && Math.min(w, h) > size * 0.12 ? closed(p, size) : null;
  if (whole) return closedShape(whole, size);

  const found = arrow(p, turns(p, corners(p, Math.max(letter * 0.2, size * 0.035))), length);
  if (found) return found;

  const c = turns(p, corners(p, size * 0.07)).map((n) => p[n]);
  // Down a little to the right, then a longer way up.
  if (c.length === 3 && c[1][0] > c[0][0] - w * 0.1 && c[2][0] > c[1][0] && c[1][1] > c[0][1] && c[1][1] > c[2][1]) {
    const [short, long] = [far(c[0], c[1]), far(c[1], c[2])];
    if (long > short * 1.15 && short > long * 0.16 && turn(c[0], c[1], c[1], c[2]) > 45) return { kind: 'tick', points: [c[0], c[1], c[2]] };
    return null;
  }

  // Upright, with both ends turned the same way: beside some lines.
  if (h > w * 2 && h > letter * 1.4) {
    const middle = p.filter((q) => q[1] > top + h * 0.25 && q[1] < bottom - h * 0.25);
    const back = middle.reduce((s, q) => s + q[0], 0) / Math.max(1, middle.length);
    const straight = Math.max(...middle.map((q) => Math.abs(q[0] - back))) < Math.max(h * 0.07, letter * 0.2);
    const [one, two] = [a[0] - back, z[0] - back];
    const opens = Math.min(Math.abs(one), Math.abs(two));
    if (straight && Math.sign(one) === Math.sign(two) && opens > Math.max(letter * 0.16, h * 0.035) && Math.abs(a[1] - z[1]) > h * 0.8) return { kind: 'bracket', side: one > 0 ? 'left' : 'right', x: back, top, bottom, deep: Math.min(Math.abs(one), letter * 0.6) };
  }
  return null;
}

/** The pen's way round a shape, for a nib as wide as `nib`. */
export function pointsOf(shape: Shape, nib: number): XY[] {
  switch (shape.kind) {
    case 'line':
      return [shape.a, shape.b];
    case 'arrow': {
      const { a, b, at } = shape;
      const size = far(a, b) || 1;
      const barb = Math.min(size * 0.38, nib * 4.5 + size * 0.07);
      const [dx, dy] = [(b[0] - a[0]) / size, (b[1] - a[1]) / size];
      const spread = (tip: XY, back: 1 | -1, side: 1 | -1): XY => [tip[0] - back * dx * barb * 0.86 + side * dy * barb * 0.52, tip[1] - back * dy * barb * 0.86 - side * dx * barb * 0.52];
      const out: XY[] = at === 'end' ? [a] : [spread(a, -1, 1), a, spread(a, -1, -1), a];
      out.push(b);
      if (at !== 'start') out.push(spread(b, 1, 1), b, spread(b, 1, -1));
      return out;
    }
    case 'oval':
      return Array.from({ length: 41 }, (_, i): XY => {
        const turned = -Math.PI * 0.62 + (i / 40) * Math.PI * 2;
        return [shape.x + Math.cos(turned) * shape.rx, shape.y + Math.sin(turned) * shape.ry];
      });
    case 'box':
      return [[shape.left, shape.top], [shape.right, shape.top], [shape.right, shape.bottom], [shape.left, shape.bottom], [shape.left, shape.top]];
    case 'triangle':
      return [...shape.points, shape.points[0]];
    case 'tick':
      return [...shape.points];
    case 'bracket': {
      const lip = shape.x + (shape.side === 'left' ? shape.deep : -shape.deep);
      return [[lip, shape.top], [shape.x, shape.top], [shape.x, shape.bottom], [lip, shape.bottom]];
    }
  }
}

/** A word, or some words, on one row of the page. */
export interface Row {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface Snap {
  mark: 'ring' | 'underline' | 'strike' | 'bracket';
  /** Which of the words it takes in, first and last. */
  first: number;
  last: number;
}

/** What a shape says about the words it was drawn on, if anything. `words` are the words near it, row by row. */
export function snapTo(shape: Shape, words: readonly Row[], letter: number): Snap | null {
  const taken = (test: (w: Row) => boolean) => {
    const all = words.flatMap((w, i) => (test(w) ? [i] : []));
    return all.length ? { first: all[0], last: all[all.length - 1] } : null;
  };
  if (shape.kind === 'line') {
    const [left, right] = [Math.min(shape.a[0], shape.b[0]), Math.max(shape.a[0], shape.b[0])];
    if (Math.abs(shape.a[1] - shape.b[1]) > Math.max(letter * 0.35, (right - left) * 0.06) || right - left < letter * 0.5) return null;
    const y = (shape.a[1] + shape.b[1]) / 2;
    const of = (part: (w: Row) => boolean) => taken((w) => part(w) && Math.min(right, w.right) - Math.max(left, w.left) > Math.min((w.right - w.left) * 0.4, letter * 0.8));
    const low = of((w) => y >= w.top + (w.bottom - w.top) * 0.7 && y <= w.bottom + letter * 0.35);
    if (low) return { mark: 'underline', ...low };
    const through = of((w) => y > w.top + (w.bottom - w.top) * 0.28 && y < w.top + (w.bottom - w.top) * 0.7);
    return through ? { mark: 'strike', ...through } : null;
  }
  if (shape.kind === 'oval') {
    if (shape.ry > letter * 1.7) return null;
    const inside = taken((w) => {
      const over = Math.min(shape.x + shape.rx, w.right) - Math.max(shape.x - shape.rx, w.left);
      return over > (w.right - w.left) * 0.55 && Math.abs((w.top + w.bottom) / 2 - shape.y) < (w.bottom - w.top) * 0.5;
    });
    return inside && { mark: 'ring', ...inside };
  }
  return null;
}
