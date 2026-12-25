// An empty sheet stands for the page the app opens on, so the last page put away leaves a whole one behind it.
//   node --test tests/stand.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { roomFor, standsFor, WHOLE } = await load('src/renderer/src/desk/lay.ts');
const empty = { id: 't1', type: 'empty', back: [], forward: [] };

test('it is Today, as wide as Today is, or the dashboard chosen to open on', () => {
  assert.deepEqual(standsFor(empty, null, true), { ...empty, type: 'today' });
  assert.deepEqual(roomFor(standsFor(empty, null, true)), roomFor({ type: 'today' }));
  assert.deepEqual(standsFor(empty, 'Dashboards/Month.canvas', true), { ...empty, type: 'canvas', path: 'Dashboards/Month.canvas' });
  assert.equal(roomFor(standsFor(empty, 'Dashboards/Month.canvas', false)), WHOLE);
});

test('with neither it is a clear desk, and any other sheet is itself', () => {
  assert.equal(standsFor(empty, null, false), empty);
  const tasks = { ...empty, type: 'tasks' };
  assert.equal(standsFor(tasks, 'Dashboards/Month.canvas', true), tasks);
});
