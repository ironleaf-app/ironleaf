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

// Ironleaf AI (11 Dec 2026): the person pays for what is sent, so a question is sent what most questions need and a
// bigger job opens its own tools (with how it is done). Every other model keeps the whole everyday set.
const lean = (host = {}) => Object.assign(tools({ catalogue: fakeCatalogue(), web: {}, memory: {}, ...host }), { lean: [] });

test('Ironleaf AI: a question is sent the few tools most questions need', () => {
  const t = lean();
  const offered = t.offeredTools();
  for (const name of ['search_notes', 'read_note', 'edit_note', 'set_reminder', 'today_get', 'web_search', 'remember', 'more_tools']) assert.ok(names(offered).includes(name), name);
  for (const name of ['save_project', 'office_make', 'edit_project_file']) assert.ok(!names(offered).includes(name), `${name} waits`);
  const chars = JSON.stringify(offered).length;
  assert.ok(chars <= 24000, `${chars} chars sent (budget 24000)`);
  assert.deepEqual(M.LEAN_MORE.parameters.required, ['job']);
});

test('Ironleaf AI: opening a job adds its tools at the end, says how it is done, and only once', async () => {
  const t = lean();
  M.agentSystem('Ironleaf AI', 'today', null, [], '', '', null, '', t.lean);
  const before = names(t.offeredTools());
  const opened = await t.run({ id: '1', name: 'more_tools', arguments: '{"job":"documents"}' });
  assert.match(opened.text, /office_make/);
  assert.match(opened.text, /How it is done:[\s\S]*office_make makes it at once/);
  const after = names(t.offeredTools());
  assert.deepEqual(after.slice(0, before.length), before, 'the opening never moves');
  assert.ok(after.includes('design_document') && !after.includes('save_project'));
  await t.run({ id: '2', name: 'more_tools', arguments: '{"job":"everything"}' });
  assert.ok(names(t.offeredTools()).includes('canvas_create') && names(t.offeredTools()).includes('save_project'));
});

test('Ironleaf AI: every everyday tool is sent at once or by a named job, and every job opens something', () => {
  const t = tools({ catalogue: fakeCatalogue([...M.catalogueFor('side')]), web: {}, memory: {} });
  const named = new Set([...M.LEAN_CORE, 'more_tools', ...Object.values(M.LEAN_GROUPS).flatMap((g) => g.tools)]);
  assert.deepEqual(names(t.offeredTools()).filter((n) => !named.has(n)), []);
  const all = new Set([...names(t.offeredTools()), 'find_pack_actions']);
  assert.deepEqual([...named].filter((n) => !all.has(n)), [], 'no name is mistyped');
  for (const [g, { what }] of Object.entries(M.LEAN_GROUPS)) assert.ok(M.LEAN_MORE.description.includes(`${g}: ${what}`));
});

test('Ironleaf AI: approval mode and the web switch still hold, jobs included', async () => {
  const t = lean({ catalogue: fakeCatalogue(sideSpecs().filter((x) => x.readOnly)), webSearchOff: () => true });
  await t.run({ id: '1', name: 'more_tools', arguments: '{"job":"boards"}' });
  const offered = names(t.offeredTools());
  assert.ok(offered.includes('canvas_get') && !offered.includes('canvas_create') && !offered.includes('web_search'));
});

test('Ironleaf AI: the instructions open the same for every question, with what changes last', () => {
  const a = M.agentSystem('Ironleaf AI', 'Thursday', null, [], '', '', null, '', []);
  const b = M.agentSystem('Ironleaf AI', 'Friday', 'Hub', ['C:\\Work'], 'The open note is a project.', 'Person', null, 'Skills', []);
  // The vault's own note types and skills are steady too (they don't change from question to question): they come
  // before the day, after the same opening.
  assert.ok(b.startsWith(a.slice(0, a.indexOf('Today is')).trimEnd()), 'the same opening');
  assert.ok(b.indexOf('Today is') > b.indexOf('Skills'), 'what changes from question to question goes last');
  for (const w of ['Today is Friday', '"Hub" open', 'C:\\Work', 'The open note is a project.', 'Person', 'Skills']) assert.ok(b.includes(w), w);
  const full = M.agentSystem('Ironleaf AI', 'Friday', null, []);
  assert.ok(a.length < full.length * 0.65);
});

