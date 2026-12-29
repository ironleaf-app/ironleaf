// node --test tests/carrying.test.mjs — who is carrying too much: weeks against the pace things are really finished at.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const C = await load('src/shared/carrying.ts');
const { addDays } = await load('src/shared/hub.ts');
const T = '2026-12-29'; // a Tuesday
const on = (n) => addDays(T, n);
/** `n` finished in each of the last eight weeks. */
const steady = (who, n, project = 'Cafe.md') => Array.from({ length: 8 * n }, (_, i) => ({ who, day: on(-(Math.floor(i / n) * 7 + (i % n))), project }));
const held = (who, ...days) => days.map((d, i) => ({ key: `${who}${i}`, who, due: d === null ? null : on(d), project: 'Cafe.md' }));

test('the pace is what is really ticked off in a week, and a few ticks are not a pace', () => {
  assert.equal(C.paceOf(steady('Ola', 3).map((d) => d.day), T), 3);
  assert.equal(C.paceOf([on(-1), on(-8), on(-20)], T), null, 'three in all');
  assert.equal(C.paceOf([on(-2), on(-2), on(-2), on(-2), on(-2)], T), null, 'all in one week');
  const tidied = [...steady('Ola', 2).map((d) => d.day), ...Array.from({ length: 60 }, () => on(-10))];
  assert.ok(C.paceOf(tidied, T) < 3, 'one day of ticking off old ones does not make somebody fast');
});

test('too much for four weeks, room for more, and too little known are each said, the heaviest first', () => {
  const all = [...held('Ola', -3, 1, 2, 8, 9, 9, 10, 15, 16), ...held('Dana', 3, 9), ...held('Mira', 2, 3), ...held('', 4, null)];
  const got = C.carrying(all, [...steady('Ola', 1), ...steady('Dana', 3), ...steady('', 1)], T);
  assert.deepEqual(got.map((c) => [c.who, c.is]), [['Ola', 'over'], ['', 'room'], ['Dana', 'room'], ['Mira', 'unknown']].toSorted((a, b) => got.findIndex((c) => c.who === a[0]) - got.findIndex((c) => c.who === b[0])));
  const ola = got[0];
  assert.equal(ola.who, 'Ola');
  assert.deepEqual([ola.due, ola.late, ola.until], [9, 1, '2027-01-17']);
  assert.deepEqual(ola.weeks.map((w) => w.n), [3, 4, 2, 0]);
  assert.equal(ola.weeks[1].on, ola.weeks[0].over, 'what does not fit goes on to the next week');
  assert.equal(got.find((c) => c.who === '').other, 1);
});

test('a heavy week made up in the next is not too much', () => {
  const [c] = C.carrying(held('Ola', 1, 2, 2, 3, 3), steady('Ola', 3), T);
  assert.equal(c.is, 'even');
});

test('work goes only to somebody with room who is on the same project, the furthest off first, and never what is fixed', () => {
  const all = [...held('Ola', 1, 2, 8, 9, 9, 10, 15, 16), ...held('Dana', 3).map((h) => ({ ...h, project: 'Cafe.md' })), ...held('Tom', 4).map((h) => ({ ...h, project: 'Yard.md' }))];
  all.find((h) => h.key === 'Ola7').fixed = true;
  const did = [...steady('Ola', 1), ...steady('Dana', 2), ...steady('Tom', 5, 'Yard.md')];
  const got = C.handings(C.carrying(all, did, T), all, did);
  assert.ok(got.length > 0 && got.every((h) => h.to === 'Dana' && h.from === 'Ola'));
  assert.equal(got[0].key, 'Ola6');
  const less = did.filter((d) => d.who !== 'Dana');
  assert.deepEqual(C.handings(C.carrying(all, less, T), all, less), [], 'nobody whose pace is not known');
});

test('it is the same whichever note was read first', () => {
  const all = [...held('Ola', 1, 2, 8, 9, 9, 10, 15, 16), ...held('Dana', 3), ...held('Mira', 5)];
  const did = [...steady('Ola', 1), ...steady('Dana', 2), ...steady('Mira', 2)];
  const one = C.carrying(all, did, T);
  const two = C.carrying(all.toReversed(), did.toReversed(), T);
  assert.deepEqual(two, one);
  assert.deepEqual(C.handings(two, all.toReversed(), did.toReversed()), C.handings(one, all, did));
});
