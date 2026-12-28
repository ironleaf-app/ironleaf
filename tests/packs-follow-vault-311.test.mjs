// node --test tests/packs-follow-vault-311.test.mjs — Which packs are on follows the vault (3.1.1, 10 Dec 2026).
// Packs (prefs.modules: each life module on or off, with its parts) were the person's, kept in personal.json on each PC;
// standalone Ironleaf has nothing that carries that file between PCs, so a reset PC opened a vault full of Money and
// Meetings notes with every pack off. Now `modules` lives in the vault's .neuralvault/settings.json, merged pack by
// pack, and each PC's old list is brought in once it opens the vault: packs switched on only, never off; two PCs' lists
// make the union; after that the vault's choices win. Made-up PCs and vaults in temporary folders.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-packs-vault-'));
let VS, ST, LS, LM;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const electron = { name: 'electron-stand-in', resolveId: (id) => (id === 'electron' ? '\0electron' : null), load: (id) => (id === '\0electron' ? 'export const shell = { trashItem: async () => {} }; export const app = { getPath: () => "", isPackaged: false };' : null) };
  const one = async (input, file) => {
    await build({ input: path.join(root, input), platform: 'node', plugins: [electron], output: { file: path.join(work, file), format: 'esm' }, logLevel: 'silent' });
    return import(pathToFileURL(path.join(work, file)).href);
  };
  VS = await one('src/shared/vault-settings.ts', 'vs.mjs');
  ST = await one('src/main/settings.ts', 'settings.mjs');
  LS = await one('src/main/library-state.ts', 'ls.mjs');
  LM = await one('src/shared/life-modules.ts', 'lm.mjs');
});
after(() => rmSync(work, { recursive: true, force: true }));

let n = 0;
const dir = (name) => {
  const d = path.join(work, `${name}-${++n}`);
  mkdirSync(d, { recursive: true });
  return d;
};
const put = (abs, text) => {
  mkdirSync(path.dirname(abs), { recursive: true });
  writeFileSync(abs, text);
};
const on = (switches) => Object.keys(switches ?? {}).filter((id) => switches[id]?.on).sort();
const vaultPacks = (vault) => VS.docValues(VS.readDoc(readFileSync(path.join(vault, '.neuralvault', 'settings.json'), 'utf8'))).modules;
const docPacks = (doc) => VS.docValues(doc).modules;

// A PC as 3.1.0 left it: its packs in personal.json (a keyed document), settings.json already moved.
function oldPc(name, modules, { at = Date.now() - 3600e3, vaults } = {}) {
  const data = dir(name);
  const personal = { neuralvault: 'personal', format: 1, keys: { theme: { value: 'dark', at, by: `${name}-id` }, ...(modules ? { modules: { value: modules, at, by: `${name}-id` } } : {}) } };
  put(path.join(data, 'personal.json'), JSON.stringify(personal));
  put(path.join(data, 'settings.json'), JSON.stringify({ recentVaults: [], model: null, dailyFolder: 'Daily', dailyFormat: 'YYYY-MM-DD', dailyTemplate: '', prefs: { theme: 'dark', ...(modules ? { modules } : {}) }, moved: { personal: new Date(at).toISOString(), ...(vaults ? { vaults } : {}) } }));
  return data;
}
async function start(data, device) {
  const s = new ST.SettingsStore(data);
  s.device = () => device;
  await s.load();
  return s;
}

// ── Pure: the keyed document ─────────────────────────────────────────────────────────────────────────────────────

test('modules is the vault’s now', () => {
  // 3.1.1 (10 Dec 2026): was 'personal'; packs follow the vault.
  assert.equal(VS.PREF_HOME.modules, 'vault');
  assert.ok(VS.HOME_WORDS.vault.words.includes('packs'), 'Settings says the packs are kept in the vault');
});

