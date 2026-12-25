// node --test tests/links3-31.test.mjs — 3.1 links3 (10 Dec 2026): Today's question and risk rows carry the same menus
// as other rows (right-click and ⋯); a note's context lists the canvases it sits on (each opening the canvas at its
// card) and the template it was made from; a task dragged onto a canvas becomes a live task card.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-links3-'));
let R;
let T;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  for (const [name, file] of [['r', 'src/shared/canvas-refs.ts'], ['t', 'src/renderer/src/lib/taskCards.ts']]) {
    const entry = path.join(work, `${name}.ts`);
    writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, file))};\n`);
    await build({ input: entry, platform: 'node', output: { file: path.join(work, `${name}.mjs`), format: 'esm' }, logLevel: 'silent' });
  }
  R = await import(pathToFileURL(path.join(work, 'r.mjs')).href);
  T = await import(pathToFileURL(path.join(work, 't.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));
const read = (p) => readFileSync(path.join(root, p), 'utf8');

test('#25 canvases a note sits on: file cards and task cards, damaged boards read as none', () => {
  const board = JSON.stringify({
    nodes: [
      { id: 'a', type: 'file', file: 'Projects/Alpha.md', x: 0, y: 0, width: 1, height: 1 },
      { id: 'b', type: 'text', text: 'hello', x: 0, y: 0, width: 1, height: 1 },
      { id: 'c', type: 'text', text: '- [ ] x', neuralvault: { part: 'task', path: 'Notes/Plan.md', line: 3, text: 'x' }, x: 0, y: 0, width: 1, height: 1 },
      { id: 'd', type: 'file', file: 'projects/alpha.md', x: 0, y: 0, width: 1, height: 1 },
      { type: 'file', file: 'No id.md' },
    ],
    edges: [],
  });
  const refs = R.canvasFileRefs(board);
  assert.deepEqual(refs.map((r) => [r.card, r.path]), [['a', 'Projects/Alpha.md'], ['c', 'Notes/Plan.md'], ['d', 'projects/alpha.md']]);
  assert.deepEqual(R.cardsFor(refs, 'Projects/Alpha.md'), ['a', 'd']);
  assert.deepEqual(R.canvasFileRefs('{not json'), []);
  assert.deepEqual(R.canvasFileRefs(''), []);
  assert.match(read('src/renderer/src/state/actions.ts'), /`card:\$\{options\.card\}`/);
  assert.match(read('src/renderer/src/views/DashboardView.tsx'), /tab\.section\?\.startsWith\('card:'\)/);
});

test('#4 canvas task cards: a dragged task becomes a live card bound to its line, found again when lines move', () => {
  const store = new Map();
  const dt = { setData: (k, v) => store.set(k, v), getData: (k) => store.get(k) ?? '', effectAllowed: '' };
  T.setTaskDrag(dt, { path: 'Notes/Plan.md', line: 4, text: 'Call Sam 📅 2026-12-12', words: 'Call Sam', done: false });
  assert.equal(store.get('text/plain'), '- [ ] Call Sam');
  const got = T.readTaskDrag(dt);
  assert.deepEqual(got, { path: 'Notes/Plan.md', line: 4, text: 'Call Sam 📅 2026-12-12', words: 'Call Sam', done: false });
  assert.equal(T.readTaskDrag({ getData: () => '{"path":5}' }), null);
  const card = T.taskCardNode(got, { x: 500, y: 300 });
  assert.equal(card.type, 'text');
  assert.equal(card.text, '- [ ] Call Sam [[Notes/Plan]]', 'other canvas readers still see the task');
  assert.deepEqual(card.neuralvault, { part: 'task', path: 'Notes/Plan.md', line: 4, text: 'Call Sam 📅 2026-12-12' });
  const tasks = [
    { path: 'Notes/Plan.md', line: 9, text: 'Call Sam 📅 2026-12-12', done: true },
    { path: 'Notes/Other.md', line: 4, text: 'Call Sam 📅 2026-12-12', done: false },
  ];
  assert.equal(T.findCardTask(tasks, card.neuralvault), tasks[0], 'the same words in the same note, though the line moved');
  assert.equal(T.findCardTask(tasks, { path: 'Notes/Gone.md', line: 1, text: 'x' }), null);
  // Ticked through the one task write; dropped from Tasks, its board and a query block.
  assert.match(read('src/renderer/src/desk/sheets/canvas/faces.tsx'), /window\.nv\.tasks\.tick\(t\.path, t\.line, t\.text, next\)/);
  assert.match(read('src/renderer/src/desk/sheets/canvas/adding.ts'), /const task = readTaskDrag\(data\)/);
  assert.ok(read('src/renderer/src/lib/queryBlock.ts').includes('taskDraggable(cell'));
});
