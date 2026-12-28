// node --test tests/make-table-asks.test.mjs — a table asked for some of its rows: which fit, in what order, what they add
// up to, and that 500 of them are quick.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';
import { ROOM } from './room.mjs';

const A = await load('src/shared/table-asks.ts');
const T = await load('src/shared/table-edit.ts');
const HEAD = ['What', 'Who', 'Day', 'Cost', 'Done'];
const BODY = [
  ['Hire van', 'Nadia', '3 Dec 2026', '$1,240', '[x]'],
  ['Fuel', '**Tāne**', '4 Dec 2026', '$157.50', '[ ]'],
  ['Cabin', '[[People/Ravi]]', '', '$900', '[x]'],
  ['Ice', 'nadia', '10 Dec 2026', '', '[ ]'],
  ['Parking', '', '1 Jan 2027', '$12', '[ ]'],
];
const rows = A.readRows(BODY, HEAD.length);
const ask = (columns = {}, words = '', order = null) => ({ words, order, columns: Object.fromEntries(Object.entries(columns).map(([c, v]) => [c, { values: [], least: '', most: '', ...v }])) });

test('words, values, and the least and most of a column, together', () => {
  assert.deepEqual(rows.kinds, ['words', 'words', 'day', 'number', 'words']);
  assert.deepEqual(A.answer(rows, A.NO_ASKS), [0, 1, 2, 3, 4]);
  assert.deepEqual(A.answer(rows, ask({}, 'nadia')), [0, 3]);
  assert.deepEqual(A.answer(rows, ask({}, 'tane FUEL')), [1], 'a letter’s marks and its size don’t matter, and every word must be there');
  assert.deepEqual(A.answer(rows, ask({ 1: { values: ['nadia'] }, 3: { least: '1000' } })), [0]);
  assert.deepEqual(A.answer(rows, ask({ 3: { least: '$100', most: '$1,000' } })), [1, 2]);
  assert.deepEqual(A.answer(rows, ask({ 2: { least: '4 Dec 2026', most: '31 Dec 2026' } })), [1, 3]);
  assert.deepEqual(A.answer(rows, ask({ 3: { least: 'dear' } })), [0, 1, 2, 3, 4], 'what can’t be read asks nothing');
  assert.deepEqual(A.answer(rows, ask({}, 'nobody'), new Set([2])), [2], 'a row being written in stays');
});

test('every value once, with how many rows say it', () => {
  assert.deepEqual(A.valuesOf(rows, 1).map((v) => [v.said, v.count]), [['Nadia', 2], ['Ravi', 1], ['Tāne', 1], ['', 1]]);
  assert.deepEqual(A.valuesOf(rows, 4).map((v) => [v.said, v.count]), [['Not ticked', 3], ['Ticked', 2]]);
});

test('an order to look at is the order the real sort would put them in', () => {
  for (const col of [0, 1, 2, 3, 4]) for (const down of [false, true]) {
    const real = T.sortRows({ rows: [HEAD, ...BODY], align: HEAD.map(() => ''), widths: null, totals: {} }, col, down).rows.slice(1);
    assert.deepEqual(A.answer(rows, ask({}, '', { col, down })).map((i) => BODY[i]), real, `${HEAD[col]} ${down ? 'down' : 'up'}`);
  }
});

test('the line says how many, and what they add up to', () => {
  const say = (a) => A.sayAnswer(rows, HEAD, A.answer(rows, a));
  assert.equal(say(A.NO_ASKS), 'All 5 rows, adding up to $2,309.50');
  assert.equal(say(ask({}, 'nadia')), '2 of 5 rows, adding up to $1,240.00'.replace('.00', ''));
  assert.equal(say(ask({}, 'nobody')), 'None of the 5 rows fit');
  const years = A.readRows([['2024', '3'], ['2025', '4']], 2);
  assert.equal(A.sayAnswer(years, ['Year', 'Rating'], [0, 1]), 'All 2 rows', 'years and ratings aren’t added up');
  const two = A.readRows([['$3', '$4'], ['$1', '$1']], 2);
  assert.equal(A.sayAnswer(two, ['In', 'Out'], [0]), '1 of 2 rows, adding up to $3 (In) and $4 (Out)');
});

test('500 rows, and a cell of 48,000 letters, are quick', () => {
  const many = Array.from({ length: 500 }, (_, i) => [`Thing ${i}`, ['Nadia', 'Ravi'][i % 2], `${(i % 28) + 1} Dec 2026`, `$${i}`, i % 3 ? '[ ]' : '[x]']);
  let t = performance.now();
  const read = A.readRows(many, 5);
  assert.ok(performance.now() - t < 400 * ROOM, `read in ${Math.round(performance.now() - t)} ms`);
  t = performance.now();
  const shown = A.answer(read, ask({ 1: { values: ['ravi'] }, 3: { least: '100' } }, 'thing', { col: 3, down: true }));
  A.sayAnswer(read, HEAD, shown);
  assert.equal(shown.length, 200);
  assert.ok(performance.now() - t < 120 * ROOM, `answered in ${Math.round(performance.now() - t)} ms`);
  t = performance.now();
  const long = A.readRows([['a'.repeat(48000), `$${'1'.repeat(48000)}`, `${'1 '.repeat(24000)}`]], 3);
  A.valuesOf(long, 0);
  A.answer(long, ask({ 0: { least: '1'.repeat(48000) } }, 'a'.repeat(48000)));
  assert.ok(performance.now() - t < 600 * ROOM, `a long cell took ${Math.round(performance.now() - t)} ms`);
});
