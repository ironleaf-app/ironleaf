// node --test tests/gap.test.mjs — the ten-minute gap: only what truly fits before a meeting, and why it is that one.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const G = await load('src/shared/ahead/gap.ts');
const T = '2026-12-29';
const none = { sorts: {}, runs: null };
const of = (key, words, more = {}) => ({ key, words, due: null, ...more });
const best = (jobs, o = {}) => G.inTheGap(jobs, { until: 12, today: T, learned: none, ...o });

test('a thing fits by the length on it, by how long its like has taken, or by being a few minutes for anybody', () => {
  assert.deepEqual(G.trulyTakes({ words: 'Tidy the drawer', length: 10 }, none), { min: 10, how: { is: 'said' } });
  assert.deepEqual(G.trulyTakes({ words: 'Tidy the drawer', length: 10 }, { sorts: {}, runs: { by: 1.5, n: 4 } }), { min: 15, how: { is: 'said' } }, 'put right by how such guesses turn out');
  assert.deepEqual(G.trulyTakes({ words: 'Reply to the printer' }, { sorts: { talk: { min: 7, n: 5 } }, runs: null }), { min: 7, how: { is: 'learned', n: 5 } });
  assert.deepEqual(G.trulyTakes({ words: 'Pay the water' }, none), { min: 5, how: { is: 'usual' } });
  for (const words of ['Paint the front', 'Write the menu', 'Reply to every quote', 'Send Dana the report', 'Buy screws']) assert.equal(G.trulyTakes({ words }, none), null, words);
  assert.equal(G.trulyTakes({ words: 'Pay the water', spent: 20 }, none), null, 'twenty minutes in, it is no five-minute job');
});

test('something for who will be there comes first, then what the meeting is about, then what is late', () => {
  const jobs = [of('late', 'Pay the water', { due: '2026-12-20' }), of('about', 'Print the drawings', { project: 'Cafe.md' }), of('ola', 'Send Ola the wiring plan', { to: 'Ola Finch' }), of('soon', 'Renew the permit', { due: '2027-01-02' })];
  assert.deepEqual(best(jobs, { people: ['Ola Finch'], project: 'Cafe.md' }).map((f) => [f.key, f.why.is]), [['ola', 'there'], ['about', 'meeting'], ['late', 'late'], ['soon', 'soon']]);
  assert.deepEqual(best(jobs.toReversed(), { people: ['Ola Finch'], project: 'Cafe.md' }), best(jobs, { people: ['Ola Finch'], project: 'Cafe.md' }), 'whichever note was read first');
});

test('what is to be said to them waits for the room, and what cannot be begun is not offered', () => {
  assert.deepEqual(best([of('ask', 'Ask Ola about the counter', { to: 'Ola Finch', length: 5 }), of('later', 'Pay the water', { start: '2027-01-04' }), of('held', 'Pay the gas', { after: true })], { people: ['Ola Finch'] }), []);
  assert.equal(best([of('ask', 'Ring Ola about the counter', { to: 'Ola Finch' })], { until: 14, people: ['Dana Reyes'] }).length, 1, 'she will not be there, so ring');
});

test('there is time to walk in, and with none or plenty there is no gap', () => {
  const ten = [of('ten', 'Tidy the drawer', { length: 10 })];
  assert.equal(best(ten, { until: 12 }).length, 1);
  assert.equal(best(ten, { until: 11 }).length, 0);
  assert.equal(best(ten, { until: 3 }).length, 0);
  assert.equal(best(ten, { until: 45 }).length, 0);
  assert.equal(best(ten, { not: new Set(['ten']) }).length, 0);
});
