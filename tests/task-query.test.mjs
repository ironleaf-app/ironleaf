// node --test tests/task-query.test.mjs — live task lists inside notes (3.1, 9 Dec 2026; src/shared/task-query.ts,
// lib/taskBlock.ts): the ```tasks block's rules read as written, run over the task index, sorted and cut; drawn in
// Live Preview and Reading, ticked through the Tasks view's own write, and offered as a slash command.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-taskquery-'));
let T;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/task-query.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 't.mjs'), format: 'esm' }, logLevel: 'silent' });
  T = await import(pathToFileURL(path.join(work, 't.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const today = '2026-12-09';
const task = (o) => ({ done: false, due: null, path: 'Inbox.md', title: 'Inbox', words: 'x', text: 'x', allTags: [], projectName: null, mtime: 0, line: 0, ...o });
const TASKS = [
  task({ words: 'Send invoice', due: '2026-12-08', path: 'Projects/Bakery/plan.md', projectName: 'Bakery fit-out', allTags: ['client'] }),
  task({ words: 'Order flour', due: '2026-12-09', path: 'Projects/Bakery/plan.md', projectName: 'Bakery fit-out', line: 3 }),
  task({ words: 'Book venue', due: '2026-12-20', path: 'Projects/Party.md', allTags: ['home/family'] }),
  task({ words: 'Call Sam', path: 'People/Sam.md' }),
  task({ words: 'Old thing', done: true, due: '2026-11-01', path: 'Archive/old.md' }),
];
const run = (src) => T.runTaskQuery(TASKS, T.parseTaskQuery(src, today), today).tasks.map((t) => t.words);

test('days read against today', () => {
  assert.equal(T.ruleDay('tomorrow', today), '2026-12-10');
  assert.equal(T.ruleDay('yesterday', today), '2026-12-08');
  assert.equal(T.ruleDay('in 30 days', today), '2027-01-08');
  assert.equal(T.ruleDay('2 days ago', today), '2026-12-07');
  assert.equal(T.ruleDay('2026-02-30', today), null);
  assert.equal(T.ruleDay('someday', today), null);
});

test('the rules: done, due, overdue, path, tag, project, text', () => {
  assert.deepEqual(run('not done\ndue before tomorrow'), ['Send invoice', 'Order flour']);
  assert.deepEqual(run('due today'), ['Order flour']);
  assert.deepEqual(run('overdue'), ['Send invoice']);
  assert.deepEqual(run('done'), ['Old thing']);
  assert.deepEqual(run('not done\nno due date'), ['Call Sam']);
  assert.deepEqual(run('path includes Projects/Bakery'), ['Send invoice', 'Order flour']);
  assert.deepEqual(run('not done\nnot path includes Bakery'), ['Book venue', 'Call Sam']);
  assert.deepEqual(run('tag #client'), ['Send invoice']);
  assert.deepEqual(run('tag #home'), ['Book venue'], 'a parent tag finds its nested tags');
  assert.deepEqual(run('project Bakery'), ['Send invoice', 'Order flour']);
  assert.deepEqual(run('text includes venue'), ['Book venue']);
});

test('sorted by due (open first, undated last) unless asked otherwise, and cut to the limit with the total kept', () => {
  assert.deepEqual(run(''), ['Send invoice', 'Order flour', 'Book venue', 'Call Sam', 'Old thing']);
  assert.deepEqual(run('sort by title\nnot done'), ['Book venue', 'Call Sam', 'Order flour', 'Send invoice']);
  const r = T.runTaskQuery(TASKS, T.parseTaskQuery('limit 2', today), today);
  assert.equal(r.tasks.length, 2);
  assert.equal(r.total, 5);
});

test('lines not understood are kept to say so; notes to self are skipped', () => {
  const q = T.parseTaskQuery('# my open tasks\n// a note\nnot done\nwibble wobble\ndue before someday', today);
  assert.deepEqual(q.unread, ['wibble wobble', 'due before someday']);
  assert.equal(q.rules.length, 1);
});

test('a row’s day in words', () => {
  assert.deepEqual(T.rowDay('2026-12-09', today), { words: 'Today', tone: 'due' });
  assert.deepEqual(T.rowDay('2026-12-06', today), { words: '3 days late', tone: 'late' });
  assert.equal(T.rowDay('2026-12-10', today).words, 'Tomorrow');
  assert.equal(T.rowDay(null, today).tone, 'none');
});

test('wired: Live Preview and Reading draw it from the task index, ticking through the Tasks view’s write; a slash command inserts it', () => {
  const live = read('src/renderer/src/editor/live-preview.ts');
  assert.ok(live.includes("lang === 'tasks' ? new TaskBlockWidget(source)"));
  assert.ok(read('src/renderer/src/lib/markdownRender.ts').includes(`if (lang === 'tasks')`));
  assert.ok(read('src/renderer/src/lib/hydrate.ts').includes(".nv-tasks:not([data-drawn])"));
  const block = read('src/renderer/src/lib/taskBlock.ts');
  assert.ok(block.includes('window.nv.tasks.view()'), 'the app’s task index');
  assert.ok(block.includes('.tick(t.path, t.line, t.text, box2.checked)'), 'the same task write');
  assert.ok(read('src/renderer/src/editor/slash.ts').includes("label: 'Task list'"));
});
