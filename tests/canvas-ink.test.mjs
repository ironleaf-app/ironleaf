// node --test tests/canvas-ink.test.mjs — ink on a canvas (src/renderer/src/views/canvas/ink.ts, 3.1): a stroke
// stored as our own node type and read back the same, smoothing and simplifying, the eraser's reach, resizing a stroke,
// and the board file staying valid for other readers (every other node and line untouched), plus the new layouts
// (geometry.ts `layout`).
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-canvas-ink-'));
let I;
let G;
let P;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const one = async (input, file) => {
    await build({ input: path.join(root, input), platform: 'node', output: { file: path.join(work, file), format: 'esm' }, logLevel: 'silent' });
    return import(pathToFileURL(path.join(work, file)).href);
  };
  I = await one('src/renderer/src/views/canvas/ink.ts', 'ink.mjs');
  G = await one('src/renderer/src/views/canvas/geometry.ts', 'g.mjs');
  P = await one('src/shared/project-canvas.ts', 'pc.mjs');
});
after(() => rmSync(work, { recursive: true, force: true }));

/** A wavy line of n points from (x0, y0), with a pen's pressure when asked. */
const wave = (n, x0 = 100, y0 = 200, pressure = false) =>
  Array.from({ length: n }, (_, i) => {
    const x = x0 + i * 3;
    const y = y0 + Math.sin(i / 6) * 20;
    return pressure ? [x, y, 0.3 + 0.5 * Math.sin((Math.PI * i) / (n - 1))] : [x, y];
  });

test('a stroke is a node of our own type: standard keys, its points relative to its box, inside it', () => {
  const n = I.strokeNode('s1', 'pen', 4, wave(60), '5');
  assert.equal(n.type, 'nv-ink');
  for (const k of ['x', 'y', 'width', 'height']) assert.equal(typeof n[k], 'number', k);
  assert.ok(Number.isInteger(n.x) && Number.isInteger(n.y) && Number.isInteger(n.width) && Number.isInteger(n.height));
  assert.equal(n.color, '5');
  assert.equal(n.nvInk.tool, 'pen');
  assert.equal(n.nvInk.size, 4);
  for (const [x, y] of n.nvInk.points) {
    assert.ok(x >= 0 && x <= n.width, `x ${x} inside 0…${n.width}`);
    assert.ok(y >= 0 && y <= n.height, `y ${y} inside 0…${n.height}`);
  }
  // The box sits round the line with room for its round ends.
  const abs = I.absolutePoints(n);
  assert.ok(Math.min(...abs.map((p) => p[0])) - n.x >= 2);
  assert.ok(Math.abs(abs[0][0] - 100) < 0.11 && Math.abs(abs[0][1] - 200) < 0.11, 'the first point is where the pen went down');
});

test('store and load round trip: written as the board file, read back, the stroke is the same', () => {
  const pts = wave(80, 50, 60, true);
  const stroke = I.strokeNode('ink1', 'pen', 3, pts);
  const board = { nodes: [stroke], edges: [] };
  const text = JSON.stringify(board, null, '\t');
  const back = P.readBoardText(text);
  assert.equal(back.damaged, false);
  assert.deepEqual(back.board.nodes[0], stroke);
  const data = I.inkData(back.board.nodes[0]);
  assert.equal(data.tool, 'pen');
  assert.ok(data.points.every((p) => p.length === 3), 'a pen’s pressure is kept');
  // Rounded to a tenth of a pixel and two places of pressure: small files.
  const tenth = (v) => Math.abs(v * 10 - Math.round(v * 10)) < 1e-6;
  assert.ok(data.points.every((p) => tenth(p[0]) && tenth(p[1]) && Math.abs(p[2] * 100 - Math.round(p[2] * 100)) < 1e-6));
  // A highlighter keeps its tool, a mouse's line has no pressure.
  const hl = I.strokeNode('ink2', 'highlighter', 14, wave(20), I.HIGHLIGHT_COLOUR);
  const hlBack = I.inkData(P.readBoardText(JSON.stringify({ nodes: [hl], edges: [] })).board.nodes[0]);
  assert.equal(hlBack.tool, 'highlighter');
  assert.ok(hlBack.points.every((p) => p.length === 2));
});

