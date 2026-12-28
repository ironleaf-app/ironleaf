// node --test tests/ai-model-facts.test.mjs : what is known of a model (src/main/providers/facts.ts and pi-model.ts). How
// much it holds and writes, how it thinks, what it sees and costs come from the model library's own table and our few
// rows beside it, then from the provider's list, and only then from a guess. Nothing reaches a real service.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { answer, connection, loadModels, wire } from './ai-models-load.mjs';

const root = path.join(import.meta.dirname, '..');
let M;
let P;
before(async () => {
  M = await loadModels();
  P = M.P;
});
after(() => M.close());

const conn = (c) => P.toConnection(connection(c));
/** What is known of a model, with its service's table read. */
const known = async (c, id) => {
  const it = conn({ id: 'c', models: [id], ...c });
  return P.knownModel(it, typeof id === 'string' ? id : id.id, await P.readTable(it));
};
const claude = { kind: 'anthropic' };
const openrouter = { kind: 'custom', baseURL: 'https://openrouter.ai/api/v1' };

test('a model’s size, answer length, sight and price come from the library’s table', async () => {
  const opus = await known(claude, 'claude-opus-5-5');
  assert.deepEqual([opus.model.contextWindow, opus.model.maxTokens, opus.model.input, opus.sized], [1_000_000, 128_000, ['text', 'image'], true]);
  assert.deepEqual([opus.priced, opus.model.cost.input, opus.model.cost.output], [true, 4, 20]);
  assert.equal(opus.model.name, 'Claude Opus 5.5', 'and its name, when the person gave it none');
  assert.equal((await known(claude, 'claude-haiku-4-5')).model.name, 'Claude Haiku 4.5', 'an older one isn’t called the latest');

  const gpt = await known({ kind: 'openai' }, 'gpt-5.4-mini');
  assert.deepEqual([gpt.model.contextWindow, gpt.model.maxTokens, gpt.levels], [400_000, 128_000, ['off', 'low', 'medium', 'high', 'xhigh']]);
  const gemini = await known({ kind: 'google' }, 'gemini-3.5-flash');
  assert.deepEqual([gemini.model.contextWindow, gemini.model.maxTokens, gemini.levels], [1_048_576, 65_536, ['minimal', 'low', 'medium', 'high']]);
  assert.ok(!(await known({ kind: 'google' }, 'gemini-2.5-pro')).levels.includes('off'), 'Gemini 2.5 Pro always thinks');

  // An OpenAI-compatible address goes by whose it is, not by a guess of 32,768.
  const free = await known(openrouter, 'google/gemini-3.5-flash');
  assert.deepEqual([free.model.contextWindow, free.sized, free.model.input], [1_048_576, true, ['text', 'image']]);
  const groq = await known({ kind: 'custom', baseURL: 'https://api.groq.com/openai/v1' }, 'openai/gpt-oss-120b');
  assert.ok(groq.model.contextWindow > 100_000 && groq.sized, String(groq.model.contextWindow));
  assert.deepEqual(groq.levels, ['low', 'medium', 'high']);
  // OpenRouter's rows for Claude are for Claude's own way of asking: the size and the levels hold, its flags don't.
  const through = await known(openrouter, 'anthropic/claude-opus-5.5');
  assert.deepEqual([through.model.contextWindow, through.model.api, through.model.compat], [1_000_000, 'openai-completions', undefined]);
  assert.deepEqual(through.levels, ['low', 'medium', 'high', 'xhigh', 'max']);
});

