// node --test tests/ai-room.test.mjs : room for the answer (src/main/providers/room.ts). A model's real size decides how
// much may be sent and written; one that is only guessed never cuts an answer down to a word; and a request that leaves
// no room for an answer isn't sent at all, so the chat can shorten it first.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { load } from './desk-load.mjs';
import { answer, hosted, loadModels, wire } from './ai-models-load.mjs';

let M;
let P;
before(async () => {
  M = await loadModels();
  P = M.P;
});
after(() => M.close());

const openrouter = { kind: 'custom', baseURL: 'https://openrouter.ai/api/v1' };
const unknown = { kind: 'custom', baseURL: 'https://models.example/v1' };
const words = (letters) => 'The quick brown fox jumps over the lazy dog. '.repeat(Math.ceil(letters / 45)).slice(0, letters);
const most = (b) => b?.max_tokens ?? b?.max_completion_tokens ?? b?.max_output_tokens;

async function send(connection, model, letters, opts = {}) {
  const service = await M.service([{ id: 'c', ...connection, models: [model] }]);
  const { result, seen } = await wire(answer({ text: 'Hi' }), () => service.stream({ provider: 'c', model: typeof model === 'string' ? model : model.id }, words(30_000), [{ role: 'user', text: words(letters) }], { signal: AbortSignal.timeout(5000), maxTokens: 8000, ...opts }));
  service.stop();
  return { result, sent: seen.filter((r) => /completions|messages|responses/.test(r.url)).map((r) => r.body) };
}

test('on OpenRouter an answer keeps its room as the question grows', async () => {
  for (const letters of [1_000, 60_000, 90_000, 200_000]) {
    const { sent, result } = await send(openrouter, 'google/gemini-3.5-flash', letters);
    assert.ok(most(sent[0]) >= 8_000, `${letters} letters left ${most(sent[0])} tokens for the answer (${result.error})`);
  }
});

test('where the size is only a guess, the answer is never cut down to fit it', async () => {
  for (const letters of [1_000, 90_000, 200_000]) {
    const { sent } = await send(unknown, 'nobody-knows', letters);
    assert.equal(most(sent[0]), 4096, `${letters} letters`);
  }
});

test('a request that leaves no room for an answer isn’t sent: it comes back as too long', async () => {
  const small = { id: 'small-one', name: 'Small One', contextWindow: 16_000, maxTokens: 4_000 };
  // 30,000 letters of rules and this much again: over 16,000 tokens however they are counted.
  const over = await send(unknown, small, 60_000);
  assert.equal(over.sent.length, 0, 'nothing went out');
  assert.equal(over.result.failure.kind, 'too-long');
  assert.equal(over.result.error, 'Small One ran out of room for this question. Start a new chat, or ask about fewer notes at once.');
  // Fits, but only just: sent, with room for at least a short answer and never past the end.
  const tight = await send(unknown, small, 15_000);
  assert.ok(most(tight.sent[0]) >= 1_000 && most(tight.sent[0]) < 4_000, String(most(tight.sent[0])));
  const roomy = await send(unknown, small, 1_000);
  assert.equal(most(roomy.sent[0]), 4_000);
  // A job that wants a word or two is still asked when that is all there is room for.
  const word = await send(unknown, { ...small, contextWindow: 7_000 }, 1_000, { maxTokens: 16 });
  assert.equal(word.sent.length, 1, word.result.error);
});

test('how much is left for the conversation', () => {
  const tool = (n) => ({ name: `tool_${n}`, description: words(400), parameters: { type: 'object', properties: { path: { type: 'string' } } } });
  const tools = Array.from({ length: 20 }, (_, i) => tool(i));
  const room = { window: 200_000, answer: 64_000, thinking: 32_000 };
  const bare = P.roomLeft(room, '');
  assert.ok(bare > 150_000 && bare < 200_000 - 40_000, `${bare}: what it holds, less an answer and its thinking`);
  const withRules = P.roomLeft(room, words(32_000));
  assert.ok(Math.abs(bare - withRules - 10_000) < 50, `the rules take theirs (${bare - withRules})`);
  assert.ok(P.roomLeft(room, words(32_000), tools) < withRules - 2_000, 'and so do the tools');
  assert.ok(P.roomLeft({ window: 8_192, answer: 8_192, thinking: 32_000 }, '') > 5_000, 'a small model’s answer never takes more than a third');
  assert.equal(P.roomLeft({ window: 8_192, answer: 4_096 }, words(60_000)), 0, 'never less than none');
});

