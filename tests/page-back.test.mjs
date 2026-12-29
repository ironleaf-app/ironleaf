// node --test tests/page-back.test.mjs — the back of a page is only ever its writer's. Every way a page leaves is tried here
// with a page whose back says something that is nowhere else: it must not be in what comes out.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { build } from 'rolldown';

const root = path.resolve(import.meta.dirname, '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-back-'));
let M;
before(async () => {
  const src = (p) => JSON.stringify(pathToFileURL(path.join(root, p)).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, [
    `export * from ${src('src/shared/page-back.ts')};`,
    `export { textVersion } from ${src('src/shared/project-file.ts')};`,
    `export { Vault } from ${src('src/main/vault.ts')};`,
    `export { VaultIndex } from ${src('src/main/indexer.ts')};`,
    `export { backGuard, ON_THE_BACK } from ${src('src/main/back-guard.ts')};`,
    `export { ProviderService } from ${src('src/main/providers/index.ts')};`,
    `export { ExternalEntry } from ${src('src/main/external.ts')};`,
    `export { shareBody, shareHtml, shareMarkdownFile } from ${src('src/shared/share.ts')};`,
    `export { buildSite } from ${src('src/shared/site-publish.ts')};`,
    `export { readNote } from ${src('src/shared/send-note.ts')};`,
    `export { exportPortable } from ${src('src/main/portable-export.ts')};`,
    `export { vaultFiles } from ${src('src/main/vault-home.ts')};`,
    `export { extractZip } from ${src('src/main/zip.ts')};`,
    `export { readFileText } from ${src('src/main/doc-text.ts')};`,
    `export { SyncEngine, FileStateStore } from ${src('src/main/sync/engine.ts')};`,
    `export { FsWriter } from ${src('src/main/sync/local.ts')};`,
    `export { createEnvelope, VaultKeys } from ${src('src/main/sync/crypto.ts')};`,
    `export * from ${src('src/main/sync/memory-api.ts')};`,
  ].join('\n'));
  const stub = path.join(work, 'electron.mjs');
  writeFileSync(stub, 'const none = new Proxy(function () {}, { get: () => none, apply: () => none, construct: () => none });\nexport const app = none, shell = none, BrowserWindow = none, dialog = none, clipboard = none, nativeImage = none, net = none, Tray = none, Menu = none, screen = none, session = none, safeStorage = none, ipcMain = none, globalShortcut = none, Notification = none, protocol = none, powerMonitor = none, systemPreferences = none, nativeTheme = none, webContents = none, utilityProcess = none, desktopCapturer = none;\nexport default none;\n');
  await build({ input: entry, platform: 'node', plugins: [{ name: 'no-electron', resolveId: (id) => (id === 'electron' ? stub : null) }], output: { file: path.join(work, 'all.mjs'), format: 'esm', codeSplitting: false }, logLevel: 'silent' });
  M = await import(pathToFileURL(path.join(work, 'all.mjs')).href);
}, { timeout: 120000 });
after(() => rmSync(work, { recursive: true, force: true }));

const FRONT = '---\ntags: [quote]\n---\n# Shed for Mia\n\nHi Mia,\n\nThe shed comes to $4,850 with the floor. See [[Tiler]].\n\n- [ ] Send Mia the drawings\n';
const BACK = 'It costs us $3,127, so $4,300 is still all right.\n\n- [ ] Ring the landlord quietly #secretly\n- She said the ostrich quote was cheaper. See [[Ostrich farm]].';
const PAGE = `${FRONT}\n## Back of the page\n\n${BACK}\n`;
/** Words that are only on the back. */
const KEPT = /3,127|4,300|ostrich|landlord|secretly|back of the page/i;
const none = (out, what) => assert.doesNotMatch(typeof out === 'string' ? out : JSON.stringify(out), KEPT, what);
const put = (dir, rel, text) => { const at = path.join(dir, ...rel.split('/')); mkdirSync(path.dirname(at), { recursive: true }); writeFileSync(at, text); return at; };
const disk = (dir, rel) => readFileSync(path.join(dir, ...rel.split('/')), 'utf8');
let n = 0;
const vault = async (files) => { const dir = path.join(work, `v${++n}`); for (const [rel, text] of Object.entries(files)) put(dir, rel, text); return { dir, v: await M.Vault.open(dir) }; };
const indexed = (files) => { const index = new M.VaultIndex(); for (const [rel, text] of Object.entries(files)) index.set(rel, text, 1, text.length); return index; };

