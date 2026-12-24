// node --test tests/w4a-87.test.mjs — Settings and the private places (8.7 w4a, 30 Oct 2026): the sixteen sections
// folded into the mock-ups' ten groups, every old setting with a home; Packs switched on and off in one place; Home
// cards arranged here too; Secrets locked/unlocked/added/a login's page; Private notes; Recently deleted with
// Restore; Earlier versions compared against current and put back; Import keeping its real paths. Fails without each
// change.
// 3.2 (10 Dec 2026): Home cards is now Today and journal (it holds Today, day notes, rules and reviews too).
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-w4a-'));
let S;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/renderer/src/lib/settingsSearch.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 's.mjs'), format: 'esm' }, logLevel: 'silent' });
  S = await import(pathToFileURL(path.join(work, 's.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const read = (p) => readFileSync(path.join(root, p), 'utf8');

test('the sections, in order', () => {
  assert.deepEqual(S.SETTINGS_GROUPS.map((g) => g.label), ['Notes and files', 'Writing', 'Look', 'Today and calendars', 'Capture', 'AI', 'Packs', 'Backup and sync', 'Privacy and secrets', 'Keys', 'Account and plan', 'About']);
});

test('every old section id still opens its group; the unknown opens General', () => {
  for (const g of S.SETTINGS_GROUPS) assert.equal(S.resolveSection(g.id), g.id);
  for (const [old, group] of Object.entries(S.LEGACY_SECTIONS)) assert.equal(S.resolveSection(old), group);
  assert.equal(S.resolveSection(undefined), 'general');
  assert.equal(S.resolveSection('no-such-section'), 'general');
  assert.ok(read('src/renderer/src/desk/sheets/Settings.tsx').includes('resolveSection(tab.path)'), 'the page shows the group its tab names');
  assert.ok(read('src/renderer/src/state/actions.ts').includes('export function openSettings'), 'asking for a group opens the page');
  assert.ok(read('src/renderer/src/desk/Desk.tsx').includes("A.openSettingsTab(asked.section, 'current', asked.row)"), 'every caller that asked for the window lands on the page, with its row when one was named (4 Nov 2026 doors)');
});

test('every setting has a home', () => {
  const homes = { Days: ['Day notes go', 'Day notes start with', 'Weekly review reminder'], Capture: ['Meeting microphone', 'After notes are made'], Writing: ['Dictation microphone'], Notes: ['Templates', 'Tidy up'] };
  for (const [file, rows] of Object.entries(homes)) for (const row of rows) assert.ok(read(`src/renderer/src/desk/sheets/settings/${file}.tsx`).includes(`name="${row}"`), `${row} is in ${file}`);
});

test('packs: seventeen rows from the catalogue, one switch each, its parts under it', () => {
  const src = read('src/renderer/src/desk/sheets/settings/Packs.tsx');
  assert.ok(src.includes('LIFE_MODULES.filter((m) => moduleOn(switches, m.id) === on).map'), 'every module in the catalogue shows, on or off');
  assert.ok(!/["']Family["']|["']Health and Fitness["']|["']Vehicles["']|["']Finance["']/.test(src), 'no pack name hard-coded: the catalogue names them');
  assert.ok(src.includes('setModule(m.id, next, part)') && src.includes('flip(next, p.id)'), 'one switch per pack, and each part keeps its own');
  assert.ok(src.includes('openModule(m.id)'), 'a pack still opens');
  const names = S.moduleEntries().map((e) => e.title);
  // Seventeen since the packs uplift item 5 (5 Nov 2026): Memories merged into Family.
  assert.equal(names.length, 17);
  assert.equal(new Set(names).size, 17, 'every pack keeps its own name');
  assert.ok(names.every((n) => n && n.length > 1));
});

test('earlier versions: every note that has one, and putting one back keeps today’s first', () => {
  const src = read('src/renderer/src/desk/sheets/Versions.tsx');
  assert.ok(src.includes('window.nv.recovery.list()'), 'every note with an older copy, the deleted ones too');
  assert.ok(src.includes('<Past path={path}'), 'one chosen opens on how it used to read');
  assert.ok(src.includes("window.nv.notes.write(path, text, 'restored')"), 'putting back keeps the now as a version first');
  assert.ok(src.includes('window.nv.notes.create(path, text)'), 'one deleted since comes back');
  assert.ok(read('src/renderer/src/state/actions.ts').includes('export function openVersions'), 'it opens like other places');
});

test('import keeps its real paths and can be undone', () => {
  const page = ['Import.tsx', 'import/Bring.tsx', 'import/ways.ts'].map((f) => read(`src/renderer/src/desk/sheets/${f}`)).join('\n');
  for (const bit of ['importMarkdownFiles(', 'importCsv(', 'window.nv.vault.pick()', 'undoLastImport(', 'window.nv.pairing.', 'window.nv.home.undoImport(']) assert.ok(page.includes(bit), `import keeps ${bit}`);
  assert.ok(read('src/renderer/src/state/commands.ts').includes("id: 'import'"), 'the line reaches it');
  assert.ok(read('src/renderer/src/state/imports.ts').includes('A.trashPaths(v.paths)'), 'undoing puts the notes in Recently deleted');
  assert.ok(read('src/renderer/src/state/importCsv.ts').includes('opts.onDone?.(made, where, picked.name)'), 'a spreadsheet import is remembered for undo');
});

test('no engine names in the new words', () => {
  const files = ['src/renderer/src/lib/settingsSearch.ts', 'src/renderer/src/desk/sheets/settings/Notes.tsx', 'src/renderer/src/desk/sheets/settings/Assistant.tsx', 'src/renderer/src/desk/sheets/settings/Packs.tsx', 'src/renderer/src/desk/sheets/locked/Secrets.tsx', 'src/renderer/src/desk/sheets/locked/PrivateNotes.tsx', 'src/renderer/src/desk/sheets/Bin.tsx', 'src/renderer/src/desk/sheets/Import.tsx', 'src/renderer/src/desk/sheets/Versions.tsx', 'src/renderer/src/desk/sheets/settings/Sync.tsx', 'src/renderer/src/state/imports.ts'];
  for (const f of files) {
    const src = read(f);
    assert.ok(!/\bdeepseek\b/i.test(src), `${f}: no DeepSeek`);
    assert.ok(!/\bpi-ai\b/i.test(src), `${f}: no pi-ai`);
  }
});