test('a damaged stroke is read as nothing to draw, never a crash', () => {
  assert.equal(I.inkData({ id: 'a', type: 'nv-ink', x: 0, y: 0, width: 10, height: 10 }), null);
  assert.equal(I.inkData({ id: 'a', type: 'nv-ink', x: 0, y: 0, width: 10, height: 10, nvInk: { points: 'no' } }), null);
  assert.equal(I.inkData({ id: 'a', type: 'nv-ink', x: 0, y: 0, width: 10, height: 10, nvInk: { points: [['x', 1], [1]] } }), null);
  assert.equal(I.inkData({ id: 'a', type: 'text', x: 0, y: 0, width: 10, height: 10 }), null);
  const odd = I.inkData({ id: 'a', type: 'nv-ink', x: 0, y: 0, width: 10, height: 10, nvInk: { tool: 'brush', size: -3, points: [[1, 2], [3, 4]] } });
  assert.equal(odd.tool, 'pen');
  assert.equal(odd.size, 4);
});

test('smoothing eases toward the pointer; simplifying keeps the shape with far fewer points', () => {
  assert.deepEqual(I.smoothPoint(undefined, [5, 5]), [5, 5]);
  const s = I.smoothPoint([0, 0], [10, 20], 0.5);
  assert.deepEqual(s, [5, 10]);
  const sp = I.smoothPoint([0, 0, 0.2], [10, 0, 0.6], 0.5);
  assert.ok(Math.abs(sp[2] - 0.4) < 1e-9, 'pressure eases too');

  // A straight line of 200 points is two points.
  const line = Array.from({ length: 200 }, (_, i) => [i, 2 * i]);
  assert.deepEqual(I.simplify(line, 0.5), [[0, 0], [199, 398]]);
  // A curve keeps its ends and stays within the tolerance of every dropped point.
  const curve = wave(300);
  const kept = I.simplify(curve, 0.6);
  assert.ok(kept.length < curve.length / 3, `${kept.length} of ${curve.length} kept`);
  assert.deepEqual(kept[0], curve[0]);
  assert.deepEqual(kept[kept.length - 1], curve[curve.length - 1]);
  const segDist = (p, a, b) => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  };
  for (const p of curve) {
    const d = Math.min(...kept.slice(1).map((b, i) => segDist(p, kept[i], b)));
    assert.ok(d <= 0.6 + 1e-9, `point ${p} is ${d} from the simplified line`);
  }
  // Short lines stay as they are.
  assert.deepEqual(I.simplify([[1, 1]]), [[1, 1]]);
  assert.deepEqual(I.simplify([[1, 1], [2, 2]]), [[1, 1], [2, 2]]);
});

test('the eraser touches a stroke along its line, not merely inside its box', () => {
  // A diagonal from (0,0) to (100,100), 4 px wide.
  const n = I.strokeNode('d', 'pen', 4, Array.from({ length: 11 }, (_, i) => [i * 10, i * 10]));
  assert.equal(I.inkHit(n, 50, 50, 5), true, 'on the line');
  assert.equal(I.inkHit(n, 50, 57, 5), true, 'within the eraser and half the width');
  assert.equal(I.inkHit(n, 80, 20, 5), false, 'inside the box but far from the line');
  assert.equal(I.inkHit(n, 300, 300, 5), false, 'nowhere near');
  // A fast sweep between two pointer events still catches a stroke it crossed.
  const other = I.strokeNode('h', 'pen', 2, [[0, 200], [100, 200]]);
  const far = I.strokeNode('f', 'pen', 2, [[0, 400], [100, 400]]);
  const hits = I.inkHitsAlong([n, other, far, { id: 't', type: 'text', x: 0, y: 0, width: 400, height: 400 }], { x: 50, y: 150 }, { x: 50, y: 250 }, 6);
  assert.deepEqual(hits, ['h']);
  // One dot is touched round its point.
  const dot = I.strokeNode('dot', 'pen', 6, [[10, 10]]);
  assert.equal(I.inkHit(dot, 14, 10, 2), true);
});

