// node --test tests/prep-answer.test.mjs — the prep answer on the meeting page (6 Nov 2026, o3-meeting-page
// item 3: "Prep, from your notes" was one long paragraph of bold nobody could read). It is plain code, not a
// model: prepAnswer (src/shared/work-meetings.ts) shapes the pack, and the page draws each person as their own
// block of separate lines. Near-duplicates become one line by the minutes' own sameness test (sameJob, moved
// beside sameWhat/sameSubject in src/shared/meetings.ts), no more than three lines a person, the rest as
// "and N more", and only distinct things are counted in that N.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-prep-answer-'));
let W; let M;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * as W from ${JSON.stringify(path.join(root, 'src/shared/work-meetings.ts'))};\nexport * as M from ${JSON.stringify(path.join(root, 'src/shared/meetings.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'w.mjs'), format: 'esm' }, logLevel: 'silent' });
  ({ W, M } = await import(pathToFileURL(path.join(work, 'w.mjs')).href));
});
after(() => rmSync(work, { recursive: true, force: true }));

test("the minutes' sameness test is shared, not reinvented", () => {
  assert.equal(typeof M.sameJob, 'function', 'sameJob must live in meetings.ts');
  assert.equal(M.sameJob('Ring Merricks Creek and confirm the first delivery in writing', 'Ring Merricks Creek Dairy and confirm first delivery in writing'), true);
  assert.equal(M.sameJob('Ring Merricks Creek and confirm the first delivery in writing', 'Book the tilers for Tuesday'), false);
});
