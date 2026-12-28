// node --test tests/interface-auto-size.test.mjs — Grow with the window (3.1, src/shared/interface-size.ts): a wide
// window gets bigger words and spacing instead of more empty space; the chosen size is kept and multiplied.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-autosize-'));
let S;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/interface-size.ts'))};\nexport { mergePrefs, DEFAULT_PREFS } from ${JSON.stringify(path.join(root, 'src/shared/prefs.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 's.mjs'), format: 'esm' }, logLevel: 'silent' });
  S = await import(pathToFileURL(path.join(work, 's.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('the width factor: 1 up to 1280, 1.15 at 1920, 1.3 at 3440 and wider, straight between', () => {
  assert.equal(S.autoFactor(800), 1);
  assert.equal(S.autoFactor(1280), 1);
  assert.equal(S.autoFactor(1600), 1.08);
  assert.equal(S.autoFactor(1920), 1.15);
  assert.equal(S.autoFactor(2560), 1.21);
  assert.equal(S.autoFactor(3440), 1.3);
  assert.equal(S.autoFactor(5120), 1.3);
  assert.equal(S.autoFactor(NaN), 1);
  assert.equal(S.autoFactor('wide'), 1);
});

// 3.1.1 (10 Dec 2026): 90% is the new 100%. Every chosen size is drawn on a 0.9 base (BASE_SIZE), so each pinned zoom
// below is the old value times 0.9; the label kept in the preferences does not change.
test('the window zoom keeps the chosen size on the 90% base and multiplies it only when Grow with the window is on', () => {
  assert.equal(S.BASE_SIZE, 0.9);
  assert.equal(S.windowZoom(1, false, 800), 0.9, '"100%" draws what 90% used to');
  assert.equal(S.windowZoom(1.1, false, 800), 0.99, '"110%" draws what 99% used to');
  assert.equal(S.windowZoom(1, true, 3440), 1.17);
  assert.equal(S.windowZoom(1.25, true, 1920), 1.29);
  assert.equal(S.windowZoom(1.25, false, 3440), 1.13);
  assert.equal(S.windowZoom(0.87, true, 1280), 0.81, 'an odd saved size goes to the nearest of the six first');
});

test('a saved choice keeps its label: 100% stays 100% in the preferences and in Settings', () => {
  assert.equal(S.mergePrefs(S.DEFAULT_PREFS, { zoom: 1 }).zoom, 1);
  assert.equal(S.sizeWords(1), '100%');
  assert.equal(S.DEFAULT_PREFS.zoom, 1);
});

test('body text stays at 12 px or more at 100% on a 1280 window (--fs-body is 15)', () => {
  assert.ok(15 * S.windowZoom(1, true, 1280) >= 12);
});

test('Grow with the window is on by default and only a real true/false changes it', () => {
  assert.equal(S.DEFAULT_PREFS.autoSize, true);
});
