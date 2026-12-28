// node --test tests/dashboard-figures.test.mjs: what the pieces of a dashboard say of their figures.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const Q = await load('src/shared/dash-query.ts');
const W = await load('src/shared/dash-widgets.ts');
const { chartOf } = await load('src/renderer/src/desk/sheets/dashboard/chart.ts');

const task = (words, due, line) => ({ key: words, done: false, mark: ' ', text: words, words, due, time: null, reminder: false, repeats: false, tags: [], links: [], path: 'Notes/Jobs.md', title: 'Jobs', line, project: null, projectName: null, people: [], priority: 0 });
const snapshot = (tasks) => Q.buildDashSnapshot({ revision: 1, tasksRevision: 1, notes: [], tasks, viewTexts: new Map(), excludeFolders: [], now: new Date('2026-12-10T09:41:00') });

test('money is said to the cent or to the dollar', () => {
  assert.equal(Q.formatFigure(21.5, { prefix: '$' }), '$21.50');
  assert.equal(Q.formatFigure(2623.333, { prefix: '$' }), '$2,623.33');
  assert.equal(Q.formatFigure(19, { prefix: '$' }), '$19');
  assert.equal(Q.formatFigure(82.5), '82.5');
  assert.equal(Q.formatFigure(-17, { prefix: '$' }), '−$17', 'the minus stands before the dollar');
  assert.equal(Q.formatFigure(-3), '−3');
});

test('what has no day is said under a run of months, never as one of them', () => {
  const piece = W.createDefaultWidget('chart', { id: 'c', title: 'Work by month', chartType: 'bar', data: { source: 'tasks', taskStatus: 'all', groupBy: 'due', measure: 'count' } });
  const snap = snapshot([task('A', '2026-12-11', 1), task('B', '2026-12-20', 2), task('C', '2027-03-03', 3), task('D', null, 4), task('E', null, 5)]);
  const { data, says } = chartOf({ piece, snapshot: snap, cache: new Q.DashQueryCache(), filters: W.EMPTY_DASH_FILTERS });
  assert.deepEqual(data.points.map((p) => [p.key, p.value]), [['2026-12', 2], ['2027-01', 0], ['2027-02', 0], ['2027-03', 1]], 'an empty month keeps its place');
  assert.equal(data.undatedCount, 2);
  assert.deepEqual(data.series.map((s) => s.values.length), [4]);
  assert.doesNotMatch(says, /No due/i);
});
