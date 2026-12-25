// An answer from the AI that comes with Ironleaf: one that goes quiet is ended in plain words, one that keeps coming is
// never cut off, a cut-off is said, and nothing goes to the service that it would refuse. The service is made up here.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { hosted, loadModels } from './ai-models-load.mjs';
import { load } from './desk-load.mjs';

let M;
before(async () => (M = await loadModels()));
after(() => M.close());
const LITE = { provider: 'ironleaf', model: 'ironleaf-lite' };
const reply = async (answer, { idleMs, ...o } = {}) => {
  const service = await M.service([]);
  if (idleMs) service.idleMs = idleMs;
  service.useIronleafAi(hosted(answer));
  const r = await service.stream(LITE, 'Be brief.', [{ role: 'user', text: 'Hello' }], { signal: AbortSignal.timeout(5000), ...o });
  service.stop();
  return r;
};

test('one that goes quiet is ended in plain words, never left hanging', async () => {
  const r = await reply((_, o) => new Promise((done) => o.signal.addEventListener('abort', () => done({ ok: false, words: 'Stopped.', code: 'aborted', partial: '' }))), { idleMs: 40 });
  assert.equal(r.stopReason, 'error');
  assert.equal(r.error, 'Ironleaf AI stopped sending anything, so Ironleaf ended the reply. Try again.');
});

test('one that keeps coming is not cut off by the quiet timer', async () => {
  const r = await reply(async (_, o) => {
    for (const word of ['One ', 'two ', 'three ', 'four']) {
      await new Promise((done) => setTimeout(done, 25));
      o.onText(word);
    }
    return { ok: true, out: { text: 'One two three four', done: true, stopReason: 'stop' } };
  }, { idleMs: 60 });
  assert.deepEqual([r.stopReason, r.text], ['stop', 'One two three four']);
});

test('one cut off at its length says so, and so does one that ended part way', async () => {
  const out = (o) => ({ ok: true, out: { text: 'Long', ...o } });
  assert.equal((await reply(out({ done: true, stopReason: 'length' }))).stopReason, 'length');
  assert.equal((await reply(out({ done: true, maxTokens: 50, usage: { inputTokens: 9, outputTokens: 50, credits: 1 } }), { maxTokens: 50 })).stopReason, 'length', 'every word it was allowed was used');
  assert.equal((await reply(out({ done: true }), { maxTokens: 50 })).stopReason, 'stop', 'nothing said is a whole answer');
  const broken = await reply(out({ done: false }));
  assert.equal(broken.stopReason, 'error');
  assert.match(broken.error, /stopped part way/);
});

test('the request holds nothing the service would refuse', async () => {
  const { IronleafAiClient } = await load('src/main/ironleaf-ai/client.ts');
  let body = null;
  const events = ['event: start', 'data: {"maxTokens":64}', '', 'event: delta', 'data: {"text":"Hi"}', '', 'event: tool_call', 'data: {"name":"search_notes","args":{"query":"gate"}}', '', 'event: done', 'data: {"remaining":5,"stopReason":"length"}', '', ''].join('\n');
  const client = new IronleafAiClient({ apiBase: () => 'https://ai.example/v1', token: async () => 'made-up', deviceId: () => 'device-1', fetch: async (_, init) => ((body = JSON.parse(init.body)), new Response(events, { headers: { 'content-type': 'text/event-stream' } })) });
  const out = await client.chat({ role: 'ironleaf-lite', system: 'Steady rules.', messages: [{ role: 'user', content: 'Q' }, { role: 'assistant', content: '', toolCalls: [{ name: 'search_notes', args: { query: 'gate' } }] }, { role: 'tool', name: 'search_notes', content: 'Nothing.' }], maxTokens: 64, tools: [{ name: 'search_notes', description: 'Search', parameters: { type: 'object' } }] });
  assert.deepEqual(Object.keys(body).sort(), ['maxTokens', 'messages', 'role', 'system', 'tools']);
  assert.deepEqual(body.messages[1].toolCalls, [{ name: 'search_notes', args: { query: 'gate' } }], 'no id on a call');
  assert.deepEqual(Object.keys(body.messages[2]).sort(), ['content', 'name', 'role'], 'no id on an answer');
  assert.deepEqual([out.stopReason, out.done, out.toolCalls[0].name], ['length', true, 'search_notes']);
});
