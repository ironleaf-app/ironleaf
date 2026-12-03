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
const names = (list) => list.map((t) => t.name);

test('the everyday set always offers note_to_pdf, web and memory', () => {
  const t = tools({ catalogue: fakeCatalogue(), web: {}, memory: {} });
  const offered = names(t.offeredTools());
  for (const name of ['note_to_pdf', 'web_search', 'web_read', 'remember', 'forget', 'more_tools']) assert.ok(offered.includes(name), `${name} is offered every round`);
});

test('the offered web tools follow the host app’s web-search switch', () => {
  // Merged with c3 item 2: offeredTools keeps the landed webToolsOffered
  // gating, so no web tool is sent while the switch is off.
  const off = names(tools({ catalogue: fakeCatalogue(), web: {}, webSearchOff: () => true }).offeredTools());
  assert.ok(!off.includes('web_search') && !off.includes('web_read'), 'no web tool is offered while switched off');
  const on = names(tools({ catalogue: fakeCatalogue(), web: {}, webSearchOff: () => false }).offeredTools());
  assert.ok(on.includes('web_search') && on.includes('web_read'), 'both web tools are offered while switched on');
  const older = names(tools({ catalogue: fakeCatalogue(), web: {} }).offeredTools());
  assert.ok(older.includes('web_search') && older.includes('web_read'), 'an older host app with no signal still gets both');
});

test('a rarely used catalogue tool is reached end to end through the door', async () => {
  const seen = [];
  const steps = [];
  const t = tools({ catalogue: fakeCatalogue(sideSpecs(), seen) }, (s) => steps.push(s));
  assert.ok(!names(t.offeredTools()).includes('canvas_create'), 'canvas_create is not sent every turn');
  const opened = await t.run({ id: '1', name: 'more_tools', arguments: '{}' });
  assert.equal(opened.isError, undefined);
  assert.ok(opened.text.includes('canvas_create'), 'the door names what opened');
  assert.ok(
    steps.some((s) => s.words === 'Opened more tools'),
    'the person sees one plain step line',
  );
  assert.ok(names(t.offeredTools()).includes('canvas_create'), 'the rare tool is offered from the next round');
  const answer = await t.run({ id: '2', name: 'canvas_create', arguments: '{"path":"Boards/Launch plan.canvas"}' });
  assert.equal(answer.isError, undefined);
  assert.deepEqual(seen, [['canvas_create', { path: 'Boards/Launch plan.canvas' }]], 'the call went through the real catalogue caller');
});

test('the everyday list stays under budget', () => {
  const t = tools({ catalogue: fakeCatalogue(), web: {}, memory: {} });
  const offered = t.offeredTools();
  const wire = JSON.stringify(offered.map((s) => ({ name: s.name, description: s.description, parameters: s.parameters })));
  assert.ok(offered.length <= 70, `${offered.length} tools offered (budget 70)`);
  assert.ok(wire.length <= 60000, `${wire.length} chars sent (budget 60000)`);
});

test('suggest-mode read-only narrowing still holds, door included', async () => {
  // ai.ts narrows the catalogue to its looks while the person approves each
  // change first; the door and the offered list read those same specs.
  const looks = sideSpecs().filter((t) => t.readOnly);
  assert.ok(looks.length < sideSpecs().length, 'the fixture narrows something');
  const t = tools({ catalogue: fakeCatalogue(looks) });
  const offered = names(t.offeredTools());
  assert.ok(!offered.includes('canvas_create'), 'a write stays unoffered in suggest mode');
  assert.ok(offered.includes('today_get'), 'an everyday look stays offered in suggest mode');
  assert.ok(!offered.includes('canvas_get'), 'a rare look waits for the door in suggest mode');
  const opened = await t.run({ id: '1', name: 'more_tools', arguments: '{}' });
  assert.ok(!opened.text.includes('canvas_create'), 'the door lists no write in suggest mode');
  assert.ok(opened.text.includes('canvas_get'), 'the door lists the looks in suggest mode');
  const after = names(t.offeredTools());
  assert.ok(!after.includes('canvas_create'), 'opening the door adds no write in suggest mode');
  assert.ok(after.includes('canvas_get'), 'opening the door adds the looks in suggest mode');
});

test('the chat guide uses the current tools, including its own aliases and approval mode', async () => {
  const guide = async (host, query) => {
    const chat = tools(host);
    assert.ok(names(chat.offeredTools()).includes('ironleaf_guide'));
    return JSON.parse((await chat.run({ id: 'guide', name: 'ironleaf_guide', arguments: JSON.stringify({ query }) })).text);
  };
  const editing = { catalogue: fakeCatalogue(sideSpecs()) };
  const dashboard = await guide(editing, 'dashboard-create');
  assert.ok(dashboard.tools.some((tool) => tool.name === 'dashboard_create'));
  assert.ok((await guide(editing, 'note_read')).tools.some((tool) => tool.name === 'read_note'));
  const review = {
    catalogue: fakeCatalogue(sideSpecs().filter((tool) => tool.readOnly)),
    suggest: { on: () => true },
  };
  const reviewed = await guide(review, 'dashboard');
  assert.ok(reviewed.features.some((feature) => feature.id === 'dashboard-builder'));
  assert.ok(reviewed.tools.some((tool) => tool.name === 'canvas_get'));
  assert.ok(!reviewed.tools.some((tool) => tool.name === 'dashboard_create'));
  assert.match(reviewed.usage, /Ask before changes is on/);
});

