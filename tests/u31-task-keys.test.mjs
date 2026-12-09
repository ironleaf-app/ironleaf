// node --test tests/u31-task-keys.test.mjs — keyboard triage on the Tasks list (3.1, 9 Dec 2026): j/k move, x ticks,
// s snoozes to tomorrow, m moves to next Monday, t brings to today, d opens the day's menu, with a key hint over the
// list. Fails without src/shared/task-keys.ts and the list's handler on it.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-task-keys-'));
let K;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/task-keys.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'k.mjs'), format: 'esm' }, logLevel: 'silent' });
  K = await import(pathToFileURL(path.join(work, 'k.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('each triage key means one thing', () => {
  for (const [key, act] of [['j', 'down'], ['ArrowDown', 'down'], ['k', 'up'], ['ArrowUp', 'up'], ['x', 'tick'], [' ', 'tick'], ['s', 'snooze'], ['m', 'monday'], ['t', 'today'], ['d', 'day'], ['D', 'day']]) {
    assert.equal(K.taskKeyAction(key), act, `${JSON.stringify(key)} is ${act}`);
  }
  assert.equal(K.taskKeyAction('q'), null, 'other keys pass through');
  assert.equal(K.taskKeyAction('Enter'), null, 'Enter stays the row’s own (it opens the task)');
});

test('a key with Ctrl, Alt or Cmd is another shortcut, never triage', () => {
  assert.equal(K.taskKeyAction('k', { ctrl: true }), null, 'Ctrl+K stays the search');
  assert.equal(K.taskKeyAction('s', { meta: true }), null);
  assert.equal(K.taskKeyAction('ArrowDown', { alt: true }), null);
});

test('snooze, Monday and today land on the right day', () => {
  assert.equal(K.triageDay('snooze', '2026-12-09'), '2026-12-10', 'tomorrow');
  assert.equal(K.triageDay('snooze', '2026-12-31'), '2027-01-01', 'across the year');
  assert.equal(K.triageDay('today', '2026-12-09'), '2026-12-09');
  assert.equal(K.triageDay('monday', '2026-12-09'), '2026-12-14', 'a Wednesday goes to the coming Monday');
  assert.equal(K.triageDay('monday', '2026-12-14'), '2026-12-21', 'a Monday goes a week on, never today');
  assert.equal(K.triageDay('monday', '2026-12-13'), '2026-12-14', 'a Sunday goes to tomorrow’s Monday');
});

test('the Tasks list runs on the keys and shows them', () => {
  const src = read('src/renderer/src/views/TasksView.tsx');
  assert.ok(src.includes('taskKeyAction(e.key'), 'the list reads its keys through taskKeyAction');
  assert.ok(src.includes('setDue(t, triageDay(act, today))'), 's, m and t write the day through the row’s own setDue (with its Undo)');
  assert.ok(src.includes('TASK_KEY_HINTS.map'), 'a key hint over the list');
  assert.ok(/focusNext\.current = rows\[at \+ 1\]/.test(src), 'the next row keeps the place after a tick or a move');
  assert.ok(K.TASK_KEY_HINTS.some((h) => h.words === 'tomorrow' && h.keys.includes('s')), 'the hint names s for tomorrow');
});

test('a person lists each project once, even when its note has a canvas of the same name', async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry-p.ts');
  writeFileSync(entry, `export { oneByTitle } from ${JSON.stringify(path.join(root, 'src/shared/people.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'p.mjs'), format: 'esm' }, logLevel: 'silent' });
  const { oneByTitle } = await import(pathToFileURL(path.join(work, 'p.mjs')).href);
  const got = oneByTitle([
    { id: 'a', title: 'Harbour Fit-out', path: 'Projects/Harbour Fit-out/Harbour Fit-out.canvas' },
    { id: 'b', title: 'Harbour Fit-out', path: 'Projects/Harbour Fit-out/Harbour Fit-out.md' },
    { id: 'c', title: 'Spring Launch', path: 'Projects/Spring Launch.md' },
  ]);
  assert.deepEqual(got.map((x) => x.id), ['b', 'c'], 'the note stands for the pair; other projects stay');
});
