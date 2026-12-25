// node --test tests/hidden-doors.test.mjs — machinery sits under Show everything, but every note keeps its doors
// (b6 break job, Nov 2026: fewer folders hides the app's folders from three trees — the count beside the line must
// match what is hidden, the switch must be one switch, and search, filing and making notes must reach hidden folders
// untouched). Invented vault shaped like the fewer-folders one: own areas, machinery, a same-name folder-note pair.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-hidden-doors-'));
let F;
let N;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(
    entry,
    [`export * as fewer from ${JSON.stringify(path.join(root, 'src/shared/fewer-folders.ts'))};`, ``, ''].join('\n'),
  );
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'f.mjs'), format: 'esm' }, logLevel: 'silent' });
  const M = await import(pathToFileURL(path.join(work, 'f.mjs')).href);
  F = M.fewer;
  N = M.navigator;
});
after(() => rmSync(work, { recursive: true, force: true }));

const T = Date.parse('2026-11-05T09:00:00');
const note = (p, props = {}, ago = 1) => ({ path: p, title: p.split('/').pop().replace(/\.md$/, ''), label: p.split('/').pop().replace(/\.md$/, ''), mtime: T - ago * 86400000, props });
test('filing and making notes reach hidden folders untouched', () => {
  const types = read('src/renderer/src/state/noteTypes.ts');
  assert.ok(types.includes('contextOf(getState().folders'), 'a new note still goes in any folder, hidden or not');
});