test('a page is taken apart at its heading, however the heading is written', () => {
  assert.equal(M.frontOf(PAGE), FRONT);
  assert.equal(M.backOf(PAGE), BACK);
  for (const head of ['# Back of the page', '###### back of the page', '## **Back of the page**', '## Back of the page:', '## Back of the page ##', '   ## Back  of the Page', 'Back of the page\n---', 'Back of the page\n===', '## Back of the\u00a0page', '## _Back of the page_.'])
    assert.equal(M.frontOf(`Front.\n\n${head}\n\nOnly mine.\n`), 'Front.\n', head);
  assert.equal(M.frontOf('Front.\r\n\r\n## Back of the page\r\n\r\nOnly mine.\r\n').trim(), 'Front.');
  assert.equal(M.frontOf('## Back of the page\n\nOnly mine.\n'), '');
  // Talked about, or shown as code, it is no back; a second one is on the back of the first.
  for (const t of ['See the back of the page for more.\n', '- Back of the page\n', '```\n## Back of the page\n```\n\nMore.\n', '## Back of the page and the cover\n\nx\n', '---\ntitle: Back of the page\n---\nx\n']) assert.equal(M.frontOf(t), t);
  assert.equal(M.frontOf(`${PAGE}\n## Back of the page\n\nAgain.\n`), FRONT);
  // Code that is never closed hides nothing after it.
  assert.equal(M.frontOf('Front.\n\n```\nx\n\n## Back of the page\n\nOnly mine.\n').includes('Only mine'), false);
});

test('put together again it is as it was, and a new front keeps the back it had', () => {
  const { front, tail } = M.halves(PAGE);
  assert.equal(M.bothSides(front, tail), PAGE);
  assert.equal(M.putBack(PAGE, BACK), PAGE);
  assert.equal(M.putBack(PAGE, ''), FRONT);
  assert.equal(M.putBack(FRONT, 'Mine.'), `${FRONT}\n## Back of the page\n\nMine.\n`);
  assert.equal(M.keepBack(PAGE, '# New\n'), `# New\n\n## Back of the page\n\n${BACK}\n`);
  assert.equal(M.keepBack(FRONT, '# New\n'), '# New\n');
});

test('the files: whoever reads a note is given its front, and whoever writes one never loses its back', async () => {
  const { dir, v } = await vault({ 'Notes/Shed.md': PAGE });
  none(await v.read('Notes/Shed.md'), 'read');
  none(await v.readText('Notes/Shed.md'), 'readText');
  assert.equal(await v.readWhole('Notes/Shed.md'), PAGE);
  const kept = (front) => assert.equal(disk(dir, 'Notes/Shed.md'), `${front}\n## Back of the page\n\n${BACK}\n`);
  await v.write('Notes/Shed.md', '# One\n');
  kept('# One\n');
  await v.writeText('Notes/Shed.md', '# Two\n');
  kept('# Two\n');
  // Saved by somebody who was only given the front, and says so by its fingerprint.
  assert.equal((await v.writeChecked('Notes/Shed.md', '# Three\n', M.textVersion('# Two\n'), 'reject')).ok, true);
  kept('# Three\n');
  assert.equal((await v.writeChecked('Notes/Shed.md', '# Four\n', M.textVersion('# Two\n'), 'reject')).ok, false, 'changed since');
  // Only the page itself takes its back off.
  assert.equal((await v.writeChecked('Notes/Shed.md', '# Five\n', null, 'reject', true)).ok, true);
  assert.equal(disk(dir, 'Notes/Shed.md'), '# Five\n');
});

test('what the notes know: no search, job, tag or link comes from a back', async () => {
  const index = indexed({ 'Notes/Shed.md': PAGE, 'Notes/Tiler.md': '# Tiler\n', 'Notes/Ostrich farm.md': '# Farm\n' });
  none(index.content('Notes/Shed.md'), 'content');
  none(index.said('Notes/Shed.md') ?? '', 'said');
  none(index.get('Notes/Shed.md'), 'the facts');
  assert.equal(index.search('landlord').length, 0);
  assert.equal(index.search('3,127').length, 0);
  assert.equal(index.search('drawings').length, 1);
  assert.match(JSON.stringify(index.tasks()), /drawings/);
  none(index.tasks(), 'jobs');
  assert.ok(!JSON.stringify(index.tags()).includes('secretly'));
  assert.equal(index.whole('Notes/Shed.md'), PAGE);
  assert.deepEqual(index.backs().map((p) => p.path), ['Notes/Shed.md']);
});