test('migration: an empty vault takes this PC’s list, packs on only, with their parts', () => {
  const { doc, taken } = VS.movePacksIn(null, 'settings', { money: { on: true }, meetings: { on: true, off: ['minutes'] }, health: { on: false } }, 1000, 'office-id');
  assert.deepEqual(taken.sort(), ['meetings', 'money']);
  assert.deepEqual(docPacks(doc), { meetings: { on: true, off: ['minutes'] }, money: { on: true } }, 'a pack that was off is not written');
  assert.equal(doc.keys.modules.moved, true, 'marked as brought in, so any choice made in the vault beats it');
  const none = VS.movePacksIn(null, 'settings', { health: { on: false } }, 1000, 'office-id');
  assert.equal(none.doc.keys.modules, undefined, 'nothing on: nothing written');
});

test('migration: a second PC with a different list adds to the first (union, never over it)', () => {
  const a = VS.movePacksIn(null, 'settings', { money: { on: true }, meetings: { on: true } }, 1000, 'office-id').doc;
  const { doc, taken } = VS.movePacksIn(a, 'settings', { systems: { on: true }, money: { on: true } }, 2000, 'laptop-id');
  assert.deepEqual(taken, ['systems']);
  assert.deepEqual(on(docPacks(doc)), ['meetings', 'money', 'systems']);
  // Run again (every vault open): nothing changes.
  const again = VS.movePacksIn(doc, 'settings', { systems: { on: true }, money: { on: true } }, 2000, 'laptop-id');
  assert.deepEqual(again.taken, []);
  assert.equal(VS.docText(again.doc), VS.docText(doc));
});

test('migration never switches a pack off, and the vault’s own choice wins after', () => {
  let doc = VS.movePacksIn(null, 'settings', { money: { on: true }, meetings: { on: true } }, 1000, 'office-id').doc;
  // An old list with Money off can't switch the vault's Money off.
  doc = VS.movePacksIn(doc, 'settings', { money: { on: false } }, 5000, 'laptop-id').doc;
  assert.deepEqual(on(docPacks(doc)), ['meetings', 'money']);
  // Someone switches Money off in the vault (an older moment than the laptop's list, even): it stays off.
  doc = VS.setValues(doc, { modules: { money: { on: false }, meetings: { on: true } } }, 1500, 'office-id').doc;
  const { doc: after, taken } = VS.movePacksIn(doc, 'settings', { money: { on: true }, meetings: { on: true } }, 9000, 'laptop-id');
  assert.deepEqual(taken, []);
  assert.deepEqual(on(docPacks(after)), ['meetings'], 'the vault’s choice wins over a list brought in');
});

test('two PCs switching different packs at once both keep theirs (merged pack by pack)', () => {
  const base = VS.movePacksIn(null, 'settings', { money: { on: true } }, 1000, 'office-id').doc;
  const office = VS.setValues(base, { modules: { money: { on: true }, health: { on: true } } }, 2000, 'office-id').doc;
  const laptop = VS.setValues(base, { modules: { money: { on: true, off: ['budgets'] }, travel: { on: true } } }, 2100, 'laptop-id').doc;
  const merged = VS.mergeDocs(office, laptop);
  assert.deepEqual(docPacks(merged), { health: { on: true }, money: { on: true, off: ['budgets'] }, travel: { on: true } });
  assert.equal(VS.docText(VS.mergeDocs(laptop, office)), VS.docText(merged), 'the same either way round');
  // A pack left out of what is written is left as the vault has it; one switched off is off.
  const off = VS.setValues(merged, { modules: { travel: { on: false } } }, 3000, 'office-id');
  assert.deepEqual(off.changed, ['modules']);
  assert.deepEqual(on(docPacks(off.doc)), ['health', 'money']);
  assert.deepEqual(VS.setValues(off.doc, { modules: docPacks(off.doc) }, 4000, 'office-id').changed, [], 'the same list again changes nothing');
});

// ── The settings store: real files, three made-up PCs ────────────────────────────────────────────────────────────

test('PC A opens the vault: its packs go into the vault; a fresh PC B on the same vault has them on', async () => {
  const vault = dir('vault');
  // 3.2: packs come in only for a vault this PC had opened before 3.1.1 (it has the vault's moved stamp).
  const a = await start(oldPc('office', { money: { on: true }, meetings: { on: true, off: ['minutes'] } }, { vaults: { [LS.libraryKey(vault)]: new Date().toISOString() } }), 'office-id');
  await a.useVault(vault);
  assert.deepEqual(on(a.raw.prefs.modules), ['meetings', 'money']);
  assert.deepEqual(on(vaultPacks(vault)), ['meetings', 'money'], 'written into the vault');
  const b = await start(dir('fresh'), 'fresh-id');
  assert.deepEqual(on(b.raw.prefs.modules), [], 'a fresh PC with no vault open: nothing on');
  await b.useVault(vault);
  assert.deepEqual(on(b.raw.prefs.modules), ['meetings', 'money'], 'the vault’s packs, on a PC that never had them');
  assert.deepEqual(b.raw.prefs.modules.meetings.off, ['minutes'], 'with their parts');
});

