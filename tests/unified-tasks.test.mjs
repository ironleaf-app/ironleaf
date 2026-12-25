// node --test tests/unified-tasks.test.mjs — One Task (t238 vault rebuild step 1, 12 Nov 2026). Next step,
// action, to-do, follow-up, reminder-as-task, run-sheet box and Waiting are one kind: Task. Where it was written
// is its source, shown as small words under the row, never a second copy. "Waiting on someone" is a state (owned
// by someone else, or marked waiting), not a list. Made-up notes; a fixed now.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-unified-tasks-'));
let U;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/unified-tasks.ts'))};\n`);
  await build({ input: entry, platform: 'node', external: ['yaml', 'electron'], output: { file: path.join(work, 'u.mjs'), format: 'esm' }, logLevel: 'silent' });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml'));
  U = await import(pathToFileURL(path.join(work, 'u.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const NOW = new Date('2026-11-12T09:00:00');
const ME = 'Priya Nair';
const KNOWN = ['Priya Nair', 'Alex Chen', 'Sam Ortega', 'June Park'];
const PROJ = 'Projects/Harbourline Cart Fix.md';

const step = (what, who, extra = {}) => U.stepRow({ what, ...(who ? { who } : {}) }, 0, PROJ, 'Harbourline Cart Fix', 'Harbourline Cart Fix');
const line = (words, owner, p, kind, title, extra = {}) => ({
  words,
  text: words,
  owner,
  due: null,
  done: false,
  project: p,
  projectName: p ? 'Harbourline Cart Fix' : null,
  home: { path: p === PROJ && kind === 'project' ? PROJ : `${kind}-note.md`, line: 3 },
  source: U.sourceOf(kind, `${kind}-note.md`, title),
  ...extra,
});

test('sources read plain: inbox, note, project', () => {
  assert.equal(U.sourceLabel('inbox', 'Inbox'), 'in Inbox');
  assert.equal(U.sourceLabel('note', '2026-11-12 Thursday notes'), 'in Thursday notes');
  assert.equal(U.sourceLabel('project', 'Harbourline Cart Fix'), 'in Harbourline Cart Fix');
  assert.equal(U.sourceKindOf('Inbox.md', null), 'inbox');
  assert.equal(U.sourceKindOf('Inbox/a-note.md', null), 'inbox');
  assert.equal(U.sourceKindOf('Meetings/standup.md', PROJ, 'meeting'), 'meeting');
  assert.equal(U.sourceKindOf(PROJ, PROJ, 'project'), 'project');
  assert.equal(U.sourceKindOf('Notes/scratch.md', PROJ), 'note');
});

function mergeQuiet(rows) {
  return U.mergeTasks(rows, ME, KNOWN, NOW);
}
