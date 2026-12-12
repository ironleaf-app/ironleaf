// node --test tests/chat-everyday.test.mjs — the side chat people reach for every day (r34): Ask again asks the question
// again (never the answer it had), a plain task is caught in one step, the hosted reply never hangs and says when it
// was cut off, Undo after a restart says so instead of pretending, "This page" holds for one question, looks run side by
// side with their answers in order, and Stop ends the answer at once even while a tool is still working. Behaviour,
// through the real functions; made-up notes, names and replies only; no model is called.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-chat-everyday-'));
const src = (p) => JSON.stringify(path.join(root, p));
let G; // agent.ts + vault-tools.ts
let P; // providers + the Ironleaf AI client
let C; // the renderer's chat state, its window stubbed
let A; // ai.ts

// The renderer's neighbours the chat state leans on, stood in so the chat's own logic runs in Node.
const STUBS = {
  react: 'export const useSyncExternalStore = (sub, get) => get();',
  'lib/attach': 'export const prepareAttachment = async () => { throw new Error("no files here"); };',
  './docs': 'export const docs = { onRename() {}, text: () => undefined };',
  './fit': 'export const showSide = () => {};',
  './splitFocus': 'export const splitFocusNow = () => ({ split: false });',
  './notebook': 'export const keepThread = () => {}; export const threadOf = () => [];',
  './store': 'export const toasts = []; export const getState = () => ({ settings: { ai: { ready: true } } }); export const showError = (e) => toasts.push(String(e)); export const toast = (w) => toasts.push(w);',
};
const stubPlugin = {
  name: 'renderer-stubs',
  resolveId(source) {
    for (const key of Object.keys(STUBS)) if (source === key || source.endsWith(`/${key.replace(/^\.\//, '')}`) && (key.startsWith('./') ? source.startsWith('./') : true)) return `\0stub:${key}`;
    return null;
  },
  load(id) {
    return id.startsWith('\0stub:') ? STUBS[id.slice(6)] : null;
  },
};

before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = (name, lines) => {
    const file = path.join(work, `${name}.ts`);
    writeFileSync(file, lines.join('\n'));
    return file;
  };
  await build({ input: entry('g', [`export * from ${src('src/main/agent.ts')};`, `export * from ${src('src/shared/vault-tools.ts')};`, `export { runFullTool } from ${src('src/main/agent-full.ts')};`]), platform: 'node', external: ['yaml'], output: { file: path.join(work, 'g.mjs'), format: 'esm' }, logLevel: 'silent' });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  try {
    symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml'), 'junction');
  } catch {}
  await build({ input: entry('p', [`export * as providers from ${src('src/main/providers/index.ts')};`, `export * as client from ${src('src/main/ironleaf-ai/client.ts')};`, `export * as connections from ${src('src/main/providers/connections.ts')};`]), platform: 'node', output: { file: path.join(work, 'p.mjs'), format: 'esm', inlineDynamicImports: true }, logLevel: 'silent' });
  await build({ input: path.join(root, 'src/main/ai.ts'), platform: 'node', external: [/^node:/], output: { file: path.join(work, 'a.mjs'), format: 'esm' }, logLevel: 'silent' });
  await build({ input: entry('c', [`export * from ${src('src/renderer/src/state/chat.ts')};`, `export { toasts } from './store';`]), platform: 'node', plugins: [stubPlugin], output: { file: path.join(work, 'c.mjs'), format: 'esm' }, logLevel: 'silent' });
  G = await import(pathToFileURL(path.join(work, 'g.mjs')).href);
  P = await import(pathToFileURL(path.join(work, 'p.mjs')).href);
  A = await import(pathToFileURL(path.join(work, 'a.mjs')).href);
  C = await loadChat();
});
after(() => rmSync(work, { recursive: true, force: true }));

// ── The chat's window: what each ask sent, answered by the test ───────────────────────────────────────────────────

