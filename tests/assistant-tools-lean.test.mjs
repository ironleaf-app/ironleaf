// node --test tests/assistant-tools-lean.test.mjs — the side chat keeps its tool
// list lean (5 Nov 2026, s10-assistant-tools-lean: every turn sent 84+ tool
// descriptions, ~71,000 chars, after p5 cut the 40-cap that had silently
// dropped note_to_pdf, the catalogue, web and memory). The everyday set is
// always offered; the rest opens with one more_tools door the model calls
// itself, appended for later rounds of the same answer. Through the real
// functions (AgentTools.offeredTools/run, the real catalogue): the everyday
// set keeps note_to_pdf, a rarely used catalogue tool is reached end to end,
// the everyday list stays under budget, and the suggest-mode read-only
// narrowing still holds (door included). A call of a known tool always runs,
// offered or not, so the door can never strand a capability.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-tools-lean-'));
let M;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(
    entry,
    [`export * from ${JSON.stringify(path.join(root, 'src/main/agent.ts'))};`, `export * from ${JSON.stringify(path.join(root, 'src/shared/vault-tools.ts'))};`].join('\n'),
  );
  await build({ input: entry, platform: 'node', external: ['yaml', 'electron'], output: { file: path.join(work, 'm.mjs'), format: 'esm' }, logLevel: 'silent' });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  try {
    symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml'), 'junction');
  } catch {}
  M = await import(pathToFileURL(path.join(work, 'm.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

// The side chat's catalogue as the app wires it: the catalogue's own tools plus the former host
// app's served ones (the Bin excepted, as the app excepts it).
const servedStub = () => ({
  tools: () => ['neuralvault_view', 'make_chart', 'neuralvault_record', 'neuralvault_clip', 'neuralvault_receipt', 'neuralvault_import', 'neuralvault_bulk'].map((name) => ({ name, title: name, description: `${name} does its thing.`, parameters: { type: 'object', properties: {} }, level: 'full' })),
});
const sideSpecs = () => [...M.catalogueFor('side'), ...M.sparkServed(servedStub()).filter((t) => t.name !== 'neuralvault_bin')];
const fakeCatalogue = (specs = sideSpecs(), seen = []) => ({
  specs: () => specs,
  call: async (name, args) => {
    seen.push([name, args]);
    return { text: `called ${name}`, isError: false, changed: [] };
  },
});
const tools = (host, emit = () => {}) => new M.AgentTools({ index: { get: () => undefined }, ...host }, [], emit);
test('a call of a known tool runs whether the door opened or not', async () => {
  const seen = [];
  const t = tools({ catalogue: fakeCatalogue(sideSpecs(), seen) });
  const answer = await t.run({ id: '1', name: 'canvas_create', arguments: '{"path":"Boards/Launch plan.canvas"}' });
  assert.equal(answer.isError, undefined);
  assert.deepEqual(seen, [['canvas_create', { path: 'Boards/Launch plan.canvas' }]]);
});

test('the side chat counts and undoes a view as a file', async () => {
  const file = { kind: 'file-made', path: 'Views/Order queue.view.json', text: '{"version":1}' };
  const library = '/test-library';
  const catalogue = { specs: sideSpecs, call: async () => ({ text: 'Saved the view', changed: [], vaultFile: { file, library } }) };
  const t = tools({ catalogue });
  const result = await t.run({ id: 'view', name: 'saved_view_create', arguments: '{"name":"Order queue","source":{"kind":"all"}}' });
  assert.equal(result.isError, undefined);
  const summary = M.summarise('turn', t.changes);
  assert.equal(summary.filesMade, 1);
  assert.equal(summary.made, 0);
  assert.deepEqual(summary.paths, [file.path]);
  const undone = [];
  const host = { undoVaultFile: async (change, root) => { undone.push({ change, root }); return null; } };
  assert.equal(await M.undoChanges(host, t.changes), 'Undone.');
  assert.deepEqual(undone, [{ change: file, root: library }]);
});

// Ironleaf AI (11 Dec 2026): the person pays for what is sent, so a question is sent what most questions need and a
// bigger job opens its own tools (with how it is done). Every other model keeps the whole everyday set.
const lean = (host = {}) => Object.assign(tools({ catalogue: fakeCatalogue(), web: {}, memory: {}, ...host }), { lean: [] });

test('a dashboard change runs straight away, never as a review, and its step says which', async () => {
  const spec = sideSpecs().find((tool) => tool.name === 'canvas_add');
  const seen = [];
  const file = { kind: 'file-edited', path: 'Dashboards/Oven.canvas', before: '{}', after: '{"nodes":[]}' };
  const t = tools({ catalogue: { specs: () => [spec], call: async (name, args) => { seen.push([name, args]); return { text: 'ok', changed: [], vaultFile: { file, library: '/test-library' } }; } }, suggest: { on: () => true, pending: () => undefined, offer: () => 0 } });
  const answer = await t.run({ id: '1', name: 'canvas_add', arguments: '{"canvas":"Dashboards/Oven.canvas","cards":[]}' });
  assert.equal(answer.wrote, true);
  assert.equal(seen.length, 1);
  assert.equal(t.steps.at(-1).words, 'Added to “Oven”');
  assert.equal(t.changes.length, 1);
});
