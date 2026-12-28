// node --test tests/tidy-shape.test.mjs — a wobbly stroke held still becomes the shape that was meant (src/shared/tidy-shape.ts), and one that
// isn't plainly anything is left alone.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { built, chance, ring, wobbly } from './ink-kit.mjs';

let T;
before(async () => { [T] = await built('src/shared/tidy-shape.ts'); });

const LETTER = 18;
const SEEDS = [1, 2, 3, 5, 8, 13, 21, 34, 55, 89];
/** What each of the made-up hands was taken to mean. */
const kinds = (draw) => SEEDS.map((s) => T.shapeOf(draw(s), LETTER)?.kind ?? 'nothing');
const all = (kind) => SEEDS.map(() => kind);

test('lines, at any slope; one nearly level is level', () => {
  assert.deepEqual(kinds((s) => wobbly([[10, 10], [210, 60]], s)), all('line'));
  assert.deepEqual(kinds((s) => wobbly([[10, 200], [16, 20]], s)), all('line'));
  const flat = T.shapeOf(wobbly([[10, 50], [180, 55]], 4), LETTER);
  assert.equal(flat.a[1], flat.b[1]);
});

test('rings: round ones, wide ones, not quite closed, gone round a bit too far, either way', () => {
  for (const turns of [0.94, 1, 1.08, 1.16]) assert.deepEqual(kinds((s) => ring(100, 60, 70, 20, s, turns)), all('oval'), `an oval, ${turns} times round`);
  assert.deepEqual(kinds((s) => ring(100, 60, 40, 42, s)), all('oval'));
  assert.deepEqual(kinds((s) => ring(100, 60, 60, 22, s).reverse()), all('oval'));
  const circle = T.shapeOf(ring(100, 60, 40, 43, 3), LETTER);
  assert.equal(circle.rx, circle.ry, 'one nearly round is round');
});

test('boxes and triangles', () => {
  assert.deepEqual(kinds((s) => wobbly([[20, 20], [160, 22], [158, 90], [18, 88], [21, 23]], s)), all('box'));
  assert.deepEqual(kinds((s) => wobbly([[20, 90], [80, 10], [140, 92], [24, 91]], s)), all('triangle'));
  assert.deepEqual(kinds((s) => wobbly([[80, 10], [140, 92], [22, 90], [78, 13]], s)), all('triangle'));
});

test('arrows without lifting: at the end, at the start, at both', () => {
  const end = (s) => wobbly([[10, 100], [150, 40], [124, 38], [150, 40], [138, 64]], s, 0.8);
  assert.deepEqual(kinds(end), all('arrow'));
  assert.equal(T.shapeOf(end(1), LETTER).at, 'end');
  const start = (s) => wobbly([[36, 78], [10, 100], [44, 104], [10, 100], [170, 40]], s, 0.8);
  assert.deepEqual(SEEDS.map((s) => T.shapeOf(start(s), LETTER)?.at), SEEDS.map(() => 'start'));
  const both = (s) => wobbly([[38, 82], [10, 100], [40, 112], [10, 100], [210, 100], [184, 84], [210, 100], [182, 114]], s, 0.8);
  assert.deepEqual(SEEDS.map((s) => T.shapeOf(both(s), LETTER)?.at), SEEDS.map(() => 'both'));
});

test('ticks and brackets', () => {
  assert.deepEqual(kinds((s) => wobbly([[10, 30], [20, 44], [50, 4]], s, 0.6)), all('tick'));
  assert.deepEqual(kinds((s) => wobbly([[30, 10], [16, 11], [15, 120], [31, 121]], s, 0.6)), all('bracket'));
  assert.equal(T.shapeOf(wobbly([[30, 10], [16, 11], [15, 120], [31, 121]], 2, 0.6), LETTER).side, 'left');
  assert.equal(T.shapeOf(wobbly([[10, 10], [24, 11], [25, 120], [9, 121]], 2, 0.6), LETTER).side, 'right');
});

