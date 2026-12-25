// node --test tests/open-vault-turns.test.mjs: opening notes twice at once (11 Dec 2026). The start of the app and the
// window could both open the library; the last one asked for is the one that stays, and its notes still save.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-open-turns-'));
let S;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export { registerSync } from ${JSON.stringify(path.join(root, 'src/main/sync/service.ts'))};\n`);
  // Electron itself isn't needed to open notes: a stand-in answers for it.
  writeFileSync(path.join(work, 'electron.mjs'), 'export const app = {}, shell = {}, net = {}, safeStorage = {}, BrowserWindow = class {}, powerMonitor = {}, dialog = {}, ipcMain = {};\nexport default {};\n');
  await build({ input: entry, platform: 'node', resolve: { alias: { electron: path.join(work, 'electron.mjs') } }, external: [/^chokidar$/], output: { file: path.join(work, 'sync.mjs'), format: 'esm', codeSplitting: false }, logLevel: 'silent' });
  S = await import(pathToFileURL(path.join(work, 'sync.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const service = () =>
  S.registerSync({
    handle() {}, send() {}, dataDir: path.join(work, 'data'), device: { id: 'pc-1', name: 'This PC' },
    protect: { available: () => false, encrypt: async (x) => x, decrypt: async (x) => String(x) },
    osTrash: async () => {}, applied() {}, mayWrite: async () => true,
  });
const notes = (name) => ({ root: path.join(work, name), guard: null, setWriteGuard(fn) { this.guard = fn; } });

test('the notes opened last keep saving, however many openings cross over', async () => {
  const sync = service();
  const [a, b, c] = [notes('a'), notes('b'), notes('c')];
  await Promise.all([sync.opened(a), sync.opened(b), sync.opened(c)]);
  assert.doesNotThrow(() => c.guard('Inbox/New.md'));
  for (const old of [a, b]) assert.throws(() => old.guard('Inbox/New.md'), /Open this library again/);
  assert.equal(sync.team.current().root, c.root);
});

test('the same folder opened twice saves through the second opening', async () => {
  const sync = service();
  const [first, second] = [notes('same'), notes('same')];
  await Promise.all([sync.opened(first), sync.opened(second)]);
  assert.doesNotThrow(() => second.guard('Dashboards/My day.canvas'));
});

test('the app opens one folder of notes at a time', () => {
  const app = readFileSync(path.join(root, 'src/main/app.ts'), 'utf8');
  assert.match(app, /const run = openingVault\.then\(\(\) => openVaultNow\(folder\)\);/);
  const body = app.slice(app.indexOf('async function openVaultNow('));
  assert.doesNotMatch(body.slice(0, body.indexOf('\n  }\n')), /\bopenVault\(/, 'an opening never waits on another inside itself');
});
test('asked for many times at the start, the notes are opened once', () => {
  const app = readFileSync(path.join(root, 'src/main/app.ts'), 'utf8');
  assert.match(app, /return \(startOpening \?\?= openAtStartNow\(\)\.finally/);
  assert.equal(app.split('openAtStartNow(').length - 1, 2, 'only that one door opens them');
});