test('a PC that already opened the vault before 3.1.1 still brings its packs in', async () => {
  const vault = dir('vault');
  const key = LS.libraryKey(vault);
  const a = await start(oldPc('office', { money: { on: true } }, { vaults: { [key]: new Date().toISOString() } }), 'office-id');
  await a.useVault(vault);
  assert.deepEqual(on(vaultPacks(vault)), ['money']);
});

// 3.2: a PC's frozen pre-3.1.1 list is brought in once, and only into vaults that PC had opened before; a vault made
// later starts with no packs on, and a pack switched off in the vault stays off when the PC opens it again.
test('a new vault takes no frozen pack list, and the list comes in only once', async () => {
  const fresh = dir('vault-new');
  const a = await start(oldPc('office', { money: { on: true } }), 'office-id');
  await a.useVault(fresh);
  assert.deepEqual(on(a.raw.prefs.modules), [], 'a vault made after the move gets nothing from the old list');
  const old = dir('vault-old');
  const data = oldPc('desk', { health: { on: true } }, { vaults: { [LS.libraryKey(old)]: new Date().toISOString() } });
  const b = await start(data, 'desk-id');
  await b.useVault(old);
  assert.deepEqual(on(vaultPacks(old)), ['health'], 'brought into the vault it had opened before');
  await b.update({ prefs: { modules: { ...b.raw.prefs.modules, health: { on: false } } } });
  const b2 = await start(data, 'desk-id');
  await b2.useVault(old);
  assert.deepEqual(on(b2.raw.prefs.modules), [], 'switched off in the vault, it stays off');
});

test('a second PC’s different list adds to the vault’s; then the vault wins, and personal.json is left as it was', async () => {
  const vault = dir('vault');
  const known = { vaults: { [LS.libraryKey(vault)]: new Date().toISOString() } };
  const aData = oldPc('office', { money: { on: true }, meetings: { on: true } }, known);
  const a = await start(aData, 'office-id');
  await a.useVault(vault);
  const cData = oldPc('laptop', { systems: { on: true }, money: { on: true } }, known);
  const personalBefore = readFileSync(path.join(cData, 'personal.json'), 'utf8');
  const c = await start(cData, 'laptop-id');
  await c.useVault(vault);
  assert.deepEqual(on(c.raw.prefs.modules), ['meetings', 'money', 'systems'], 'union');
  // Office switches Money off: in the vault, not personal.json.
  await a.update({ prefs: { modules: { ...a.raw.prefs.modules, money: { on: false } } } });
  assert.deepEqual(on(vaultPacks(vault)), ['meetings', 'systems']);
  assert.ok(!('modules' in VS.docValues(VS.readDoc(readFileSync(path.join(aData, 'personal.json'), 'utf8')))) || on(VS.docValues(VS.readDoc(readFileSync(path.join(aData, 'personal.json'), 'utf8'))).modules).includes('money'), 'personal.json is not written with packs any more');
  // The laptop opens the vault again (its old list still has Money on): Money stays off.
  const c2 = await start(cData, 'laptop-id');
  await c2.useVault(vault);
  assert.deepEqual(on(c2.raw.prefs.modules), ['meetings', 'systems'], 'the vault’s choice wins');
  const personalNow = (d) => VS.docValues(VS.readDoc(d)).modules;
  assert.deepEqual(personalNow(readFileSync(path.join(cData, 'personal.json'), 'utf8')), personalNow(personalBefore), 'the laptop’s personal.json packs left as they were');
});

