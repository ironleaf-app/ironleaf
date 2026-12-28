// node --test tests/ai-thinking.test.mjs : how hard a model thinks (src/main/providers/think.ts). Quick, normal and deep
// stand for levels each model really has, one ask can say its own, and thinking never eats the room an answer needs.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { build } from 'rolldown';
import { answer, loadModels, wire } from './ai-models-load.mjs';

let M;
let P;
before(async () => {
  M = await loadModels();
  P = M.P;
});
after(() => M.close());

const openrouter = { kind: 'custom', baseURL: 'https://openrouter.ai/api/v1' };
const groq = { kind: 'custom', baseURL: 'https://api.groq.com/openai/v1' };
const deepseek = { kind: 'custom', baseURL: 'https://api.deepseek.com/v1' };

/** A service with one connection, its table read, and `ask`: what one request to it says. */
async function at(connection, models) {
  const service = await M.service([{ id: 'c', ...connection, models }]);
  await P.readTable(service.connections()[0]);
  const ask = async (choice, opts = {}, reply = answer({ text: 'Hi' }), messages = [{ role: 'user', text: 'Hello' }]) => {
    const { result, seen } = await wire(reply, () => service.stream({ provider: 'c', model: models[0], ...choice }, 'Be brief.', messages, { signal: AbortSignal.timeout(5000), ...opts }));
    assert.equal(result.error, undefined, result.error);
    return { result, body: seen[0].body };
  };
  const model = (id = models[0]) => service.view().connections[0].models.find((m) => m.id === id);
  return { service, ask, model };
}

test('quick, normal and deep stand for levels the model really has', async () => {
  for (const [connection, id, think] of [
    // Quick is its least, normal what it does unasked, deep a high level that is more than its usual.
    [{ kind: 'anthropic' }, 'claude-opus-5-5', { quick: 'low', normal: 'medium', deep: 'high' }],
    [{ kind: 'anthropic' }, 'claude-haiku-5-5', { quick: 'low', normal: 'medium', deep: 'high' }],
    [{ kind: 'anthropic' }, 'claude-sonnet-5-5', { quick: 'low', normal: 'high', deep: 'xhigh' }],
    [{ kind: 'anthropic' }, 'claude-sonnet-4-6', { quick: 'off', normal: 'off', deep: 'high' }],
    // No "normal" level: the model decides that for itself.
    [{ kind: 'openai' }, 'gpt-5.4-mini', { quick: 'off', deep: 'high' }],
    [{ kind: 'openai' }, 'gpt-5-mini', { quick: 'minimal', deep: 'high' }],
    [{ kind: 'google' }, 'gemini-3.1-pro-preview', { quick: 'low', deep: 'high' }],
    [openrouter, 'anthropic/claude-opus-5.5', { quick: 'low', deep: 'high' }],
    [deepseek, 'deepseek-v4-pro', { quick: 'off', deep: 'high' }],
    // Nothing to choose: it doesn't think, or thinks one way only.
    [{ kind: 'openai' }, 'gpt-4o', undefined],
    [{ kind: 'openai' }, 'gpt-5-pro', undefined],
    [groq, 'llama-3.3-70b-versatile', undefined],
  ]) {
    const { service, model } = await at(connection, [id]);
    assert.deepEqual(model().think, think, id);
    for (const level of Object.values(think ?? {})) assert.ok(model().levels.includes(level), `${id} has ${level}`);
    service.stop();
  }
});

test('each choice is sent in the model’s own words, and normal leaves a model to itself', async () => {
  const claude = await at({ kind: 'anthropic' }, ['claude-opus-5-5', 'claude-sonnet-4-6']);
  const effort = async (think) => (await claude.ask({ think })).body.messages.at(-1).output_config.effort;
  assert.deepEqual([await effort('quick'), await effort('normal'), await effort('deep'), await effort(undefined)], ['low', 'medium', 'high', 'medium']);
  assert.deepEqual((await claude.ask({ model: 'claude-sonnet-4-6', think: 'normal' })).body.thinking, { type: 'disabled' }, 'an older Claude doesn’t think unasked');
  claude.service.stop();

  const gpt = await at({ kind: 'openai' }, ['gpt-5.4-mini']);
  assert.deepEqual((await gpt.ask({ think: 'quick' })).body.reasoning, { effort: 'none' });
  assert.equal((await gpt.ask({ think: 'normal' })).body.reasoning, undefined);
  assert.deepEqual((await gpt.ask({ think: 'deep' })).body.reasoning, { effort: 'high' }, 'and no summary is asked for: some accounts are refused one');
  gpt.service.stop();

  const gemini = await at({ kind: 'google' }, ['gemini-3.5-flash']);
  assert.equal((await gemini.ask({ think: 'quick' })).body.generationConfig.thinkingConfig.thinkingLevel, 'MINIMAL');
  assert.equal((await gemini.ask({})).body.generationConfig?.thinkingConfig, undefined);
  gemini.service.stop();

  const seek = await at(deepseek, ['deepseek-v4-pro']);
  assert.deepEqual((await seek.ask({ think: 'quick' })).body.thinking, { type: 'disabled' });
  assert.equal((await seek.ask({})).body.thinking, undefined);
  assert.equal((await seek.ask({ think: 'deep' })).body.reasoning_effort, 'high');
  seek.service.stop();
});