test('the current Claude models the table lacks are here, with their earlier thinking protected', async () => {
  for (const [id, input, output, usual] of [['claude-sonnet-5-5', 2, 10, 'high'], ['claude-haiku-5-5', 0.1, 0.5, 'medium'], ['claude-fable-5-2', 8, 40, 'high'], ['claude-mythos-5-2', 8, 40, 'high'], ['claude-mythos-5-1', 10, 50, 'high'], ['claude-mythos-5', 10, 50, 'high'], ['claude-opus-5-5', 4, 20, 'medium'], ['claude-fable-5-1', 10, 50, 'high']]) {
    const k = await known(claude, id);
    assert.deepEqual([k.sized, k.priced, k.model.contextWindow, k.model.maxTokens, k.model.cost.input, k.model.cost.output, k.usual], [true, true, 1_000_000, 128_000, input, output, usual], id);
    assert.deepEqual(k.levels, ['low', 'medium', 'high', 'xhigh', 'max'], id);
    assert.equal(k.model.compat.supportsMidConvoSystemMessages, true, id);
    assert.equal(k.model.compat.supportsMidConvoEffort ?? false, id !== 'claude-mythos-5', id);
  }
  // On the wire: thinking that no longer fits is left out by Claude, not refused, and the usual level is said (the
  // library would say "high" for every one of them).
  const service = await M.service([{ id: 'c', ...claude, models: ['claude-haiku-5-5', 'claude-fable-5'] }]);
  const tools = [{ name: 'read_note', description: 'Reads a note.', parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } }];
  const ask = (model) => service.stream({ provider: 'c', model }, 'Be brief.', [{ role: 'user', text: 'Hello' }], { signal: AbortSignal.timeout(5000), tools });
  const { result, seen } = await wire(answer({ text: 'Hi' }), () => ask('claude-haiku-5-5'));
  assert.equal(result.text, 'Hi', result.error);
  assert.deepEqual(seen[0].body.thinking.block_binding, { prefix_mismatch_behavior: 'drop_block' });
  assert.equal(seen[0].body.messages.at(-1).output_config.effort, 'medium');
  assert.match(seen[0].headers['anthropic-beta'], /thinking-binding-controls/);
  // The tools are the ones offered, with nothing hidden among them, and no other model answers in its place.
  assert.deepEqual(seen[0].body.tools.map((t) => t.name), ['read_note']);
  assert.doesNotMatch(seen[0].headers['anthropic-beta'], /tool-changes/);
  const older = await wire(answer({ text: 'Hi' }), () => ask('claude-fable-5'));
  assert.equal(older.seen[0].body.fallbacks, undefined);
  service.stop();
});

test('what the person set comes first, then the table, then the provider’s list, then a guess', async () => {
  const listed = { contextWindow: 900_000, maxTokens: 90_000, images: false };
  const set = await known(claude, { id: 'claude-opus-5-5', contextWindow: 50_000, maxTokens: 2000, input: ['text'], listed });
  assert.deepEqual([set.model.contextWindow, set.model.maxTokens, set.model.input], [50_000, 2000, ['text']]);
  const table = await known(claude, { id: 'claude-opus-5-5', listed });
  assert.deepEqual([table.model.contextWindow, table.model.maxTokens, table.model.input], [1_000_000, 128_000, ['text', 'image']]);
  const list = await known(claude, { id: 'claude-opus-7', listed });
  assert.deepEqual([list.model.contextWindow, list.model.maxTokens, list.model.input, list.sized, list.priced], [900_000, 90_000, ['text'], true, false]);
  const guess = await known(claude, 'claude-opus-7');
  assert.deepEqual([guess.model.contextWindow, guess.model.maxTokens, guess.sized, guess.thinks], [200_000, 64_000, false, true]);
  // Near, not exact: a free copy may hold less than the one it is named after, and costs something else.
  const near = await known(openrouter, { id: 'openai/gpt-5.4:nitro', listed: { contextWindow: 64_000 } });
  assert.deepEqual([near.model.contextWindow, near.priced, near.model.maxTokens > 8192], [64_000, false, true]);
  assert.equal((await known(claude, 'claude-opus-5-5-20261101')).priced, true, 'a dated Claude is the same Claude');
  assert.equal((await known(openrouter, 'nobody/unheard-of')).sized, false);
});