test('a PC that hasn’t seen another’s newest pack never switches it back off; Memories folded into Family is written off', async () => {
  const vault = dir('vault');
  const a = await start(dir('fresh'), 'office-id');
  await a.useVault(vault);
  const b = await start(dir('fresh'), 'laptop-id');
  await b.useVault(vault);
  await b.update({ prefs: { modules: { travel: { on: true } } } });
  // The office still shows what it read before (no travel) and switches Health on.
  await a.update({ prefs: { modules: { ...a.raw.prefs.modules, health: { on: true } } } });
  assert.deepEqual(on(vaultPacks(vault)), ['health', 'travel']);
  // An old vault with Memories on: shown as Family; switching Family off sticks.
  const old = dir('vault');
  put(path.join(old, '.neuralvault', 'settings.json'), JSON.stringify({ neuralvault: 'settings', format: 1, keys: { modules: { value: { memories: { on: true } }, at: 1000, by: 'old-id' } } }));
  const c = await start(dir('fresh'), 'office-id');
  await c.useVault(old);
  assert.deepEqual(on(c.raw.prefs.modules), ['family']);
  await c.update({ prefs: { modules: { ...c.raw.prefs.modules, family: { on: false } } } });
  const c2 = await start(dir('fresh'), 'laptop-id');
  await c2.useVault(old);
  assert.deepEqual(on(c2.raw.prefs.modules), [], 'Family stays off');
});

test('a vault with no packs on shows none, never the last vault’s', async () => {
  const one = dir('vault');
  const two = dir('vault');
  const s = await start(dir('fresh'), 'fresh-id');
  await s.useVault(one);
  await s.update({ prefs: { modules: { money: { on: true } } } });
  assert.deepEqual(on(vaultPacks(one)), ['money']);
  await s.useVault(two);
  assert.deepEqual(on(s.raw.prefs.modules), [], 'the second vault has none on');
  await s.useVault(one);
  assert.deepEqual(on(s.raw.prefs.modules), ['money']);
});

// 3.1.3: a PC whose personal list still used the pack's old name (memories, now family) brought it into the vault
// under that name, and the next switch of any other pack wrote family off beside it: Family went off on every PC.
test('the old pack name comes in as its new one, and survives the next switch and a restart', async () => {
  const data = dir('old-name');
  const vault = dir('old-name-vault');
  put(path.join(data, 'settings.json'), JSON.stringify({ recentVaults: [], model: null, dailyFolder: 'Daily', dailyFormat: 'YYYY-MM-DD', dailyTemplate: '', prefs: { modules: { family: { on: true } } }, moved: { personal: '2026-10-30T00:00:00Z', vaults: { [LS.libraryKey(vault)]: '2026-10-30T00:00:00Z' } } }));
  put(path.join(data, 'personal.json'), JSON.stringify({ neuralvault: 'personal', format: 1, keys: { modules: { value: { memories: { on: true } }, at: 500, by: 'office-id' } } }));
  let s = await start(data, 'office-id');
  await s.useVault(vault);
  assert.ok(!('memories' in (vaultPacks(vault) ?? {})), 'the vault never keeps the old name');
  await s.update({ prefs: { modules: LM.withSwitch(s.raw.prefs.modules, 'health', true) } });
  s = await start(data, 'office-id');
  await s.useVault(vault);
  assert.deepEqual(on(s.raw.prefs.modules), ['family', 'health'], 'Family stays on after Health is switched on and the app restarts');
  const other = await start(dir('old-name-laptop'), 'laptop-id');
  await other.useVault(vault);
  assert.deepEqual(on(other.raw.prefs.modules), ['family', 'health'], 'and on the other PC');
  // A vault that 3.1.1 or 3.1.2 already wrote the old name into reads it as the new one.
  const doc = { neuralvault: 'settings', format: 1, keys: { modules: { value: { memories: { on: true, at: 10, by: 'a' } }, at: 10, by: 'a' } } };
  assert.deepEqual(on(VS.docValues(doc).modules), ['family']);
  // A newer choice under the new name beats an older one under the old name.
  const both = { neuralvault: 'settings', format: 1, keys: { modules: { value: { memories: { on: true, at: 10, by: 'a' }, family: { on: false, at: 20, by: 'b' } }, at: 20, by: 'b' } } };
  assert.deepEqual(on(VS.docValues(both).modules), [], 'Family switched off later stays off');
});