test('nothing it is unsure of: handwriting, a spiral, a wave, a zigzag, a dot, a "C", an "S", a "2"', () => {
  const wave = (s) => wobbly(Array.from({ length: 60 }, (_, i) => [i * 4, 40 + Math.sin(i / 3) * 14]), s);
  const spiral = (s) => wobbly(Array.from({ length: 90 }, (_, i) => [100 + Math.cos(i / 6) * i * 0.7, 100 + Math.sin(i / 6) * i * 0.7]), s);
  const zigzag = (s) => wobbly([[0, 0], [30, 40], [60, 0], [90, 40], [120, 0], [150, 40]], s);
  const writing = (s) => wobbly(Array.from({ length: 70 }, (_, i) => [i * 2 + Math.sin(i / 1.6) * 7, 40 + Math.cos(i / 1.6) * 9]), s);
  const cee = (s) => wobbly(Array.from({ length: 30 }, (_, i) => [60 + Math.cos(0.9 + i / 6.8) * 30, 60 + Math.sin(0.9 + i / 6.8) * 34]), s);
  const ess = (s) => wobbly([[50, 10], [20, 8], [12, 24], [30, 36], [48, 50], [36, 66], [10, 62]], s);
  const two = (s) => wobbly([[10, 20], [20, 8], [36, 10], [38, 26], [12, 60], [44, 58]], s);
  for (const [name, draw] of Object.entries({ wave, spiral, zigzag, writing, cee, ess, two })) assert.deepEqual(kinds(draw), all('nothing'), name);
  assert.equal(T.shapeOf([[4, 4], [5, 4], [5, 5], [4, 5]], LETTER), null);
  assert.equal(T.shapeOf([], LETTER), null);
  assert.equal(T.shapeOf([[0, 0], [NaN, 3], [4, 4], [9, 9], [12, 12]], LETTER), null);
});

test('scribbles made at random are hardly ever called something', () => {
  let named = 0;
  for (let n = 1; n <= 300; n++) {
    const r = chance(n);
    const kind = T.shapeOf(wobbly(Array.from({ length: 7 + Math.floor(r() * 6) }, () => [r() * 160, r() * 90]), n), LETTER)?.kind;
    if (kind) named++;
  }
  assert.ok(named <= 9, `${named} of 300`);
});

test('a line under words, one through them and a ring round one say which words they mean', () => {
  // Three words on a row, one below.
  const words = [{ left: 0, right: 50, top: 10, bottom: 32 }, { left: 56, right: 120, top: 10, bottom: 32 }, { left: 126, right: 200, top: 10, bottom: 32 }, { left: 0, right: 90, top: 42, bottom: 64 }];
  const line = (x1, x2, y) => T.snapTo({ kind: 'line', a: [x1, y], b: [x2, y] }, words, LETTER);
  assert.deepEqual(line(58, 118, 31), { mark: 'underline', first: 1, last: 1 });
  assert.deepEqual(line(4, 196, 34), { mark: 'underline', first: 0, last: 2 });
  assert.deepEqual(line(58, 190, 21), { mark: 'strike', first: 1, last: 2 });
  assert.equal(line(58, 190, 110), null, 'nowhere near words');
  assert.deepEqual(T.snapTo({ kind: 'oval', x: 88, y: 22, rx: 38, ry: 16 }, words, LETTER), { mark: 'ring', first: 1, last: 1 });
  assert.equal(T.snapTo({ kind: 'oval', x: 88, y: 40, rx: 90, ry: 50 }, words, LETTER), null, 'a big ring is only a ring');
});

test('every shape can be drawn, whatever its size', () => {
  const some = [T.shapeOf(ring(100, 60, 70, 20, 1), LETTER), T.shapeOf(wobbly([[10, 100], [150, 40], [124, 38], [150, 40], [138, 64]], 1, 0.8), LETTER), { kind: 'line', a: [0, 0], b: [0, 0] }, { kind: 'arrow', a: [3, 3], b: [3, 3], at: 'both' }];
  for (const shape of some) for (const [x, y] of T.pointsOf(shape, 2)) assert.ok(Number.isFinite(x) && Number.isFinite(y), shape.kind);
});