const sent = [];
const undoCalls = [];
let answer = async () => ({ text: 'An answer.', sources: [] });
let undoReply = async () => ({ ok: true, words: 'Put back.' });
let undoable = async (ids) => ids;
async function loadChat() {
  const kept = new Map();
  globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, String(v)), removeItem: (k) => void kept.delete(k) };
  globalThis.window = {
    nv: {
      ai: {
        chat: async (requestId, turns, options) => (sent.push({ requestId, turns, options }), answer(requestId, turns, options)),
        cancel: async () => undefined,
        undo: async (turnId) => (undoCalls.push(turnId), undoReply(turnId)),
        undoable: (ids) => undoable(ids),
      },
      on: { chatDelta() {}, chatStep() {} },
    },
  };
  return import(pathToFileURL(path.join(work, 'c.mjs')).href);
}
const tick = () => new Promise((r) => setTimeout(r, 0));
const state = () => C.useChat();
function fresh() {
  C.clearChat();
  sent.length = 0;
  undoCalls.length = 0;
  C.toasts.length = 0;
  answer = async () => ({ text: 'An answer.', sources: [] });
  undoReply = async () => ({ ok: true, words: 'Put back.' });
}

// ── 1. Ask again ──────────────────────────────────────────────────────────────────────────────────────────────────

test('Ask again sends the question again, never the answer it already had', async () => {
  fresh();
  await C.sendChat('When does the shed roof go on?', undefined, []);
  assert.equal(state().messages.at(-1).content, 'An answer.');
  await C.retryChat();
  const turns = sent.at(-1).turns;
  assert.equal(turns.at(-1).role, 'user', 'the last turn sent is the question');
  assert.equal(turns.at(-1).content, 'When does the shed roof go on?');
  assert.ok(!turns.some((t) => t.content === 'An answer.'), 'the answer it had stays out of the asking');
  assert.equal(state().messages.filter((m) => m.role === 'assistant').length, 2, 'the first answer keeps its place, the new one joins it');
});

test('Ask again after a follow-up keeps the earlier exchange and asks the latest question', async () => {
  fresh();
  await C.sendChat('What is on the porch list?', undefined, []);
  await C.sendChat('And the gate?', undefined, []);
  await C.retryChat();
  assert.deepEqual(sent.at(-1).turns.map((t) => [t.role, t.content]), [['user', 'What is on the porch list?'], ['assistant', 'An answer.'], ['user', 'And the gate?']]);
  assert.deepEqual(C.turnsUpTo(state().messages, state().messages.find((m) => m.content === 'What is on the porch list?').id).map((t) => t.role), ['user']);
});

test('the main side answers a conversation that ends on the question', async () => {
  const settings = { raw: { model: null } };
  const index = { retrieve: () => [], get: () => undefined, content: () => undefined };
  const seen = [];
  const providers = { effectiveChoice: () => ({ provider: 'x', model: 'y' }), view: () => ({ connections: [] }), stream: async (c, system, messages) => (seen.push(messages), { text: 'Friday.', stopReason: 'stop' }) };
  const ai = new A.AiService(settings, index, providers);
  const r = await ai.chat([{ role: 'user', content: 'When?' }, { role: 'assistant', content: 'Thursday.' }, { role: 'user', content: 'When?' }], () => {}, new AbortController().signal, {});
  assert.equal(r.error, undefined);
  assert.equal(r.text, 'Friday.');
  const wrong = await ai.chat([{ role: 'user', content: 'When?' }, { role: 'assistant', content: 'Thursday.' }], () => {}, new AbortController().signal, {});
  assert.equal(wrong.error, 'Ask a question first.', 'why Ask again had failed: an answer last is no question');
});

// ── 2. A plain task in one step ───────────────────────────────────────────────────────────────────────────────────

test('the side chat can capture a task with no project, and Ironleaf AI has it every round', () => {
  const side = G.catalogueFor('side');
  const capture = side.find((t) => t.name === 'capture');
  assert.ok(capture, 'capture is served to the side chat');
  assert.deepEqual(capture.parameters.properties.kind.enum, ['task', 'note']);
  assert.ok(G.SIDE_EVERYDAY.has('capture') && G.LEAN_CORE.has('capture'));
  const catalogue = { specs: () => side, call: async (name, args) => ({ text: `called ${name} ${JSON.stringify(args)}`, isError: false, changed: [] }) };
  const t = new G.AgentTools({ index: { get: () => undefined }, catalogue }, [], () => {});
  t.lean = [];
  assert.ok(t.offeredTools().some((x) => x.name === 'capture'), 'offered from the first step, no door to open');
  assert.match(G.agentSystem(null, 'today', null, []), /A task with no project [^\n]*capture \(kind task\)/);
});

