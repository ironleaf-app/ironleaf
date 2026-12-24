// node --test tests/settings-search.test.mjs — Settings search (src/renderer/src/lib/settingsSearch.ts; 5.0.0, 19 Oct 2026):
// a setting is found by words from its name, what it says or other words for it, best first; a command by its name, for
// its keys; and every row written in Settings (and Quick capture's and agents' sections) is in the index, so a setting
// added later without an entry fails here instead of being unfindable.
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-setsearch-'));
let S;
async function bundle(file, name) {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, `${name}-entry.ts`);
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, file))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, `${name}.mjs`), format: 'esm' }, logLevel: 'silent' });
  return import(pathToFileURL(path.join(work, `${name}.mjs`)).href);
}
before(async () => {
  S = await bundle('src/renderer/src/lib/settingsSearch.ts', 's');
});
after(() => rmSync(work, { recursive: true, force: true }));

const read = (p) => readFileSync(path.join(root, p), 'utf8');
const labels = () => Object.fromEntries(S.SETTINGS_GROUPS.map((g) => [g.id, g.label]));
// Rows that show only when there is something to do about them, or inside a connection being changed.
const SOMETIMES = new Set(['These notes aren’t in a vault yet', 'Back to your notes', 'The old folder is still there', 'Your recovery key', 'Address', 'Ironleaf AI']);
const find = (q, extra = []) => S.searchSettings(q, [...S.SETTINGS_INDEX, ...extra], labels()).map((h) => h.entry.title);

test('a setting comes before a command’s keys, unless the command is named in full', () => {
  const commands = S.commandEntries([{ id: 'a', name: 'Switch between light and dark' }, { id: 'b', name: 'Bold' }]);
  assert.equal(find('dark', commands)[0], 'Theme');
  assert.ok(find('dark', commands).includes('Switch between light and dark'));
  assert.equal(find('bold', commands)[0], 'Bold');
});

test('a command takes only keys nobody needs for writing or getting about', async () => {
  const { spareKeys } = await bundle('src/renderer/src/lib/hotkeys.ts', 'keys');
  for (const keys of ['Mod+K', 'Alt+Shift+D', 'Meta+N', 'F2', 'Shift+F5', 'Mod+Tab']) assert.ok(spareKeys(keys), keys);
  for (const keys of ['Tab', 'Shift+Tab', 'A', 'Shift+A', 'Enter', 'Space', 'Up', '/']) assert.ok(!spareKeys(keys), keys);
});

test('the line finds a page of Settings by its name, and a setting asked for as one', () => {
  const first = (q) => S.settingsFor(q)[0];
  for (const [q, section] of [['AI settings', 'models'], ['privacy settings', 'privacy'], ['settings for backup', 'backups'], ['Writing preferences', 'writing']]) {
    assert.deepEqual([first(q)?.section, first(q)?.place, first(q)?.whole], [section, 'Settings', true], q);
  }
  assert.equal(first('theme settings').name, 'Theme');
  assert.equal(S.settingsFor('AI').some((x) => x.place === 'Settings'), false, 'one short word alone is not a page of Settings');
  assert.deepEqual(S.settingsFor('settings'), []);
});

test('found by its name, by what it says, and by other words for it', () => {
  assert.equal(find('theme')[0], 'Theme');
  assert.equal(find('dark mode')[0], 'Theme');
  assert.equal(find('zoom')[0], 'Interface size');
  assert.equal(find('interface size')[0], 'Interface size');
  assert.ok(find('spell').includes('Check spelling'));
  assert.ok(find('recycle bin').includes('Ask before deleting'));
  assert.equal(find('note types')[0], 'Your note types'); // the one types entry (8 Nov 2026, the quiet More)
  assert.ok(find('contacts').includes('Your note types'));
  // A word begun is enough; an extra word ranks below instead of emptying the list (9.2 uplift F24).
  assert.equal(find('int siz')[0], 'Interface size');
  assert.ok(find('theme zebra').includes('Theme'), 'one extra word still finds it, ranked below');
  assert.deepEqual(find('   '), []);
});

test('typographic quotes and accents never get in the way', () => {
  assert.ok(find('note’s name').includes('The note’s name as its title'));
  assert.ok(find("notes name").includes('The note’s name as its title'));
});

test('a group’s name and old words find their settings, after settings named that', () => {
  const hits = find('recovery');
  assert.ok(hits.includes('Keep copies for'));
  assert.ok(hits.includes('Earlier versions'));
  const packs = find('packs');
  const packTitles = S.moduleEntries().map((e) => e.title);
  assert.equal(packTitles.length, 17); // Packs uplift item 5: 18 packs, then Memories merged into Family.
  for (const t of packTitles) assert.ok(packs.includes(t), `${t} is found by packs`);
  const quick = find('quick add');
  assert.ok(quick.includes('Quick capture'));
  // The web clipper (8.8): found by its own words.
  assert.equal(find('clipper')[0], 'Web clipper');
  assert.ok(find('browser extension').includes('Web clipper'));
  assert.ok(find('pairing code').includes('Pairing code'));
  assert.ok(find('load unpacked').includes('Web clipper'));
});

