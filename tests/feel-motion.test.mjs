// node --test tests/feel-motion.test.mjs — one calm motion language (5 Nov 2026 feel-motion: "our bots are too
// mechanical and robotic"). Vault's half: one timing token set, one shimmer, one pulse and one spinner, the toast's
// shell in one file, toasts/menus/dialogs/pickers fading out instead of vanishing, replies streaming smoothly, tab
// and list reorders gliding, and the task tick landing as one beat. Each failing check fails without its fix.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// smoothStep on its own clock: the pure frame step behind useSmoothText.
const work = mkdtempSync(path.join(tmpdir(), 'nv-smooth-'));
let S;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/renderer/src/lib/smoothText.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 's.mjs'), format: 'esm' }, logLevel: 'silent' });
  S = await import(pathToFileURL(path.join(work, 's.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('smoothStep eases a burst in within frames', () => {
  assert.equal(S.smoothStep(0, 100), 10, 'about a tenth of the remainder per frame');
  assert.equal(S.smoothStep(0, 5), 2, 'at least two characters, so short bursts visibly move');
  assert.equal(S.smoothStep(98, 100), 100, 'the tail lands whole');
  assert.equal(S.smoothStep(0, 5000), 4600, 'a huge burst jumps near the goal, then eases');
  assert.equal(S.smoothStep(100, 100), 100, 'nothing left shows nothing new');
  assert.equal(S.smoothStep(120, 100), 120, 'a shorter goal never rewinds the count');
});
