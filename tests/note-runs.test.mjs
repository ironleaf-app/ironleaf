// Notes that come again and again under one name stand as one in a list.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { foldRuns, runName, runsOf } = await load('src/shared/note-runs.ts');

test('what a run is called is its name without the day', () => {
  assert.equal(runName('Reports/2026-12-09 Tide desk  Evening oil check.md'), 'Tide desk Evening oil check');
  assert.equal(runName('Reports/Board - 3 Dec 2026.md'), 'Board');
  assert.equal(runName('Reports/2026-12-08 TIDE 18 00 bell check.md'), 'TIDE bell check');
  assert.equal(runName('Team/2026-W49 Update.md'), 'Update');
  assert.equal(runName('Daily/2026-12-09.md'), null, 'a day is itself');
  assert.equal(runName('Notes/Plan for 2027.md'), null);
  assert.equal(runName('Machines/Printer 2.md'), null);
});

const paths = [9, 8, 7, 6].map((d) => `Reports/2026-12-0${d} Tide check.md`);
test('four of a name in one folder are a run, three are not, nor are four in different folders', () => {
  assert.equal(new Set(runsOf(paths).values()).size, 1);
  assert.equal(runsOf(paths.slice(1)).size, 0);
  assert.equal(runsOf(paths.map((p, i) => p.replace('Reports', `R${i}`))).size, 0);
});

test('a run is its newest with the rest under it, and opens into all of them', () => {
  const rows = ['Reports/Lamp list.md', ...paths].map((path) => ({ path }));
  const runs = runsOf(rows.map((r) => r.path));
  const shut = foldRuns(rows, runs, new Set());
  assert.deepEqual(shut.map((f) => [f.row.path, f.under?.length]), [['Reports/Lamp list.md', undefined], [paths[0], 3]]);
  const open = foldRuns(rows, runs, new Set([runs.get(paths[0])]));
  assert.equal(open.length, 5);
  assert.equal(foldRuns(rows.slice(0, 2), runs, new Set())[1].under, undefined, 'one alone under a heading is only itself');
});
