// node --test tests/file-sums.test.mjs — what Files and pictures counts and how its wall hangs (src/shared/file-sums.ts):
// each file is of one sort, a logo in a kit is in use, the months are in order, and every full row of the wall runs edge
// to edge at one height. Made-up files only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const S = await load('src/shared/file-sums.ts');
const file = (name, kind, more = {}) => ({ path: `Assets/${name}`, name, kind, size: 1000, uses: 0, mtime: new Date(2026, 11, 3).getTime(), ...more });

test('each file is of one sort, by what the person said it is and then by its name', () => {
  assert.equal(S.sortOf(file('shopfront.jpg', 'image')), 'picture');
  assert.equal(S.sortOf(file('leaf.svg', 'icon')), 'picture');
  assert.equal(S.sortOf(file('prices.pdf', 'document')), 'pdf');
  assert.equal(S.sortOf(file('prices.csv', 'document')), 'rest');
  assert.equal(S.sortOf(file('roast.m4a', 'media')), 'sound');
  assert.equal(S.sortOf(file('labels.zip', 'other')), 'rest');
  assert.equal(S.sortOf(file('mark.pdf', 'logo')), 'picture', 'said to be a logo');
});

test('only what no note, canvas, project or brand kit shows is not used', () => {
  const kits = S.inKits([{ logos: { primary: 'Assets/logo.svg' }, colours: [], fonts: [] }, { logos: {}, colours: [], fonts: [] }]);
  assert.equal(S.isLoose(file('logo.svg', 'logo'), kits), false);
  assert.equal(S.isLoose(file('van.jpg', 'image'), kits), true);
  assert.equal(S.isLoose(file('van.jpg', 'image', { uses: 1 }), kits), false);
  assert.equal(S.isLoose(file('dark.svg', 'logo', { role: 'onDark' }), new Set()), false);
  assert.equal(S.roomOf([file('a.png', 'image'), file('b.png', 'image', { size: 24 })]), 1024);
});

test('the months run from the newest, over the end of a year', () => {
  const at = (y, m) => ({ mtime: new Date(y, m - 1, 9).getTime() });
  const months = S.byMonth([file('a.png', 'image', at(2026, 1)), file('b.png', 'image', at(2025, 12)), file('c.png', 'image', at(2026, 1)), file('d.png', 'image', at(2026, 11))]);
  assert.deepEqual(months.map((m) => [m.label, m.of.map((a) => a.name)]), [['November 2026', ['d.png']], ['January 2026', ['a.png', 'c.png']], ['December 2025', ['b.png']]]);
});

test('a picture hangs in its own shape, within reason; a paper as a page, a film as its screen', () => {
  assert.deepEqual([file('a.mp4', 'media'), file('a.mp3', 'media'), file('a.zip', 'other'), file('a.jpg', 'image')].map(S.shapeOf), [1.6, 1, 1, 4 / 3]);
  assert.equal(S.shapeOf(file('a.jpg', 'image', { width: 1600, height: 800 })), 2);
  assert.equal(S.shapeOf(file('long.jpg', 'image', { width: 9000, height: 900 })), 2.4);
  assert.equal(S.shapeOf(file('slip.jpg', 'image', { width: 300, height: 1500 })), 0.6);
  assert.equal(S.shapeOf(file('prices.pdf', 'document')), 0.707);
});

const highs = (shapes, width, rows) => rows.map((r) => (width - (r.to - r.from - (r.fill ? 0 : 1)) * 18) / (shapes.slice(r.from, r.to).reduce((a, b) => a + b, 0) + r.fill));
const whole = (shapes, rows) => rows.every((r, i) => r.from === (i ? rows[i - 1].to : 0) && r.to > r.from) && rows.at(-1).to === shapes.length;

test('a few rows are shared out evenly: all of them edge to edge, near one height', () => {
  const shapes = [0.71, 1.5, 0.7, 1.67, 0.75, 1.7, 1.5, 1.5, 1.5, 1.33, 1.3, 1, 1.5];
  const rows = S.rowsIn(shapes, 1444, 210, 18);
  assert.ok(whole(shapes, rows), 'nothing left out');
  assert.equal(rows.length, 3);
  assert.ok(rows.every((r) => r.fill === 0), 'no row stops short');
  for (const h of highs(shapes, 1444, rows)) assert.ok(h > 200 && h < 300, `a row ${h} high`);
});

test('a long wall is filled from the top, so more of it coming never moves what is there', () => {
  const shapes = Array.from({ length: 180 }, (_, i) => [0.71, 1.5, 1, 1.67, 1.33][i % 5]);
  const [some, all] = [S.rowsIn(shapes.slice(0, 120), 1444, 210, 18), S.rowsIn(shapes, 1444, 210, 18)];
  assert.ok(whole(shapes, all));
  assert.deepEqual(all.slice(0, some.length - 1), some.slice(0, -1));
  for (const h of highs(shapes, 1444, all)) assert.ok(h > 160 && h < 280, `a row ${h} high`);
});

test('a few that nearly fit one row share it, and too few to fill one keep their height', () => {
  const six = [0.71, 1.67, 1.5, 1.5, 1, 1.5];
  assert.deepEqual(S.rowsIn(six, 1553, 232, 18), [{ from: 0, to: 6, fill: 0 }], 'one row, a little lower, and not five with one left over');
  const alone = S.rowsIn([1.5], 1000, 200, 18);
  assert.equal(Math.round(highs([1.5], 1000, alone)[0]), 200);
  assert.deepEqual(S.rowsIn([], 1000, 200, 18), []);
});

test('parts that need little share a line, and one that needs much has its own', () => {
  const lines = S.hang([{ shapes: Array(13).fill(1.4), high: 200 }, { shapes: [1.4, 1.4], high: 110 }, { shapes: Array(5).fill(1), high: 110 }, { shapes: [1.33], high: 110 }], 1444, 18, 72);
  assert.deepEqual(lines.map((l) => l.map((g) => g.at)), [[0], [1, 2, 3]]);
  assert.equal(lines[0][0].width, 1444);
  assert.equal(Math.round(lines[1].reduce((n, g) => n + g.width, 0) + 2 * 72), 1444);
  assert.ok(lines[1].every((g) => g.width >= 190), 'room for its heading');
});
