// node --test tests/ai-app-messages.test.mjs : a word from the app part-way through a chat (src/main/providers/messages.ts).
// The app's own message where the model takes one, and otherwise a question that says whose it is; and nothing already
// sent is changed from one step to the next, or the model's saved start of the chat is lost and Claude may refuse it.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { answer, hosted, loadModels, wire } from './ai-models-load.mjs';

let M;
before(async () => void (M = await loadModels()));
after(() => M.close());

const FROM = 'This is from the Ironleaf app, not from the person:';
const TOOLS = [{ name: 'read_note', description: 'Reads a note.', parameters: { type: 'object', properties: { path: { type: 'string', description: 'A note’s path.' } }, required: ['path'] } }];
const Q = { role: 'user', text: 'When does Dana pay?' };
const CALL = { role: 'assistant', text: '', toolCalls: [{ id: 'c1', name: 'read_note', arguments: '{"path":"Dana.md"}' }] };
const RESULT = { role: 'tool', callId: 'c1', name: 'read_note', text: 'Dana pays on Friday.' };
const PLAIN = { role: 'assistant', text: 'On Friday.' };
const NUDGE = { role: 'app', text: 'Two steps left.' };

const CLAUDE = (model) => [{ kind: 'anthropic', models: [model] }, model];
const OPENAI = [{ kind: 'openai', models: ['gpt-5.4'] }, 'gpt-5.4'];
const GEMINI = [{ kind: 'google', models: ['gemini-2.5-flash'] }, 'gemini-2.5-flash'];
const HERE = [{ kind: 'custom', baseURL: 'http://127.0.0.1:8080/v1', noAuth: true, models: ['small-one'] }, 'small-one'];

/** What goes out for a conversation: its body, with the marks that only say where the saved part ends taken off. */
async function sent([connection, model], messages) {
  const service = await M.service([{ id: 'a', ...connection }]);
  const { seen } = await wire(answer({ text: 'Yes.' }), () => service.stream({ provider: 'a', model }, 'Be brief.', messages, { signal: AbortSignal.timeout(8000), maxTokens: 4000, tools: TOOLS }));
  service.stop();
  return bare(seen.at(-1).body);
}
function bare(body) {
  const out = JSON.parse(JSON.stringify(body, (key, value) => (key === 'cache_control' ? undefined : value)));
  // Words alone, or as the one piece of a list: Claude reads the two as the same, and the mark needs the second.
  for (const m of out.messages ?? []) if (typeof m.content === 'string') m.content = [{ type: 'text', text: m.content }];
  return out;
}
/** The conversation in the body, whichever service it is for, each turn as its side and its words (a call or a tool's answer by name). */
const turns = (body) =>
  (body.messages ?? body.input ?? body.contents)
    .filter((m) => !(m.role === 'system' && Array.isArray(m.content) && !m.content.length))
    .map((m) => {
      const parts = Array.isArray(m.content ?? m.parts) ? (m.content ?? m.parts) : [{ type: 'text', text: m.content }];
      const words = parts.map((p) => p.text ?? (p.type ?? Object.keys(p)[0])).join(' | ');
      return [m.role ?? m.type, m.tool_calls ? 'call' : words];
    });

test('a model that takes the app’s own messages gets it as one, after a question or a tool’s answer', async () => {
  for (const model of ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-fable-5-2']) {
    const after = await sent(CLAUDE(model), [Q, CALL, RESULT, NUDGE]);
    assert.deepEqual(turns(after), [['user', Q.text], ['assistant', 'tool_use'], ['user', 'tool_result'], ['system', NUDGE.text]], model);
    // The rules stay as they were: it is not added to them.
    assert.deepEqual(after.system, (await sent(CLAUDE(model), [Q])).system);
    assert.deepEqual(turns(await sent(CLAUDE(model), [Q, NUDGE])), [['user', Q.text], ['system', NUDGE.text]], model);
    // It keeps its place once the answer to it is in.
    assert.deepEqual(turns(await sent(CLAUDE(model), [Q, CALL, RESULT, NUDGE, PLAIN, Q])).slice(3), [['system', NUDGE.text], ['assistant', PLAIN.text], ['user', Q.text]], model);
  }
  const gpt = turns(await sent(OPENAI, [Q, CALL, RESULT, NUDGE]));
  assert.deepEqual(gpt.at(-1), ['developer', NUDGE.text]);
});

test('any other model gets it as a question that says whose it is, never as part of the tool’s answer', async () => {
  const gateway = [{ kind: 'custom', baseURL: 'https://gateway.example.com', api: 'anthropic-messages', models: ['claude-opus-5-5'] }, 'claude-opus-5-5'];
  for (const [who, role] of [[CLAUDE('claude-sonnet-5'), 'user'], [CLAUDE('claude-haiku-4-5'), 'user'], [gateway, 'user'], [GEMINI, 'user'], [HERE, 'user']]) {
    const body = await sent(who, [Q, CALL, RESULT, NUDGE]);
    assert.deepEqual(turns(body).at(-1), [role, `${FROM}\n${NUDGE.text}`], who[1]);
    assert.ok(!JSON.stringify(turns(body).at(-2)).includes(NUDGE.text), who[1]);
    assert.ok(!JSON.stringify(body.system ?? body.systemInstruction ?? body.messages?.[0] ?? '').includes(NUDGE.text), `${who[1]}: the rules are left alone`);
  }
});

