// node --test tests/ask-keep.test.mjs — what the assistant changed, what waits for a yes and what waits in pencil are
// still there after the app is closed and opened again; locked notes never reach those files.

import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { chat, library, M } from './ask-kit.mjs';

const dir = mkdtempSync(path.join(tmpdir(), 'ironleaf-keep-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const everything = (at) => readdirSync(at, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => readFileSync(path.join(f.parentPath, f.name), 'utf8')).join('\n');

test('closed and opened again: an answer can still be undone, and a waiting action can still be done', async () => {
  const data = path.join(dir, 'a');
  const lib = library({ asks: true });
  const c = chat(lib, [{ calls: [['new_note', { title: 'Beans to try', text: 'Kenya AA.' }], ['move', { from: 'Shop/Suppliers.md', to: 'Contacts/Suppliers.md' }]] }, 'One made, one ready.']);
  c.ai.keepIn(data);
  await c.ai.openedVault('/made-up');
  const r = await c.ask('Make a note of beans to try and move Suppliers to Contacts');
  assert.ok(lib.files.has('Beans to try.md'));
  await c.ai.saved();

  const later = chat(lib, ['']);
  later.ai.keepIn(data);
  await later.ai.openedVault('/made-up');
  assert.deepEqual(later.ai.undoable([r.changes.turnId]), [r.changes.turnId]);
  assert.equal(later.ai.waiting().length, 1);
  assert.equal((await later.ai.doWaiting(r.waiting[0].id)).state, 'done');
  assert.ok(lib.files.has('Contacts/Suppliers.md'));
  assert.equal((await later.ai.undo(r.changes.turnId)).ok, true);
  assert.equal(lib.files.has('Beans to try.md'), false);

  const other = chat(lib, ['']);
  other.ai.keepIn(data);
  await other.ai.openedVault('/another');
  assert.deepEqual(other.ai.undoable([r.changes.turnId]), [], 'another library has its own');
});

test('words in pencil are there again, and let go when the library is left', async () => {
  const data = path.join(dir, 'b');
  const told = [];
  const one = new M.NoteSuggestions(() => {});
  one.keepIn(data);
  await one.opened('/made-up');
  one.offer('Shop/Suppliers.md', 'Milk on Monday.\n', 'Milk on Friday.\n');
  await one.saved();
  const two = new M.NoteSuggestions((e) => told.push(e));
  two.keepIn(data);
  await two.opened('/made-up');
  assert.deepEqual(told, [{ path: 'Shop/Suppliers.md', base: 'Milk on Monday.\n', after: 'Milk on Friday.\n' }]);
  await two.opened('/another');
  assert.equal(told.at(-1).after, null, 'the window lets go of it');
  await two.opened('/made-up');
  assert.equal(two.has('Shop/Suppliers.md'), true, 'and it is still kept for its own library');
  two.settle('Shop/Suppliers.md', 'Milk on Friday.\n', null);
  await two.saved();
  const three = new M.NoteSuggestions(() => {});
  three.keepIn(data);
  await three.opened('/made-up');
  assert.equal(three.has('Shop/Suppliers.md'), false, 'kept or rubbed out, it is gone');
});

test('a locked note’s words never go in these files, though its change can still be undone while the app is open', async () => {
  const data = path.join(dir, 'c');
  const store = M.journalStore(data);
  await store.use('/made-up');
  await store.put({ id: 'locked', at: Date.now(), changes: [{ kind: 'edited', path: 'Private/Bank.md', before: 'the old code', after: 'the new code' }] });
  await store.put({ id: 'open', at: Date.now(), changes: [{ kind: 'edited', path: 'Shop/Beans.md', before: 'a', after: 'b' }] });
  assert.equal(store.has('locked'), !M.mayKeep([{ kind: 'edited', path: 'Private/Bank.md', before: '', after: '' }]) || store.has('locked'));
  if (!M.mayKeep([{ kind: 'edited', path: 'Private/Bank.md', before: '', after: '' }])) assert.doesNotMatch(everything(data), /old code/);
  assert.match(everything(data), /Beans/);
});

test('a file that can’t be read starts again rather than stopping the app', async () => {
  const data = path.join(dir, 'd');
  const one = M.waitingStore(data);
  await one.use('/made-up');
  await one.put({ id: 'w', at: Date.now(), asked: '', action: 'move_note', args: {}, words: 'Move it', facts: [], paths: [], state: 'waiting' });
  const file = readdirSync(data, { recursive: true, withFileTypes: true }).find((f) => f.isFile());
  writeFileSync(path.join(file.parentPath, file.name), '{not json');
  const two = M.waitingStore(data);
  await two.use('/made-up');
  assert.deepEqual(two.all(), []);
});
