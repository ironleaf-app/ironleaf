// node --test tests/bin-read.test.mjs — a thing taken out can be looked at before it comes back (25 Dec 2026): a note's
// words, the notes a folder holds, a picture; and never anything that is not in Recently deleted.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { load } from './desk-load.mjs';

const { createVaultBin } = await load('src/main/bin.ts');
const root = mkdtempSync(path.join(tmpdir(), 'il-bin-read-'));
after(() => rmSync(root, { recursive: true, force: true }));
const write = (rel, data) => {
  const at = path.join(root, ...rel.split('/'));
  mkdirSync(path.dirname(at), { recursive: true });
  writeFileSync(at, data);
};
const bin = createVaultBin({ root });

test('a note says its words, and stays where it is', async () => {
  write('Notes/Old prices.md', '---\ntype: note\n---\n# Old prices\n\nCroissant $2.40.\n');
  const { id } = await bin.put('Notes/Old prices.md', { by: 'You' });
  assert.match((await bin.read(id)).text, /Croissant \$2\.40/);
  assert.equal((await bin.list()).length, 1);
});

test('a folder says which notes go back with it', async () => {
  write('Projects/Stall/Stall.md', '# Stall\n');
  write('Projects/Stall/Notes/Takings.md', '# Takings\n');
  write('Projects/Stall/plan.pdf', 'x');
  const { id } = await bin.put('Projects/Stall');
  assert.deepEqual((await bin.read(id)).holds.toSorted(), ['Notes/Takings.md', 'Stall.md']);
});

test('a picture is shown, any other file only named', async () => {
  write('Files/box.png', Buffer.from([1, 2, 3]));
  write('Files/list.csv', 'a,b\n');
  assert.equal((await bin.read((await bin.put('Files/box.png')).id)).picture, 'data:image/png;base64,AQID');
  assert.deepEqual(await bin.read((await bin.put('Files/list.csv')).id), {});
});

test('nothing that is not in Recently deleted is read', async () => {
  write('Notes/Kept.md', 'Mine.\n');
  assert.equal(await bin.read('Notes/Kept.md'), null);
  assert.equal(await bin.read('../../etc/passwd'), null);
  assert.equal(await bin.read('aaaaaaaa-000000'), null);
  // One whose note was swapped for a link to a file elsewhere.
  write('Notes/Swap.md', 'Words.\n');
  const { id } = await bin.put('Notes/Swap.md');
  const kept = path.join(root, '.neuralvault', 'bin', id, 'item', 'Swap.md');
  rmSync(kept);
  symlinkSync(path.join(root, 'Notes', 'Kept.md'), kept);
  assert.equal(await bin.read(id), null);
});
