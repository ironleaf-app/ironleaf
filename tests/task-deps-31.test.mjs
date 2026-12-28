// node --test tests/task-deps-31.test.mjs — sub-tasks and "waiting on" between tasks (3.1 wave B, #5;
// src/shared/task-deps.ts). Made-up tasks.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-task-deps-'));
let D, T, P;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, ['task-deps', 'tasks', 'task-plan'].map((f, i) => `export * as M${i} from ${JSON.stringify(path.join(root, `src/shared/${f}.ts`))};`).join('\n'));
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'd.mjs'), format: 'esm' }, logLevel: 'silent' });
  const m = await import(pathToFileURL(path.join(work, 'd.mjs')).href);
  D = m.M0;
  T = m.M1;
  P = m.M2;
});
after(() => rmSync(work, { recursive: true, force: true }));

const note = [
  '# Kitchen',
  '- [ ] Redo the kitchen 🆔 kitchen',
  '  - [x] Measure the walls',
  '  - [ ] Pick the tiles ^tiles',
  '    - [x] Ask for samples',
  '  - [ ] Book the tiler ⛔ [[Kitchen#^tiles]]',
  '- [ ] Paint the hall ⛔ kitchen',
  '',
  'A paragraph.',
  '- [ ] On its own',
].join('\n');

test('indented tasks are parts: each parent counts every part under it', () => {
  const tree = D.taskTree(note);
  assert.deepEqual({ total: tree.get(1).total, done: tree.get(1).doneCount }, { total: 4, done: 2 });
  assert.equal(tree.get(3).total, 1);
  assert.equal(tree.get(2).parent, 1);
  assert.equal(tree.get(4).parent, 3);
  assert.equal(tree.get(6).parent, null);
  assert.equal(tree.get(9).parent, null);
});

test('findAllTasks carries parts, parents, ids and what a task waits on, with the marks out of its words', () => {
  const all = T.findAllTasks(note);
  const parent = all.find((t) => t.line === 1);
  assert.deepEqual(parent.parts, { done: 2, total: 4 });
  assert.equal(parent.id, 'kitchen');
  assert.equal(parent.words.includes('🆔'), false);
  const tiler = all.find((t) => t.line === 5);
  assert.equal(tiler.parentLine, 1);
  assert.deepEqual(tiler.waits, ['^tiles']);
  assert.deepEqual(all.find((t) => t.line === 6).waits, ['kitchen']);
});

test('the last open part ticked names its parent; an earlier one does not', () => {
  const ticked = note.replace('- [ ] Pick the tiles', '- [x] Pick the tiles').replace('- [ ] Book the tiler', '- [x] Book the tiler');
  assert.equal(D.parentNowComplete(ticked, 5), 1);
  assert.equal(D.parentNowComplete(note, 2), null);
});

test('a task waiting on an open one is held back from Today; once that is done it comes back', () => {
  D.setTaskIds(D.scanTaskIds([{ path: 'Kitchen.md', content: note }]));
  const hall = '- [ ] Paint the hall ⛔ kitchen';
  assert.equal(D.isWaiting(hall), true);
  assert.equal(P.heldBack('Paint the hall ⛔ kitchen', '2026-12-09'), true);
  assert.deepEqual(D.waitChain('Book the tiler ⛔ [[Kitchen#^tiles]]').map((x) => x.words), ['Pick the tiles']);
  // The chain: the hall waits on the kitchen; the kitchen itself waits on nothing.
  assert.deepEqual(D.waitChain('Paint the hall ⛔ kitchen').map((x) => x.id), ['kitchen']);
  D.setTaskIds(D.scanTaskIds([{ path: 'Kitchen.md', content: note.replace('- [ ] Redo the kitchen', '- [x] Redo the kitchen') }]));
  assert.equal(P.heldBack('Paint the hall ⛔ kitchen', '2026-12-09'), false);
  // Unknown ids never hold anything back.
  assert.equal(D.isWaiting('Paint ⛔ nobody'), false);
  D.setTaskIds(null);
});

test('marks written and taken off the plain way', () => {
  assert.equal(D.setWaitsOn('- [ ] Paint ^p1', ['a', 'b']), '- [ ] Paint ⛔ a,b ^p1');
  assert.equal(D.setWaitsOn('- [ ] Paint ⛔ a,b', []), '- [ ] Paint');
  assert.deepEqual(D.ensureTaskId('- [ ] Paint', () => 'x1'), { line: '- [ ] Paint 🆔 x1', id: 'x1' });
  assert.equal(D.ensureTaskId('- [ ] Paint 🆔 have').id, 'have');
});

test('a task named by another that waits on it: its words, without its day or its marks', () => {
  assert.equal(D.shortWords('Agree the price — due 2026-12-10'), 'Agree the price');
  assert.equal(D.shortWords('Agree the price — Mia Tran 📅 2026-12-10 ^t-1'), 'Agree the price — Mia Tran');
  assert.equal(D.shortWords('Send [[Harbour Street/Quote|the quote]] 🔼'), 'Send the quote');
});
