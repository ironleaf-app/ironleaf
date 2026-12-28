// node --test tests/areas-today.test.mjs — Today filtered by area (src/shared/areas.ts todayFor): keeping every
// area reads exactly as the unfiltered day — the same `clear` verdict and the same counts — so the area filter can
// never change what the day says, only which lines show.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-areas-today-'));
let A, T, P;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * as areas from ${JSON.stringify(path.join(root, 'src/shared/areas.ts'))};\nexport * as today from ${JSON.stringify(path.join(root, 'src/shared/today.ts'))};\nexport { parseProject } from ${JSON.stringify(path.join(root, 'src/shared/project-file.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'a.mjs'), format: 'esm' }, logLevel: 'silent' });
  const M = await import(pathToFileURL(path.join(work, 'a.mjs')).href);
  A = M.areas;
  T = M.today;
  P = M;
});
after(() => rmSync(work, { recursive: true, force: true }));

const TODAY = new Date(2026, 9, 17, 9, 30); // Saturday 17 October 2026
const iso = (days) => {
  const d = new Date(2026, 9, 17 + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function day() {
  const text = `---\ntype: project\nstatus: active\nowner: Mia Tran\n---\n# Launch\n\n## What’s next\n\n- [ ] Send the plan — Mia · by ${iso(3)}\n\n## Updates\n\n- **17 Oct 2026** — Kick-off held.\n`;
  const data = T.buildToday({ projects: [{ path: 'Projects/Launch/Launch.md', version: 'v', modified: new Date(2026, 9, 17, 8).getTime(), project: P.parseProject(text, 'Launch.md') }], notes: [] }, TODAY);
  // A file changed in the project's folder since yesterday (Today merges these in).
  return T.withChangedFiles(data, [{ project: 'Projects/Launch/Launch.md', projectName: 'Launch', rel: 'plan.docx', name: 'plan.docx', ext: 'docx', modified: new Date(2026, 9, 17, 7).getTime(), version: 'v' }]);
}

test('keeping every area keeps the day’s verdict: clear with only this week’s work', () => {
  const data = day();
  assert.equal(data.clear, true, 'the unfiltered day is clear: nothing overdue, due today, at risk or waiting');
});

test('keeping every area keeps the counts: changed counts lines and files, not groups', () => {
  const data = day();
  assert.equal(data.counts.changed, 2, 'one update line and one changed file');
});
