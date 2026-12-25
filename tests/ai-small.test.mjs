// node --test tests/ai-small.test.mjs : the small model that does side jobs (src/main/providers/small.ts). It is one the
// person has, on the same connection, cheaper than the chat's own; and it is theirs to choose or switch off.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { hosted, loadModels } from './ai-models-load.mjs';

let M;
before(async () => void (M = await loadModels()));
after(() => M.close());

/** The small model for `model` on a connection, once its table has been read. */
async function small(connection, model, others = []) {
  const service = await M.service([{ id: 'a', ...connection }, ...others]);
  await Promise.all(service.connections().map((c) => M.P.readTable(c)));
  service.stop();
  return service.small({ provider: 'a', model });
}

test('Claude’s small jobs go to the newest Haiku the person has, thinking as little as it can', async () => {
  const models = ['claude-opus-5-5', 'claude-haiku-4-5', 'claude-haiku-5-5', 'claude-sonnet-5-5'];
  assert.deepEqual(await small({ kind: 'anthropic', models }, 'claude-opus-5-5'), { provider: 'a', model: 'claude-haiku-5-5', think: 'quick' });
  assert.equal((await small({ kind: 'anthropic', models: ['claude-sonnet-5-5', 'claude-haiku-4-5-20251001'] }, 'claude-sonnet-5-5')).model, 'claude-haiku-4-5-20251001');
  assert.equal(await small({ kind: 'anthropic', models }, 'claude-haiku-5-5'), null, 'the chat’s own is small already');
  assert.equal(await small({ kind: 'anthropic', models: ['claude-opus-5-5', 'claude-sonnet-5-5'] }, 'claude-opus-5-5'), null, 'one they haven’t added is never used');
});

test('OpenAI’s and Gemini’s go to their own small ones', async () => {
  const gpt = ['gpt-5.4', 'gpt-4o-mini', 'gpt-5.4-mini', 'gpt-5.4-nano', 'gpt-5.1-codex-mini', 'gpt-4o-mini-transcribe'];
  assert.equal((await small({ kind: 'openai', models: gpt }, 'gpt-5.4')).model, 'gpt-5.4-mini');
  assert.equal((await small({ kind: 'openai', models: [...gpt, 'gpt-6-luna'] }, 'gpt-5.4')).model, 'gpt-6-luna');
  assert.equal(await small({ kind: 'openai', models: ['gpt-5.4', 'gpt-5.1-codex-mini', 'gpt-4o-mini-transcribe'] }, 'gpt-5.4'), null, 'not one made for code or for speech');
  const gemini = ['gemini-3.1-pro-preview', 'gemini-2.5-flash', 'gemini-3.1-flash-lite', 'gemini-3.1-flash-lite-image'];
  assert.equal((await small({ kind: 'google', models: gemini }, 'gemini-3.1-pro-preview')).model, 'gemini-3.1-flash-lite');
  assert.equal((await small({ kind: 'google', models: gemini }, 'gemini-2.5-flash')).model, 'gemini-3.1-flash-lite');
  assert.equal((await small({ kind: 'google', models: ['gemini-3.1-pro-preview', 'gemini-2.5-flash'] }, 'gemini-3.1-pro-preview')).model, 'gemini-2.5-flash', 'the next one up when they have no lite');
});

test('it never costs as much as the chat’s own model', async () => {
  const { P } = M;
  const service = await M.service([{ id: 'a', kind: 'google', models: ['gemini-2.5-flash', 'gemini-3.5-flash-lite'] }]);
  const [conn] = service.connections();
  await P.readTable(conn);
  const cost = (id) => P.knownModel(conn, id).model.cost;
  assert.deepEqual([cost('gemini-2.5-flash').input, cost('gemini-2.5-flash').output], [cost('gemini-3.5-flash-lite').input, cost('gemini-3.5-flash-lite').output]);
  assert.equal(service.small({ provider: 'a', model: 'gemini-2.5-flash' }), null);
  service.stop();
});

test('it is never on another connection, and never chosen for one whose models can’t be told apart', async () => {
  const claude = { id: 'b', kind: 'anthropic', models: ['claude-haiku-5-5'] };
  assert.equal(await small({ kind: 'openai', models: ['gpt-5.4'] }, 'gpt-5.4', [claude]), null);
  const router = { kind: 'custom', baseURL: 'https://openrouter.ai/api/v1', models: ['openai/gpt-5.4', 'anthropic/claude-haiku-4.5'] };
  assert.equal(await small(router, 'openai/gpt-5.4', [claude]), null, 'the smaller one there is another company’s');
  assert.equal(await small({ kind: 'ollama', models: ['llama3.3:70b', 'llama3.2:3b'] }, 'llama3.3:70b'), null);
  const gone = await M.service([claude]);
  assert.equal(gone.small({ provider: 'a', model: 'gpt-5.4' }), null, 'nor for a choice that is gone');
  gone.stop();
});