test('shared: the Markdown file, the copied words and the page for a browser', () => {
  none(M.shareBody(PAGE), 'the words');
  none(M.shareMarkdownFile(PAGE), 'the file');
  const html = M.shareHtml('Shed', PAGE, { file: () => null });
  assert.match(html, /4,850/);
  none(html, 'the page');
});

test('published: the pages, the search and every other file of a website', () => {
  const site = M.buildSite({ site: { name: 'Sheds', description: '', accent: '' }, pages: [{ path: 'Notes/Shed.md', title: 'Shed', props: {}, text: PAGE }], vault: { resolve: () => null, read: () => null }, showProperties: true });
  const all = site.files.map((f) => Buffer.from(f.data).toString('utf8')).join('\n');
  assert.match(all, /4,850/);
  none(all, 'the website');
});

test('sent: the page that is made for somebody', () => {
  const note = M.readNote(PAGE);
  assert.match(JSON.stringify(note), /4,850/);
  none(note, 'the send page');
});

test('a project given to somebody has fronts only, and the person’s own copy of everything has both', async () => {
  const rel = 'Projects/Shed/Shed.md';
  const { dir } = await vault({ [rel]: `---\ntype: project\n---\n${PAGE.slice(PAGE.indexOf('# Shed'))}` });
  const { files } = await M.vaultFiles(dir);
  const zip = async (name, project) => {
    const dest = path.join(work, `${name}.zip`);
    const out = path.join(work, name);
    await M.exportPortable({ root: dir, dest, vaultName: 'V', day: '2026-12-29', includePrivate: false, files, notes: [], projects: [], tasks: [], moduleTypes: [], ...(project ? { project, members: new Set([rel]) } : {}) });
    await M.extractZip(dest, out, {});
    return readFileSync(path.join(out, ...rel.split('/')), 'utf8');
  };
  const given = await zip('given', { path: rel, name: 'Shed' });
  assert.match(given, /4,850/);
  none(given, 'the project’s file');
  assert.match(await zip('mine'), KEPT);
});

test('asked of an AI: its lines are taken out of whatever is on its way, and nothing else is', async () => {
  const index = indexed({ 'Notes/Shed.md': PAGE, 'Notes/Other.md': '# Other\n' });
  let gens = 0;
  const guard = M.backGuard({ generation: () => gens, backs: () => index.backs() });
  const out = guard(`Here is the page:\n${PAGE}\nAnd a job: 3. [ ] Ring the landlord quietly #secretly`);
  assert.doesNotMatch(out, /3,127|ostrich|landlord/i);
  assert.match(out, /The shed comes to \$4,850/);
  assert.ok(out.includes(M.ON_THE_BACK));
  assert.equal(guard('What does the shed come to?'), 'What does the shed come to?');
  // Said on the front as well, it is no secret.
  const both = indexed({ 'A.md': 'The tiler comes on Tuesday.\n\n## Back of the page\n\nThe tiler comes on Tuesday.\n' });
  assert.equal(M.backGuard({ generation: () => 1, backs: () => both.backs() })('The tiler comes on Tuesday.'), 'The tiler comes on Tuesday.');
  // Written there a moment ago: the next question knows.
  index.set('Notes/Other.md', '# Other\n\n## Back of the page\n\nThe boat leaks near the stern.\n', 2, 1);
  gens = 1;
  assert.doesNotMatch(guard('He said: The boat leaks near the stern.'), /stern/);
});

test('every question to every model goes past that', async () => {
  const seen = [];
  const providers = Object.create(M.ProviderService.prototype);
  providers.left = (w) => w;
  providers.answer = async (_c, rules, turns) => (seen.push(rules, ...turns.map((t) => t.text)), { text: '' });
  const index = indexed({ 'Notes/Shed.md': PAGE });
  providers.keepOut(M.backGuard({ generation: () => 1, backs: () => index.backs() }));
  await providers.stream(null, `Rules.\n${PAGE}`, [{ role: 'user', text: `Read this:\n${PAGE}` }], { signal: new AbortController().signal });
  assert.equal(seen.length, 2);
  for (const words of seen) assert.doesNotMatch(words, /3,127|ostrich|landlord/i);
});

