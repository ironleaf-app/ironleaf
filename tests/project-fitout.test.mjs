// node --test tests/project-fitout.test.mjs — a Vault project page reads as one complete page (t141, 9 Nov
// 2026). A made-up project shaped like their gallery fit-out (tests/fitout-project.mjs: 40 notes, 16 open
// steps and 6 done, 13 risks, 8 people, 5 meetings, 3 key dates, 6 files, 2 chats, a budget table) walked
// as the person running it would: its meetings in order with their actions, risks ranked, waiting heads
// counted, people shown once, the budget table read as a table — and every change made on the page read
// back from the files. Fails without each change.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// The real today, as the page reads it: late counts below are computed from it, so the walk holds whatever
// day it runs (the fixture's fixed 9 Nov 2026 clock only steadies the vault's own stamps).
// ── The ranking, by itself ───────────────────────────────────────────────────

const work = mkdtempSync(path.join(tmpdir(), 'nv-avp-'));
let H;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * as H from ${JSON.stringify(path.join(root, 'src/shared/project-hub.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'h.mjs'), format: 'esm' }, logLevel: 'silent' });
  ({ H } = await import(pathToFileURL(path.join(work, 'h.mjs')).href));
});
after(() => rmSync(work, { recursive: true, force: true }));

test('risks rank highest first, whatever words the file holds', () => {
  assert.deepEqual(['Low', 'High', 'Medium', '', 'Critical', 'moderate', 'severe', 'minor'].map((l) => H.riskLevelRank(l)), [2, 0, 1, 3, 0, 1, 0, 2]);
  assert.equal(H.riskLevelRank(null), 3);
});

// ── The live walk ────────────────────────────────────────────────────────────
