// node --test tests/ai-usage.test.mjs : what an answer used comes back with it (src/main/providers/usage.ts). Tokens as the
// service counted them, money only where the model's price is known for certain, and every try counted.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { answer, hosted, loadModels, refusal, wire } from './ai-models-load.mjs';

let M;
before(async () => void (M = await loadModels()));
after(() => M.close());

const QUESTION = [{ role: 'user', text: 'Hello' }];
async function ask(connection, model, script, opts = {}) {
  const service = await M.service([{ id: 'a', ...connection }]);
  service.retryWaits = [1, 2];
  if (opts.idleMs) service.idleMs = opts.idleMs;
  const { result, seen } = await wire(script, () => service.stream({ provider: 'a', model }, 'Be brief.', QUESTION, { signal: AbortSignal.timeout(8000), maxTokens: 4000, ...opts }));
  service.stop();
  return { ...result, sent: seen.length };
}
/** Money is added up in fractions of a cent: the same to a millionth. */
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
const price = async (connection, model) => {
  const service = await M.service([{ id: 'a', ...connection }]);
  const [conn] = service.connections();
  await M.P.readTable(conn);
  service.stop();
  return M.P.knownModel(conn, model).model.cost;
};

const CLAUDE = { kind: 'anthropic', models: ['claude-sonnet-5-5'] };

test('an answer comes back with its tokens and what they cost, the part still held from before told apart', async () => {
  const r = await ask(CLAUDE, 'claude-sonnet-5-5', answer({ text: 'Hi.', usage: { in: 120, cached: 9_000, written: 400, out: 250 } }));
  const { cost, ...tokens } = r.usage;
  assert.deepEqual(tokens, { in: 9_520, out: 250, cached: 9_000, currency: 'USD' });
  const p = await price(CLAUDE, 'claude-sonnet-5-5');
  assert.ok(p.input > 0 && p.output > p.input && p.cacheRead < p.input);
  near(cost, (120 * p.input + 9_000 * p.cacheRead + 400 * p.cacheWrite + 250 * p.output) / 1e6);
});

test('each service’s own way of counting comes to the same thing', async () => {
  for (const [connection, model] of [
    [{ kind: 'openai', models: ['gpt-5.4'] }, 'gpt-5.4'],
    [{ kind: 'google', models: ['gemini-2.5-flash'] }, 'gemini-2.5-flash'],
    [{ kind: 'custom', baseURL: 'https://api.groq.com/openai/v1', models: ['openai/gpt-oss-120b'] }, 'openai/gpt-oss-120b'],
  ]) {
    const r = await ask(connection, model, answer({ text: 'Hi.', usage: { in: 100, cached: 50, out: 40, thought: 30 } }));
    const p = await price(connection, model);
    const { cost, ...tokens } = r.usage;
    assert.deepEqual(tokens, { in: 150, out: 40, cached: 50, currency: 'USD' }, model);
    near(cost, (100 * p.input + 50 * p.cacheRead + 40 * p.output) / 1e6);
  }
});

test('no price is made up: a model nothing is known of, or one behind a company’s own gateway, gives its tokens alone', async () => {
  for (const connection of [
    { kind: 'custom', baseURL: 'http://127.0.0.1:8080/v1', noAuth: true, models: ['small-one'] },
    { kind: 'custom', baseURL: 'https://gateway.example.com/v1', models: ['gpt-5.4'] },
    { kind: 'ollama', models: ['llama3.2'] },
  ]) {
    const r = await ask(connection, connection.models[0], (request) => (/chat\/completions/.test(request.url) ? answer({ text: 'Hi.', usage: { in: 30, out: 5 } })(request) : new Response('{}', { status: 404 })));
    assert.deepEqual(r.usage, { in: 30, out: 5 }, connection.models[0]);
  }
  // A server that counts nothing says nothing, rather than nought.
  const none = await ask({ kind: 'custom', baseURL: 'http://127.0.0.1:8080/v1', noAuth: true, models: ['small-one'] }, 'small-one', answer({ text: 'Hi.', usage: { in: 0, out: 0 } }));
  assert.equal(none.text, 'Hi.');
  assert.ok(!('usage' in none));
});

