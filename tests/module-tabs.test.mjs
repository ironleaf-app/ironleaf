// Opening a pack: a pack already on the desk comes forward on the page asked for (its first when none is named), in the
// sheet it was in, pinned or not, and never as a second sheet of the same pack.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-modtabs-'));
let W, M;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'tabs.ts');
  writeFileSync(entry, [`export * as W from ${JSON.stringify(path.join(root, 'src/renderer/src/state/workspace.ts'))};`, `export * as M from ${JSON.stringify(path.join(root, 'src/renderer/src/state/module-tabs.ts'))};`].join('\n'));
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'tabs.mjs'), format: 'esm' }, logLevel: 'silent' });
  ({ W, M } = await import(pathToFileURL(path.join(work, 'tabs.mjs')).href));
});
after(() => rmSync(work, { recursive: true, force: true }));

const paths = (ws) => W.groups(ws.root).map((g) => g.tabs.map((t) => (t.type === 'empty' ? '(empty)' : t.path)));
const front = (ws) => {
  const g = W.groups(ws.root).find((x) => x.id === ws.activeGroup);
  return g.tabs.find((t) => t.id === g.active)?.path;
};
const today = () => W.open(W.defaultWorkspace(), { type: 'today', path: 'today' });

test('Money left on Bills: opening Money brings it back to its first page, in the same sheet', () => {
  let ws = M.withModuleOpen(today(), 'finance', 'bills', 'tab');
  assert.deepEqual(paths(ws), [['today', 'module:finance#bills']]);
  ws = W.activate(ws, ws.activeGroup, W.activeGroup(ws).tabs[0].id);
  assert.equal(front(ws), 'today');
  ws = M.withModuleOpen(ws, 'finance');
  assert.deepEqual(paths(ws), [['today', 'module:finance']], 'no second Money sheet');
  assert.equal(front(ws), 'module:finance');
  assert.deepEqual(W.activeGroup(ws).tabs[1].back.at(-1), { type: 'module', path: 'module:finance#bills' }, 'the page it was on is one step back');
  assert.equal(M.withModuleOpen(ws, 'finance'), ws, 'asked again while there, nothing changes');
});

test('a page named goes to that page; already there, it only comes forward', () => {
  let ws = M.withModuleOpen(today(), 'finance', undefined, 'tab');
  ws = M.withModuleOpen(ws, 'finance', 'budgets');
  assert.deepEqual(paths(ws), [['today', 'module:finance#budgets']]);
  assert.deepEqual(paths(M.withModuleOpen(ws, 'finance', 'budgets')), paths(ws));
});

test('a pinned pack turns to the page asked for where it is, and stays pinned', () => {
  let ws = M.withModuleOpen(today(), 'finance', 'spending', 'tab');
  ws = W.updateTab(ws, W.activeGroup(ws).tabs[1].id, { pinned: true });
  ws = M.withModuleOpen(ws, 'finance');
  assert.deepEqual(paths(ws), [['today', 'module:finance']]);
  assert.equal(W.activeGroup(ws).tabs[1].pinned, true);
});

test('another pack is its own sheet, beside the page it was opened from', () => {
  const ws = M.withModuleOpen(M.withModuleOpen(today(), 'finance', undefined, 'tab'), 'documents', 'expiry');
  assert.deepEqual(paths(ws), [['today', 'module:finance', 'module:documents#expiry']]);
  assert.equal(M.moduleOfTab({ type: 'module', path: 'module:finance#bills' }), 'finance');
  assert.equal(M.partOfTab({ path: 'module:finance#bills' }), 'bills');
});
