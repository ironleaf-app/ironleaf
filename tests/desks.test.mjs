// node --test tests/desks.test.mjs — a project's desk as it was left: pages put away together stay together, one closed
// long before the rest doesn't come back, and what is gone or already open is never offered.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const D = await load('src/shared/desks.ts');
const s = (id, name, more = {}) => ({ id, type: 'note', title: name, path: `Projects/Boat/${name}.md`, ...more });
const HOME = 'Projects/Boat/Boat.md';
const MIN = 60_000;
const at = (n) => 1_800_000_000_000 + n * MIN;
const names = (desk) => desk?.sheets.map((x) => x.title);

test('closing up one page after another leaves the whole desk to come back to', () => {
  let lain = D.lainNow([], [s('a', 'Boat'), s('b', 'Paint'), s('c', 'Sails', { top: 400 })], at(0));
  lain = D.lainNow(lain, [s('a', 'Boat'), s('c', 'Sails', { top: 700 })], at(1));
  lain = D.lainNow(lain, [s('a', 'Boat')], at(2));
  lain = D.lainNow(lain, [], at(3));
  const desk = D.deskFrom(lain, HOME, 'c');
  assert.deepEqual(names(desk), ['Boat', 'Paint', 'Sails']);
  assert.equal(desk.sheets[2].top, 700, 'as far down as it was last');
  assert.equal(desk.at, new Date(at(2)).toISOString());
});
test('one finished with while the rest was worked on is not part of it, and a sheet turned to another page is one sheet', () => {
  let lain = D.lainNow([], [s('a', 'Boat'), s('b', 'Paint'), s('c', 'Sails')], at(0));
  for (const m of [2, 5, 9]) lain = D.lainNow(lain, [s('a', 'Boat'), s('c', 'Rope')], at(m));
  assert.deepEqual(names(D.deskFrom(lain, HOME, 'a')), ['Boat', 'Rope']);
});
test('the project’s page alone is no desk to come back to', () => {
  assert.equal(D.deskFrom(D.lainNow([], [s('a', 'Boat')], at(0)), HOME, 'a'), null);
  assert.equal(D.deskFrom([], HOME, 'a'), null);
});
test('only what is not open and still there is offered', () => {
  const desk = { at: '2026-11-02T00:00:00.000Z', front: 'a', sheets: [s('a', 'Boat'), s('b', 'Paint'), s('c', 'Gone')] };
  assert.deepEqual(D.awayFrom(desk, [s('z', 'Boat')], (x) => x.title !== 'Gone').map((x) => x.title), ['Paint']);
});
test('kept with care: a private page is never written down, and it follows a new name', () => {
  const kept = D.cleanDesks({ [HOME]: { at: '2026-11-02T00:00:00.000Z', front: 'a', sheets: [s('a', 'Boat'), { ...s('p', 'x'), path: 'Private notes/x.md' }, { id: '<b>', type: 'note' }] }, 'Private notes/P.md': { at: '2026-11-02T00:00:00.000Z', sheets: [s('a', 'Boat')] }, bad: 4 });
  assert.deepEqual(Object.keys(kept), [HOME]);
  assert.deepEqual(names(kept[HOME]), ['Boat']);
  const moved = D.movedDesks(kept, 'Projects/Boat', 'Projects/Yacht');
  assert.equal(moved['Projects/Yacht/Boat.md'].sheets[0].path, 'Projects/Yacht/Boat.md');
});
