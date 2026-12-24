// After one save every open page asks again at the same moment. What they ask for is read once for them all.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { load } from './desk-load.mjs';

const electron = ['app', 'shell', 'dialog', 'net', 'nativeImage', 'safeStorage', 'clipboard', 'session', 'ipcMain', 'BrowserWindow', 'utilityProcess', 'Notification', 'Menu', 'screen', 'protocol']
  .map((n) => `export const ${n} = {};`).join('') + 'export default {};';
const { WorkModules } = await load('src/main/work-modules.ts', { electron });
const { Vault } = await load('src/main/vault.ts', { electron });

test('every capture in the Inbox is held against a pack that is read once', async () => {
  let turn = 1;
  let reads = 0;
  const w = Object.create(WorkModules.prototype);
  w.d = { index: { generation: () => turn }, now: () => new Date(2026, 10, 4) };
  w.asked = new Map();
  const model = async () => ({ read: ++reads });
  const all = await Promise.all(Array.from({ length: 20 }, () => w.same('house', model)));
  assert.equal(reads, 1, 'twenty captures, one reading');
  assert.ok(all.every((m) => m === all[0]));
  await w.same('trips', model);
  assert.equal(reads, 2, 'each pack is its own');
  turn = 2;
  assert.equal((await w.same('house', model)).read, 3, 'a note changed: read again');
});

test('a reading that failed is not kept, and an index that can’t say when it changed is never trusted', async () => {
  const w = Object.create(WorkModules.prototype);
  w.d = { index: { generation: () => 1 }, now: () => new Date(2026, 10, 4) };
  w.asked = new Map();
  await assert.rejects(w.same('house', async () => { throw new Error('locked'); }), /locked/);
  assert.equal(await w.same('house', async () => 'read'), 'read');
  let reads = 0;
  w.d = { index: {}, now: () => new Date(2026, 10, 4) };
  await w.same('house', async () => ++reads);
  await w.same('house', async () => ++reads);
  assert.equal(reads, 2);
});

test('pages that ask together share one walk of the folder; a change begins another', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'one-read-'));
  try {
    for (const d of ['Notes/Deep', 'Meetings', 'Projects']) mkdirSync(path.join(root, d), { recursive: true });
    for (const f of ['Inbox.md', 'Notes/Deep/Roast.md', 'Meetings/Standup.md']) writeFileSync(path.join(root, f), '# x\n');
    const v = new Vault(root);
    const read = v.io.readdir;
    let walked = 0;
    v.io.readdir = (dir) => (walked++, read(dir));
    const [a, b, c] = await Promise.all([v.listAll(true), v.listAll(true), v.listAll(true)]);
    assert.equal(walked, 5, 'the top and four folders, once each');
    assert.deepEqual(a.files.map((f) => f.rel), ['Inbox.md', 'Meetings/Standup.md', 'Notes/Deep/Roast.md']);
    assert.deepEqual(a.folders, ['Meetings', 'Notes', 'Notes/Deep', 'Projects']);
    b.files.length = 0;
    assert.equal(c.files.length, 3, 'one page can’t spoil another’s list');
    const old = v.listAll(true);
    writeFileSync(path.join(root, 'New.md'), '# New\n');
    v.changed();
    assert.ok((await v.listAll(true)).files.some((f) => f.rel === 'New.md'), 'a list begun before the change is not handed out after it');
    await old;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
