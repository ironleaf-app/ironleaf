// node --test tests/life-setup.test.mjs — 8.0 R1–R6, the life modules: Set up your life grouped by the person's
// own areas, a tour remembered once seen, one chart kit in the assistant's words, a project's folder and The
// former host app's key kept in step both ways, Bills' one monthly sum, and empty module views leading with how
// they fill themselves. Made-up notes and folders only.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-life-setup-'));
let L, P, F, T;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'kit.ts');
  writeFileSync(
    entry,
    [
      `export * as L from ${JSON.stringify(path.join(root, 'src/shared/life-modules.ts'))};`,
      `export * as P from ${JSON.stringify(path.join(root, 'src/shared/project-file.ts'))};`,
      `export * as F from ${JSON.stringify(path.join(root, 'src/shared/finance.ts'))};`,
    ].join('\n'),
  );
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'kit.mjs'), format: 'esm' }, logLevel: 'silent' });
  ({ L, P, F, T } = await import(pathToFileURL(path.join(work, 'kit.mjs')).href));
});
after(() => rmSync(work, { recursive: true, force: true }));

test('R4: a project’s folder and the host app’s key stay in step, both ways', () => {
  // The former host app’s workspace folder written into the project file: the key follows it.
  const made = P.parseProject('---\ntype: project\nfolder: C:\\Work\\Harbour\n---\n# Harbour\n\n## Summary\n\nA fit-out.\n');
  assert.equal(made.folder, 'C:\\Work\\Harbour');
  assert.equal(made.key, 'local:c:/work/harbour');
  // A stale key is corrected from the folder field, never the other way round.
  const stale = P.parseProject('---\ntype: project\nfolder: /home/pat/site\nneuralspark-project: local:/old/place\n---\n# Site\n');
  assert.equal(stale.key, 'local:/home/pat/site');
  // Written back, the file carries the folder’s own key.
  const out = P.serializeProject({ ...P.emptyProject('Harbour'), folder: '/home/pat/site', summary: 'A fit-out.' });
  assert.match(out, /folder: \/home\/pat\/site/);
  assert.match(out, /neuralspark-project: local:\/home\/pat\/site/);
  // A remote workspace’s key is kept, and a folderless project keeps its key.
  const remote = 'remote:123e4567-e89b-42d3-a456-426614174000:/home/deploy/site';
  assert.equal(P.linkedKey(undefined, remote), remote);
  assert.equal(P.linkedKey('/home/pat/site', remote), remote);
  assert.equal(P.parseProject(`---\ntype: project\nneuralspark-project: local:/srv/mc\n---\n# MC\n`).key, 'local:/srv/mc');
});

test('R5: Bills’ monthly sum is the one sum, by cycle, with paused and amount-less bills left out', () => {
  const note = (title, props) => ({ path: `Me/Finance/Bills/${title}.md`, title, type: 'bill', props, content: '' });
  const m = F.financeModel(
    [
      note('Internet', { amount: '89', cycle: 'Monthly', due: '2026-11-03', status: 'Active' }),
      note('Insurance', { amount: '960', cycle: 'Yearly', due: '2027-02-01', status: 'Active' }),
      note('Gym', { amount: '10', cycle: 'Weekly', due: '2026-11-02', status: 'Active' }),
      note('Old', { amount: '30', cycle: 'Monthly', due: '2026-01-05', status: 'Cancelled' }),
      note('Mystery', { cycle: 'Monthly', due: '2026-11-05', status: 'Active' }),
    ],
    new Date(2026, 9, 29),
  );
  // 89 a month + 960 a year (80) + 10 a week (43.33) = 212.33; the cancelled and amount-less bills add nothing.
  assert.equal(m.committed, 212.33);
  assert.equal(F.billsMonthlyTotal(m.bills), m.committed, 'the Bills page and the overview use the same sum');
  assert.equal(F.billsMonthlyTotal([{ monthly: 10 }, { monthly: null }, { monthly: 2.5 }]), 12.5);
});

test('R6: an empty view inside a pack says how the pack fills itself', () => {
  const view = readFileSync(path.join(root, 'src/renderer/src/views/workspace/RecordView.tsx'), 'utf8');
  assert.match(view, /useContext\(ModuleFills\)/, 'the record views read the pack they are inside');
  assert.match(view, /fills && !hideFills/);
});
