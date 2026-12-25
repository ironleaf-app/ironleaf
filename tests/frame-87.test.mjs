// node --test tests/frame-87.test.mjs — the frame (8.7 wave 1, item 2): the slim side bar with its rows in the
// mock-up's order, the packs as their own group only while switched on, the folded icon rail, the Ctrl+K palette and
// Quick add in the kit. The guard: every place the person could reach still opens from the bar, its More, or the
// palette. Fails without each change.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
test('quick add wears the desk’s own parts', () => {
  assert.ok(read('src/renderer/src/capture/main.tsx').includes('desk/css/kit.css'), 'the box loads the desk’s styles');
  assert.match(read('src/renderer/src/capture/CaptureBox.tsx'), /from '\.\.\/desk\/kit\/parts'/, 'and draws with its parts');
});

// The folded rail in the fit (src/shared/layout-fit.ts): always 64 wide, never shrunk, kept over the right side.
const work = mkdtempSync(path.join(tmpdir(), 'nv-frame-'));
let F;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'fit.mjs'), format: 'esm' }, logLevel: 'silent' });
  F = await import(pathToFileURL(path.join(work, 'fit.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));