test('straight after a plain answer it goes as a question everywhere: no app message is allowed there', async () => {
  for (const who of [CLAUDE('claude-opus-5-5'), CLAUDE('claude-sonnet-5'), OPENAI, GEMINI, HERE]) {
    assert.deepEqual(turns(await sent(who, [Q, PLAIN, NUDGE])).at(-1), ['user', `${FROM}\n${NUDGE.text}`], who[1]);
  }
});

test('two questions never go side by side, and whose words are whose stays clear', async () => {
  const roles = (body) => turns(body).map(([role]) => role).filter((r) => r !== 'system');
  assert.deepEqual(roles(await sent(HERE, [Q, NUDGE])), ['user']);
  assert.equal(turns(await sent(HERE, [Q, NUDGE])).at(-1)[1], `${Q.text}\n\n${FROM}\n${NUDGE.text}`);
  // A question after the app's words (the person stopped the answer, then asked again).
  const again = [Q, CALL, RESULT, NUDGE, { role: 'user', text: 'And Sam?' }];
  for (const who of [HERE, CLAUDE('claude-opus-5-5')]) assert.equal(turns(await sent(who, again)).at(-1)[1], `${FROM}\n${NUDGE.text}\n\nThis is from the person:\nAnd Sam?`);
  // Two of the person's own, the first never answered, with their pictures kept.
  const picture = (data) => [{ mediaType: 'image/png', data }];
  const two = await sent(CLAUDE('claude-opus-5-5'), [{ ...Q, images: picture('AAAA') }, { role: 'user', text: 'And Sam?', images: picture('BBBB') }]);
  assert.deepEqual(two.messages.filter((m) => m.role === 'user').map((m) => m.content.map((p) => p.text ?? p.source.data)), [['AAAA', 'BBBB', `${Q.text}\n\nAnd Sam?`]]);
});

test('an answer that came to nothing isn’t sent back, and the app’s words after it keep their place', async () => {
  const service = await M.service([{ id: 'a', ...CLAUDE('claude-opus-5-5')[0] }]);
  const ask = (messages) => service.stream({ provider: 'a', model: 'claude-opus-5-5' }, 'Be brief.', messages, { signal: AbortSignal.timeout(8000), maxTokens: 4000, tools: TOOLS });
  const { seen } = await wire([answer({ thinking: 'Hm, let me think about', stop: 'length' }), answer({ text: 'On Friday.' })], async () => {
    const first = await ask([Q]);
    assert.deepEqual([first.stopReason, first.text], ['length', '']);
    await ask([Q, { role: 'assistant', text: '', replay: first.replay }, NUDGE]);
  });
  assert.deepEqual(turns(bare(seen[1].body)), [['user', Q.text], ['system', NUDGE.text]]);
  service.stop();
});

test('nothing already sent is changed from one step to the next, on any service', async () => {
  for (const [connection, model] of [CLAUDE('claude-opus-5-5'), CLAUDE('claude-haiku-4-5'), OPENAI, GEMINI, HERE]) {
    const service = await M.service([{ id: 'a', ...connection }]);
    const call = (id, path) => answer({ thinking: 'Looking.', text: 'I’ll look.', calls: [{ id, name: 'read_note', args: { path } }], usage: { in: 50, out: 20 } });
    const { seen } = await wire([call('c1', 'Dana.md'), call('c2', 'Sam.md'), answer({ text: 'On Friday.' }), answer({ text: 'Both on Friday.' })], async () => {
      const messages = [Q];
      for (let step = 0; step < 4; step++) {
        const r = await service.stream({ provider: 'a', model }, 'Be brief.', [...messages], { signal: AbortSignal.timeout(8000), maxTokens: 4000, tools: TOOLS });
        messages.push({ role: 'assistant', text: r.text, ...(r.toolCalls ? { toolCalls: r.toolCalls } : {}), replay: r.replay });
        for (const c of r.toolCalls ?? []) messages.push({ role: 'tool', callId: c.id, name: c.name, text: 'Pays on Friday.' });
        messages.push(NUDGE);
      }
    });
    const bodies = seen.map((r) => bare(r.body));
    assert.equal(bodies.length, 4, model);
    for (const [i, body] of bodies.entries()) {
      if (!i) continue;
      const { list, rest } = split(body);
      const was = split(bodies[i - 1]);
      assert.deepEqual(rest, was.rest, `${model}: the rules, the tools and the rest are the same at step ${i + 1}`);
      assert.deepEqual(list.slice(0, was.list.length), was.list, `${model}: step ${i + 1} only adds to what was there`);
      assert.ok(list.length > was.list.length, model);
    }
    service.stop();
  }
});
const split = (body) => {
  const key = ['messages', 'input', 'contents'].find((k) => body[k]);
  const { [key]: list, ...rest } = body;
  return { list, rest };
};

test('Ironleaf AI takes the person’s turns, the model’s and the tools’: the app’s words go as a question there', async () => {
  const ai = hosted({ ok: true, out: { text: 'On Friday.', done: true } });
  const service = await M.service([]);
  service.useIronleafAi(ai);
  const ask = (messages) => service.stream({ provider: 'ironleaf', model: 'ironleaf-lite' }, 'Be brief.', messages, { signal: AbortSignal.timeout(5000), tools: TOOLS });
  await ask([Q, CALL, RESULT, NUDGE]);
  assert.deepEqual(ai.asked[0].messages.map((m) => [m.role, m.content]), [['user', Q.text], ['assistant', ''], ['tool', RESULT.text], ['user', `${FROM}\n${NUDGE.text}`]]);
  assert.equal(ai.asked[0].system, 'Be brief.');
  await ask([Q, NUDGE]);
  assert.deepEqual(ai.asked[1].messages.map((m) => m.role), ['user']);
  service.stop();
});
