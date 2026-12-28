// node --test tests/query-block-31.test.mjs — typed lines and the one ```query block (3.1 wave B, #1;
// src/shared/line-records.ts, src/shared/query-block.ts). Made-up notes; a fixed today.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-query-block-'));
let L, Q, T;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, ['line-records', 'query-block', 'tasks'].map((f, i) => `export * as M${i} from ${JSON.stringify(path.join(root, `src/shared/${f}.ts`))};`).join('\n'));
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'q.mjs'), format: 'esm' }, logLevel: 'silent' });
  const m = await import(pathToFileURL(path.join(work, 'q.mjs')).href);
  [L, Q, T] = [m.M0, m.M1, m.M2];
});
after(() => rmSync(work, { recursive: true, force: true }));

const TODAY = '2026-12-09';
const body = [
  '---',
  'status: active',
  '---',
  '- idea:: A herb shelf by the back door [cost:: 40] [room:: Kitchen]',
  'decision:: Grey tiles for the splashback [by:: 2026-12-12]',
  '- quote:: Done is better than perfect [who:: Sam]',
  '- Ring the plumber [kind:: followup] [due:: 2026-12-11]',
  'status:: draft',
  '```',
  'idea:: not this one, it is code',
  '```',
  '- [ ] A task [due:: 2026-12-10]',
].join('\n');

test('typed lines: a type at the start, bracket fields as fields; code, tasks and note fields are left alone', () => {
  const recs = L.lineRecords('Home/Kitchen.md', body);
  assert.deepEqual(recs.map((r) => r.type), ['idea', 'decision', 'quote', 'followup']);
  assert.equal(recs[0].text, 'A herb shelf by the back door');
  assert.deepEqual(recs[0].fields, { cost: 40, room: 'Kitchen' });
  assert.equal(recs[1].fields.by, '2026-12-12');
  assert.equal(recs[3].text, 'Ring the plumber');
  assert.equal(L.singularType('ideas'), 'idea');
  assert.equal(L.singularType('stories'), 'story');
});

const notes = [
  { kind: 'note', title: 'Kitchen', path: 'Home/Kitchen.md', fields: { status: 'active', tags: ['home'], modified: '2026-12-08', type: 'note' } },
  { kind: 'note', title: 'Garden', path: 'Home/Garden.md', fields: { status: 'paused', tags: ['home', 'outside'], modified: '2026-12-01', type: 'note', cost: 300 } },
  { kind: 'note', title: 'Tax', path: 'Money/Tax.md', fields: { tags: [], modified: '2026-11-20', type: 'note' } },
];
const src = (tasks = []) => ({
  notes: () => notes,
  lines: () => L.lineRecords('Home/Kitchen.md', body).map((r) => ({ kind: 'line', title: r.text, path: r.path, line: r.line, fields: { ...r.fields, type: r.type } })),
  tasks: () => tasks,
});

test('from notes where … sort … with a table of the fields used', () => {
  const q = Q.parseQueryBlock('from notes\nwhere status exists\nsort by title\nshow table');
  const r = Q.runQueryBlock(q, src(), TODAY);
  assert.deepEqual(r.rows.map((x) => x.title), ['Garden', 'Kitchen']);
  assert.equal(r.view, 'table');
  assert.ok(r.columns.includes('status'));
  assert.deepEqual(Q.runQueryBlock(Q.parseQueryBlock('where cost > 100'), src(), TODAY).rows.map((x) => x.title), ['Garden']);
  assert.deepEqual(Q.runQueryBlock(Q.parseQueryBlock('tag #outside'), src(), TODAY).rows.map((x) => x.title), ['Garden']);
  assert.deepEqual(Q.runQueryBlock(Q.parseQueryBlock('path includes money'), src(), TODAY).rows.map((x) => x.title), ['Tax']);
  assert.deepEqual(Q.runQueryBlock(Q.parseQueryBlock('where status is not active and status exists'), src(), TODAY).rows.map((x) => x.title), ['Garden']);
});

test('from a line type, days read in words, group by and a board', () => {
  const ideas = Q.runQueryBlock(Q.parseQueryBlock('from ideas\nwhere room is kitchen'), src(), TODAY);
  assert.deepEqual(ideas.rows.map((x) => x.title), ['A herb shelf by the back door']);
  const soon = Q.runQueryBlock(Q.parseQueryBlock('from decisions\nwhere by before next week'), src(), TODAY);
  assert.equal(soon.rows.length, 1);
  const board = Q.runQueryBlock(Q.parseQueryBlock('from notes\nshow board'), src(), TODAY);
  assert.deepEqual(board.groups.map((g) => g.name), ['active', 'paused', 'None']);
  const byType = Q.runQueryBlock(Q.parseQueryBlock('from lines\ngroup by type'), src(), TODAY);
  assert.deepEqual(byType.groups.map((g) => g.name), ['decision', 'followup', 'idea', 'quote']);
});

test('tasks: every ```tasks rule works inside a query block, and a calendar picks its day field', () => {
  const tasks = T.gatherTasks([{ path: 'a.md', title: 'A', content: '- [ ] Pay rent 📅 2026-12-08\n- [ ] Call Sam 📅 2026-12-20\n- [x] Old 📅 2026-12-01', mtime: 0, tags: [], props: {} }], { resolve: () => null, projectOf: () => null, projectName: () => null, isPerson: () => false, ref: new Date(2026, 11, 9) });
  const q = Q.parseQueryBlock('from tasks\nnot done\ndue before next week\nshow calendar');
  assert.deepEqual(q.taskLines, ['not done', 'due before next week']);
  const r = Q.runQueryBlock(q, src(tasks), TODAY);
  assert.deepEqual(r.rows.map((x) => x.title), ['Pay rent']);
  assert.equal(r.dateField, 'due');
  // With no "from", task rules mean tasks.
  assert.deepEqual(Q.parseQueryBlock('overdue').from, ['tasks']);
  assert.deepEqual(Q.parseQueryBlock('whatever this is').unread, ['whatever this is']);
});
