// node --test tests/periodic-notes.test.mjs — week, month and year notes (3.1, 9 Dec 2026; src/shared/periodic.ts):
// names, paths, the ISO week's own year, template words, prefs kept tidy, and where they open from.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-periodic-'));
let P;
let prefs;
let dates;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  for (const [name, file] of [['p', 'src/shared/periodic.ts'], ['prefs', 'src/shared/prefs.ts'], ['dates', 'src/shared/dates.ts']]) {
    const entry = path.join(work, `${name}.ts`);
    writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, file))};\n`);
    await build({ input: entry, platform: 'node', output: { file: path.join(work, `${name}.mjs`), format: 'esm' }, logLevel: 'silent' });
  }
  P = await import(pathToFileURL(path.join(work, 'p.mjs')).href);
  prefs = await import(pathToFileURL(path.join(work, 'prefs.mjs')).href);
  dates = await import(pathToFileURL(path.join(work, 'dates.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));
const read = (p) => readFileSync(path.join(root, p), 'utf8');

test('the default names: 2026-W50, 2026-12, 2026, each in its own folder', () => {
  const d = new Date(2026, 11, 9);
  assert.equal(P.periodPath('week', d, {}), 'Weekly/2026-W50.md');
  assert.equal(P.periodPath('month', d, {}), 'Monthly/2026-12.md');
  assert.equal(P.periodPath('year', d, {}), 'Yearly/2026.md');
  assert.equal(P.periodPath('week', d, { folder: '', format: 'YYYY [week] w' }), '2026 week 50.md');
});

test('a week at the turn of the year takes its ISO year (29 Dec 2025 is 2026-W01), named from its Monday', () => {
  assert.equal(dates.formatDate('GGGG-[W]ww', new Date(2025, 11, 29)), '2026-W01');
  assert.equal(P.periodName('week', new Date(2026, 0, 1), 'GGGG-[W]ww'), '2026-W01');
  assert.equal(P.periodName('week', new Date(2027, 0, 3), 'GGGG-[W]ww'), '2026-W53'); // a Sunday in the last week of 2026
  assert.equal(dates.formatDate('YYYY-MM-DD', new Date(2026, 4, 2)), '2026-05-02'); // the old tokens are unchanged
});

test('a period starts on Monday, the 1st, or 1 January, and holds its days', () => {
  const d = new Date(2026, 11, 9); // a Wednesday
  assert.equal(P.periodStart('week', d).getDate(), 7);
  assert.equal(P.periodDays('week', d).length, 7);
  assert.equal(P.periodDays('month', d).length, 31);
  assert.equal(P.periodDays('year', d).length, 365);
  assert.equal(P.periodStart('month', d).getDate(), 1);
});

test('templates get {{week}}, {{month}}, {{year}} and {{days}} (links to the day notes)', () => {
  const d = new Date(2026, 11, 9);
  const dayNote = (x) => `Daily/${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  const out = P.fillPeriodVars('# {{week}} · {{month}} · {{year}}\n{{days}}\n{{other}}', 'week', d, dayNote);
  assert.ok(out.startsWith('# Week 50, 2026 · December 2026 · 2026'));
  assert.ok(out.includes('- [[Daily/2026-12-07|Monday 7 Dec]]'));
  assert.ok(out.includes('- [[Daily/2026-12-13|Sunday 13 Dec]]'));
  assert.ok(out.includes('{{other}}'), 'other words in braces are left as written');
  const starter = P.starterPeriodNote('month', d, dayNote);
  assert.ok(starter.startsWith('# December 2026'));
  assert.ok(starter.includes('Week of 7 Dec'));
});

test('prefs keep sensible folders, names and templates, and refuse the rest', () => {
  const p = prefs.DEFAULT_PREFS;
  assert.equal(p.weeklyFolder, 'Weekly');
  assert.equal(p.monthlyFormat, 'YYYY-MM');
  assert.equal(p.pasteLinkTitles, true);
  const next = prefs.mergePrefs(p, { weeklyFolder: 'Plans/Weeks/', weeklyFormat: 'GGGG [W]ww', yearlyTemplate: 'Templates/Year', monthlyFolder: '../out', monthlyFormat: 'YYYY/MM' });
  assert.equal(next.weeklyFolder, 'Plans/Weeks');
  assert.equal(next.weeklyFormat, 'GGGG [W]ww');
  assert.equal(next.yearlyTemplate, 'Templates/Year');
  assert.equal(next.monthlyFolder, 'Monthly', 'a folder outside the notes is refused');
  assert.equal(next.monthlyFormat, 'YYYY-MM', 'a name with a slash is refused');
});

test('they open from Today’s strip, from Commands, and are set in Settings (and found by its search)', () => {
  const cmds = read('src/renderer/src/state/commands.ts');
  for (const n of ['Open this week’s note', 'Open this month’s note', 'Open this year’s note']) assert.ok(cmds.includes(n), n);
  assert.ok(read('src/main/app.ts').includes("handle('periodic:open'"));
  const index = read('src/renderer/src/lib/settingsSearch.ts');
  for (const t of ['Week notes', 'Month notes', 'Year notes']) assert.ok(index.includes(`title: '${t}'`), t);
  assert.ok(read('src/renderer/src/desk/sheets/settings/Days.tsx').includes('name={PERIOD_WORDS[p].title}'));
});

test('a week’s note says its days, over a month’s end and at the turn of the year', () => {
  assert.equal(P.weekSpan('2026-W52'), 'Monday 21 to Sunday 27 December');
  assert.equal(P.weekSpan('2026-W40'), 'Monday 28 September to Sunday 4 October');
  assert.equal(P.weekSpan('2026-W01'), 'Monday 29 December to Sunday 4 January');
  assert.equal(P.weekSpan('2026-12'), '');
});
