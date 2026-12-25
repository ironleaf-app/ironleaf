// The drawn figures keep the design's word (docs/DESIGN.md, part 7): never more than is known, the same ink for the same
// thing, and everything drawn is said in words as well.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

// The kit alone: its little drawings, menus and sheet heads bring the whole app with them.
const F = await load('tests/figures-entry.tsx', {
  '../../components/Icon': 'export const Icon = () => null;',
  '../../components/Menu': 'export const openMenu = () => {};',
  '../../lib/hotkeys': 'export const formatHotkey = (k) => k;',
  '../../lib/useLeaving': "import { createContext } from 'react'; export const Leaving = createContext(null);",
  '../../views/ViewHeader': 'export const ViewHeader = () => null;',
});
const draw = (part, props, ...inside) => F.renderToStaticMarkup(F.createElement(part, props, ...inside));
const count = (html, what) => html.split(what).length - 1;

test('a ring with nothing to count says so, and draws no number', () => {
  const html = draw(F.Ring, { part: null, due: 0.4 });
  assert.match(html, /aria-label="Nothing to count yet"/);
  assert.match(html, /data-empty="true"/);
  assert.doesNotMatch(html, /<text/);
  assert.doesNotMatch(html, /g-ring-gap/, 'no hatch for work nobody has counted');
});

test('a ring fills to what is done, and hatches only what should be done by now and isn’t', () => {
  const ahead = draw(F.Ring, { part: 0.64, due: 0.44 });
  assert.match(ahead, /aria-label="64% done, with 44% of its time gone"/);
  assert.match(ahead, />64<\/text>/);
  assert.doesNotMatch(ahead, /g-ring-gap/, 'ahead of its time: nothing is owed');
  const behind = draw(F.Ring, { part: 0.2, due: 0.5 });
  assert.match(behind, /g-ring-gap/);
  assert.match(draw(F.Ring, { part: 0, due: 0 }), />0<\/text>/, 'nought is a number, not nothing');
  const whole = draw(F.Ring, { part: 1, due: 0.5 });
  assert.match(whole, /g-ring-tick/);
  assert.doesNotMatch(whole, /<text|g-ring-gap/);
  assert.doesNotMatch(whole, /NaN/);
});

test('a line is dragged only where it can be set', () => {
  assert.doesNotMatch(draw(F.Run, { part: 0.5, due: 0.6, name: 'How far along' }), /<input/);
  const set = draw(F.Run, { part: 0.5, due: 0.6, name: 'How far along', onSet() {} });
  assert.match(set, /type="range"/);
  assert.match(set, /aria-label="How far along"/);
  assert.match(set, /value="50"/);
});

test('stages: one is where it stands, those behind it are full', () => {
  const html = draw(F.Legs, { name: 'Stages', onPick() {}, of: [{ id: 'a', name: 'Idea', is: 'done' }, { id: 'b', name: 'Under way', is: 'now', part: 0.25, say: '1 of 4 checks' }, { id: 'c', name: 'Closing', is: 'next' }] });
  assert.equal(count(html, 'aria-current="step"'), 1);
  assert.deepEqual([...html.matchAll(/--part:([\d.]+)/g)].map((m) => Number(m[1])), [1, 0.25, 0]);
  assert.match(html, /1 of 4 checks/);
});

test('weeks say themselves in words, and none is drawn where none is known', () => {
  assert.equal(draw(F.Weeks, { of: [] }), '');
  const html = draw(F.Weeks, { of: [{ week: '2026-11-23', n: 0 }, { week: '2026-11-30', n: 3 }, { week: '2026-12-07', n: 1 }] });
  assert.match(html, /aria-label="Finished each week, the last 3: 0, 3, 1"/);
  assert.equal(count(html, 'data-now'), 1);
  assert.equal(count(html, 'data-nought'), 1);
});

test('a mark for each thing; past the most it holds, every kind there is still shows', () => {
  const few = draw(F.Bricks, { late: 2, open: 3, done: 1 });
  assert.equal(count(few, 'data-tone="bad"'), 2);
  assert.equal(count(few, 'data-tone="none"'), 3);
  assert.equal(count(few, 'data-tone="ok"'), 1);
  assert.match(few, /data-few/);
  const lots = draw(F.Bricks, { late: 1, open: 400 });
  assert.equal(count(lots, 'data-tone="bad"'), 1, 'one late in four hundred is still late');
  assert.ok(count(lots, '<i') <= 26, 'and the row stays a row');
});

test('people are initials with their names said, and the rest are counted', () => {
  const html = draw(F.Whos, { of: ['Mia Tran', 'Sam Okafor', 'Leo Marsh', 'Priya Shah', 'Tom Bradley'], most: 3 });
  assert.match(html, /aria-label="Mia Tran, Sam Okafor, Leo Marsh, Priya Shah, Tom Bradley"/);
  assert.match(html, /\+2/);
  assert.doesNotMatch(draw(F.Whos, { of: ['Mia Tran', 'Sam Okafor', 'Leo Marsh', 'Priya Shah'], most: 3 }), /\+1/, 'one more is shown, not counted');
});

test('a ledger’s headings put it in order, and say which way it stands', () => {
  const cols = [{ id: 'name', label: 'Project', w: '1fr', sort: true }, { id: 'people', label: 'People', w: '80px', from: 'l' }, { id: 'due', label: 'Due', w: '90px', end: true, sort: true }];
  const html = draw(F.Ledger, { name: 'Projects', cols, order: { by: 'due', up: true }, onOrder() {} });
  assert.equal(count(html, '<button'), 2, 'only what can put it in order is pressed');
  assert.equal(count(html, 'aria-pressed="true"'), 1);
  assert.match(html, /--cols-s:1fr 90px;/, 'a narrow sheet has the columns that always show');
  assert.match(html, /--cols-l:1fr 80px 90px;/);
});

test('names on a line of days keep clear of each other, and the day furthest off goes without when they crowd', () => {
  const at = (left, last) => ({ left, wide: 120, last });
  assert.deepEqual(F.inRows([at(0, 3), at(60, 2), at(200, 1)]), [0, 1, 0], 'above, below, and back to the first row with room');
  const six = F.inRows([at(0, 90), at(10, 40), at(20, 5), at(30, 0), at(40, 7), at(50, 60)]);
  assert.deepEqual(six, [-1, 0, 1, 2, 3, -1], 'the two furthest off are marks alone');
  assert.deepEqual(F.inRows([at(0, 9), at(5, 1e6), at(10, 8), at(15, 7), at(20, -1)]), [0, -1, 1, 2, 3], 'what is done gives way before what is to come');
  const many = Array.from({ length: 200 }, (_, i) => at(i * 4, Math.abs(100 - i)));
  const rows = F.inRows(many);
  for (const row of [0, 1, 2, 3]) many.filter((_, i) => rows[i] === row).reduce((a, b) => (assert.ok(b.left > a.left + a.wide), b));
  assert.ok(rows.filter((r) => r >= 0).length > 20);
});

test('the ways a page is seen are one stop for Tab, at the one it is on', () => {
  const html = draw(F.Ways, { of: [{ id: 'a', label: 'List', icon: 'list' }, { id: 'b', label: 'Board', icon: 'board' }], value: 'b', onChange() {} });
  assert.match(html, /aria-checked="false" tabindex="-1"[^>]*>List/);
  assert.match(html, /aria-checked="true" tabindex="0"[^>]*>Board/);
});