test('a resized stroke stretches its line into its new box', () => {
  const n = I.strokeNode('r', 'pen', 4, [[0, 0], [100, 50]]);
  const big = I.rescaleInk(n, { x: n.x + 10, y: n.y, width: (n.width - 8) * 2 + 8, height: n.height });
  const [a, b] = I.absolutePoints(big);
  assert.ok(Math.abs(b[0] - a[0] - 200) < 0.2, `now ${b[0] - a[0]} across`);
  assert.equal(big.nvInk.size, 4, 'its width stays');
  assert.notEqual(big.nvInk, n.nvInk);
  // Only moved: the same points.
  const moved = I.rescaleInk(n, { x: 500, y: 500, width: n.width, height: n.height });
  assert.equal(moved.nvInk, n.nvInk);
  assert.equal(moved.x, 500);
});

test('the file stays valid for other readers: other nodes and lines untouched, standard keys on every stroke', () => {
  const others = [
    { id: 'g', type: 'group', label: 'Plans', x: -20, y: -20, width: 500, height: 400, color: '4' },
    { id: 't', type: 'text', text: 'Hello', x: 0, y: 0, width: 200, height: 80, someoneElsesKey: { keep: true } },
    { id: 'f', type: 'file', file: 'Notes/A.md', x: 240, y: 0, width: 200, height: 120 },
    { id: 'l', type: 'link', url: 'https://example.com', x: 0, y: 200, width: 200, height: 80 },
  ];
  const edges = [{ id: 'e', fromNode: 't', fromSide: 'right', toNode: 'f', toSide: 'left', label: 'leads to' }];
  const original = JSON.stringify({ nodes: others, edges });
  const stroke = I.strokeNode('ink', 'highlighter', 14, wave(30, 10, 30), I.HIGHLIGHT_COLOUR);
  const text = JSON.stringify({ nodes: [...others, stroke], edges }, null, '\t');
  const parsed = JSON.parse(text);
  // Every node keeps the open format's required keys with their types.
  for (const n of parsed.nodes) {
    assert.equal(typeof n.id, 'string');
    assert.equal(typeof n.type, 'string');
    for (const k of ['x', 'y', 'width', 'height']) assert.ok(Number.isInteger(n[k]), `${n.id}.${k} is an integer`);
  }
  assert.equal(new Set(parsed.nodes.map((n) => n.id)).size, parsed.nodes.length, 'ids are unique');
  // The stroke adds one node of its own type, with its own data under one key of ours; the colour is a preset.
  const ink = parsed.nodes.filter((n) => n.type === 'nv-ink');
  assert.equal(ink.length, 1);
  assert.deepEqual(Object.keys(ink[0]).sort(), ['color', 'height', 'id', 'nvInk', 'type', 'width', 'x', 'y']);
  assert.match(ink[0].color, /^[1-6]$/);
  // Everything else is byte for byte as it was.
  assert.equal(JSON.stringify({ nodes: parsed.nodes.filter((n) => n.type !== 'nv-ink'), edges: parsed.edges }), original);
  // Our reader keeps the stroke and the rest.
  const back = P.readBoardText(text);
  assert.equal(back.board.nodes.length, 5);
  assert.equal(back.board.edges.length, 1);
});

test('layouts: a row, a column, a grid and tidy, from the top-left of the selection', () => {
  const cards = [
    { id: 'a', x: 300, y: 10, width: 100, height: 50 },
    { id: 'b', x: 0, y: 0, width: 120, height: 80 },
    { id: 'c', x: 150, y: 300, width: 100, height: 60 },
    { id: 'd', x: 20, y: 320, width: 80, height: 40 },
  ];
  const at = (list) => Object.fromEntries(list.map((n) => [n.id, [n.x, n.y]]));
  assert.deepEqual(at(G.layout(cards, 'row', 20)), { b: [0, 0], d: [140, 0], c: [240, 0], a: [360, 0] });
  assert.deepEqual(at(G.layout(cards, 'column', 20)), { b: [0, 0], a: [0, 100], c: [0, 170], d: [0, 250] });
  // Grid: reading order, 2 across, cells as big as the biggest card.
  assert.deepEqual(at(G.layout(cards, 'grid', 20)), { b: [0, 0], a: [140, 0], c: [0, 100], d: [140, 100] });
  // Tidy: the two rows they were in, each lined up along its top and closed up.
  assert.deepEqual(at(G.layout(cards, 'tidy', 20)), { b: [0, 0], a: [140, 0], d: [0, 100], c: [100, 100] });
  // One card stays where it is.
  assert.deepEqual(G.layout([cards[0]], 'grid'), [cards[0]]);
});
