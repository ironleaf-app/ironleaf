// node --test tests/ai-gone-model.test.mjs : where a question goes. A model the person chose that is no longer here stops
// the question, in words, and is never swapped for another company's; and "local" is judged by the address, on this PC
// or on the network, whatever kind of connection it is (src/main/providers/index.ts, src/shared/biz-local-ai.ts).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { load } from './desk-load.mjs';
import { answer, hosted, loadModels, wire } from './ai-models-load.mjs';

const root = path.join(import.meta.dirname, '..');
let M;
let L;
before(async () => {
  M = await loadModels();
  L = await load('src/shared/biz-local-ai.ts');
});
after(() => M.close());

const mine = { id: 'mine', kind: 'ollama', name: 'My own PC', models: ['llama3.2'] };
const cloud = { id: 'cloud', kind: 'anthropic', name: 'Anthropic', models: ['claude-opus-5-5', 'claude-haiku-5-5'] };
const ask = (service, choice) => wire(answer({ text: 'Hi' }), () => service.stream(choice, 'Be brief.', [{ role: 'user', text: 'What did I write about the sale?' }], { signal: AbortSignal.timeout(5000) }));

test('someone whose own model is gone is told, and their notes go to no one else', async () => {
  const service = await M.service([mine, cloud]);
  service.useIronleafAi(hosted({ ok: true, out: { text: 'Hi', done: true } }));
  const choice = { provider: 'mine', model: 'llama3.2' };
  assert.deepEqual(service.effectiveChoice(choice), choice);
  await service.removeConnection('mine');
  assert.equal(service.effectiveChoice(choice), null, 'nothing stands in for it');
  const { result, seen } = await ask(service, choice);
  assert.equal(seen.length, 0, 'nothing was sent');
  assert.equal(result.error, 'The model you chose, llama3.2, is no longer here. Choose another in Settings.');
  assert.deepEqual(result.failure, { kind: 'model', words: result.error, link: { label: 'Open AI settings', place: 'settings:models' } });
  assert.equal(service.problem(choice).words, result.error, 'Settings and the chat say the same');

  // A model no longer ticked, on a connection that is still there: by its name, not its code.
  await service.view();
  await M.P.readTable(service.connections()[0]);
  await service.updateConnection('cloud', { models: ['claude-haiku-5-5'] });
  const gone = await ask(service, { provider: 'cloud', model: 'claude-opus-5-5' });
  assert.deepEqual([gone.seen.length, gone.result.error], [0, 'The model you chose, Claude Opus 5.5, is no longer here. Choose another in Settings.']);
  service.stop();
});

test('someone who never chose still gets the first one that can answer', async () => {
  const service = await M.service([{ ...cloud, key: null }, mine]);
  assert.deepEqual(service.effectiveChoice(null), { provider: 'mine', model: 'llama3.2' });
  assert.equal(service.problem(null), null);
  service.useIronleafAi(hosted({ ok: true, out: { text: 'Hi', done: true } }));
  assert.deepEqual(service.effectiveChoice(null), { provider: 'ironleaf', model: 'ironleaf-lite' });
  // Chosen, but its key is missing: that is said, and still nothing else answers.
  assert.equal(service.problem({ provider: 'cloud', model: 'claude-opus-5-5' }).kind, 'key');
  assert.equal((await ask(service, { provider: 'cloud', model: 'claude-opus-5-5' })).seen.length, 0);
  service.stop();
});

test('someone who chose Ironleaf AI is told why it isn’t answering, and no key of theirs is used instead', async () => {
  const service = await M.service([cloud]);
  const choice = { provider: 'ironleaf', model: 'ironleaf-deep' };
  const words = 'Sign in to your Ironleaf account to use Ironleaf AI, or use your own key in Settings › AI.';
  service.useIronleafAi({ ...hosted({ ok: false, code: 'signed_out', words, partial: '' }), available: () => false, view: () => ({ status: 'signed-out', words, told: [], readAloud: 'pc' }) });
  assert.equal(service.effectiveChoice(choice), null);
  assert.deepEqual([service.problem(choice).kind, service.problem(choice).words, service.problem(choice).link.place], ['key', words, 'settings:account']);
  const { result, seen } = await ask(service, choice);
  assert.deepEqual([seen.length, result.error], [0, words]);
  service.stop();
});