test('an answer that was cut off, declined, or asked for a tool still says what it used', async () => {
  const cut = await ask(CLAUDE, 'claude-sonnet-5-5', answer({ text: 'Half of', stop: 'length', usage: { in: 10, out: 4_000 } }));
  assert.equal(cut.stopReason, 'length');
  assert.deepEqual([cut.usage.in, cut.usage.out], [10, 4_000]);
  const refused = await ask(CLAUDE, 'claude-sonnet-5-5', answer({ text: 'I', stop: 'refused', usage: { in: 10, out: 7 } }));
  assert.equal(refused.failure.kind, 'refused');
  assert.deepEqual([refused.usage.in, refused.usage.out], [10, 7]);
  const tool = await ask(CLAUDE, 'claude-sonnet-5-5', answer({ calls: [{ id: 't1', name: 'read_note', args: { path: 'A.md' } }], usage: { in: 10, out: 9 } }), { tools: [{ name: 'read_note', description: 'Reads a note.', parameters: { type: 'object', properties: { path: { type: 'string' } } } }] });
  assert.equal(tool.toolCalls.length, 1);
  assert.deepEqual([tool.usage.in, tool.usage.out], [10, 9]);
});

test('one stopped by the person, or that went quiet, gives what was counted by then', async () => {
  const stop = new AbortController();
  const stopped = await ask(CLAUDE, 'claude-sonnet-5-5', answer({ text: 'On and on', cutDead: true, usage: { in: 700 }, after: [5000] }), { signal: stop.signal, onText: () => stop.abort() });
  assert.equal(stopped.stopReason, 'aborted');
  assert.equal(stopped.usage.in, 700);
  const quiet = await ask(CLAUDE, 'claude-sonnet-5-5', answer({ text: 'On and on', cutDead: true, usage: { in: 700 }, after: [5000] }), { idleMs: 150 });
  assert.equal(quiet.failure.detail, 'quiet');
  assert.equal(quiet.usage.in, 700);
});

test('a try that broke and the one after it are both counted', async () => {
  const broke = (request) => {
    const start = `event: message_start\ndata: ${JSON.stringify({ type: 'message_start', message: { id: 'm1', type: 'message', role: 'assistant', model: request.body.model, content: [], stop_reason: null, usage: { input_tokens: 900, output_tokens: 1 } } })}\n\n`;
    return new Response(`${start}event: error\ndata: ${JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } })}\n\n`, { headers: { 'content-type': 'text/event-stream' } });
  };
  const r = await ask(CLAUDE, 'claude-sonnet-5-5', [broke, refusal(529, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }), answer({ text: 'Hi.', usage: { in: 100, out: 20 } })]);
  assert.equal(r.text, 'Hi.');
  assert.equal(r.sent, 3);
  assert.deepEqual([r.usage.in, r.usage.out], [1_000, 21]);
});

test('Ironleaf AI gives its count, and what it cost in the plan’s credits', async () => {
  const service = await M.service([]);
  const counted = (usage, more = {}) => ({ ok: true, out: { text: 'Hi.', done: true, usage, ...more } });
  service.useIronleafAi(hosted(counted({ inputTokens: 2_000, cachedInputTokens: 1_500, outputTokens: 80, credits: 3 })));
  const r = await service.stream({ provider: 'ironleaf', model: 'ironleaf-lite' }, 'Be brief.', QUESTION, { signal: AbortSignal.timeout(5000) });
  assert.deepEqual(r.usage, { in: 2_000, out: 80, cached: 1_500, cost: 3, currency: 'credits' });
  service.stop();
});

test('the steps of an answer add up, and a total is money only when every step’s price is known', () => {
  const { addUsage } = M.P;
  const step = { in: 100, out: 10, cached: 60, cost: 0.25, currency: 'USD' };
  assert.deepEqual([undefined, step, { in: 50, out: 5, cost: 0.5, currency: 'USD' }].reduce(addUsage, undefined), { in: 150, out: 15, cached: 60, cost: 0.75, currency: 'USD' });
  assert.deepEqual(addUsage(step, { in: 1, out: 1 }), { in: 101, out: 11, cached: 60 });
  assert.deepEqual(addUsage(step, { in: 1, out: 1, cost: 2, currency: 'credits' }), { in: 101, out: 11, cached: 60 }, 'dollars and credits are never added together');
  assert.equal(addUsage(undefined, undefined), undefined);
});
