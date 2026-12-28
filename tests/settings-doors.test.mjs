// node --test tests/settings-doors.test.mjs — every door into Ironleaf Settings lands on its own row (4 Nov 2026
// polish): the former host app's Settings › Ironleaf rows name a section id; the window resolves the id to its
// section AND its row (SETTINGS_REVEAL), opens the section and scrolls to and briefly highlights the row, the same
// way as a Settings search hit. The bare-section form keeps working for old callers and saved layouts.
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-setdoors-'));
let S;
async function bundle(file, name) {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, `${name}-entry.ts`);
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, file))};\n`);
  await build({ input: entry, platform: 'node', output: { dir: path.join(work, name), entryFileNames: 'it.mjs', format: 'esm' }, logLevel: 'silent' });
  return import(pathToFileURL(path.join(work, name, 'it.mjs')).href);
}
before(async () => {
  S = await bundle('src/renderer/src/lib/settingsSearch.ts', 's');
});
after(() => rmSync(work, { recursive: true, force: true }));

const read = (p) => readFileSync(path.join(root, p), 'utf8');
const PAGES = readdirSync(path.join(root, 'src/renderer/src/desk/sheets/settings')).map((f) => `src/renderer/src/desk/sheets/settings/${f}`);
// The former host app's 14 Ironleaf rows (ns VAULT_SECTIONS ids, pinned here so a door dropped on either side
// fails loudly).
const DOORS = ['general', 'modules', 'files', 'types', 'templates', 'capture', 'editor', 'daily', 'privacy', 'search', 'recovery', 'backup', 'keys', 'agents'];

test('one reveal map covers all 14 doors, each on its own section where the id already lands', () => {
  assert.deepEqual(Object.keys(S.SETTINGS_REVEAL).sort(), [...DOORS].sort(), 'door id -> section + row, all 14');
  const live = new Set(S.SETTINGS_GROUPS.map((g) => g.id));
  for (const id of DOORS) {
    const door = S.SETTINGS_REVEAL[id];
    assert.ok(live.has(door.section), `${id}: no live section ${door.section}`);
    assert.equal(door.section, S.resolveSection(id), `${id}: the map lands where the id already lands`);
    assert.ok(door.row && door.row.length >= 2, `${id}: names its row`);
  }
  assert.equal(new Set(DOORS.map((id) => S.SETTINGS_REVEAL[id].row)).size, 14, 'no two doors share a row');
});

test('every row the map names is on the page', () => {
  const page = PAGES.map(read).join('\n');
  for (const { row } of [...Object.values(S.SETTINGS_REVEAL), ...Object.values(S.SETTINGS_FOLDED).map((row) => ({ row }))]) assert.ok(['name', 'find', 'data-setting'].some((a) => page.includes(`${a}="${row}"`)), `no row or part named "${row}"`);
});

test('a closed window gives the keyboard back to what opened it, and never takes it from anything else', async () => {
  const { openModal, closeModal } = await bundle('src/renderer/src/state/modals.ts', 'modals');
  const doc = { body: {}, activeElement: null };
  const thing = (...inside) => ({ isConnected: true, ownerDocument: doc, closest: (q) => inside.includes(q), focus() { doc.activeElement = this; } });
  const [button, field, heading, behind, gone] = [thing('[data-front]'), thing('[inert]'), thing('[data-front]'), thing(), thing('[data-front]')];
  const from = (opener, then) => {
    doc.activeElement = opener;
    openModal({ kind: 'publish' });
    doc.activeElement = field;
    then?.();
    closeModal();
    return doc.activeElement;
  };
  Object.assign(globalThis, { document: doc, requestAnimationFrame: (run) => run() });
  try {
    assert.equal(from(button), button);
    assert.equal(from(button, () => openModal({ kind: 'names' })), button, 'one window after another');
    assert.equal(from(button, () => (doc.activeElement = heading)), heading, 'a page the window opened keeps it');
    assert.equal(from(behind), field, 'a sheet no longer in front does not take it');
    gone.isConnected = false;
    assert.equal(from(gone), field, 'nor something no longer there');
  } finally {
    delete globalThis.document;
    delete globalThis.requestAnimationFrame;
  }
});

test('openSettingsAt takes a section AND a row; the bare section sends the bare id as before', () => {
  const app = read('src/main/app.ts');
  assert.ok(app.includes('openSettingsAt?(section: string, row?: string): Promise<void>'), 'the contract names the row');
  assert.ok(app.includes('openSettingsAt: async (section: string, row?: string) =>'), 'the main side takes it');
  assert.ok(app.includes("send('agents:show', named ? { section: shaped, row: named } : shaped)"), 'a named row rides along, a bare section sends the bare id');
});

test('the row rides agents:show to the window, which resolves the id when no row was named', () => {
  const preload = read('src/preload/index.ts');
  assert.ok(preload.includes('agentsShow: (cb: (section?: string, row?: string) => void)'), 'the window hears section and row');
  assert.ok(preload.includes("if (typeof payload === 'string') return cb(payload, undefined)"), 'a bare id stays a bare section');
  const tsx = read('src/renderer/src/desk/boot.ts');
  assert.ok(tsx.includes("import { SETTINGS_REVEAL } from '../lib/settingsSearch'"), 'the window holds the map, not the host app');
  assert.ok(tsx.includes('api.on.agentsShow((section, row) =>'), 'section and row arrive together');
  assert.ok(tsx.includes('SETTINGS_REVEAL[section]'), 'the row resolves from the id alone');
  assert.ok(tsx.includes("openModal({ kind: 'settings', section: section ?? 'agents', row: row ?? door?.row })"), 'an explicitly named row wins over the map');
  assert.ok(read('src/renderer/src/desk/Desk.tsx').includes("A.openSettingsTab(asked.section, 'current', asked.row)"), 'the page opens with its row');
});

test('a named row is asked once and taken once; without one the page lands on the top as before', () => {
  const modals = read('src/renderer/src/state/modals.ts');
  assert.ok(modals.includes("{ kind: 'settings'; section?: string; row?: string }"), 'the request carries the row');
  for (const fn of ['requestSettingsDoor', 'takeSettingsDoor', 'useSettingsDoor']) assert.ok(modals.includes(`export function ${fn}`), fn);
  const actions = read('src/renderer/src/state/actions.ts');
  assert.ok(actions.includes('export function openSettings(section?: string, where: W.Where = \'current\', row?: string)'), 'openSettings takes the row after its old arguments');
  assert.ok(actions.includes('if (row) requestSettingsDoor(row)'), 'only a named row asks; bare callers and saved tabs land on the top');
});

test('the page lands a door row the same way as a search hit, and waits out a loading section', () => {
  const tsx = read('src/renderer/src/desk/sheets/Settings.tsx');
  assert.ok(tsx.includes('setSought({ title: door.row, or: ') && tsx.includes('takeSettingsDoor()'), 'the page takes the asked row, once');
  assert.ok(tsx.includes('setSought({ title: e.title, or: e.fallbackTitle })'), 'a search hit lands the same way');
  assert.ok(tsx.includes('el.open = true'), 'a row under More opens it');
  assert.ok(tsx.includes('++tries > 60') && tsx.includes('frame = requestAnimationFrame(look)'), 'bounded tries while a section reads what it shows');
  assert.ok(tsx.includes("land(page.current, sought.or ?? '')"), 'a hidden row points to the control that brings it out');
});

test('search keeps the exact settings result and names the control that reveals it', () => {
  const labels = Object.fromEntries(S.SETTINGS_GROUPS.map(({ id, label }) => [id, label]));
  const find = (title) => S.searchSettings(title, S.SETTINGS_INDEX, labels).find(({ entry }) => entry.title === title)?.entry;
  assert.equal(find('Folder for new notes')?.fallbackTitle, 'New notes go');
  assert.equal(find('That folder')?.fallbackTitle, 'Files you add to a note go');
  assert.equal(find('Your plan')?.fallbackTitle, 'Your account');
  // It names a row beside it, or the heading of a part: the page finds either.
  const own = new Set(S.SETTINGS_INDEX.map((e) => `${e.section} ${e.title}`));
  const parts = PAGES.map(read).join('\n');
  for (const e of S.SETTINGS_INDEX) if (e.fallbackTitle) assert.ok(own.has(`${e.section} ${e.fallbackTitle}`) || parts.includes(`<Part name="${e.fallbackTitle}"`), `${e.title}: no "${e.fallbackTitle}" beside it`);
});