test('recordings go to no one else either', async () => {
  const service = await M.service([{ id: 'whisper', kind: 'custom', name: 'Whisper here', baseURL: 'http://127.0.0.1:9000/v1', noAuth: true, models: [] }], { transcription: { connection: 'whisper', model: 'whisper-1' } });
  let heard = 0;
  service.useIronleafAi({ ...hosted(), transcribe: async () => (heard++, { text: 'Heard' }) });
  await service.removeConnection('whisper');
  const words = 'The connection you chose to write recordings down is no longer here. Choose another in Settings › AI.';
  const got = await service.transcribe(new Uint8Array(4), 'audio/wav');
  assert.deepEqual([got.error, heard], [words, 0]);
  assert.deepEqual([service.transcribeStatus().ready, service.view().transcription, service.view().transcriptionGone], [false, null, words]);
  // Kept over a restart, and gone the moment they choose again.
  assert.deepEqual(JSON.parse(readFileSync(path.join(service.dir, 'connections.json'), 'utf8')).transcription, { connection: 'whisper', model: 'whisper-1' });
  await service.setTranscription(null);
  assert.equal((await service.transcribe(new Uint8Array(4), 'audio/wav')).text, 'Heard');
  assert.equal(service.view().transcriptionGone, undefined);
  service.stop();
});

test('removing a connection keeps the choice that went with it', () => {
  const app = readFileSync(path.join(root, 'src/main/app.ts'), 'utf8');
  const remove = app.slice(app.indexOf("handle('models:remove-connection'"), app.indexOf("handle('models:set-key'"));
  assert.doesNotMatch(remove, /settings\.update/, 'clearing it would make someone who chose into someone who never did');
  assert.match(app, /choiceGone/, 'and Settings is given the words');
});

test('local goes by the address, and on this PC is told from on the network', () => {
  const at = (kind, baseURL) => L.placeOf({ kind, baseURL });
  for (const here of ['http://127.0.0.1:11434/v1', 'http://localhost:1234/v1', 'http://[::1]:8080/v1', 'http://0.0.0.0:8000', 'http://127.8.8.8', 'http://[::ffff:127.0.0.1]:9000']) {
    for (const kind of ['ollama', 'custom', 'openai']) assert.equal(at(kind, here), 'this-pc', `${kind} ${here}`);
  }
  for (const near of ['http://192.168.1.40:11434/v1', 'http://10.0.2.15:8000/v1', 'http://172.20.0.5/v1', 'http://office-ai.local:8080', 'http://office-ai:8080', 'http://[fd12:3456::1]:80', 'http://[::ffff:192.168.1.4]']) {
    for (const kind of ['ollama', 'custom']) assert.equal(at(kind, near), 'network', `${kind} ${near}`);
  }
  for (const away of ['https://ollama.example/v1', 'http://203.0.113.9:11434/v1', 'https://openrouter.example/v1', 'http://10.example.com', 'http://localhost.example.com', 'http://[2001:db8::1]:11434', '']) {
    for (const kind of ['ollama', 'custom']) assert.equal(at(kind, away), null, `${kind} ${away}`);
  }
  assert.deepEqual(L.PLACE_WORDS, { 'this-pc': 'On this PC', network: 'On your network' });
  assert.equal(L.isLocalConnection({ kind: 'ollama', baseURL: 'https://ollama.example/v1' }), false, 'an Ollama somewhere else is not private');
});

test('the page is told where each one runs', async () => {
  const service = await M.service([mine, { ...mine, id: 'far', baseURL: 'https://ollama.example/v1' }, { id: 'lan', kind: 'custom', baseURL: 'http://192.168.1.40:8000/v1', noAuth: true, models: ['m'] }, cloud]);
  assert.deepEqual(service.view().connections.map((c) => [c.id, c.local, c.place]), [['mine', true, 'this-pc'], ['far', undefined, undefined], ['lan', true, 'network'], ['cloud', undefined, undefined]]);
  service.stop();
  // Ollama's cloud models are asked through an Ollama here and run on Ollama's servers.
  const both = await M.service([{ ...mine, models: ['llama3.2', 'gpt-oss:120b-cloud', 'glm-4.6:cloud', 'cloudy'] }]);
  assert.deepEqual(both.view().connections[0].models.map((m) => m.away), [undefined, true, true, undefined]);
  both.stop();
});
