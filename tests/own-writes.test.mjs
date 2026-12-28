// node --test tests/own-writes.test.mjs — the folder tells Ironleaf's own writes and moves from another program's, so
// neither a new folder's templates nor ten notes moved at once are ever said to come from outside.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { load } from './desk-load.mjs';

const electron = ['app', 'shell', 'dialog', 'net', 'nativeImage', 'safeStorage', 'clipboard', 'session', 'ipcMain', 'BrowserWindow', 'utilityProcess', 'Notification', 'Menu', 'screen', 'protocol']
  .map((n) => `export const ${n} = {};`).join('') + 'export default {};';
const { Vault } = await load('src/main/vault.ts', { electron });
const root = mkdtempSync(path.join(tmpdir(), 'nv-own-'));
const v = new Vault(root);
after(() => rmSync(root, { recursive: true, force: true }));

test('what Ironleaf writes is its own, under the hand that wrote it', async () => {
  let who = 'you';
  v.hand = () => who;
  await v.create('Lamp log.md', 'One lamp.\n');
  assert.deepEqual(v.isMine('Lamp log.md', 'One lamp.\n')?.by, 'you');
  who = 'assistant';
  await v.write('Lamp log.md', 'Two lamps.\n');
  await v.createText('Station/Keys.md', 'Blue hook.\n');
  await v.writeText('Station/Fog.md', 'Every minute.\n');
  const { version } = await v.readForEdit('Station/Fog.md');
  await v.writeChecked('Station/Fog.md', 'Every two minutes.\n', version);
  await v.writeChecked('Tide.md', 'High at nine.\n', null);
  for (const [rel, text] of [['Lamp log.md', 'Two lamps.\n'], ['station/keys.md', 'Blue hook.\n'], ['Station/Fog.md', 'Every two minutes.\n'], ['Tide.md', 'High at nine.\n']]) assert.equal(v.isMine(rel, text)?.by, 'assistant', rel);
});

test('another program’s words are not, even when it puts the old ones back', async () => {
  writeFileSync(path.join(root, 'Tide.md'), 'High at ten.\n');
  assert.equal(v.isMine('Tide.md', await v.read('Tide.md')), null);
  assert.equal(v.isMine('Tide.md', 'High at nine.\n'), null);
  assert.equal(v.isMine('Never seen.md', 'x'), null);
});

test('a note that was only moved is no change, and is somebody’s once they change it', async () => {
  v.moving([{ to: 'Lighthouse/Keys.md', text: 'Blue hook.\n' }]);
  await v.move('Station', 'Lighthouse');
  assert.equal(v.isMine('Lighthouse/Keys.md', await v.read('Lighthouse/Keys.md'))?.moved, true);
  assert.equal(v.isMine('Lighthouse/Keys.md', 'Red hook.\n'), null);
});
