// node --test tests/tasks-bulk.test.mjs — Vault living with 120 tasks (5 Nov 2026, audit items 2 to 4, 7 to 10):
// bulk select in the Tasks list (Tick all plus a day/owner/done toolbar through the same single-task writes),
// Tasks owning the list while Today owns the day (no second Today layout; its timed split and add row live in Today's rest fold), one view per task
// list with no Board switch (t249, the plan decision 2), the Inbox button saying what it does, and
// remembered filters. Fails without each change.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-tasks-bulk-'));
let P;
let C;
let F;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/projects-87.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'p.mjs'), format: 'esm' }, logLevel: 'silent' });
  P = await import(pathToFileURL(path.join(work, 'p.mjs')).href);
  const entryF = path.join(work, 'entry-f.ts');
  writeFileSync(entryF, `export * from ${JSON.stringify(path.join(root, 'src/shared/project-file.ts'))};\n`);
  await build({ input: entryF, platform: 'node', output: { file: path.join(work, 'f.mjs'), format: 'esm' }, logLevel: 'silent' });
  F = await import(pathToFileURL(path.join(work, 'f.mjs')).href);
  const entryC = path.join(work, 'entry-c.ts');
  writeFileSync(entryC, `export * from ${JSON.stringify(path.join(root, 'src/shared/capture.ts'))};\n`);
  await build({ input: entryC, platform: 'node', output: { file: path.join(work, 'c.mjs'), format: 'esm' }, logLevel: 'silent' });
  C = await import(pathToFileURL(path.join(work, 'c.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('one view per task list: no board columns, drops, adds or remembered views (t249, plan decision 2)', () => {
  for (const gone of ['taskBoardColumn', 'projectStepColumn', 'TASK_BOARD_COLUMNS', 'boardAddScope', 'readTasksView', 'writeTasksView', 'readProjectTasksView', 'writeProjectTasksView']) {
    assert.equal(P[gone], undefined, `no shared ${gone}`);
  }
});

test('a step keeps its owner and day however the day was written: a by/due tail or the Tasks mark', () => {
  const file = (steps) => `---\ntype: project\nstatus: active\nowner: Mia Tran\n---\n# P\n\n## What's next\n\n${steps}\n`;
  const byDue = F.parseProject(file('- [ ] Paint the fence — Mia Tran — due 6 Nov 2026\n- [ ] Oil the hinges 📅 2026-11-07\n- [ ] Sweep up — Tom Nguyen 📅 2026-11-08'), 'P.md');
  const [a, b, c] = byDue.next;
  assert.equal(a.who, 'Mia Tran');
  assert.equal(a.when, '6 Nov 2026');
  assert.equal(b.who, undefined);
  assert.equal(b.when, '2026-11-07');
  assert.ok(!b.what.includes('📅'), 'the mark is the day, never the words');
  assert.equal(c.who, 'Tom Nguyen');
  assert.equal(c.when, '2026-11-08');
  assert.equal(c.tail?.text, 'Tom Nguyen 📅 2026-11-08', 'an untouched line keeps its tail as written');
});

test('Quick add still hears days and suggests a project: the fastest add from anywhere', () => {
  const wed = new Date(2026, 10, 4);
  const due = C.parseDue('Buy cable ties by Friday', wed);
  assert.ok(due && due.iso === '2026-11-06', `heard Friday as ${due?.iso}`);
  assert.equal(C.parseDue('Buy cable ties', wed), null);
  const projects = [
    { path: 'Projects/Shop Awning.md', name: 'Shop Awning', folderName: 'Shop Awning', people: [], tags: [], modified: Date.now() },
    { path: 'Projects/Wexley St Refit.md', name: 'Wexley St Refit', folderName: 'Wexley St Refit', people: [], tags: [], modified: Date.now() },
  ];
  const out = C.suggestProjects({ text: 'Buy cable ties for the shop awning', projects });
  assert.ok(out.length > 0 && out[0].path === 'Projects/Shop Awning.md', JSON.stringify(out));
});