// ── 3. The hosted reply ───────────────────────────────────────────────────────────────────────────────────────────

/** Ironleaf AI on, answered by `chat` (the service's shape: ok and out, or not ok with words). */
async function hosted(chat) {
  const dir = mkdtempSync(path.join(work, 'prov-'));
  const store = new P.connections.ConnectionStore(dir);
  const keys = new Map();
  const p = new P.providers.ProviderService({ has: (id) => keys.has(id), get: (id) => keys.get(id), set: async (id, k) => void keys.set(id, k), remove: async (id) => void keys.delete(id) }, store);
  await p.start();
  p.useIronleafAi({ available: () => true, view: () => ({ status: 'ready' }), transcribe: async () => ({ error: 'no', code: 'x', plain: true }), chat });
  return p;
}
const lite = { provider: 'ironleaf', model: 'ironleaf-lite' };

test('a hosted reply that goes quiet is ended in plain words, never left hanging', async () => {
  const p = await hosted((req, o) => new Promise((resolve) => o.signal.addEventListener('abort', () => resolve({ ok: false, words: 'Stopped.', code: 'aborted', partial: '' }))));
  p.idleMs = 40;
  const started = Date.now();
  const r = await p.stream(lite, 'sys', [{ role: 'user', text: 'Hello' }], { signal: new AbortController().signal });
  assert.ok(Date.now() - started < 2000);
  assert.equal(r.stopReason, 'error');
  assert.match(r.error, /^Ironleaf AI stopped sending anything, so Ironleaf ended the reply\. Try again\.$/);
});

test('a hosted reply that keeps sending is not cut off by the quiet timer', async () => {
  const p = await hosted(async (req, o) => {
    for (let i = 0; i < 4; i++) {
      await new Promise((r) => setTimeout(r, 25));
      o.onText(`part ${i} `);
    }
    return { ok: true, out: { text: 'part 0 part 1 part 2 part 3 ', done: true, stopReason: 'stop' } };
  });
  p.idleMs = 60;
  const r = await p.stream(lite, 'sys', [{ role: 'user', text: 'Hello' }], { signal: new AbortController().signal });
  assert.equal(r.stopReason, 'stop');
});

test('a hosted reply says when it was cut off at its length, and when it ended part way', async () => {
  const said = await (await hosted(async () => ({ ok: true, out: { text: 'Long…', done: true, stopReason: 'length' } }))).stream(lite, 'sys', [{ role: 'user', text: 'Hi' }], { signal: new AbortController().signal });
  assert.equal(said.stopReason, 'length', 'the cloud said length');
  const used = await (await hosted(async () => ({ ok: true, out: { text: 'Long…', done: true, maxTokens: 50, usage: { inputTokens: 9, outputTokens: 50, credits: 1 } } }))).stream(lite, 'sys', [{ role: 'user', text: 'Hi' }], { signal: new AbortController().signal, maxTokens: 50 });
  assert.equal(used.stopReason, 'length', 'every granted token used');
  const whole = await (await hosted(async () => ({ ok: true, out: { text: 'Short.', done: true } }))).stream(lite, 'sys', [{ role: 'user', text: 'Hi' }], { signal: new AbortController().signal, maxTokens: 50 });
  assert.equal(whole.stopReason, 'stop', 'no stop reason (an older cloud) is a whole answer');
  const broken = await (await hosted(async () => ({ ok: true, out: { text: 'Half', done: false } }))).stream(lite, 'sys', [{ role: 'user', text: 'Hi' }], { signal: new AbortController().signal });
  assert.equal(broken.stopReason, 'error');
  assert.match(broken.error, /stopped part way/);
});