test('a command is found by its name for its keys, after a setting that matches as well', () => {
  const commands = S.commandEntries([{ id: 'zoom-in', name: 'Make everything bigger' }, { id: 'theme-toggle', name: 'Theme: light or dark' }]);
  const hits = S.searchSettings('bigger', [...S.SETTINGS_INDEX, ...commands], labels()).map((h) => h.entry);
  // The box finds settings (25 Dec 2026): sizes first, though "bigger" is only another word for them.
  assert.equal(hits[0].section, 'look');
  const key = hits.find((e) => e.command);
  assert.equal(key.title, 'Make everything bigger');
  assert.equal(key.section, 'keys');
  assert.equal(key.command, 'zoom-in');
  const theme = S.searchSettings('theme', [...S.SETTINGS_INDEX, ...commands], labels()).map((h) => h.entry.title);
  assert.ok(theme.indexOf('Theme') < theme.indexOf('Theme: light or dark'));
});

test('a named pack part is a direct result with its parent pack', () => {
  assert.equal(S.searchSettings('Goals and Habits', [...S.SETTINGS_INDEX, ...S.PACK_PART_ENTRIES], labels())[0].entry.title, 'Goals');
  for (const [part, pack] of [['Puzzle engine', 'Publications'], ['Fuel log', 'Cars'], ['Warranty reminders', 'House']]) {
    const [first] = S.searchSettings(part, [...S.SETTINGS_INDEX, ...S.PACK_PART_ENTRIES], labels());
    assert.equal(first.entry.title, part);
    assert.equal(first.entry.section, 'packs');
    assert.ok(first.entry.hint.startsWith(pack));
  }
});

test('every pack is found by its short name, and by its earlier names', () => {
  const packs = S.moduleEntries();
  const titles = packs.map((e) => e.title);
  // Packs uplift item 5: no Memories pack; its old names find Family (below).
  for (const name of ['Family', 'Health', 'House', 'Cars', 'Trips', 'Goals', 'Lists', 'Weekly', 'Money', 'Papers', 'Business', 'Suppliers', 'Systems', 'Sites', 'Publications', 'Career', 'Meetings']) assert.ok(titles.includes(name), `${name} is listed`);
  const byName = (q) => S.searchSettings(q, [...S.SETTINGS_INDEX, ...packs], labels()).map((h) => h.entry.title);
  assert.equal(byName('trips')[0], 'Trips');
  assert.equal(byName('cars')[0], 'Cars');
  assert.equal(byName('Health and Fitness')[0], 'Health');
  assert.ok(byName('Weekly Update').includes('Weekly'));
  assert.equal(byName('Memories and Media')[0], 'Family');
  assert.equal(byName('Memories')[0], 'Family');
  assert.equal(byName('Goals and Habits')[0], 'Goals');
  assert.equal(byName('Reading Watching and Lists')[0], 'Lists');
  assert.ok(byName('vehicles').includes('Cars'));
  assert.ok(byName('travel').includes('Trips'));
  assert.ok(byName('home').includes('House'));
  assert.equal(byName('money')[0], 'Money');
  assert.equal(byName('papers')[0], 'Papers');
  assert.equal(byName('suppliers')[0], 'Suppliers');
  assert.equal(byName('Finance')[0], 'Money');
  assert.equal(byName('Documents and ID')[0], 'Papers');
  assert.equal(byName('Vendors, Quotes and Contracts')[0], 'Suppliers');
  assert.equal(byName('Systems and Home Lab')[0], 'Systems');
  assert.equal(byName('Sites and Equipment')[0], 'Sites');
});

test('the pictures-and-scans switch sits in the open, and its limits are the real ones', () => {
  const notes = read('src/renderer/src/desk/sheets/settings/Notes.tsx');
  assert.ok(notes.indexOf('<Pictures />') > 0 && notes.indexOf('<Pictures />') < notes.indexOf('<More>'), 'where its command lands, not under More');
  for (const bit of ['OCR_LIMITS.imageBytes', 'OCR_LIMITS.pages', 'Private notes are never read', 'never sent anywhere']) assert.ok(notes.includes(bit), bit);
});

test('the reading language is found by settings search', () => {
  assert.ok(find('language').includes('Language'));
  assert.ok(find('read again').includes('Read words in pictures and scans'));
});

test('every row written in Settings is in the index, in a section Settings has', () => {
  const sections = labels();
  assert.ok(Object.keys(sections).length >= 10);
  for (const e of S.SETTINGS_INDEX) assert.ok(sections[e.section], `${e.title}: no section ${e.section}`);
  const titles = new Set(S.SETTINGS_INDEX.map((e) => e.title));
  const dir = 'src/renderer/src/desk/sheets/settings';
  const missing = [];
  for (const f of readdirSync(path.join(root, dir)))
    for (const m of read(`${dir}/${f}`).matchAll(/<(?:Setting|OnOff)\b[^>]*?\bname="([^"]+)"(?![^>]*\bfind=)/gs)) if (!titles.has(m[1]) && !SOMETIMES.has(m[1])) missing.push(`${f}: ${m[1]}`);
  assert.deepEqual(missing, [], 'Settings rows not in lib/settingsSearch.ts SETTINGS_INDEX');
});