test('a Claude newer than the table goes by Claude’s own list: how it thinks, and nothing guessed', async () => {
  const service = await M.service([{ id: 'c', ...claude, models: [] }]);
  const can = (v) => ({ supported: v });
  const list = () => Response.json({ data: [{ id: 'claude-opus-7', display_name: 'Claude Opus 7', max_input_tokens: 2_000_000, max_tokens: 256_000, capabilities: { image_input: can(true), thinking: { supported: true, types: { enabled: can(false), adaptive: can(true) } }, effort: { supported: true, low: can(true), medium: can(true), high: can(true), xhigh: null, max: can(false) } } }, { id: 'claude-other', display_name: 'Other' }] });
  const { result } = await wire(list, () => service.listRemote('c'));
  assert.deepEqual(result[0], { id: 'claude-opus-7', name: 'Claude Opus 7', contextWindow: 2_000_000, maxTokens: 256_000, images: true, thinks: true, levels: ['low', 'medium', 'high'] });
  assert.deepEqual(result[1], { id: 'claude-other', name: 'Other' }, 'nothing said, nothing made up');

  // Settings sends back only the ids that are ticked: what the list said goes with them, and is saved.
  await service.updateConnection('c', { models: ['claude-opus-7'] });
  const saved = JSON.parse(readFileSync(path.join(service.dir, 'connections.json'), 'utf8')).connections[0].models[0];
  assert.deepEqual([saved.name, saved.listed.contextWindow, saved.listed.levels], ['Claude Opus 7', 2_000_000, ['low', 'medium', 'high']]);
  const shown = service.view().connections[0].models[0];
  assert.deepEqual([shown.name, shown.contextWindow, shown.contextKnown, shown.images, shown.levels], ['Claude Opus 7', 2_000_000, true, true, ['low', 'medium', 'high']]);

  const ask = (choice) => wire(answer({ text: 'Hi' }), () => service.stream({ provider: 'c', model: 'claude-opus-7', ...choice }, 'Be brief.', [{ role: 'user', text: 'Hello' }], { signal: AbortSignal.timeout(5000) }));
  const left = await ask({});
  assert.deepEqual([left.seen[0].body.thinking, left.seen[0].body.output_config, left.seen[0].headers['anthropic-beta']], [undefined, undefined, undefined], 'left to think as it does');
  const told = await ask({ reasoning: 'low' });
  assert.deepEqual([told.seen[0].body.thinking.type, told.seen[0].body.output_config], ['adaptive', { effort: 'low' }]);
  service.stop();
});

test('each provider’s list is read in its own words', async () => {
  const read = async (c, data) => (await wire(() => Response.json(data), () => P.listRemoteModels(conn({ id: 'c', models: [], ...c }), 'made-up-key'))).result.map(({ name, ...m }) => m);
  assert.deepEqual(await read({ kind: 'google' }, { models: [{ name: 'models/gemini-9-pro', inputTokenLimit: 1_048_576, outputTokenLimit: 65_536, thinking: true, supportedGenerationMethods: ['generateContent'] }] }), [{ id: 'gemini-9-pro', contextWindow: 1_048_576, maxTokens: 65_536, thinks: true }]);
  assert.deepEqual(await read(openrouter, { data: [{ id: 'a/b', context_length: 200_000, top_provider: { max_completion_tokens: 32_000 }, architecture: { input_modalities: ['text', 'image'] }, supported_parameters: ['tools', 'reasoning'] }] }), [{ id: 'a/b', contextWindow: 200_000, maxTokens: 32_000, images: true, thinks: true }]);
  assert.deepEqual(await read({ kind: 'custom', baseURL: 'https://api.groq.com/openai/v1' }, { data: [{ id: 'x', context_window: 131_072, max_completion_tokens: 40_960 }] }), [{ id: 'x', contextWindow: 131_072, maxTokens: 40_960 }]);
  // A person's own server says what a model could hold; only vLLM says what it was started with.
  assert.deepEqual(await read({ kind: 'custom', baseURL: 'http://192.168.1.20:8000/v1' }, { data: [{ id: 'q', max_model_len: 16_384 }, { id: 'r', context_length: 262_144 }] }), [{ id: 'q', contextWindow: 16_384 }, { id: 'r' }]);
});