test('a call of a known tool runs whether the door opened or not', async () => {
  const seen = [];
  const t = tools({ catalogue: fakeCatalogue(sideSpecs(), seen) });
  const answer = await t.run({ id: '1', name: 'canvas_create', arguments: '{"path":"Boards/Launch plan.canvas"}' });
  assert.equal(answer.isError, undefined);
  assert.deepEqual(seen, [['canvas_create', { path: 'Boards/Launch plan.canvas' }]]);
});

test('a reviewable catalogue action prepares a review without calling the writer', async () => {
  const spec = sideSpecs().find((tool) => tool.name === 'dashboard_create');
  const args = { name: 'Workshop overview', sources: [{ kind: 'project', value: 'Workshop' }] };
  const review = { id: 'review', title: spec.title, root: '/test-library', fields: [] };
  const catalogue = {
    specs: () => [{ ...spec, review: true }],
    prepare: (tool, proposed) => {
      assert.equal(tool.name, spec.name);
      assert.deepEqual(proposed, args);
      return review;
    },
    call: () => assert.fail('The write requires the person to apply the review'),
  };
  const t = tools({ catalogue });
  const answer = await t.run({ id: 'board', name: spec.name, arguments: JSON.stringify(args) });
  assert.equal(answer.isError, undefined);
  assert.equal(answer.wrote, undefined);
  assert.match(answer.text, /review and apply it/);
  assert.deepEqual(t.steps.at(-1).catalogueReview, review);
  assert.deepEqual(t.changes, []);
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
  assert.equal(await M.undoChanges(host, t.changes), 'Undone: 1 change.');
  assert.deepEqual(undone, [{ change: file, root: library }]);
});

test("the host app's served tools open through the door, never every turn", async () => {
  const t = tools({ catalogue: fakeCatalogue() });
  assert.ok(!names(t.offeredTools()).includes('neuralvault_view'), 'served views are not sent every turn');
  await t.run({ id: '1', name: 'more_tools', arguments: '{}' });
  assert.ok(names(t.offeredTools()).includes('neuralvault_view'), 'served views open with the door');
});

test('all enabled pack actions are reachable in pages and suggest mode also guards a direct write', async () => {
  const defs = Array.from({ length: 32 }, (_, i) => ({ module: 'meetings', name: 'meeting_action_' + i, title: 'Meeting action ' + i, description: 'Meeting register', step: 'Checked the meeting register', input: {}, readOnly: i !== 31 }));
  const seen = [];
  const modules = { specs: () => defs, call: async name => { seen.push(name); return 'Completed'; } };
  const t = tools({ modules });
  assert.ok(names(t.offeredTools()).includes('find_pack_actions'));
  const reached = new Set();
  let offset = 0;
  do {
    const result = await t.run({ id: String(offset), name: 'find_pack_actions', arguments: JSON.stringify({ query: 'meetings', offset }) });
    const page = JSON.parse(result.text);
    for (const action of page.actions) { assert.ok(names(t.offeredTools()).includes(action.name)); reached.add(action.name); }
    offset = page.nextOffset;
  } while (offset !== null);
  assert.equal(reached.size, defs.length);
  await t.run({ id: 'work', name: defs[31].name, arguments: '{}' });
  const guarded = tools({ modules, suggest: { on: () => true } });
  const refused = await guarded.run({ id: 'held', name: defs[31].name, arguments: '{}' });
  assert.match(refused.text, /for review/);
  assert.equal(refused.wrote, undefined);
  assert.deepEqual(guarded.steps.at(-1).packAction, { name: defs[31].name, args: {} });
  assert.deepEqual(seen, [defs[31].name]);
});

test('a bank import with no named local file prepares a file chooser', async () => {
  const def = { module: 'finance', name: 'finance_csv_import', title: 'Import bank transactions', input: { file: {}, account: {} }, readOnly: false };
  const t = tools({ modules: { specs: () => [def], call: () => assert.fail('approval must come first') } });
  const result = await t.run({ id: 'file', name: def.name, arguments: JSON.stringify({ file: 'unnamed.csv', account: 'Everyday' }) });
  assert.equal(result.wrote, undefined);
  assert.deepEqual(t.steps.at(-1).packAction, { name: def.name, args: { account: 'Everyday' } });
});
