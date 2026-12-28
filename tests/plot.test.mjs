// node --test tests/plot.test.mjs : ```graph blocks (src/shared/plot.ts, plot-draw.ts, solve.ts): read, drawn and solved,
// with the note's words escaped and nothing a hostile block can do but draw.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { shared } from './sums-kit.mjs';
import { ROOM } from './room.mjs';

let S;
before(async () => (S = await shared('plot', 'plot-draw', 'solve')));
const solve = (line, src = '') => {
  const g = S.readGraph(`${line}\n${src}`);
  return S.solve(g.curves[0].solve, S.lettersOf(g), g.x);
};

test('the block’s lines', () => {
  const g = S.readGraph('y = a*x^2 - 4\ny = 2x + b\na = 1\nb = 3 from 0 to 10\nx from -5 to 5\nwhat is this = = 1\n2x + 3y = 6');
  assert.deepEqual(g.curves.map((c) => [c.line, c.said]), [[0, 'y = a*x^2 - 4'], [1, 'y = 2x + b'], [6, '2x + 3y = 6']]);
  assert.deepEqual(g.letters.map((l) => [l.name, l.value, l.min, l.max, l.line]), [['a', 1, -5, 5, 2], ['b', 3, 0, 10, 3]]);
  assert.deepEqual([g.x, g.y], [[-5, 5], null]);
  assert.equal(g.wrong[0].line, 5);
  assert.equal(g.curves[0].at(3, { a: 2 }), 14);
  assert.equal(g.curves[2].at(0, {}), 2);
  // A letter nobody gave a number to is 1 until it is dragged.
  assert.deepEqual(S.readGraph('y = k x').letters.map((l) => [l.name, l.value, l.line]), [['k', 1, null]]);
});

test('a letter dragged is written on its own line', () => {
  assert.equal(S.setLetter('y = a*x\na = 1\nx from -5 to 5', 'a', 2.5), 'y = a*x\na = 2.5\nx from -5 to 5');
  assert.equal(S.setLetter('y = a*x', 'a', 2), 'y = a*x\na = 2');
  assert.equal(S.setLetter('y = b\nb = 3 from 0 to 10\n', 'b', 4), 'y = b\nb = 4 from 0 to 10\n');
});

test('ticks, zeros and where curves meet', () => {
  assert.deepEqual(S.ticks(-5, 5, 640, 72), [-4, -2, 0, 2, 4]);
  assert.deepEqual(S.ticks(0, 0.3, 300, 64), [0, 0.1, 0.2, 0.3]);
  assert.deepEqual(S.zeros((x) => x * x - 4, -5, 5), [-2, 2]);
  assert.deepEqual(S.zeros((x) => (x - 1) ** 2, -5, 5), [1]);
  assert.deepEqual(S.zeros((x) => 1 / x, -5, 5), []);
  assert.deepEqual(S.zeros(() => NaN, -5, 5), []);
  const g = S.readGraph('y = x^2 - 4\ny = 2x + 4');
  const v = S.viewOf(g);
  assert.ok(S.spotsOf(g, {}, v).some((s) => s.words === 'They meet at −2, 0' || s.words === 'Crosses 0 at −2, 0'));
});

test('straight lines and quadratics are solved step by step', () => {
  const a = solve('5x - 3 = 2x + 9');
  assert.equal(a.answer, 'x = 4');
  assert.deepEqual(a.steps, [{ words: 'Take 2x from both sides', line: '3x − 3 = 9' }, { words: 'Add 3 to both sides', line: '3x = 12' }, { words: 'Divide both sides by 3', line: 'x = 4' }]);
  const b = solve('x^2 - 5x + 6 = 0');
  assert.equal(b.answer, 'x = 2 or x = 3');
  assert.deepEqual(b.steps.map((s) => s.line), ['−2 and −3', '(x − 2)(x − 3) = 0', 'x = 2 or x = 3']);
  const c = solve('2x^2 + 3x = 7');
  assert.equal(c.answer, 'x = −2.7656 or x = 1.2656');
  assert.equal(c.steps[0].line, '2x² + 3x − 7 = 0');
  assert.equal(solve('x^2 = 9').answer, 'x = −3 or x = 3');
  assert.equal(solve('x^2 + 1 = 0').answer, 'No x makes this true.');
  assert.equal(solve('x^2 - 2x + 1 = 0').answer, 'x = 1');
  assert.equal(solve('x = x + 1').answer, 'No x makes this true.');
  assert.equal(solve('2x = x + x').answer, 'True for every x.');
  assert.equal(solve('a x = 6', 'a = 3').answer, 'x = 2');
  assert.match(solve('x^3 = 8').answer, /^x = 2$/);
  assert.match(solve('sin(x) = 0').answer, /^x = −3\.1416, x = 0 or x = 3\.1416$/);
  assert.match(solve('2^x = -1').answer, /^No answer between −5 and 5/);
});

test('every word from the note is escaped, and a long block stays quick', () => {
  const g = S.readGraph('y = x + 1');
  g.curves[0].said = '<img src=x onerror=alert(1)>"';
  assert.doesNotMatch(S.svgOf(g) + S.keyOfCurves(g), /<img/);
  for (const bad of ['y = <script>', 'x from 5 to 1', 'y = '.repeat(12000), 'y = x^'.repeat(8000), '('.repeat(48000), Array(5000).fill('y = sin(x)').join('\n'), 'x from -1e999 to 9', 'y = 1/0', 'y = x^x^x', 'x from 0 to 99999999999999999999', 'constructor = 1', 'y = __proto__']) {
    const t = performance.now();
    const h = S.readGraph(bad);
    const out = S.svgOf(h);
    assert.doesNotMatch(out, /<script|NaN|Infinity/, bad.slice(0, 20));
    assert.ok(performance.now() - t < 400 * ROOM, `${bad.slice(0, 20)} took ${performance.now() - t}`);
  }
});
