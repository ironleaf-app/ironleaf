// node --test tests/timeline-plan.test.mjs — the Projects › Timeline planner's pure parts (3.1, 9 Dec 2026): bars from
// start to due with a led-in start, share done, key dates spread apart, a four-step zoom scale that fills the card,
// look-alike status reports folded into their project, groups, clash pairs, and what a drag writes back.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-tlplan-'));
let P, T;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `\nexport * as T from ${JSON.stringify(path.join(root, 'src/shared/timeline.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'plan.mjs'), format: 'esm' }, logLevel: 'silent' });
  ({ P, T } = await import(pathToFileURL(path.join(work, 'plan.mjs')).href));
});
after(() => rmSync(work, { recursive: true, force: true }));

const day = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / 86400000);
const project = (over = {}) => ({ name: 'Studio Fit-out', status: 'active', tags: [], summary: '', next: [], dates: [], people: [], risks: [], decisions: [], updates: [], documents: [], notes: '', extra: [], ...over });
test('the plan is wired: a day moved is written through the project file, with Undo', () => {
  const acts = read('src/renderer/src/desk/sheets/projects/acts.ts');
  assert.ok(acts.includes('window.nv.projects.edit(') && acts.includes('window.nv.projects.undo('), 'written through the project file edit, with Undo');
  const many = read('src/renderer/src/desk/sheets/timeline/Many.tsx');
  for (const f of ['findProblems(', 'moveEdit(', 'projectTimeline(', 'changeCard(']) assert.ok(many.includes(f), `uses ${f}`);
});