test('Ironleaf AI: a request that plainly names its job has the tools from the start; a question doesn’t', () => {
  const offered = (words) => {
    const t = lean();
    M.agentSystem('Ironleaf AI', 'today', null, [], '', '', null, '', t.lean);
    const how = t.openFor(words);
    return { how, names: names(t.offeredTools()) };
  };
  const project = offered('Set up a new project called Deck repair');
  assert.ok(project.names.includes('save_project') && /save_project/.test(project.how));
  assert.ok(offered('Write a one page Word document about the shed').names.includes('office_make'));
  assert.ok(offered('Clear it out and keep it as a template').names.includes('make_template'));
  for (const q of ['What is on today?', 'What did I decide about the shed?', 'Remind me on Friday to order flour', 'What is next on the Garden project?', 'Add "buy a padlock" as a next step in the Garden shed project']) assert.equal(offered(q).how, '', q);
  assert.equal(tools({ catalogue: fakeCatalogue() }).openFor('Set up a new project'), '', 'other models: nothing changes');
});

test('Ironleaf AI: a request to do something is told from a question', () => {
  for (const w of ['Remind me on Friday to order flour', 'Can you make a note about the fridge?', 'ok, add it to the list', 'Please turn this into a PDF', 'Thanks, and move it to Home', 'I like my coffee with oat milk', 'Set up a project called Fence']) assert.ok(M.asksForJob(w), w);
  for (const w of ['What is on today?', 'When did we make the deck?', 'How do I word an email?', 'Who set the date?', 'hello', 'Did Sam remember the keys?', 'Summarise the plumber note']) assert.ok(!M.asksForJob(w), w);
  for (const w of ['I’ve added it.', 'Done.', 'I have set a reminder.', 'I’ll remind you on Friday.']) assert.ok(M.claimsWork(w), w);
  for (const w of ['The deck is done.', 'You set it for Friday in [[Deck]].', 'May 2027, from [[Kitchen]].']) assert.ok(!M.claimsWork(w), w);
  for (const w of ['I don’t have that in your notes.', 'There is no mention of a dentist.', 'I couldn’t find it.']) assert.ok(M.saysNotFound(w), w);
  for (const w of ['The council number is KX-2047.', 'We chose Harbour, not Northside.']) assert.ok(!M.saysNotFound(w), w);
});

test('Ironleaf AI: a question going round in circles stops, and still answers', async () => {
  const t = lean();
  let n = 0;
  const run = await M.runAgent({ messages: [{ role: 'user', text: 'How many projects?' }], tools: t, limits: M.leanLimits('How many projects?'), signal: new AbortController().signal, onText: () => {}, onStep: () => {},
    stream: async (msgs, onText, o) => {
      n++;
      if (o?.tools === false) return { text: 'Two projects.', stopReason: 'stop' };
      return { text: '', stopReason: 'stop', toolCalls: [{ id: String(n), name: 'projects_list', arguments: JSON.stringify({ try: n }) }] };
    } });
  assert.equal(run.text, 'Two projects.');
  assert.ok(n <= 9, `${n} trips`);
  assert.ok(M.leanLimits('Set up three projects').steps >= 30, 'a real job has room');
});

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

test('an answer that says it is done when nothing was is sent back once', async () => {
  const run = async (asked, texts) => {
    const t = tools({ catalogue: fakeCatalogue(sideSpecs()) });
    const told = [];
    const r = await M.runAgent({ asked, messages: [{ role: 'user', text: asked }], tools: t, signal: new AbortController().signal, onText: () => {}, onStep: () => {},
      stream: async (msgs) => { told.push(msgs.at(-1).text); return { text: texts.shift(), stopReason: 'stop' }; } });
    return { r, told };
  };
  const job = await run('make the dashboard better', ['I’ve enhanced the dashboard with more detail.', 'That isn’t done: I couldn’t open the dashboard.']);
  assert.match(job.told[1], /nothing has been made or changed/);
  assert.match(job.r.text, /isn’t done/);
  const question = await run('what did you change?', ['I’ve added two cards to it.']);
  assert.equal(question.told.length, 1, 'a question about earlier work is left alone');
});
