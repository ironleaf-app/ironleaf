// Money written as words ("$1,200") in a table of notes: it sorts, filters and adds up as money (9.0).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './desk-load.mjs';

const V = await load('src/shared/views.ts');
const row = (title, cost) => ({ path: `Jobs/${title}.md`, title, props: { cost }, tags: [], mtime: 0, folder: 'Jobs' });
const rows = [row('Hull', '$1,480'), row('Pump', '$210.50'), row('Sail', '$95'), row('Rope', '-$15')];

test('amounts are put in order by what they are worth', () => {
  assert.deepEqual(['$1,480', '$95', '-$15', '$210.50'].toSorted(V.compareValues), ['-$15', '$95', '$210.50', '$1,480']);
  assert.deepEqual(['b', '10', 'a', '9'].toSorted(V.compareValues), ['9', '10', 'a', 'b'], 'words and plain numbers as before');
});
test('a column of amounts is known by its sign, and adds up', () => {
  assert.equal(V.amountSign(rows, 'cost'), '$');
  assert.equal(V.summarize(rows, 'cost', 'sum').value, 1770.5);
  assert.equal(V.amountText(1770.5, '$'), '$1,770.50');
  assert.equal(V.amountText(-15, '$'), '-$15');
});
test('two kinds of money, or words with a sign in them, are left as words', () => {
  assert.equal(V.amountSign([row('A', '$5'), row('B', '£5')], 'cost'), null);
  assert.equal(V.amountSign([row('A', '$5 each'), row('B', 'about $9')], 'cost'), null);
  assert.equal(V.amountSign([row('A', 5), row('B', 7)], 'cost'), null, 'numbers need no sign');
});
