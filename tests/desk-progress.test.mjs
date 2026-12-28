// How work is going, as the figures draw it: how far along, where it should be by now, where the pace leads, and one
// decision counted once.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const P = await load('src/shared/pace.ts');
const D = await load('src/renderer/src/desk/sheets/projects/decided.ts');
const today = '2026-12-10';
const on = (...days) => days.map((iso) => ({ iso }));

test('how far along: the person’s own number first, then tasks done out of all, and nothing when neither is known', () => {
  assert.deepEqual(P.along({ progress: 70, done: 1, open: 9 }), { part: 0.7, said: true, done: 1, of: 10 });
  assert.deepEqual(P.along({ done: 21, open: 12 }), { part: 21 / 33, said: false, done: 21, of: 33 });
  assert.equal(P.along({ done: 0, open: 0 }), null);
  assert.equal(P.along({ progress: 140, done: 0, open: 1 }).part, 1, 'never past the end');
  assert.equal(P.along({ progress: 0, done: 5, open: 5 }).part, 0, 'nought said is nought, not nothing said');
});

test('the part of its time gone: between its two days, held at the ends, unknown without both', () => {
  assert.equal(P.timeGone('2026-12-01', '2026-12-21', '2026-12-11'), 0.5);
  assert.equal(P.timeGone('2026-12-12', '2026-12-21', today), 0);
  assert.equal(P.timeGone('2026-11-01', '2026-12-01', today), 1);
  assert.equal(P.timeGone(undefined, '2026-12-21', today), null);
  assert.equal(P.timeGone('2026-12-21', '2026-12-21', today), null);
});

test('where the pace leads is only said when there is enough to go on', () => {
  const steady = on('2026-11-16', '2026-11-20', '2026-11-24', '2026-11-28', '2026-12-02', '2026-12-06', '2026-12-09');
  assert.equal(P.leadsTo({ open: 7, finished: steady, today }), '2027-01-07', 'seven in four weeks: seven more take four');
  assert.equal(P.leadsTo({ open: 0, finished: steady, today }), null, 'nothing is left');
  assert.equal(P.leadsTo({ open: 4, finished: on('2026-12-01', '2026-12-08'), today }), null, 'two are not a pace');
  assert.equal(P.leadsTo({ open: 4, finished: steady, today, since: '2026-12-05' }), null, 'five days of keeping count are too few');
  assert.equal(P.leadsTo({ open: 900, finished: steady, today }), null, 'years off is no answer');
});

test('weeks are summed to this one, and a week before the count began is left out, not drawn as nothing done', () => {
  const sums = P.byWeek(on('2026-12-09', '2026-12-08', '2026-11-26'), today, 6, '2026-11-25');
  assert.deepEqual(sums, [{ week: '2026-11-23', n: 1 }, { week: '2026-11-30', n: 0 }, { week: '2026-12-07', n: 2 }]);
  assert.equal(P.byWeek([], today, 4).length, 4);
});

test('the rising line starts with what was done before anybody wrote down when, and ends today', () => {
  assert.deepEqual(P.climb(on('2026-12-02', '2026-12-02', '2026-12-08'), '2026-12-01', today, 5), [
    { iso: '2026-12-01', n: 2 }, { iso: '2026-12-02', n: 4 }, { iso: '2026-12-08', n: 5 }, { iso: today, n: 5 },
  ]);
  assert.deepEqual(P.climb([], '2026-12-01', today, 0), [{ iso: '2026-12-01', n: 0 }, { iso: today, n: 0 }]);
});

test('a decision written on the page and in its meeting is one decision', () => {
  assert.ok(D.sameDecision('Counter faces the door so the queue forms inside', 'Counter faces the door; queue forms inside (decided by [[Sam Okafor]])'));
  assert.ok(D.sameDecision('Opening stays **12 February**', 'opening stays 12 February'));
  assert.ok(!D.sameDecision('Opening stays 12 February', 'Opening moves to 19 February'));
  assert.ok(!D.sameDecision('', ''));
  const met = (...texts) => [{ path: 'Meetings/M.md', date: '2026-12-09', decisions: texts.map((text, line) => ({ text, line })) }];
  const all = D.decidedHere([{ what: 'Warm white tiles', date: '9 December' }], met('Warm white tiles.', 'Two machines, not three', 'Two machines not three'));
  assert.deepEqual(all.map((x) => x.own?.what ?? x.met.d.text), ['Warm white tiles', 'Two machines, not three']);
  assert.equal(all[0].own.index, 0);
});
