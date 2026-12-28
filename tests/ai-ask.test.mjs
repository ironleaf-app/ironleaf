// node --test tests/ai-ask.test.mjs — one question for an answer in a shape (src/main/ai.ts askJson): it thinks quickly, so
// a meeting's minutes don't take minutes, and a caller stopping it stops the wait. Made-up models and replies only.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-ai-ask-'));
let A;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  await build({ input: path.join(root, 'src/main/ai.ts'), platform: 'node', external: [/^node:/], output: { file: path.join(work, 'a.mjs'), format: 'esm' }, logLevel: 'silent' });
  A = await import(pathToFileURL(path.join(work, 'a.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** An AiService on a stand-in model: what each ask sent, and the reply it gets. */
function asked(levels, reply = { text: '{"summary":"Done."}', stopReason: 'stop' }) {
  const sent = [];
  const settings = { raw: { model: { provider: 'muse', model: 'muse-1.3' } } };
  const providers = {
    view: () => ({ neuralSpark: 'found', connections: [{ id: 'muse', name: 'Muse', models: [{ id: 'muse-1.3', name: 'Muse 1.3', levels }] }], neuralSparkDefault: null }),
    effectiveChoice: (c) => c ?? { provider: 'muse', model: 'muse-1.3' },
    stream: async (choice, system, messages, opts) => {
      sent.push({ choice, system, messages, opts });
      return typeof reply === 'function' ? reply(opts) : reply;
    },
  };
  return { ai: new A.AiService(settings, {}, providers), sent };
}

test('a question with an answer in a shape is asked to think quickly, and its reply is read', async () => {
  const { ai, sent } = asked(['low', 'medium', 'high', 'xhigh']);
  const r = await ai.askJson('Reply with JSON only.', 'Meeting: Cart retry', 5000, 4000);
  assert.deepEqual(r, { reply: { summary: 'Done.' } });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].opts.think, 'quick', 'filling in a shape needs no more: which level that is, the model layer knows');
  assert.equal(sent[0].opts.maxTokens, 4000);
});

test('stopping the caller aborts the wait; a timeout still ends it', async () => {
  const slow = asked(['low'], () => new Promise(() => {}));
  const c = new AbortController();
  const p = slow.ai.askJson('s', 'u', 5000, 4000, { signal: c.signal });
  await wait(20);
  assert.equal(slow.sent.length, 1);
  c.abort();
  await wait(20);
  assert.equal(slow.sent[0].opts.signal.aborted, true, 'the abort reaches the model wait');
  const quick = asked(['low'], (opts) => new Promise((resolve) => opts.signal.addEventListener('abort', () => resolve({ text: '', stopReason: 'aborted', error: 'Stopped.' }))));
  const c2 = new AbortController();
  const p2 = quick.ai.askJson('s', 'u', 5000, 4000, { signal: c2.signal });
  await wait(20);
  c2.abort();
  assert.deepEqual(await p2, { reply: null, error: 'Stopped.' }, 'a stopped ask says it was stopped');
  void p.catch(() => {});
  const hanging = asked(['low'], (opts) => new Promise((resolve) => opts.signal.addEventListener('abort', () => resolve({ text: '', stopReason: 'aborted', error: 'Stopped.' }))));
  // AbortSignal.timeout's timer does not hold the event loop open (in the app, Electron's loop does), so the test
  // holds it while it waits, or node:test would cancel the test before the timeout fires.
  const hold = setInterval(() => {}, 1000);
  try {
    assert.deepEqual(await hanging.ai.askJson('s', 'u', 60, 4000), { reply: null, error: 'Stopped.' }, 'a wait past its timeout still ends');
  } finally {
    clearInterval(hold);
  }
});
