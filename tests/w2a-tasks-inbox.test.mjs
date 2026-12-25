// node --test tests/w2a-tasks-inbox.test.mjs — the Vault redesign's tasks and inbox (8.7 wave 2a): tasks as one
// list view on the app's real due logic (t249, the plan decision 2: one view, done well, no Board switch), and
// the inbox where each capture is filed, kept or deleted in one step. Fails without each change.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-w2a-ti-'));
let P;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/projects-87.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'w2a.mjs'), format: 'esm' }, logLevel: 'silent' });
  P = await import(pathToFileURL(path.join(work, 'w2a.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('the tasks board is gone from the shared rules; the projects board stays (t249, plan decision 2)', () => {
  for (const gone of ['taskBoardColumn', 'projectStepColumn', 'TASK_BOARD_COLUMNS', 'boardAddScope', 'TaskBoardColumn', 'BoardAddScope', 'readTasksView', 'writeTasksView', 'readProjectTasksView', 'writeProjectTasksView', 'TasksView', 'ProjectTasksView']) {
    assert.equal(P[gone], undefined, `no shared ${gone}`);
  }
  assert.deepEqual(P.projectBoardDrop('done', { status: 'active' }), [{ field: 'status', value: 'done' }]);
});

test('the inbox sort keeps capture order inside each half', () => {
  const items = [
    { id: 'a', kind: 'line', path: 'Inbox.md', embeds: [] },
    { id: 'b', kind: 'line', path: 'Inbox.md', embeds: ['x.png'] },
    { id: 'c', kind: 'file', path: 'Inbox/a.pdf', embeds: [] },
  ];
  assert.deepEqual(P.sortInbox(items, 'oldest', () => false).map((x) => x.id), ['a', 'b', 'c']);
  assert.deepEqual(P.sortInbox(items, 'newest', () => false).map((x) => x.id), ['c', 'b', 'a']);
  assert.deepEqual(P.sortInbox(items, 'suggested', (id) => id === 'c').map((x) => x.id), ['c', 'a', 'b']);
  assert.deepEqual(P.sortInbox(items, 'photos', () => false).map((x) => x.id), ['b', 'c', 'a']);
  assert.ok(P.inboxHasPhoto(items[1]) && P.inboxHasPhoto(items[2]) && !P.inboxHasPhoto(items[0]));
});

test('the inbox files, keeps and deletes each capture in one step', () => {
  const page = read('src/renderer/src/desk/sheets/Inbox.tsx');
  const inbox = read('src/renderer/src/desk/sheets/inbox/data.ts');
  assert.ok(page.includes('sortInbox'), 'the sort is the shared rule');
  assert.ok(inbox.includes('inbox.remove'), 'a line deletes under Deleted');
  assert.ok(inbox.includes('trashPath'), 'a note or file deletes to Recently deleted');
  assert.ok(inbox.includes('inbox.file'), 'filing stays');
  assert.ok(inbox.includes('inbox.done'), 'keeping as done stays');
  assert.ok(read('src/renderer/src/desk/sheets/inbox/Caught.tsx').includes("i.task ? 'To a project' : 'Make it a task'"), 'a plain line becomes a task, a tick-box line moves to a project');
  assert.ok(page.includes('captureNoProject'), 'where captures with no project go stays');
  const life = read('src/main/life.ts');
  assert.ok(life.includes("'inbox:delete'"), 'the main side deletes a line');
  assert.ok(life.includes("heading: 'Deleted'"), 'deleted lines are kept, recoverable');
});