test('the hosted request sends the changing part apart, and nothing the cloud would refuse', async () => {
  let body = null;
  const sse = ['event: start', 'data: {"maxTokens":64}', '', 'event: delta', 'data: {"text":"Hi"}', '', 'event: tool_call', 'data: {"name":"search_notes","args":{"query":"gate"}}', '', 'event: done', 'data: {"remaining":5,"stopReason":"length"}', '', ''].join('\n');
  const client = new P.client.IronleafAiClient({ apiBase: () => 'https://cloud.invalid/api/v1', token: async () => 'made-up', deviceId: () => 'device-1', fetch: async (url, init) => ((body = JSON.parse(init.body)), { ok: true, status: 200, headers: { get: () => null }, text: async () => sse, arrayBuffer: async () => new ArrayBuffer(0), body: null }) });
  const out = await client.chat({ role: 'ironleaf-lite', system: 'Steady rules.', systemTail: 'Today is Friday.', messages: [{ role: 'user', content: 'Q' }, { role: 'assistant', content: '', toolCalls: [{ name: 'search_notes', args: { query: 'gate' } }] }, { role: 'tool', name: 'search_notes', content: 'Nothing.' }], maxTokens: 64, tools: [{ name: 'search_notes', description: 'Search', parameters: { type: 'object' } }] });
  assert.deepEqual(Object.keys(body).sort(), ['maxTokens', 'messages', 'role', 'system', 'systemTail', 'tools']);
  assert.equal(body.system, 'Steady rules.');
  assert.equal(body.systemTail, 'Today is Friday.');
  assert.deepEqual(body.messages[1].toolCalls, [{ name: 'search_notes', args: { query: 'gate' } }], 'no id on a call');
  assert.deepEqual(Object.keys(body.messages[2]).sort(), ['content', 'name', 'role'], 'no id on an answer');
  assert.equal(out.stopReason, 'length');
  assert.equal(out.done, true);
  assert.equal(out.toolCalls[0].name, 'search_notes');
  assert.ok(!('systemTail' in P.client.chatWireBody({ role: 'ironleaf-lite', system: 's', messages: [] })), 'left out when there is none');
});

test('a cloud from before the changing part refuses it once; the tail then goes joined on, the answer still comes', async () => {
  const bodies = [];
  const sse = ['event: delta', 'data: {"text":"Hi"}', '', 'event: done', 'data: {"remaining":5}', '', ''].join('\n');
  const client = new P.client.IronleafAiClient({ apiBase: () => 'https://cloud.invalid/api/v1', token: async () => 'made-up', deviceId: () => 'device-1', fetch: async (url, init) => {
    const b = JSON.parse(init.body);
    bodies.push(b);
    if ('systemTail' in b) return { ok: false, status: 400, headers: { get: () => null }, text: async () => '{"error":"bad_request"}', arrayBuffer: async () => new ArrayBuffer(0), body: null };
    return { ok: true, status: 200, headers: { get: () => null }, text: async () => sse, arrayBuffer: async () => new ArrayBuffer(0), body: null };
  } });
  const ask = { role: 'ironleaf-lite', system: 'Steady rules.', systemTail: 'Today is Friday.', messages: [{ role: 'user', content: 'Q' }] };
  const out = await client.chat(ask);
  assert.equal(out.text, 'Hi');
  assert.equal(bodies.length, 2);
  assert.equal(bodies[1].system, 'Steady rules.\n\nToday is Friday.');
  await client.chat(ask);
  assert.equal(bodies.length, 3, 'the next ask goes the old way at once');
  assert.ok(!('systemTail' in bodies[2]));
});

test('a connected model’s refusals read as what to do, never the raw message', () => {
  const words = (raw) => P.providers.plainProviderError(raw, 'Anthropic');
  assert.equal(words('401 {"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}'), 'The key was refused. Check it in Settings › AI.');
  assert.equal(words('403 Forbidden'), 'The key was refused. Check it in Settings › AI.');
  assert.equal(words('429 rate_limit_error: Number of request tokens has exceeded your per-minute rate limit'), 'Anthropic is busy right now. Try again in a minute.');
  assert.equal(words('529 {"type":"overloaded_error"}'), 'Anthropic is busy right now. Try again in a minute.');
  assert.match(words('400 prompt is too long: 230000 tokens > 200000 maximum'), /^This chat is too long for the model .*Start a new chat\.$/);
  assert.equal(words('404 model: claude-made-up not found'), 'Anthropic doesn’t offer that model. Choose another model in Settings › AI.');
  assert.equal(words('Something unexpected'), 'Something unexpected');
});

// ── 6. Undo after a restart ───────────────────────────────────────────────────────────────────────────────────────

