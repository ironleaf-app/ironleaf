// When another program goes through the notes: which ones, and what it took out of them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { broughtBack, takenOut, visitSaid, visitsOf } = await load('src/shared/visits.ts');
const MIN = 60_000;
const T = Date.UTC(2026, 11, 28, 0, 0);
const note = (path, at, by, made = T - 9e8) => ({ path, title: path.replace(/^.*\/|\.md$/g, ''), here: true, made, changed: at.at(-1), at, by, words: at.map(() => 5), same: [], said: [], todos: [] });
const lib = { authors: ['you', 'outside', 'agent:Tide helper', 'sync:OneDrive'], notes: [
  note('A.md', [T - 9e7, T + 1 * MIN], [0, 1]),
  note('B.md', [T - 9e7, T + 3 * MIN, T + 20 * MIN], [0, 1, 1]),
  note('New.md', [T + 5 * MIN], [1], T + 5 * MIN),
  note('Mine.md', [T + 6 * MIN], [0]),
  note('Synced.md', [T - 9e7, T + 7 * MIN], [0, 3]),
  note('Later.md', [T - 9e7, T + 400 * MIN], [0, 1]),
] };

test('one pass through the notes is one visit, without what you wrote', () => {
  const [v, ...more] = visitsOf(lib);
  assert.equal(more.length, 0, 'one note hours later is no visit');
  assert.deepEqual(v.notes.map((n) => [n.path, n.before, n.after, n.made]), [
    ['A.md', T - 9e7, T + MIN, false],
    ['B.md', T - 9e7, T + 20 * MIN, false],
    ['New.md', null, T + 5 * MIN, true],
    ['Synced.md', T - 9e7, T + 7 * MIN, false],
  ]);
  assert.equal(visitSaid(v), '3 notes were changed outside Ironleaf, and 1 made');
});

test('an assistant that says its name is called by it', () => {
  const [v] = visitsOf({ authors: lib.authors, notes: ['A', 'B', 'C'].map((n, i) => note(`${n}.md`, [T - 9e7, T + i * MIN], [0, 2])) });
  assert.equal(visitSaid(v), 'Tide helper changed 3 notes');
});

test('what was taken out is what is said nowhere any more, not what was moved or put another way', () => {
  const before = `---
type: note
---
# Renewals

- **Lamp Saver** £22 a month. Keep it: the keepers use it every night.
- **Fog Plus** £149 a month. Cancel before the renewal, Dana agreed.
- Oil for the North Point stairwell, ordered yearly.

| Name | Cost |
| --- | --- |
| Tide desk | £9 |
`;
  const after = `# Renewals\n\n| Service | Cost |\n| --- | --- |\n| Oil, yearly (North Point stairwell, ordered) | |\n| Lamp Saver | £22 a month, used by the keepers every night, keep |\n| Fog Plus | £149 |\n| Tide desk | £9 |\n`;
  assert.deepEqual(takenOut(before, after), ['- **Fog Plus** £149 a month. Cancel before the renewal, Dana agreed.']);
  assert.deepEqual(takenOut(before, before), []);
});

test('lines brought back stand at the foot of the note, a table’s as a line each', () => {
  assert.equal(broughtBack('# Renewals\n', ['- Fog Plus: cancel.', '| Tide desk | £9 | |', 'Dana agreed.'], '28 December'), '# Renewals\n\n## From before 28 December\n\n- Fog Plus: cancel.\n- Tide desk · £9\n- Dana agreed.\n');
});
