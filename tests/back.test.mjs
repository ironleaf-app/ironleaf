// node --test tests/back.test.mjs — back at your desk after days away: what matters first, and who is waiting.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { awayBetween, whatMatters, whoWaits } = await load('src/shared/back.ts');
const WORKS = [1, 2, 3, 4, 5];
const T = '2026-12-14'; // a Monday
const task = (key, due, more = {}) => ({ key, words: key, due, who: null, holds: 0, pressing: 0, ...more });

test('two workdays missed is having been away; a long weekend or a holiday is not', () => {
  assert.deepEqual(awayBetween('2026-12-04', T, WORKS), { from: '2026-12-05', to: '2026-12-13' });
  assert.equal(awayBetween('2026-12-10', T, WORKS), null, 'one Friday');
  assert.deepEqual(awayBetween('2026-12-09', T, WORKS), { from: '2026-12-10', to: '2026-12-13' });
  assert.equal(awayBetween('2026-12-09', T, WORKS, (d) => d === '2026-12-10'), null);
  assert.equal(awayBetween(null, T, WORKS), null);
  assert.equal(awayBetween(T, T, WORKS), null);
});

test('five, with whoever has waited and what others wait on before what is only old', () => {
  const got = whatMatters({
    today: T, from: '2026-12-05', minute: 9 * 60,
    tasks: [task('old', '2026-11-02'), task('drawings', '2026-12-10', { who: 'Dana Reyes' }), task('base', '2026-12-11', { holds: 3 }), task('menus', T), task('taps', '2026-12-09'), task('later', '2026-12-30'), task('start', '2026-12-18', { startBy: T })],
    meets: [{ id: 'm1', name: 'Site walk', from: 600, people: ['Ola'], ready: false }, { id: 'm0', name: 'Gone', from: 480, people: [], ready: false }],
    promises: [{ key: 'p', words: 'Send Ola the plan', to: 'Ola Finch', by: '2026-12-08', day: '2026-12-02' }],
  });
  assert.deepEqual(got.map((x) => x.id), ['m1', 'drawings', 'p', 'base', 'menus']);
  assert.deepEqual(got[1].why, { is: 'waits', who: 'Dana Reyes', since: '2026-12-10' });
  assert.deepEqual(got[3].why, { is: 'holds', n: 3 });
});

test('not all for one person while something else matters, and whatever there is when there is less', () => {
  const mine = ['a', 'b', 'c', 'd', 'e'].map((k) => task(k, '2026-12-10', { who: 'Dana Reyes' }));
  assert.deepEqual(whatMatters({ today: T, from: '2026-12-05', minute: 0, tasks: [...mine, task('z', T)], meets: [], promises: [] }).map((x) => x.id), ['a', 'b', 'c', 'd', 'z']);
  assert.deepEqual(whatMatters({ today: T, from: '2026-12-05', minute: 0, tasks: [], meets: [], promises: [] }), []);
});

test('who is waiting, longest first, with what for', () => {
  const got = whoWaits({ today: T, tasks: [task('drawings', '2026-12-10', { who: 'Dana Reyes' }), task('soon', '2026-12-20', { who: 'Tom Bradley' })], promises: [{ key: 'p', words: 'Send Dana the key', to: 'Dana Reyes', by: '2026-12-08', day: '2026-12-01' }], wrote: [{ who: 'Ola Finch', path: 'M/o.md', title: 'The sign', day: '2026-12-09' }] });
  assert.deepEqual(got.map((w) => [w.who, w.owed.length, w.wrote.length]), [['Dana Reyes', 2, 0], ['Ola Finch', 0, 1]]);
});
