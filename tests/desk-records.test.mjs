// The words over a chart, and the point it marks.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { keyOf, sayChart } = await load('src/renderer/src/desk/sheets/view/say.ts');

const points = (...of) => of.map(([label, value]) => ({ label, value }));
const money = (n) => '$' + n;
const count = (list, more = {}) => sayChart({ points: list, fmt: String, of: 'notes', count: true, ...more });
const sum = (list, more = {}) => sayChart({ points: list, fmt: money, of: 'cost', count: false, ...more });

test('a chart is titled with what it says', () => {
  assert.equal(count(points(['Done', 6], ['Open', 3])), 'Most are done: 6 of 9');
  assert.equal(count(points(['Kenya', 4], ['Brazil', 3], ['Peru', 3])), 'Kenya leads with 4 of 10');
  assert.equal(sum(points(['Packaging', 90], ['Milk', 60], ['Cups', 50])), 'Packaging is the most: $90 of $200');
  assert.equal(count(points(['No status', 5], ['Open', 2])), 'Most have no status: 5 of 7');
  assert.equal(count(points(['Kenya', 1])), 'Only one: Kenya');
  assert.equal(count([]), 'Nothing to chart yet');
});
test('it never adds up averages, and says when nothing leads', () => {
  assert.equal(sum(points(['Kenya', 19], ['Peru', 12]), { avg: true }), 'Highest for Kenya: $19 on average');
  assert.equal(count(points(['Kenya', 2], ['Peru', 2])), 'All level at 2 each');
  assert.equal(count(points(['Kenya', 2], ['Peru', 2], ['Brazil', 1])), 'Kenya and Peru lead with 2 each');
});
test('over months it says how it moved, over days which was the fullest', () => {
  assert.equal(count(points(['Oct 26', 4], ['Nov 26', 9]), { time: true }), '9 notes in Nov 26, up from 4 in Oct 26');
  assert.equal(count(points(['Oct 26', 4], ['Nov 26', 1]), { time: true }), '1 note in Nov 26, down from 4 in Oct 26');
  assert.equal(count(points(['Oct 26', 4], ['Nov 26', 4]), { time: true }), '4 notes in Nov 26, the same as in Oct 26');
  assert.equal(count(points(['5 Dec', 1], ['6 Dec', 5], ['7 Dec', 1]), { time: true }), 'Most on 6 Dec: 5 notes');
  assert.equal(count(points(['Oct 26', 1], ['Dec 26', 49], ['Feb 27', 1]), { time: true, ahead: true }), 'Most in Dec 26: 49 notes', 'months still to come are not how it moved');
  assert.equal(count(points(['Dec 26', 3], ['Jan 27', 3]), { time: true, ahead: true }), 'Never more than 3 notes in a month');
  assert.equal(count(points(['5 Dec', 1], ['6 Dec', 0], ['7 Dec', 1]), { time: true }), 'Never more than 1 note in a day');
});
test('the marked point is the latest month, the fullest day, or the one that leads alone', () => {
  assert.equal(keyOf(points(['Oct 26', 9], ['Nov 26', 4]), true), 1);
  assert.equal(keyOf(points(['5 Dec', 1], ['6 Dec', 5], ['7 Dec', 1]), true), 1);
  assert.equal(keyOf(points(['a', 1], ['b', 3])), 1);
  assert.equal(keyOf(points(['a', 3], ['b', 3])), -1);
});
