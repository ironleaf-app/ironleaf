// A note as pages (9.0): the paper it says it is on, the words along the top and bottom, and where each page ends.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const P = await load('src/shared/paper.ts');

test('a note says its paper in plain words, and it comes back the same', () => {
  const p = P.readPaper({ paper: 'A4, sideways, narrow margins', 'paper top': 'Winter menu | | {date}', 'paper bottom': '| Page {page} of {pages}' });
  assert.deepEqual([p.size, p.sideways, p.margins, p.plainFirst], ['a4', true, 'narrow', false]);
  assert.deepEqual([p.top, p.bottom], [['Winter menu', '', '{date}'], ['', 'Page {page} of {pages}', '']]);
  assert.deepEqual(P.readPaper(P.paperProps(p)), p);
  assert.deepEqual(P.paperProps(P.plainPaper('letter')), { paper: 'Letter', 'paper top': null, 'paper bottom': null });
});
test('a note that says nothing is on no paper, and odd words fall back', () => {
  for (const props of [null, {}, { paper: '' }, { paper: false }, { title: 'Paper' }]) assert.equal(P.readPaper(props), null);
  assert.equal(P.readPaper({ paper: true }, 'letter').size, 'letter');
  assert.equal(P.readPaper({ Paper: 'Landscape' }).sideways, true);
  assert.equal(P.readPaper({ paper: 'a4x' }, 'a5').size, 'a5');
});
test('the paper in pixels, and small paper keeps its words', () => {
  assert.deepEqual(P.paperBox(P.plainPaper('a4')), { w: 794, h: 1123, x: 94, y: 94 });
  assert.deepEqual(P.paperBox({ ...P.plainPaper('letter'), sideways: true }).w, 1056);
  assert.ok(P.paperBox({ ...P.plainPaper('a5'), margins: 'wide' }).x < 85);
});
test('the words along a page are filled in, and a cover goes without', () => {
  const facts = { page: 2, pages: 9, title: 'Menu', date: '27 December 2026' };
  assert.equal(P.fillPage('{title}, page {page} of {PAGES}, {date} {other}', facts), 'Menu, page 2 of 9, 27 December 2026 {other}');
  assert.deepEqual(P.pagePieces('Page {page} of {pages}, {title}', facts), ['Page ', { of: 'page' }, ' of ', { of: 'pages' }, ', ', 'Menu']);
  const p = { ...P.plainPaper(), bottom: ['', '{page}', ''], plainFirst: true };
  assert.equal(P.wordsOn(p, 1).bottom, null);
  assert.deepEqual(P.wordsOn(p, 2).bottom, ['', '{page}', '']);
});
const stack = (...rows) => { let y = 0; return rows.map(([h, more]) => ({ top: y, bottom: (y += h), ...more })); };
test('a page ends before what would not fit, and a heading goes with its words', () => {
  assert.deepEqual(P.pageStarts(stack([40], [40], [40], [40]), 100), [0, 2]);
  assert.deepEqual(P.pageStarts(stack([40], [30], [20], [40, { held: true }]), 100), [0, 2], 'the heading moves too');
  assert.deepEqual(P.pageStarts(stack([40], [10, { fresh: true }], [10]), 100), [0, 1]);
  assert.deepEqual(P.pageStarts(stack([400], [10], [10]), 100), [0, 1], 'something taller than a page has its own');
  assert.deepEqual(P.pageStarts(stack(...Array.from({ length: 6 }, () => [40, { held: true }])), 100), [0, 2, 4], 'held for longer than a page');
  assert.deepEqual(P.pageStarts([], 100), []);
});
test('a page turning inside a paragraph turns at the same word in the file', () => {
  const at = (written, said) => written.slice(P.placeOf(written, said));
  assert.equal(at('The **blend** is locked in', 'The blend is '), 'locked in');
  assert.equal(at('See [[Menu ideas|the menu]] and <span style="color:#b3261e">soon</span> after', 'See the menu and '), 'soon</span> after');
  assert.equal(at('A [link](https://x.example/a) to it', 'A link to '), 'it');
});
test('a table that goes over leaves room for its headings, said again at the top of the next page', () => {
  const row = (i, more = {}) => ({ top: i * 40, bottom: i * 40 + 40, ...more });
  const rows = Array.from({ length: 10 }, (_, i) => row(i, i ? { again: 40, held: i === 1 } : {}));
  assert.deepEqual(P.pageStarts(rows, 200), [0, 5, 9]);
});

test('a free page is cut into sheets between its boxes, not through them', () => {
  const box = (top, bottom) => ({ top, bottom });
  assert.deepEqual(P.cutsOf([box(150, 300), box(400, 700)], [], 700, 900), [0], 'what fits is one sheet');
  // The box that would be cut in two goes to the next sheet whole, with a little air over it.
  assert.deepEqual(P.cutsOf([box(150, 600), box(700, 1100)], [], 1100, 900), [0, 700]);
  // Beside each other: the cut is clear of both.
  assert.deepEqual(P.cutsOf([box(150, 600), box(700, 1100), box(650, 1000)], [], 1100, 900), [0, 650]);
  // A box taller than a sheet is cut between two of its lines.
  const lines = Array.from({ length: 60 }, (_, i) => box(150 + i * 30, 176 + i * 30));
  const cuts = P.cutsOf([box(150, 1950)], lines, 1950, 900);
  assert.ok(cuts.length >= 3);
  for (const c of cuts) assert.ok(!lines.some((l) => l.top < c - 0.5 && l.bottom > c + 0.5), `${c} goes through a line`);
  // A great empty stretch leaves no empty sheet.
  assert.deepEqual(P.cutsOf([box(150, 300), box(5000, 5200)], [], 5200, 900), [0, 4976]);
});