test('Undo the app no longer holds says so, and its button goes; the main side says not ok', async () => {
  fresh();
  answer = async () => ({ text: 'Added it.', sources: [], changes: { turnId: 'turn-1', made: 1, changed: 0, moved: 0, paths: ['Inbox.md'] } });
  await C.sendChat('Add a task to call the plumber', undefined, []);
  undoReply = async () => ({ ok: false, words: 'Those changes can’t be undone any more.' });
  const id = state().messages.at(-1).id;
  await C.undoAnswer(id);
  const m = state().messages.find((x) => x.id === id);
  assert.equal(m.undone, undefined, 'a failed undo is never shown as undone');
  assert.equal(m.undoGone, true, 'its Undo goes');
  assert.ok(C.toasts.includes('Those changes can’t be undone any more.'), 'and a toast says why');
  await C.undoAnswer(id);
  assert.equal(undoCalls.length, 1, 'not asked again');
  const ai = new A.AiService({ raw: {} }, {}, { effectiveChoice: () => null, view: () => ({ connections: [] }), stream: async () => ({ text: '', stopReason: 'stop' }) });
  ai.agentHost = {};
  const r = await ai.undo('turn-from-before');
  assert.equal(r.ok, false);
  assert.match(r.words, /can’t be undone any more/);
  assert.deepEqual(ai.undoable(['turn-from-before']), []);
});

test('a chat brought back hides Undo for answers the app no longer holds', async () => {
  fresh();
  answer = async (requestId) => ({ text: 'Done.', sources: [], changes: { turnId: `t-${requestId}`, made: 1, changed: 0, moved: 0, paths: ['A.md'] } });
  await C.sendChat('Make a note about the fence', undefined, []);
  await C.sendChat('And one about the gate', undefined, []);
  const [first, second] = state().messages.filter((m) => m.changes);
  const pastId = state().id;
  C.clearChat();
  undoable = async (ids) => ids.filter((x) => x === second.changes.turnId);
  C.openPastChat(pastId);
  await tick();
  await tick();
  const back = state().messages.filter((m) => m.changes);
  assert.equal(back.find((m) => m.id === first.id).undoGone, true, 'gone: Ironleaf no longer holds it');
  assert.equal(back.find((m) => m.id === second.id).undoGone, undefined, 'still held: Undo stays');
  undoable = async (ids) => ids;
});

// ── 7. "This page" for one question ───────────────────────────────────────────────────────────────────────────────

test('an Ask from a page is about that page for one question, then about all notes again', async () => {
  fresh();
  C.askInChat('Summarise this', 'Projects/Shed.md');
  await tick();
  await tick();
  assert.equal(sent.at(-1).options.scope, 'note');
  assert.equal(sent.at(-1).options.note, 'Projects/Shed.md');
  assert.equal(state().scope, 'all', 'the scope is spent');
  await C.sendChat('What else is due this week?', 'Projects/Shed.md', []);
  assert.equal(sent.at(-1).options.scope, 'all', 'the next question carries no page');
  C.setChatScope('note');
  await C.sendChat('And here?', 'Projects/Shed.md', []);
  await C.sendChat('And again?', 'Projects/Shed.md', []);
  assert.equal(sent.at(-1).options.scope, 'note', 'chosen by the person, it stays');
  C.setChatScope('all');
});

// ── 5. Stop ───────────────────────────────────────────────────────────────────────────────────────────────────────

test('Stop settles the answer at once; the late result brings only its changes', async () => {
  fresh();
  let land;
  answer = () => new Promise((r) => (land = r));
  const asking = C.sendChat('Tidy the porch notes', undefined, []);
  await tick();
  C.stopChat();
  const settled = state().messages.at(-1);
  assert.equal(settled.pending, false);
  assert.equal(settled.error, 'Stopped.');
  assert.equal(state().requestId, null, 'free to ask again straight away');
  land({ text: 'Late words that should not show.', sources: [], changes: { turnId: 'late', made: 0, changed: 1, moved: 0, paths: ['Porch.md'] } });
  await asking;
  const after = state().messages.at(-1);
  assert.equal(after.content, '', 'the late words are left out');
  assert.equal(after.changes.turnId, 'late', 'what it changed keeps its Undo');
});

// ── 10 and 5. The loop: looks side by side, Stop during a long tool ───────────────────────────────────────────────

