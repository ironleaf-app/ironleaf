// node --test tests/money-first-screen.test.mjs — the Money first screen's looking-ahead line
// (src/shared/finance.ts, 10.0 papercuts): what goes out, what is expected in, and the tightest week in one plain
// line; nothing when there is nothing to look ahead at.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-money-first-'));
let F;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/finance.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'f.mjs'), format: 'esm' }, logLevel: 'silent' });
  F = await import(pathToFileURL(path.join(work, 'f.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('a week reads in words, within a month or across two', () => {
  assert.equal(F.forecastWeekRange({ start: '2026-11-03', end: '2026-11-09' }), '3 to 9 Nov');
  assert.equal(F.forecastWeekRange({ start: '2026-10-28', end: '2026-11-03' }), '28 Oct to 3 Nov');
});
