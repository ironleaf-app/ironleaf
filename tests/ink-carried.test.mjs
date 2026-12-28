// node --test tests/ink-carried.test.mjs — a note's ink on the disk: written and read beside it, carried wherever the note goes, into Recently
// deleted and back, and never outside the notes or for a private one.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { load } from './desk-load.mjs';

const { createVaultBin } = await load('src/main/bin.ts');
const { carryInk, readInkFile, writeInkFile } = await load('src/main/note-ink.ts');
const root = mkdtempSync(path.join(tmpdir(), 'il-ink-'));
after(() => rmSync(root, { recursive: true, force: true }));
const at = (rel) => path.join(root, ...rel.split('/'));
const write = (rel, data) => (mkdirSync(path.dirname(at(rel)), { recursive: true }), writeFileSync(at(rel), data));
const read = (rel) => (existsSync(at(rel)) ? readFileSync(at(rel), 'utf8') : null);

test('beside its note; nothing left to keep leaves no file', async () => {
  write('Notes/Lunch.md', 'Eight of us.\n');
  assert.equal(await readInkFile(root, 'Notes/Lunch.md'), null);
  await writeInkFile(root, 'Notes/Lunch.md', '{"ironleaf":"ink"}');
  assert.equal(read('Notes/Lunch (ink).json'), '{"ironleaf":"ink"}');
  assert.equal(await readInkFile(root, 'Notes\\Lunch.md'), '{"ironleaf":"ink"}');
  await writeInkFile(root, 'Notes/Lunch.md', null);
  assert.equal(read('Notes/Lunch (ink).json'), null);
});

test('never outside the notes, through a link, for a hidden, private or other file', async () => {
  const other = mkdtempSync(path.join(tmpdir(), 'il-ink-other-'));
  symlinkSync(other, at('Elsewhere'));
  for (const note of ['../out.md', '/etc/out.md', 'C:/out.md', '.hidden/a.md', 'Notes/../../out.md', 'Elsewhere/a.md', 'Private notes/a.md', 'Notes/plan.pdf', 'Notes/a\0.md', null, {}, 7]) {
    await assert.rejects(writeInkFile(root, note, 'x'), /can’t be drawn on/, String(note));
    assert.equal(await readInkFile(root, note), null);
  }
  rmSync(other, { recursive: true, force: true });
});

test('moved and copied with it', async () => {
  write('Notes/Shop.md', 'The window.\n');
  await writeInkFile(root, 'Notes/Shop.md', 'ink of the shop');
  await carryInk(root, 'Notes/Shop.md', 'Notes/Shop 2.md', 'copy');
  assert.equal(read('Notes/Shop (ink).json'), 'ink of the shop');
  assert.equal(read('Notes/Shop 2 (ink).json'), 'ink of the shop');
  mkdirSync(at('Work'));
  await carryInk(root, 'Notes/Shop.md', 'Work/Window.md');
  assert.equal(read('Notes/Shop (ink).json'), null);
  assert.equal(read('Work/Window (ink).json'), 'ink of the shop');
  await carryInk(root, 'Notes/Nothing drawn.md', 'Work/Nothing.md');
});

test('into Recently deleted and back; ink drawn there since is not written over', async () => {
  const bin = createVaultBin({ root });
  write('Notes/Gone.md', 'Words.\n');
  await writeInkFile(root, 'Notes/Gone.md', 'first ink');
  const { id } = await bin.put('Notes/Gone.md', { by: 'You' });
  assert.equal(read('Notes/Gone.md'), null);
  assert.equal(read('Notes/Gone (ink).json'), null);
  await bin.restore(id);
  assert.equal(read('Notes/Gone.md'), 'Words.\n');
  assert.equal(read('Notes/Gone (ink).json'), 'first ink');
  const again = await bin.put('Notes/Gone.md', { by: 'You' });
  write('Notes/Gone (ink).json', 'newer ink');
  await bin.restore(again.id);
  assert.equal(read('Notes/Gone (ink).json'), 'newer ink');
});
