// node --test tests/break-look-list.test.mjs — break the calmer "things need a look" list (9 Nov 2026).
// The list shipped calm (7 kinds, not 22). This job finds what it does wrong to a real person on
// made-up data only: what matters today folded away or dropped, folded rows hiding worse problems,
// counts differing from what opening shows, the weekly tip and tidy, and the shapes (empty, 50 bills,
// 30 machines, no areas, packs off). Failing tests first; fixes at the cause. When unsure, show.
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');

const work = mkdtempSync(path.join(tmpdir(), 'nv-break-look-'));
let S = null;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(
    entry,
    `\n` +
      `export * as pubs from ${JSON.stringify(path.join(root, 'src/shared/publications.ts'))};\n`,
  );
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 's.mjs'), format: 'esm' }, logLevel: 'silent' });
  S = await import(pathToFileURL(path.join(work, 's.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

// ── 3. An edition due at 7am still shows past 7am when nothing is started ──
// Today's line for Publications only shows the next run within two days. Past its time with no edition, the
// next run is next week, so nothing shows: the missed edition hides. The last scheduled day whose
// time passed must show until its edition exists.
test('an edition due at 7am shows past 7am when no edition is started', () => {
  const src = read('src/renderer/src/desk/sheets/packs/today/Publications.tsx');
  assert.ok(src.includes('lastScheduledDay'), 'the overdue edition is read from the last scheduled day');
});

// ── 4. A backup that failed shows on Today, never only in Settings ──
// Git backup and encrypted sync errors live only in Settings › Backups and sync. A failure
// overnight must reach the morning list as vault health, first when it speaks.
test('a failed backup is a row of the morning list', () => {
  const files = readdirSync(path.join(root, 'src/renderer/src/desk'), { recursive: true }).filter((f) => /\.tsx?$/.test(f) && !/settings/i.test(f));
  assert.ok(files.some((f) => /nv\.backup\b/.test(read(`src/renderer/src/desk/${f}`))), 'nothing on the desk outside Settings says a backup or sync failed: Today has to read window.nv.backup and row its failures');
});

// ── 5. Fifty bills stay one calm section with every bill one click away ──
