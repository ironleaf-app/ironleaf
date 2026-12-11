// node --test tests/board-logic.test.mjs — boards (src/shared/board.ts, business release):
// presets and names, column order/add/rename/move/remove/colour/limits, card order and
// multi-pick, quick-add parsing, friendly due days, filters, lanes, totals, initials and undo.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-board-'));
let B;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * as B from ${JSON.stringify(path.join(root, 'src/shared/board.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'board.mjs'), format: 'esm' }, logLevel: 'silent' });
  ({ B } = await import(pathToFileURL(path.join(work, 'board.mjs')).href));
});
after(() => rmSync(work, { recursive: true, force: true }));

const card = (over = {}) => ({ path: 'Boards/Work/a.md', title: 'A card', status: 'To do', labels: [], ...over });

test('presets cover the six asks, and names clean to a folder', () => {
  assert.equal(B.BOARD_PRESETS.length, 6);
  const ids = B.BOARD_PRESETS.map((p) => p.id);
  for (const id of ['todo', 'pipeline', 'content', 'hiring', 'job', 'blank']) assert.ok(ids.includes(id), id);
  const pipe = B.boardPresetById('pipeline');
  assert.deepEqual(pipe.columns, ['Lead', 'Talking', 'Quoted', 'Won', 'Lost']);
  assert.equal(B.cleanBoardName('  Sprint 12 '), 'Sprint 12');
  assert.equal(B.cleanBoardName('   '), null);
  assert.equal(B.cleanBoardName('a/b'), null);
  assert.equal(B.boardFolder('Sprint 12'), 'Boards/Sprint 12');
  assert.equal(B.boardViewPath('Sprint 12'), 'Views/Boards/Sprint 12.view.json');
  const def = B.defaultBoardView('Sprint 12', 'todo');
  assert.equal(def.source.value, 'Boards/Sprint 12');
  assert.equal(def.layout, 'board');
  assert.deepEqual(def.groupOrder, ['To do', 'Doing', 'Done']);
  assert.ok(B.newCardText('First card', 'To do').includes('status: To do'));
});

test('columns keep the saved order including empty ones, and add/rename/move/remove', () => {
  assert.deepEqual(B.orderColumns(['Doing', 'Done', 'To do'], ['To do', 'Doing', 'Done']), ['To do', 'Doing', 'Done']);
  assert.deepEqual(B.orderColumns(['Extra'], ['To do', 'Doing']), ['To do', 'Doing', 'Extra']);
  assert.deepEqual(B.addColumn(['To do'], 'Doing'), ['To do', 'Doing']);
  assert.throws(() => B.addColumn(['To do'], '  '), /needs a name/);
  assert.throws(() => B.addColumn(['To do'], 'to DO'), /already/);
  assert.deepEqual(B.renameColumn(['To do', 'Doing'], 'doing', 'In progress'), ['To do', 'In progress']);
  assert.deepEqual(B.moveColumn(['A', 'B', 'C'], 'B', 1), ['A', 'C', 'B']);
  assert.deepEqual(B.moveColumn(['A'], 'A', 1), ['A']);
  const removed = B.removeColumn(['To do', 'Doing', 'Done'], 'Doing');
  assert.deepEqual(removed.order, ['To do', 'Done']);
  assert.equal(removed.moveTo, 'Done');
  const last = B.removeColumn(['Solo'], 'Solo');
  assert.deepEqual(last.order, []);
  assert.equal(last.moveTo, null);
  let colors = B.setColumnColour({}, 'To do', 'sky');
  assert.equal(colors['to do'], 'sky');
  colors = B.setColumnColour(colors, 'To do', null);
  assert.deepEqual(colors, {});
  let limits = B.setColumnLimit({}, 'Doing', 3);
  assert.equal(B.overLimit(4, 'Doing', limits), true);
  assert.equal(B.overLimit(3, 'Doing', limits), false);
  limits = B.setColumnLimit(limits, 'Doing', null);
  assert.equal(B.overLimit(99, 'Doing', limits), false);
});

test('cards order by saved order, quick add splits lines, multi-pick works', () => {
  const a = card({ path: 'a.md', title: 'Bravo' });
  const b = card({ path: 'b.md', title: 'Alpha' });
  assert.deepEqual(B.orderCards([a, b], ['b.md', 'a.md']).map((c) => c.path), ['b.md', 'a.md']);
  assert.deepEqual(B.orderCards([a, b], undefined).map((c) => c.path), ['b.md', 'a.md']);
  assert.deepEqual(B.parseQuickAdd('First\n\n- Second\n3. Third'), ['First', 'Second', 'Third']);
  assert.equal(B.parseQuickAdd('   \n  ').length, 0);
  assert.deepEqual(B.pickCards([], 'a', { toggle: true }), ['a']);
  assert.deepEqual(B.pickCards(['a'], 'a', { toggle: true }), []);
  assert.deepEqual(B.pickCards(['a'], 'b', { range: ['a', 'b', 'c'] }).sort(), ['a', 'b', 'c']);
  const order = B.moveCard({ doing: ['a.md'] }, 'doing', 'done', ['a.md']);
  assert.deepEqual(order.done, ['a.md']);
});

test('friendly days read late and this week without the raw date', () => {
  const now = new Date(2026, 11, 11, 12);
  assert.equal(B.friendlyDue('2026-12-10', now).late, true);
  assert.match(B.friendlyDue('2026-12-10', now).words, /late/);
  assert.equal(B.friendlyDue('2026-12-11', now).words, 'Today');
  assert.equal(B.friendlyDue('', now).words, '');
  assert.equal(B.friendlyDue('not a day', now).words, 'not a day');
  assert.equal(B.isThisWeek('2026-12-12', now), true);
  assert.equal(B.isThisWeek('2026-12-25', now), false);
});

test('filter bar finds by words, owner, label and due, and lanes split the board', () => {
  const now = new Date(2026, 11, 11, 12);
  const cards = [
    card({ path: 'a.md', title: 'Talk to Mia', owner: 'Mia', labels: ['Quote'], due: '2026-12-10' }),
    card({ path: 'b.md', title: 'Write quote', owner: 'Tama', labels: ['Quote'], due: '2026-12-11' }),
    card({ path: 'c.md', title: 'Tidy shed', labels: [] }),
  ];
  assert.equal(B.filterCards(cards, { search: 'mia' }).length, 1);
  assert.equal(B.filterCards(cards, { label: 'quote' }).length, 2);
  assert.equal(B.filterCards(cards, { due: 'late' }, now).length, 1);
  assert.equal(B.filterCards(cards, { mine: 'mia' }).length, 1);
  const lanes = B.groupLanes(cards, 'owner');
  assert.ok(lanes.some((l) => l.lane === 'Mia'));
  assert.deepEqual(B.groupLanes(cards, '').length, 1);
  assert.equal(B.laneOf(cards[2], 'owner'), 'No owner');
  const total = B.columnTotal(cards.slice(0, 2), 'cost', { 'a.md': 10, 'b.md': 5 });
  assert.deepEqual(total, { count: 2, total: 15 });
  assert.deepEqual(B.columnTotal(cards, undefined, {}), { count: 3, total: null });
  assert.equal(B.ownerInitials('Mia Wong'), 'MW');
  assert.equal(B.ownerInitials(''), '');
  const stack = B.pushUndo([], { label: 'Move card' });
  assert.equal(stack.length, 1);
});
