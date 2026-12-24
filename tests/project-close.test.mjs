// node --test tests/project-close.test.mjs — closing a project with open tasks (p12-close-and-noise A,
// src/shared/project-close.ts): the open tasks listed, the quiet "N loose ends" line, what a dropped task keeps
// (under Decisions with the date, nothing lost), and the plain words the assistant's tool answers with instead of
// closing silently. Made-up projects only. The last test drives the real dialog in the live harness (the real
// renderer bundle against a real vault, tests/vault-controls-harness.mjs): asked on the page, every choice lands in
// the file.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-project-close-'));
let C, P;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  for (const [name, file] of [['c', 'project-close'], ['p', 'project-file']]) await build({ input: path.join(root, `src/shared/${file}.ts`), platform: 'node', output: { file: path.join(work, `${name}.mjs`), format: 'esm' }, logLevel: 'silent' });
  C = await import(pathToFileURL(path.join(work, 'c.mjs')).href);
  P = await import(pathToFileURL(path.join(work, 'p.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const WEXLEY = `---
type: project
status: active
owner: Sam Taylor
---
# Wexley St

## What’s next

- [ ] Reply to Thaddeus — Sam · by 12 Oct
- [x] Sign the lease — Sam
- [ ] Book the removalists — Priya
- [ ] Confirm the alarm code
`;

test('the open tasks: every unticked step, with its place, owner and day', () => {
  const p = P.parseProject(WEXLEY, 'Projects/Wexley St/Wexley St.md');
  assert.deepEqual(C.openProjectTasks(p), [
    { index: 0, what: 'Reply to Thaddeus', who: 'Sam', when: '12 Oct' },
    { index: 2, what: 'Book the removalists', who: 'Priya' },
    { index: 3, what: 'Confirm the alarm code' },
  ]);
  assert.deepEqual(C.openProjectTasks(P.parseProject('---\ntype: project\nstatus: done\n---\n# Empty\n', 'x.md')), []);
});

test('a dropped task keeps its line under Decisions with the date', () => {
  const item = C.dropDecisionItem('Reply to Thaddeus', '4 Nov 2026');
  assert.equal(item.date, '4 Nov 2026');
  assert.ok(item.what.includes('Reply to Thaddeus'), 'the line is kept');
  assert.ok(/drop/i.test(item.why ?? ''), 'it says it was dropped');
  // As written: the decision keeps the line and the date.
  const p = P.parseProject(WEXLEY, 'Projects/Wexley St/Wexley St.md');
  P.applyProjectEdit(p, { kind: 'remove', list: 'next', index: 0 }, '4 Nov 2026');
  P.applyProjectEdit(p, { kind: 'add', list: 'decisions', item }, '4 Nov 2026');
  const text = P.serializeProject(p, WEXLEY);
  assert.ok(!text.includes('- [ ] Reply to Thaddeus'), 'off the next steps');
  assert.ok(text.includes('Reply to Thaddeus') && text.includes('4 Nov 2026'), 'kept under Decisions with the date');
});

test('the assistant does not close silently: the open tasks in plain words', () => {
  const p = P.parseProject(WEXLEY, 'Projects/Wexley St/Wexley St.md');
  const words = C.closeBlockedWords('Wexley St', C.openProjectTasks(p));
  assert.ok(words.includes('Wexley St'));
  assert.ok(words.includes('Reply to Thaddeus') && words.includes('Book the removalists') && words.includes('Confirm the alarm code'));
  assert.ok(!/DSH|DeepSeek|pi-ai/i.test(words), 'no engine names');
});

test('the dialog says one short line (round 2: the rows list the tasks, never the lead)', () => {
  const p = P.parseProject(WEXLEY, 'Projects/Wexley St/Wexley St.md');
  const open = C.openProjectTasks(p);
  assert.equal(C.closeAskLead(open), '3 tasks are still open. What happened to each?');
  assert.equal(C.closeAskLead(open.slice(0, 1)), '1 task is still open. What happened to it?');
  assert.ok(!C.closeAskLead(open).includes('Reply to Thaddeus'), 'no task listed twice');
});

test('the one rule for what asks: a done status, or the lifecycle moved to done', () => {
  assert.equal(C.wantsDone({ kind: 'set', field: 'status', value: 'done' }), true);
  assert.equal(C.wantsDone([{ kind: 'set', field: 'health', value: 'on track' }, { kind: 'set', field: 'status', value: 'Complete' }]), true);
  assert.equal(C.wantsDone({ kind: 'stage', stage: 'done' }), true);
  assert.equal(C.wantsDone({ kind: 'set', field: 'status', value: 'archived' }), false, 'putting away stays silent');
  assert.equal(C.wantsDone({ kind: 'set', field: 'status', value: 'active' }), false);
  assert.equal(C.wantsDone({ kind: 'stage', stage: 'closing' }), false);
});

// ── The real dialog, live: asked on the page, every choice lands in the file ──

let H = null;
after(async () => {
  if (H) await H.close().catch(() => undefined);
  H = null;
});

/** Click the visible control whose words include `words`, within `scope` when given. */