test('what one ask says comes first, then the person’s choice, then the model’s own usual', async () => {
  const { service, ask } = await at({ kind: 'anthropic' }, ['claude-opus-5-5']);
  const effort = async (choice, opts) => (await ask(choice, opts)).body.messages.at(-1).output_config.effort;
  assert.equal(await effort({ think: 'deep' }, { think: 'quick' }), 'low', 'a small job asks for quick whatever the chat is set to');
  assert.equal(await effort({ think: 'deep', reasoning: 'low' }), 'high', 'the three-way choice before a level saved by name');
  assert.equal(await effort({ reasoning: 'max' }), 'max', 'a level saved by name still counts');
  assert.equal(await effort({ reasoning: 'minimal' }), 'medium', 'one the model hasn’t got is as if none was saved');
  service.stop();
});

test('a small job keeps its room: thinking has its own on top, within what the model may write', async () => {
  const most = (b) => b.max_tokens ?? b.max_completion_tokens ?? b.max_output_tokens ?? b.generationConfig?.maxOutputTokens;
  const room = async (connection, id, choice, maxTokens = 300) => {
    const { service, ask } = await at(connection, [id]);
    const got = most((await ask(choice, { maxTokens })).body);
    service.stop();
    return got;
  };
  for (const [connection, id] of [[{ kind: 'anthropic' }, 'claude-opus-5-5'], [{ kind: 'openai' }, 'gpt-5-mini'], [{ kind: 'google' }, 'gemini-3.5-flash'], [openrouter, 'openai/gpt-5.4-mini'], [groq, 'openai/gpt-oss-120b']]) {
    assert.ok((await room(connection, id, {})) >= 300 + 16_000, `${id} could think it all away`);
  }
  assert.ok((await room({ kind: 'anthropic' }, 'claude-opus-5-5', { reasoning: 'max' })) >= 300 + 64_000, 'more for more thinking');
  assert.equal(await room({ kind: 'openai' }, 'gpt-5.4-mini', { think: 'quick' }), 300, 'none when its thinking is off');
  assert.equal(await room({ kind: 'openai' }, 'gpt-4o', {}), 300, 'none for one that doesn’t think');
  assert.equal(await room({ kind: 'anthropic' }, 'claude-opus-5-5', { think: 'deep' }, 120_000), 128_000, 'never past what it may write');
  assert.ok((await room({ kind: 'custom', baseURL: 'https://models.example/v1' }, 'nobody-knows', {})) > 1000, 'and a little for one nothing is known of');
});

test('OpenAI’s thinking comes back sealed and goes with the next step, whatever the level', async () => {
  const { service, ask } = await at({ kind: 'openai' }, ['gpt-5-mini']);
  const call = { id: 'call_1', name: 'read_note', args: { path: 'Plan.md' } };
  const tools = [{ name: 'read_note', description: 'Reads a note.', parameters: { type: 'object', properties: { path: { type: 'string' } } } }];
  const first = await ask({}, { tools }, answer({ thinking: '', calls: [call] }));
  assert.deepEqual([first.body.store, first.body.include], [false, ['reasoning.encrypted_content']]);
  const next = await ask({}, { tools }, undefined, [{ role: 'user', text: 'Hello' }, { role: 'assistant', text: '', toolCalls: first.result.toolCalls, replay: first.result.replay }, { role: 'tool', callId: first.result.toolCalls[0].id, name: 'read_note', text: 'Plan' }]);
  assert.equal(next.body.input.find((i) => i.type === 'reasoning')?.encrypted_content, 'sealed', JSON.stringify(next.body.input));
  service.stop();
});

test('the choice is saved with the model, and nothing else is', async () => {
  const work = mkdtempSync(path.join(tmpdir(), 'ironleaf-think-'));
  try {
    const root = path.join(import.meta.dirname, '..');
    writeFileSync(path.join(work, 'entry.ts'), `export { SettingsStore } from ${JSON.stringify(path.join(root, 'src/main/settings.ts'))};\n`);
    mkdirSync(path.join(work, 'node_modules', 'electron'), { recursive: true });
    writeFileSync(path.join(work, 'node_modules', 'electron', 'package.json'), JSON.stringify({ name: 'electron', type: 'module', exports: './index.mjs' }));
    writeFileSync(path.join(work, 'node_modules', 'electron', 'index.mjs'), `export const app = { getPath: () => ${JSON.stringify(work)} };\n`);
    symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml'), 'junction');
    await build({ input: path.join(work, 'entry.ts'), platform: 'node', external: ['electron', 'yaml'], output: { file: path.join(work, 'settings.mjs'), format: 'esm', codeSplitting: false }, logLevel: 'silent' });
    const { SettingsStore } = await import(pathToFileURL(path.join(work, 'settings.mjs')).href);
    const settings = new SettingsStore(work);
    await settings.load();
    await settings.update({ model: { provider: 'c', model: 'claude-opus-5-5', think: 'deep' } });
    assert.deepEqual(settings.raw.model, { provider: 'c', model: 'claude-opus-5-5', think: 'deep' });
    await settings.update({ model: { provider: 'c', model: 'claude-opus-5-5', think: 'hardest' } });
    assert.deepEqual(settings.raw.model, { provider: 'c', model: 'claude-opus-5-5' });
    assert.doesNotMatch(readFileSync(path.join(work, 'settings.json'), 'utf8'), /hardest/);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});
