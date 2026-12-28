// Shapes in the hand: moved, grown, and told from a rest on the way.

import type { Shape, XY } from '../../../../shared/tidy-shape';

/** The hand only rested on its way: since the line was ruled it has gone much further, and round. */
export function goesOn(since: readonly XY[], shape: Shape): boolean {
  if (shape.kind !== 'line') return false;
  let [gone, swept] = [0, 0];
  for (let i = 1; i < since.length; i++) {
    const [a, b] = [since[i - 1], since[i]];
    gone += Math.hypot(b[0] - a[0], b[1] - a[1]);
    swept += (a[0] - since[0][0]) * (b[1] - since[0][1]) - (b[0] - since[0][0]) * (a[1] - since[0][1]);
  }
  return gone > 1.5 * Math.hypot(shape.a[0] - shape.b[0], shape.a[1] - shape.b[1]) && Math.abs(swept) / 2 > 0.012 * gone * gone;
}

/** Whether a place is inside what was drawn round. */
export function inside(round: readonly XY[], x: number, y: number): boolean {
  let is = false;
  for (let i = 0, j = round.length - 1; i < round.length; j = i++) {
    const [a, b] = [round[i], round[j]];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) is = !is;
  }
  return is;
}

/** A shape grown about a place, and moved. */
export function scaled(s: Shape, cx: number, cy: number, by: number, dx = 0, dy = 0): Shape {
  const at = ([x, y]: XY): XY => [cx + (x - cx) * by + dx, cy + (y - cy) * by + dy];
  switch (s.kind) {
    case 'line':
    case 'arrow':
      return { ...s, a: at(s.a), b: at(s.b) };
    case 'oval': {
      const [x, y] = at([s.x, s.y]);
      return { ...s, x, y, rx: s.rx * by, ry: s.ry * by };
    }
    case 'box': {
      const [[left, top], [right, bottom]] = [at([s.left, s.top]), at([s.right, s.bottom])];
      return { ...s, left, top, right, bottom };
    }
    case 'triangle':
    case 'tick':
      return { ...s, points: [at(s.points[0]), at(s.points[1]), at(s.points[2])] };
    case 'bracket': {
      const [x, top] = at([s.x, s.top]);
      return { ...s, x, top, bottom: at([s.x, s.bottom])[1], deep: s.deep * by };
    }
  }
}