/** A stand-in for the tools: reads take `ms` each; a write notes when it began. */
function fakeTools(opts = {}) {
  const log = [];
  let running = 0;
  let most = 0;
  return {
    log,
    most: () => most,
    changes: [],
    suggested: new Map(),
    jobs: [],
    steps: [],
    lean: null,
    record() {},
    madeLinks: () => [],
    mostLooked: () => null,
    readOnly: (name) => name.startsWith('read'),
    async run(call) {
      running++;
      most = Math.max(most, running);
      log.push(`start ${call.id}`);
      await new Promise((r) => setTimeout(r, opts.ms?.[call.id] ?? 20));
      running--;
      log.push(`end ${call.id}`);
      return { text: `answer ${call.id}`, looked: call.id };
    },
  };
}

test('looks in one step run side by side, a change waits its turn, and the answers go back in order', async () => {
  const tools = fakeTools({ ms: { a: 60, b: 10 } });
  let round = 0;
  let second = null;
  const run = await G.runAgent({
    messages: [{ role: 'user', text: 'Compare the two plans' }],
    tools,
    signal: new AbortController().signal,
    onText() {},
    onStep() {},
    stream: async (messages) => {
      round++;
      if (round === 1) return { text: '', stopReason: 'stop', toolCalls: [{ id: 'a', name: 'read_note', arguments: '{}' }, { id: 'b', name: 'read_note', arguments: '{}' }, { id: 'w', name: 'edit_note', arguments: '{}' }, { id: 'c', name: 'read_note', arguments: '{}' }] };
      second = messages;
      return { text: 'Both read.', stopReason: 'stop' };
    },
  });
  assert.equal(run.text, 'Both read.');
  assert.equal(tools.most(), 2, 'the two looks ran together');
  assert.ok(tools.log.indexOf('start w') > tools.log.indexOf('end a') && tools.log.indexOf('start w') > tools.log.indexOf('end b'), 'the change waited for the looks before it');
  assert.ok(tools.log.indexOf('start c') > tools.log.indexOf('end w'), 'a look after the change waits for it');
  assert.deepEqual(second.filter((m) => m.role === 'tool').map((m) => [m.callId, m.text]), [['a', 'answer a'], ['b', 'answer b'], ['w', 'answer w'], ['c', 'answer c']], 'answers in the order of the calls');
});

test('Stop ends the answer at once while a long tool is still working', async () => {
  const tools = fakeTools({ ms: { slow: 5000 } });
  const ctl = new AbortController();
  setTimeout(() => ctl.abort(), 30);
  const started = Date.now();
  const run = await G.runAgent({
    messages: [{ role: 'user', text: 'Read the big report' }],
    tools,
    signal: ctl.signal,
    onText() {},
    onStep() {},
    stream: async () => ({ text: '', stopReason: 'stop', toolCalls: [{ id: 'slow', name: 'read_note', arguments: '{}' }] }),
  });
  assert.ok(Date.now() - started < 1000, `stopped in ${Date.now() - started} ms`);
  assert.equal(run.stopReason, 'aborted');
  assert.equal(run.error, 'Stopped.');
});

test('a tool asked to run after Stop does nothing', async () => {
  const ctl = new AbortController();
  ctl.abort();
  const t = new G.AgentTools({ index: { get: () => undefined } }, [], () => {});
  const r = await t.run({ id: '1', name: 'search_notes', arguments: '{"query":"gate"}' }, ctl.signal);
  assert.equal(r.text, 'Stopped.');
});

// ── 11 to 13. The instructions ────────────────────────────────────────────────────────────────────────────────────

