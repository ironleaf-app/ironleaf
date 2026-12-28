// node --test tests/biz-boards.test.mjs — kanban boards, second pass (src/shared/board.ts):
// card order after a drop (drop position, same-column reorder), exact undo snapshots,
// duplicate/archive rewriting the view's source folder, lanes, number totals, money,
// and YAML-safe card text (a "Won: yes" status reads back whole, long titles kept).
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-biz-boards-'));
let B;
let F;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * as B from ${JSON.stringify(path.join(root, 'src/shared/board.ts'))};\nexport * as F from ${JSON.stringify(path.join(root, 'src/shared/frontmatter.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'boards.mjs'), format: 'esm' }, logLevel: 'silent' });
  ({ B, F } = await import(pathToFileURL(path.join(work, 'boards.mjs')).href));
});
after(() => rmSync(work, { recursive: true, force: true }));

test('a drop lands where the line was shown, within and across columns', () => {
  // Across columns, on a card: before and after hold.
  assert.equal(B.dropIndex(['a', 'b'], ['x'], 'b', false), 1);
  assert.equal(B.dropIndex(['a', 'b'], ['x'], 'b', true), 2);
  // Within a column the moving card is taken out first, so the line keeps its place.
  assert.equal(B.dropIndex(['a', 'b', 'c'], ['a'], 'c', true), 2);
  assert.equal(B.dropIndex(['a', 'b', 'c'], ['c'], 'a', false), 0);
  // Past the end when the target card is gone.
  assert.equal(B.dropIndex(['a'], ['b'], 'gone', true), 1);
  const across = B.moveCard({ doing: ['a', 'b'], done: ['c'] }, 'doing', 'done', ['a'], 1);
  assert.deepEqual(across.done, ['c', 'a']);
  assert.deepEqual(across.doing, ['b']);
  // Same column reorder: taken out, then put where the line was.
  const same = B.moveCard({ doing: ['a', 'b', 'c'] }, 'doing', 'doing', ['b'], 0);
  assert.deepEqual(same.doing, ['b', 'a', 'c']);
  const down = B.moveCard({ doing: ['a', 'b', 'c'] }, 'doing', 'doing', ['a'], 2);
  assert.deepEqual(down.doing, ['b', 'c', 'a']);
});

test('undo restores exact old values for every card touched', () => {
  const snap = {
    label: 'Move 2 cards to Done',
    groupKey: 'status',
    def: { groupOrder: ['To do', 'Doing', 'Done'], hiddenGroups: [], collapsedGroups: [], board: { colors: {}, limits: {}, order: { doing: ['a.md'] } } },
    cards: [
      { path: 'a.md', group: 'Doing', laneKey: 'owner', lane: 'Mia', done: null },
      { path: 'b.md', group: 'Doing', laneKey: 'owner', lane: null, done: '2026-12-01' },
      { path: 'c.md', group: 'Doing', laneKey: null, lane: null, done: null, oldText: '---\nstatus: Doing\n---\n\n# Third\n' },
    ],
  };
  const writes = B.undoWrites(snap);
  assert.deepEqual(writes.find((w) => w.path === 'a.md' && w.key === 'status'), { path: 'a.md', key: 'status', value: 'Doing' });
  assert.deepEqual(writes.find((w) => w.path === 'a.md' && w.key === 'owner'), { path: 'a.md', key: 'owner', value: 'Mia' });
  assert.deepEqual(writes.find((w) => w.path === 'b.md' && w.key === 'done'), { path: 'b.md', key: 'done', value: '2026-12-01' });
  assert.deepEqual(writes.find((w) => w.path === 'b.md' && w.key === 'owner'), { path: 'b.md', key: 'owner', value: null });
  // The ticked card restores wholesale from its words, never piece by piece.
  assert.ok(!writes.some((w) => w.path === 'c.md'), 'no piecemeal writes for a captured card');
  // The view's old look comes back as one combined patch.
  assert.deepEqual(Object.keys(snap.def).sort(), ['board', 'collapsedGroups', 'groupOrder', 'hiddenGroups']);
  assert.deepEqual(snap.def.board.order, { doing: ['a.md'] });
});

test('duplicate and archive rewrite the view’s source folder, and names stay unique', () => {
  const text = JSON.stringify({ version: 1, source: { kind: 'folder', value: 'Boards/Sprint 12' }, layout: 'board', custom: { kept: true } }, null, '\t');
  const rewritten = B.rewriteBoardViewFolder(text, 'Boards/Sprint 12 copy');
  const parsed = JSON.parse(rewritten);
  assert.equal(parsed.source.value, 'Boards/Sprint 12 copy');
  assert.equal(parsed.source.kind, 'folder');
  assert.deepEqual(parsed.custom, { kept: true });
  assert.equal(B.rewriteBoardViewFolder('not json', 'Boards/X'), 'not json');
  assert.equal(B.uniqueBoardName('Sprint', ['boards/sprint']), 'Sprint 2');
  assert.equal(B.uniqueBoardName('Sprint', ['Boards/Sprint', 'Sprint 2']), 'Sprint 3');
  assert.equal(B.uniqueBoardName('Fresh', ['Boards/Sprint']), 'Fresh');
});

test('lanes split the board and drops write the lane’s own property', () => {
  const cards = [
    { path: 'a.md', title: 'A', status: 'Doing', owner: 'Mia', labels: ['Quote'] },
    { path: 'b.md', title: 'B', status: 'Doing', owner: 'Mia', labels: [] },
    { path: 'c.md', title: 'C', status: 'Doing', labels: ['Site'] },
  ];
  const lanes = B.groupLanes(cards, 'owner');
  assert.ok(lanes.some((l) => l.lane === 'Mia' && l.cards.length === 2));
  assert.ok(lanes.some((l) => l.lane === 'No owner'));
  assert.equal(B.lanePropKey('owner'), 'owner');
  assert.equal(B.lanePropKey('label'), 'labels');
  assert.equal(B.lanePropKey('project'), null);
  assert.equal(B.laneWriteValue('owner', 'No owner'), null);
  assert.equal(B.laneWriteValue('owner', 'Mia'), 'Mia');
  assert.equal(B.laneWriteValue('label', 'No label'), null);
  assert.equal(B.laneOf({ path: 'Boards/Sprint/a.md', title: 'A', status: 'x', labels: [] }, 'project'), 'Sprint');
  assert.equal(B.laneFolder('Boards/Sprint', 'Sprint'), 'Boards/Sprint');
  assert.equal(B.laneFolder('Boards/Sprint', 'Design'), 'Boards/Sprint/Design');
});

test('the done column is Done, or a finished last column', () => {
  assert.equal(B.isDoneKey('done', 'doing'), true);
  assert.equal(B.isDoneKey('Done', 'done'), true);
  assert.equal(B.isDoneKey('shipped', 'shipped'), true);
  assert.equal(B.isDoneKey('lost', 'lost'), false);
  assert.equal(B.isDoneKey('shipped', 'review'), false);
});

test('totals offer the number properties the cards have, money in A$', () => {
  const rows = [{ props: { cost: 10, status: 'Doing' } }, { props: { Cost: '5', owner: 'Mia' } }, { props: { points: 3 } }];
  assert.deepEqual(B.numberPropKeys(rows), ['cost', 'points']);
  assert.equal(B.isMoneyProp('cost'), true);
  assert.equal(B.isMoneyProp('Total cost (A$)'), true);
  assert.equal(B.isMoneyProp('status'), false);
  assert.equal(B.isMoneyProp('points'), false);
  const total = B.columnTotal([{ path: 'a.md', title: 'A', status: 'x', labels: [] }], 'cost', { 'a.md': '1,200.5' });
  assert.deepEqual(total, { count: 1, total: 1200.5 });
});

test('card text stays valid YAML and keeps the whole title', () => {
  const text = B.newCardText('Won: yes', 'Won: yes');
  assert.equal(F.readProps(text).status, 'Won: yes');
  const long = `A very long card title that runs past sixty characters without being cut anywhere at all, kept whole`;
  const made = B.newCardText(long, 'Doing');
  assert.ok(made.includes(`# ${long}`), 'the heading keeps the whole title');
  assert.ok(!made.includes('owner:'), 'no empty placeholders written by hand');
  const novalue = B.newCardText('Loose thought', '');
  assert.equal(F.readProps(novalue).status, undefined);
  assert.ok(novalue.includes('# Loose thought'));
  const lane = B.newCardText('Quote the foyer', 'Talking', { owner: 'Mia: front' });
  assert.equal(F.readProps(lane).owner, 'Mia: front');
});

test('new boards leave task ticking off and show tasks, comments and cover', () => {
  const def = B.defaultBoardView('Sprint 12', 'todo');
  assert.equal(def.board.doneTick, false);
  assert.ok(def.board.cardFields.includes('tasks'));
  assert.ok(def.board.cardFields.includes('comments'));
  assert.ok(def.board.cardFields.includes('cover'));
});