test('a connection moved to another address forgets what the last service said, and keeps what was set by hand', async () => {
  const service = await M.service([{ id: 'c', kind: 'custom', baseURL: 'https://one.example/v1', models: ['m', { id: 'n', contextWindow: 50_000 }] }]);
  await wire(() => Response.json({ data: [{ id: 'm', context_length: 900_000 }, { id: 'n', context_length: 900_000 }] }), () => service.listRemote('c'));
  const sizes = () => service.view().connections[0].models.map((m) => [m.contextWindow, m.contextKnown]);
  assert.deepEqual(sizes(), [[900_000, true], [50_000, true]]);
  await service.updateConnection('c', { name: 'Same place' });
  assert.deepEqual(sizes()[0], [900_000, true], 'a new name is not a new service');
  await service.updateConnection('c', { baseURL: 'https://two.example/v1' });
  assert.deepEqual([sizes()[0][1], sizes()[1]], [undefined, [50_000, true]]);
  assert.doesNotMatch(readFileSync(path.join(service.dir, 'connections.json'), 'utf8'), /900000/);
  service.stop();
});

test('through a company’s own gateway, features still on trial are not asked for', async () => {
  const gateway = conn({ id: 'c', kind: 'anthropic', baseURL: 'https://gateway.example/v1', models: ['anthropic.claude-opus-5-5-v1:0'] });
  const k = P.knownModel(gateway, 'anthropic.claude-opus-5-5-v1:0', await P.readTable(gateway));
  assert.deepEqual([k.model.contextWindow, k.levels[0], k.priced], [1_000_000, 'low', false]);
  assert.deepEqual([k.model.compat.forceAdaptiveThinking, k.model.compat.supportsMidConvoEffort, k.model.compat.supportsMidConvoSystemMessages], [true, undefined, undefined]);
});

test('every table goes by the address its own rows give, and every model’s levels are ones it has', async () => {
  let rows = 0;
  for (const name of P.SERVICES) {
    const first = Object.values(await P.readTable({ kind: ['anthropic', 'openai', 'google'].includes(name) ? name : 'custom', restBase: P.addressOf(name) }));
    assert.ok(first.length, name);
    for (const row of first) {
      rows++;
      assert.deepEqual(P.serviceOf({ kind: 'custom', restBase: row.baseUrl }), { name, own: true }, `${name}: ${row.baseUrl}`);
      for (const level of P.levelsFor(row)) assert.notEqual(row.thinkingLevelMap?.[level], null, `${row.id} ${level}`);
    }
  }
  assert.ok(rows > 600, String(rows));
});

test('the tables are read only when they are wanted, and never by the window', async () => {
  const fresh = await loadModels();
  const service = await fresh.service([{ id: 'c', kind: 'custom', baseURL: 'https://api.cerebras.ai/v1', models: ['gpt-oss-120b'] }]);
  const it = service.connections()[0];
  assert.equal(fresh.P.tableNow(it), null, 'not at start');
  const told = new Promise((r) => service.onChange(r));
  service.view();
  await told;
  assert.ok(fresh.P.tableNow(it), 'the view that first wanted it is told when it is there');
  assert.ok(service.view().connections[0].models[0].contextWindow > 32_768);
  service.stop();
  fresh.close();

  const files = (dir) => readdirSync(path.join(root, dir), { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && /\.tsx?$/.test(f.name)).map((f) => path.join(f.parentPath, f.name));
  for (const file of [...files('src/renderer'), ...files('src/shared'), ...files('src/preload')]) {
    const code = readFileSync(file, 'utf8');
    assert.doesNotMatch(code, /from '@earendil-works|import\('@earendil-works/, `${file} would put the model library in the window`);
    for (const [line] of code.matchAll(/^.*from '[^']*main\/providers\/[^']*'.*$/gm)) assert.match(line, /import type|export type/, `${file} takes more than types from the model layer`);
  }
});