test('the instructions: steady part first, the day last; no dates, tickets or one-off examples; Ironleaf AI knows itself', () => {
  const a = G.agentSystemParts('Atlas 2.0', 'Friday 11 December 2026 (2026-12-11), 9:05 am', null, []);
  const b = G.agentSystemParts('Atlas 2.0', 'Saturday 12 December 2026 (2026-12-12), 4:40 pm', 'Gate', ['C:\\Work']);
  assert.equal(a.stable, b.stable, 'the steady part never changes with the day or what is open');
  assert.match(b.tail, /^Today is Saturday 12 December 2026/);
  for (const bad of [/\((?:\d{1,2} [A-Z][a-z]{2} 20\d\d)\)/, /\(t\d{3}/, /Wave \d/, /8\.0 one chart kit/, /Garden_Planting_Plan/, /Cafe_Opening_Checklist/, /HarbourSt/]) assert.doesNotMatch(a.stable, bad);
  assert.match(G.agentSystem('Ironleaf AI · Lite', 'today', null, []), /You are running on Ironleaf AI, the AI that comes with Ironleaf\./);
  assert.doesNotMatch(G.agentSystem('Ironleaf AI · Lite', 'today', null, []), /the model the person connected/);
  assert.match(G.agentSystem('Atlas 2.0', 'today', null, []), /Atlas 2\.0, the model the person connected/);
});

test('Ironleaf AI keeps fewer old tool answers whole', () => {
  const msgs = Array.from({ length: 6 }, (_, i) => ({ role: 'tool', callId: String(i), name: 'read_note', text: 'x'.repeat(5000) }));
  assert.equal(G.trimOld(msgs).filter((m) => m.text.length === 5000).length, 6, 'other models: ten kept whole');
  assert.equal(G.trimOld(msgs, 4).filter((m) => m.text.length === 5000).length, 4);
});

test('told go, it never hands the go back: a go-ahead is known, and so is an answer asking again', () => {
  for (const go of ['go do it', 'go', 'Yes', 'ok go ahead', 'do it', 'make the changes', 'yes please', 'go..']) assert.equal(G.saysGo(go), true, go);
  for (const not of ['go check the av dashboard and find ways to improve it', 'what is due today?', 'do I have a meeting on Friday?']) assert.equal(G.saysGo(not), false, not);
  // A follow-up that acts on the last answer goes to the tools, never the quick answer (12 Dec 2026 bench).
  for (const f of ['go', 'do the first two', 'ok fix those', 'apply them', 'yes, merge them']) assert.equal(G.followsUp(f), true, f);
  for (const not of ['do I have a meeting on Friday?', 'what is the budget for the hall?', 'hotel rooms for the trip']) assert.equal(G.followsUp(not), false, not);
  assert.equal(G.asksAgain('Otherwise say go and I\'ll create a new canvas called "AV Dashboard" with those cards.'), true);
  assert.equal(G.asksAgain('If you have the AV canvas open somewhere, tell me its name or where it\'s saved.'), true);
  assert.equal(G.asksAgain('Done: the canvas now has a headline card and a This week card.'), false);
});

test('a canvas named loosely is found: the project canvas without its area folder, a dashboard by its name', async () => {
  const files = new Map([
    ['Work/Projects/Harbour Fit-out/Harbour Fit-out.canvas', JSON.stringify({ nodes: [{ id: 'a', type: 'text', text: '**Status**\nOn track', x: 0, y: 0, width: 300, height: 120 }], edges: [] })],
    ['Dashboards/Harbour Status.canvas', JSON.stringify({ nodes: [], edges: [] })],
    ['Dashboards/Money in and out.canvas', JSON.stringify({ nodes: [], edges: [] })],
  ]);
  const host = { readText: async (rel) => { if (!files.has(rel)) throw new Error('missing'); return files.get(rel); }, writeText: async (rel, t) => { files.set(rel, t); } };
  const kit = { host, canvases: async () => [...files.keys()], cleanPath: (p) => String(p).replace(/^\/+/, '') };
  const got = await G.runFullTool(kit, 'canvas_get', { canvas: 'Projects/Harbour Fit-out/Harbour Fit-out.canvas' });
  assert.match(got.text, /Work\/Projects\/Harbour Fit-out\/Harbour Fit-out\.canvas/);
  assert.match(got.text, /On track/);
  const dash = await G.runFullTool(kit, 'canvas_get', { canvas: 'harbour status.canvas' });
  assert.match(dash.text, /Dashboards\/Harbour Status\.canvas/);
  await assert.rejects(G.runFullTool(kit, 'canvas_get', { canvas: 'Projects/Harbour/Harbour board.canvas' }), /Harbour Fit-out\.canvas|Harbour Status\.canvas/, 'a near miss names the real ones');
  await assert.rejects(G.runFullTool(kit, 'canvas_get', { canvas: 'Garden.canvas' }), /none with that name\. Make one with canvas_create/);
});