test('what the service counted itself comes before any guess', () => {
  const step = { role: 'assistant', text: 'Looking.', toolCalls: [{ id: 'a', name: 'read_note', arguments: '{}' }], replay: { role: 'assistant', content: [], usage: { input: 1_000, cacheRead: 50_000, cacheWrite: 0, output: 9_000, totalTokens: 60_000 } } };
  const messages = [{ role: 'user', text: 'Hello' }, step, { role: 'tool', callId: 'a', name: 'read_note', text: words(3_200) }];
  const size = P.sizeOf('Be brief.', [], messages);
  assert.ok(size.plan > 61_000 && size.plan < 61_100, `its 60,000 (sealed thinking and all), and what came after: ${size.plan}`);
  assert.ok(size.least < 1_000, 'but it is never the reason to refuse: what it counted may have been shortened since');
});

test('room() says what the chosen model holds, writes and thinks with', async () => {
  const service = await M.service([{ id: 'c', kind: 'anthropic', models: ['claude-opus-5-5', 'claude-sonnet-4-6'] }, { id: 'u', ...unknown, models: ['nobody-knows'] }]);
  assert.deepEqual(await service.room({ provider: 'c', model: 'claude-opus-5-5' }), { window: 1_000_000, known: true, answer: 128_000, thinking: 32_000 });
  assert.equal((await service.room({ provider: 'c', model: 'claude-sonnet-4-6' })).thinking, 0);
  assert.equal((await service.room({ provider: 'c', model: 'claude-sonnet-4-6', think: 'deep' })).thinking, 32_000);
  assert.equal((await service.room({ provider: 'u', model: 'nobody-knows' })).known, false);
  // Ironleaf AI: what the plan takes, as its cloud says.
  const plan = hosted();
  service.useIronleafAi({ ...plan, view: () => ({ ...plan.view(), usage: { limits: { inputTokens: 64_000, outputTokens: 8_000, deepOutputTokens: 16_000 } } }) });
  assert.deepEqual(await service.room({ provider: 'ironleaf', model: 'ironleaf-deep' }), { window: 80_000, known: true, answer: 16_000, thinking: 0 });
  service.stop();
});

test('an Ollama model’s room is what Ollama gives it, not the most it could ever hold', async () => {
  const service = await M.service([{ id: 'o', kind: 'ollama', models: ['llama3.2'] }]);
  let loaded = [];
  const ollama = (request) => (request.url.endsWith('/api/ps') ? Response.json({ models: loaded }) : request.url.endsWith('/api/show') ? Response.json({ model_info: { 'llama.context_length': 131_072 } }) : answer({ text: 'Hi' })(request));
  const choice = { provider: 'o', model: 'llama3.2' };
  const look = async () => {
    service.localWindowCache.forEach((v) => (v.at = 0));
    return (await wire(ollama, () => service.contextWindowFor(choice))).result;
  };
  assert.deepEqual(await look(), { tokens: 8_192, known: false }, 'it hasn’t run yet: a careful guess');
  loaded = [{ name: 'llama3.2:latest', context_length: 4_096 }];
  assert.deepEqual(await look(), { tokens: 4_096, known: true }, 'running: what it was given');
  // More than that is dropped by Ollama from the start, without a word: said here instead.
  const { result, seen } = await wire(ollama, () => service.stream(choice, 'Be brief.', [{ role: 'user', text: words(30_000) }], { signal: AbortSignal.timeout(5000) }));
  assert.deepEqual([result.failure?.kind, seen.some((r) => r.url.includes('/chat/completions'))], ['too-long', false]);
  loaded = [];
  assert.deepEqual(await look(), { tokens: 4_096, known: true }, 'put away again: it will be given the same');
  service.stop();
});
