// Opening, going beside, closing and Back, on the row of sheets.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const W = await load('src/renderer/src/state/workspace.ts');

const names = (ws) => W.activeGroup(ws).tabs.map((t) => t.path ?? t.type);
const front = (ws) => { const t = W.activeTab(ws); return t.path ?? t.type; };
const note = (p) => ({ type: 'note', path: `${p}.md` });
const start = () => W.defaultWorkspace();
const go = (ws, ...steps) => steps.reduce((w, s) => W.open(w, ...(Array.isArray(s) ? s : [s])), ws);

test('a desk starts on today', () => assert.deepEqual(names(start()), ['today']));
test('each thing opened lies to the right of where it was opened from', () => {
  assert.deepEqual(names(go(start(), note('a'), note('b'))), ['today', 'a.md', 'b.md']);
});
test('opening from an earlier sheet takes away what was opened from there before', () => {
  let ws = go(start(), note('a'), note('b'));
  const a = W.activeGroup(ws).tabs[1];
  ws = W.open(W.activate(ws, ws.activeGroup, a.id), note('c'));
  assert.deepEqual(names(ws), ['today', 'a.md', 'c.md']);
});
test('beside keeps everything, and so does a pin', () => {
  let ws = go(start(), note('a'), [note('b'), 'tab']);
  const a = W.activeGroup(ws).tabs[1];
  ws = W.open(W.activate(ws, ws.activeGroup, a.id), note('c'));
  assert.deepEqual(names(ws), ['today', 'a.md', 'c.md', 'b.md']);
});
// Two lie open together only when somebody asked for two (31 Dec 2026).
const two = (ws) => W.pairOf(W.activeGroup(ws).tabs, W.activeTab(ws).id)?.path ?? null;
test('a page opened from another has the desk; two lie side by side when that was asked for', () => {
  assert.equal(two(go(start(), note('a'), note('b'))), null);
  assert.equal(two(go(start(), note('a'), [note('b'), 'tab'])), null);
  const ws = go(start(), note('a'), [note('b'), 'beside']);
  assert.equal(two(ws), 'a.md');
  assert.equal(two(W.activate(ws, ws.activeGroup, W.activeGroup(ws).tabs[1].id)), 'b.md', 'and from the other one too');
});
test('one on the desk already is moved beside the one in front when it is asked for there', () => {
  const ws = go(start(), note('a'), note('b'), note('c'), [note('a'), 'beside']);
  assert.deepEqual(names(ws), ['today', 'b.md', 'c.md', 'a.md']);
  assert.equal(front(ws), 'a.md');
  assert.equal(two(ws), 'c.md');
});
test('what is opened from one of two takes the other’s place, and a new trail or a press ends the two of them', () => {
  const ws = go(start(), note('a'), [note('b'), 'beside'], note('c'));
  assert.equal(two(ws), 'b.md');
  assert.equal(two(W.open(ws, { type: 'tasks' }, 'fresh')), null);
  assert.equal(two(W.open(ws, note('b'), 'fresh')), null);
  const on = W.alone(ws, W.activeTab(ws).id);
  assert.equal(two(on), null);
  assert.deepEqual(names(on), names(ws), 'nothing is closed by it');
});
test('nothing is laid down twice', () => {
  const ws = go(start(), note('a'), note('b'), note('a'));
  assert.deepEqual(names(ws), ['today', 'a.md', 'b.md']);
  assert.equal(front(ws), 'a.md');
});
test('a fresh start keeps only the pins', () => {
  let ws = go(start(), note('a'), note('b'));
  ws = W.setPinned(ws, W.activeGroup(ws).tabs[1].id, true);
  assert.deepEqual(names(ws), ['a.md', 'today', 'b.md'], 'pins lie at the left');
  ws = W.open(ws, { type: 'tasks' }, 'fresh');
  assert.deepEqual(names(ws), ['a.md', 'tasks']);
});
test('closing goes back to the sheet it was opened from', () => {
  let ws = go(start(), note('a'), note('b'));
  ws = W.closeTab(ws, W.activeTab(ws).id);
  assert.equal(front(ws), 'a.md');
  assert.deepEqual(names(W.reopenClosed(ws)), ['today', 'a.md', 'b.md']);
});
test('a room turns in place rather than piling up', () => {
  const ws = go(start(), { type: 'settings', path: 'general' }, { type: 'settings', path: 'keys' });
  assert.deepEqual(names(ws), ['today', 'keys']);
});
test('every opening and closing counts as a step Back; turning a page to a line does not', () => {
  const a = go(start(), note('a'));
  assert.equal(a.nav, 1);
  assert.equal(W.open(a, note('a')).nav, 1);
  assert.equal(W.closeTab(a, W.activeTab(a).id).nav, 2);
});
test('a desk saved by 6.x opens on the page that was in front, with the rest one Reopen away', () => {
  const tab = (id, path, extra = {}) => ({ id, type: 'note', path, back: [], forward: [], ...extra });
  const old = { root: { kind: 'split', id: 's', dir: 'row', sizes: [0.5, 0.5], children: [
    { kind: 'group', id: 'g1', tabs: [tab('1', 'x.md'), tab('2', 'y.md', { pinned: true })], active: '1' },
    { kind: 'group', id: 'g2', tabs: [tab('3', 'z.md')], active: '3' }] }, activeGroup: 'g1', closed: [], recent: ['x.md'], calm: 1 };
  const ws = W.restore(old);
  assert.deepEqual(names(ws).sort(), ['x.md', 'y.md']);
  assert.equal(front(ws), 'x.md');
  assert.deepEqual(ws.closed.map((t) => t.path), ['z.md']);
  assert.equal(W.groups(ws.root).length, 1);
});
test('a deleted note leaves the desk, and Today stays', () => {
  const ws = W.removed(go(start(), note('a'), note('b')), (p) => p !== 'b.md');
  assert.deepEqual(names(ws), ['today', 'a.md']);
});
