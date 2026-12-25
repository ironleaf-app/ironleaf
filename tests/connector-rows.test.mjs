// node --test tests/connector-rows.test.mjs — 8.9 connector rows (round 2, 31 Oct 2026, the reviewer: "the
// other-AI-apps row never showed" after opening Settings › Agents through the palette; round 3: "One place, not two",
// the command for the former host app customers, "no plugin shows"): Settings › Agents shows one Other AI apps
// section (the on/off switch, what they may do, and the set-up for the four apps, with no former host app needed,
// plus the keyed list inside it), Settings › Plugins shows the Word count example the first time it opens, and
// tools/shots-connector.mjs waits on boolean page state (a bare DOM node never arrives through returnByValue) and
// prints what is on screen when a wait fails. Made-up values.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-connrows-'));
let S;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/renderer/src/lib/settingsSearch.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 's.mjs'), format: 'esm' }, logLevel: 'silent' });
  S = await import(pathToFileURL(path.join(work, 's.mjs')).href);
}, { timeout: 120000 });
after(() => rmSync(work, { recursive: true, force: true }));

test('other AI apps are a part of AI, and plugins of Packs: old links land on them', () => {
  for (const [old, section, row] of [['agents', 'models', 'Let AI apps use your notes'], ['plugins', 'packs', 'Plugins']]) {
    assert.equal(S.resolveSection(old), section);
    assert.equal(S.SETTINGS_FOLDED[old], row);
    assert.equal(S.SETTINGS_INDEX.find((e) => e.title === row)?.section, section, `${row} is found by search`);
  }
});

test('other AI apps: the switch shows while off; what they may do, the set-up and the token once on', () => {
  const src = read('src/renderer/src/desk/sheets/settings/AiApps.tsx');
  const gate = src.indexOf('{mcp.on && (');
  assert.ok(gate > 0 && src.indexOf('<Setting name="Let AI apps use your notes"') < gate, 'the switch is there while off');
  assert.ok(src.indexOf('<Setting name="What they may do"') > gate && src.indexOf('MCP_SETUP_APPS.map') > gate, 'the rest waits until it is on');
  assert.ok(src.includes('...(allows.mcpWrite ? ['), 'changing is offered only where the policy allows it');
  assert.ok(src.includes('name="Local URL"') && src.includes('Make a new token'), 'the address and its token');
  assert.ok(src.includes('window.nv.external.state(), mcp?.on') && src.includes('state.localMcpCommand'), 'the command is looked for again when switched on');
  assert.ok(src.includes('once Ironleaf is installed on this PC'), 'plain words where there is no command yet');
});

test('Plugins lists each plugin with on/off and Remove, and the example is Word count', () => {
  const src = read('src/renderer/src/desk/sheets/settings/Packs.tsx');
  assert.ok(src.includes('<Setting key={p.id} name={p.name}') && src.includes('onChange={(on) => void flip(p, on)}'), 'each is a row under its own name, with its switch');
  assert.ok(src.includes('void remove(p)}>Remove<'), 'each row removes');
  assert.ok(src.includes('`Allow ${p.name}?`'), 'switching on asks first, with what it wants');
  assert.ok(src.includes('ensurePlugins()'), 'opening it writes the example first');
  const manifest = read('src/main/plugin-example.ts').match(/EXAMPLE_PLUGIN_MANIFEST = `([\s\S]*?)`;/);
  assert.equal(JSON.parse(manifest[1]).name, 'Word count');
  assert.ok(read('src/main/plugins.ts').includes('EXAMPLE_PLUGIN_MANIFEST'), 'a new plugins folder is made with the example in it');
  assert.ok(read('src/main/plugins.ts').includes('async listWithExample'), 'the example arrives when Plugins opens, in any vault');
  assert.ok(read('src/main/app.ts').includes("handle('plugins:ensure'"), 'the window can ask for it');
  assert.ok(read('src/preload/index.ts').includes("ensure: () => invoke<PluginView[]>('plugins:ensure')"), 'the window reaches it');
});