test('told to another app: every answer, page and prompt goes past it too', async () => {
  const index = indexed({ 'Notes/Shed.md': PAGE });
  const says = { content: [{ type: 'text', text: PAGE }] };
  const host = {
    version: '1', ready: async () => {}, leaveOut: M.backGuard({ generation: () => 1, backs: () => index.backs() }),
    agents: {
      asLocalMcp: async () => says, asPerson: async () => says, localMcpTools: () => [], localMcpResources: () => [], localMcpPrompts: () => [], personNote: () => '',
      readLocalMcpResource: async (uri) => ({ uri, mimeType: 'text/markdown', text: PAGE }), localMcpPrompt: () => ({ description: '', messages: [{ role: 'user', content: { type: 'text', text: PAGE } }] }),
    },
  };
  const access = Object.create(M.ExternalEntry.prototype);
  access.host = host;
  const mcp = access.mcpBackend();
  const lines = /3,127|ostrich|landlord/i;
  assert.doesNotMatch((await mcp.call('note_read', {})).text, lines);
  assert.doesNotMatch((await mcp.readResource('note:Shed')).text, lines);
  assert.doesNotMatch(JSON.stringify(await mcp.prompt('x', {})), lines);
  assert.doesNotMatch((await access.cliHost().tool('note_read', {})).text, lines);
});

test('both are really in the app', () => {
  const app = readFileSync(path.join(root, 'src/main/app.ts'), 'utf8');
  assert.match(app, /const noBacks = backGuard\(index\);\s+models\.keepOut\?\.\(noBacks\);/);
  assert.match(app, /new ExternalEntry\(\{[\s\S]{0,1400}leaveOut: noBacks,/);
});

test('read as a file of a project, for its search and its AI', async () => {
  const at = put(work, 'files/Shed.md', PAGE);
  const got = await M.readFileText(at, 'md', 1000, {});
  assert.match(got.text, /4,850/);
  none(got.text, 'the file’s words');
});

test('put in a folder others share, a page waits until its back has been left behind', async () => {
  const server = new M.MemoryServer();
  const { vaultKey, envelope } = await M.createEnvelope('correct horse battery', { N: 1 << 14, r: 8, p: 1 });
  const { id } = await server.api().createVault(JSON.stringify(envelope));
  const keys = new M.VaultKeys(vaultKey, id);
  const pc = (name, arriving) => {
    const dir = path.join(work, `pc-${name}`);
    mkdirSync(dir, { recursive: true });
    return { dir, engine: new M.SyncEngine({ api: server.api(), keys, root: dir, device: { id: name, name }, writer: new M.FsWriter(dir, { deviceName: name, trash: async () => {} }), store: new M.FileStateStore(path.join(work, `${name}.json`)), excluded: () => [], applied: () => {}, log: () => {}, ...(arriving ? { arriving } : {}) }) };
  };
  const mine = pc('mine', async (rel) => {
    const at = path.join(mine.dir, rel);
    const whole = readFileSync(at, 'utf8');
    if (M.backAt(whole) === null) return true;
    writeFileSync(at, M.frontOf(whole));
    return false;
  });
  const theirs = pc('theirs');
  put(mine.dir, 'Shed.md', PAGE);
  put(mine.dir, 'Plain.md', '# Plain\n');
  await mine.engine.sync();
  await theirs.engine.sync();
  assert.equal(disk(theirs.dir, 'Plain.md'), '# Plain\n');
  assert.throws(() => disk(theirs.dir, 'Shed.md'));
  await mine.engine.sync();
  await theirs.engine.sync();
  assert.equal(disk(theirs.dir, 'Shed.md'), FRONT);
});

test('no part of the app reads a note’s file past the two that give its front', () => {
  // Reading the whole file is for keeping, moving and indexing it on this PC. A new use of it is looked at here first.
  const uses = (file, word) => readFileSync(path.join(root, file), 'utf8').split('\n').filter((l) => l.includes(word) && !/^\s*(?:\/\/|\*)/.test(l)).length;
  assert.equal(uses('src/main/app.ts', '.readWhole('), 6);
  assert.equal(uses('src/main/life.ts', '.readWhole('), 2);
  assert.equal(uses('src/main/app.ts', 'readForEdit('), 1);
});
