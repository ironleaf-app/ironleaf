// node --test tests/ai-cut-calls.test.mjs : a reply cut off while the model was asking for a tool. The library completes a
// half-written call as if it were whole, so a note could be saved with half its words. Half a call comes back marked,
// with just what the model got to, and the ones it finished come back as they are.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { answer, hosted, loadModels, wire } from './ai-models-load.mjs';

let M;
before(async () => (M = await loadModels()));
after(() => M.close());

const tools = ['read_note', 'write_note', 'list_folders'].map((name) => ({ name, description: name, parameters: { type: 'object', properties: { path: { type: 'string' }, text: { type: 'string' } } } }));
const whole = { id: 'call_1', name: 'read_note', args: { path: 'Plan.md' } };
const HALF = '{"path":"Plan.md","text":"The first half of the';
const half = { id: 'call_2', name: 'write_note', args: HALF };
const asked = [{ role: 'user', text: 'Tidy my plan' }];

const WAYS = [
  ['Claude', { kind: 'anthropic' }, 'claude-opus-5-5'],
  ['OpenAI', { kind: 'openai' }, 'gpt-5.4-mini'],
  ['an OpenAI-compatible service', { kind: 'custom', baseURL: 'https://models.example/v1' }, 'some-model'],
];
const replyTo = async (connection, model, reply, messages = asked) => {
  const service = await M.service([{ id: 'c', ...connection, models: [model] }]);
  const { result, seen } = await wire(answer(reply), () => service.stream({ provider: 'c', model }, 'Be brief.', messages, { signal: AbortSignal.timeout(5000), tools }));
  service.stop();
  return { result, body: seen[0].body };
};

test('cut off inside a call: it says so, and the half-written one is marked with just what was written', async () => {
  for (const [name, connection, model] of WAYS) {
    const { result } = await replyTo(connection, model, { text: 'Looking.', calls: [whole, half], stop: 'length' });
    assert.equal(result.stopReason, 'length', `${name}: ${result.error}`);
    assert.deepEqual(result.toolCalls.map((c) => [c.name, c.arguments, c.cut]), [['read_note', '{"path":"Plan.md"}', undefined], ['write_note', HALF, true]], name);
    assert.equal(result.replay.content.filter((c) => c.type === 'toolCall').length, 2, `${name}: both go back as they came`);
  }
  // Gemini hands over whole calls only.
  const { result } = await replyTo({ kind: 'google' }, 'gemini-3.5-flash', { calls: [whole], stop: 'length' });
  assert.deepEqual([result.stopReason, result.toolCalls[0].cut], ['length', undefined]);
});

test('cut off before a call had anything in it: that one is unfinished, one that needs nothing is not', async () => {
  for (const [name, connection, model] of WAYS) {
    const bare = { id: 'call_3', name: 'list_folders', args: '' };
    const { result } = await replyTo(connection, model, { calls: [bare, { ...bare, id: 'call_4', name: 'write_note' }], stop: 'length' });
    assert.deepEqual(result.toolCalls.map((c) => c.cut), [undefined, true], name);
    const done = await replyTo(connection, model, { calls: [bare] });
    assert.deepEqual([done.result.stopReason, done.result.toolCalls[0].arguments, done.result.toolCalls[0].cut], ['stop', '{}', undefined], name);
  }
});

test('a service that says a reply is finished when a call stops mid-sentence is not believed', async () => {
  const at = (args) => replyTo({ kind: 'custom', baseURL: 'https://models.example/v1' }, 'some-model', { calls: [{ ...half, args }] });
  const stopped = (await at(HALF)).result;
  assert.deepEqual([stopped.stopReason, stopped.toolCalls[0].cut, stopped.toolCalls[0].arguments], ['stop', true, HALF]);
  assert.equal((await at('{"path":"Plan.md","text":')).result.toolCalls[0].cut, true, 'a name with nothing after it');
  // Small models leave off a last bracket, or put a line break inside a text: every word is there, so it counts.
  const loose = (await at('{"path":"Plan.md","text":"All of it"')).result.toolCalls[0];
  assert.deepEqual([loose.cut, JSON.parse(loose.arguments)], [undefined, { path: 'Plan.md', text: 'All of it' }]);
  const lines = (await at('{"path":"Plan.md","text":"One\nTwo"}')).result.toolCalls[0];
  assert.deepEqual([lines.cut, JSON.parse(lines.arguments).text], [undefined, 'One\nTwo']);
});

test('Ironleaf AI says so too', async () => {
  const service = await M.service([]);
  const call = (id) => ({ id, name: 'write_note', arguments: '{"path":"Plan.md"}' });
  const ask = async (out) => {
    service.useIronleafAi(hosted({ ok: true, out: { text: '', done: true, toolCalls: [call('a'), call('b')], ...out } }));
    return service.stream({ provider: 'ironleaf', model: 'ironleaf-lite' }, 'Be brief.', asked, { signal: AbortSignal.timeout(5000), tools });
  };
  const cut = await ask({ stopReason: 'length' });
  assert.deepEqual([cut.stopReason, cut.toolCalls.map((c) => c.cut)], ['length', [undefined, true]]);
  const done = await ask({ stopReason: 'stop' });
  assert.deepEqual([done.stopReason, done.toolCalls.map((c) => c.cut)], ['stop', [undefined, undefined]]);
  service.stop();
});

test('an answer goes back as it came, unless its calls were read out of its words', async () => {
  const [, connection, model] = WAYS[2];
  const { result } = await replyTo(connection, model, { text: 'Hello' });
  assert.equal(result.replay.role, 'assistant', 'a plain answer comes with its replay too');
  // A small model that writes its call as words: what goes back is the call, or the tool's answer would have none to answer.
  const read = { id: 'text_1', name: 'read_note', arguments: '{"path":"Plan.md"}' };
  const { body } = await replyTo(connection, model, { text: 'Done' }, [...asked, { role: 'assistant', text: '', toolCalls: [read], replay: result.replay }, { role: 'tool', callId: 'text_1', name: 'read_note', text: 'Plan' }]);
  const back = body.messages.find((m) => m.role === 'assistant');
  assert.deepEqual(back.tool_calls?.map((c) => [c.id, c.function.name]), [['text_1', 'read_note']]);
});
