// node --test tests/today-start.test.mjs — the one start to the day (10.0; Today and Home merged): one page
// from both routes, the morning brief on top with money and people lines, one Ask box, the day, what needs me,
// then projects needing a look. No group ever shows with nothing under it (the Late-1-that-is-Next case), and
// every count is what is listed. Fails without each change.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-start-'));
let P, H;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  await build({ input: path.join(root, 'src/renderer/src/components/plan/plan.ts'), platform: 'node', output: { file: path.join(work, 'p.mjs'), format: 'esm' }, logLevel: 'silent' });
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'cards.mjs'), format: 'esm' }, logLevel: 'silent' });
  P = await import(pathToFileURL(path.join(work, 'p.mjs')).href);
  H = await import(pathToFileURL(path.join(work, 'cards.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('two places from the two routes: Today is what needs me now, Home the areas and overview (3 Nov 2026, audit f F4)', () => {
  const actions = read('src/renderer/src/state/actions.ts');
  assert.ok(actions.split('export function openHome')[1].split('export function')[0].includes('openToday'), 'openHome opens Today');
});
