// node --test tests/decides.test.mjs — What decides the finish: the few steps the last day hangs on, by how things really go.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { decides, timesIn } = await load('src/shared/decides.ts');
const T = '2027-02-01'; // a Monday
const went = (who, late, n = 5) => Array.from({ length: n }, (_, i) => ({ who, due: `2027-01-${String(10 + i).padStart(2, '0')}`, done: `2027-01-${String(10 + i + late).padStart(2, '0')}` }));

test('the step due last is not the one that decides it when somebody is always late', () => {
  const d = decides([{ key: 'paint', who: '', due: '2027-02-12' }, { key: 'drawings', who: 'Dana', due: '2027-02-08' }, { key: 'sign', who: 'Kai', due: '2027-02-05' }], [...went('Dana', 9), ...went('', 0), ...went('Kai', 0)], T, '2027-02-14');
  assert.equal(d.chain[0].key, 'drawings');
  assert.equal(d.likely, '2027-02-17');
  assert.equal(d.onTime, 0);
  assert.equal(d.chain[0].gains, 5, 'done today, the painting decides it');
  assert.equal(d.usual.get('dana').late, 9);
  assert.equal(d.slack.get('sign'), 12);
});

test('steps that wait on each other are followed from the first to the last, and one wait holds up the rest', () => {
  const d = decides([{ key: 'c', who: '', due: '2027-02-09', after: ['b'], min: 480 }, { key: 'b', who: 'Kai', due: null, after: ['a'], min: 240 }, { key: 'a', who: 'Dana', due: '2027-02-10' }, { key: 'x', who: '', due: '2027-02-03' }], [], T, null);
  assert.deepEqual(d.chain.map((c) => c.key), ['a', 'b', 'c']);
  assert.equal(d.likely, '2027-02-15', 'Wed, then Thursday, then two days, over the weekend');
  assert.equal(d.onTime, null);
  assert.equal(d.counted, 4);
});

test('one that is late already goes by the ones that were later still, and never ends in the past', () => {
  const d = decides([{ key: 'a', who: 'Dana', due: '2027-01-20' }], [...went('Dana', 2, 4), ...went('Dana', 18, 3)], T, '2027-02-20');
  assert.equal(d.likely, '2027-02-07');
  assert.equal(d.onTime, 1);
  const b = decides([{ key: 'a', who: 'Dana', due: '2027-01-02' }], [], T, null);
  assert.ok(b.early > T && b.late <= '2027-02-15');
});

test('a step with no day is left out and said; nothing with a day says nothing; rings do not hang it', () => {
  const d = decides([{ key: 'a', who: '', due: '2027-02-04' }, { key: 'b', who: '', due: null }], [], T, null);
  assert.deepEqual(d.none, ['b']);
  assert.equal(decides([{ key: 'b', who: '', due: null }], [], T, null), null);
  assert.equal(decides([{ key: 'a', who: '', due: '2027-02-04', after: ['b'] }, { key: 'b', who: '', due: '2027-02-03', after: ['a'] }], [], T, null).counted, 2);
});

test('when any of many could be the last, it says that nothing in particular decides it', () => {
  const late = Array.from({ length: 9 }, (_, i) => ({ key: `l${i}`, who: 'Dana', due: '2027-01-20' }));
  assert.equal(decides(late, went('Dana', 0, 4).concat(went('Dana', 15, 2), went('Dana', 20, 2), went('Dana', 25, 2)), T, null).clear, false);
  assert.equal(decides([...late, { key: 'far', who: '', due: '2027-03-20' }], [], T, null).clear, true);
});

test('the same steps give the same answer, and a big project is quick', () => {
  const steps = Array.from({ length: 300 }, (_, i) => ({ key: `s${i}`, who: i % 3 ? 'Dana' : '', due: `2027-03-${String(1 + (i % 28)).padStart(2, '0')}`, after: i > 5 && i % 4 === 0 ? [`s${i - 5}`] : [] }));
  const ways = Array.from({ length: 40 }, (_, i) => ({ who: 'Dana', due: '2027-01-10', done: `2027-01-${String(8 + (i % 20)).padStart(2, '0')}` }));
  const at = performance.now();
  const a = decides(steps, ways, T, '2027-03-28');
  assert.ok(performance.now() - at < 600, `${Math.round(performance.now() - at)} ms`);
  assert.deepEqual(decides(steps, ways, T, '2027-03-28').chain, a.chain);
  assert.ok(a.early <= a.likely && a.likely <= a.late);
  assert.equal(timesIn(0.72), 'about 7 times in 10');
});