test('the person can choose it, switch it off, or leave it to Ironleaf, and that is kept', async () => {
  const service = await M.service([{ id: 'a', kind: 'anthropic', models: ['claude-opus-5-5', 'claude-haiku-5-5', 'claude-sonnet-5-5'] }, { id: 'b', kind: 'custom', baseURL: 'https://openrouter.ai/api/v1', models: ['openai/gpt-5.4', 'openai/gpt-5.4-mini'] }]);
  const view = (id) => service.view().connections.find((c) => c.id === id).small;
  const opus = { provider: 'a', model: 'claude-opus-5-5' };
  assert.deepEqual(view('a'), { auto: 'claude-haiku-5-5' });
  assert.equal(view('b'), undefined, 'nothing of its own there, and nothing set');

  let told = 0;
  service.onChange(() => told++);
  await service.setSmall('a', 'claude-sonnet-5-5');
  assert.ok(told, 'the pages hear of it');
  assert.equal(service.small(opus).model, 'claude-sonnet-5-5');
  assert.deepEqual(view('a'), { auto: 'claude-haiku-5-5', set: 'claude-sonnet-5-5' });
  assert.equal(service.small({ provider: 'a', model: 'claude-sonnet-5-5' }), null, 'the same as the chat’s own');
  await service.setSmall('b', 'openai/gpt-5.4-mini');
  assert.equal(service.small({ provider: 'b', model: 'openai/gpt-5.4' }).model, 'openai/gpt-5.4-mini');

  // Kept in the file, and read back.
  const again = new M.P.ConnectionStore(service.dir);
  await again.load();
  assert.deepEqual([again.small('a'), again.small('b')], ['claude-sonnet-5-5', 'openai/gpt-5.4-mini']);

  await service.setSmall('a', false);
  assert.equal(service.small(opus), null);
  assert.deepEqual(view('a'), { auto: 'claude-haiku-5-5', set: false });
  await service.setSmall('a', null);
  assert.equal(service.small(opus).model, 'claude-haiku-5-5');

  // One that isn't theirs is turned down; one taken off the connection later leaves it to Ironleaf again.
  await assert.rejects(service.setSmall('a', 'gpt-5.4-mini'), /one of this connection’s own models/);
  await assert.rejects(service.setSmall('nobody', null), /no longer here/);
  await service.setSmall('a', 'claude-sonnet-5-5');
  await service.updateConnection('a', { models: ['claude-opus-5-5', 'claude-haiku-5-5'] });
  assert.equal(service.small(opus).model, 'claude-haiku-5-5');
  assert.deepEqual(view('a'), { auto: 'claude-haiku-5-5' }, 'and Settings doesn’t go on naming it');
  await service.removeConnection('b');
  assert.ok(!JSON.parse(readFileSync(path.join(service.dir, 'connections.json'), 'utf8')).small.b, 'and it goes with its connection');
  service.stop();
});

test('notes kept to a model on this PC never go to Ollama’s own servers for a side job', async () => {
  const service = await M.service([{ id: 'a', kind: 'ollama', models: ['llama3.3:70b', 'gpt-oss:20b-cloud', 'llama3.2:3b', 'gpt-oss:120b-cloud'] }]);
  await service.setSmall('a', 'gpt-oss:20b-cloud');
  assert.equal(service.small({ provider: 'a', model: 'llama3.3:70b' }), null);
  assert.equal(service.small({ provider: 'a', model: 'gpt-oss:120b-cloud' }).model, 'gpt-oss:20b-cloud');
  await service.setSmall('a', 'llama3.2:3b');
  assert.equal(service.small({ provider: 'a', model: 'llama3.3:70b' }).model, 'llama3.2:3b');
  service.stop();
});

test('on the plan it is the lighter of the two, unless that is switched off', async () => {
  const service = await M.service([]);
  service.useIronleafAi(hosted({ ok: true, out: { text: '' } }));
  const deep = { provider: 'ironleaf', model: 'ironleaf-deep' };
  assert.deepEqual(service.small(deep), { provider: 'ironleaf', model: 'ironleaf-lite', think: 'quick' });
  assert.equal(service.small({ provider: 'ironleaf', model: 'ironleaf-lite' }), null);
  assert.equal(service.small(null), null, 'someone who never chose has the lighter one already');
  assert.deepEqual(service.view().connections[0].small, { auto: 'ironleaf-lite' });
  await service.setSmall('ironleaf', false);
  assert.equal(service.small(deep), null);
  service.stop();
});

test('the setting has its lines in the app and the preload', () => {
  const read = (file) => readFileSync(path.join(import.meta.dirname, '..', file), 'utf8');
  assert.match(read('src/preload/index.ts'), /setSmall: \(connectionId: string, model: string \| false \| null\) => invoke<ModelsView>\('models:set-small', connectionId, model\)/);
  assert.match(read('src/main/app.ts'), /handle\('models:set-small'/);
});
