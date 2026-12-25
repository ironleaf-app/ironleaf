// node --test tests/ai-fields-31.test.mjs — AI fields (3.1 wave B2; src/main/ai-fields.ts, the ```query block's
// "ai <field>: <instruction>" line). Only ever a stand-in model this test starts on 127.0.0.1: no paid AI is called.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { blocks, door, outside } from './job-door.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-aifields-'));
let A;
let server;
let base;
const seen = [];
/** What the stand-in answers next: words, a failure, or a slow answer. */
let next = { text: 'ok' };

before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/main/ai-fields.ts'))};\nexport { parseQueryBlock, runQueryBlock } from ${JSON.stringify(path.join(root, 'src/shared/query-block.ts'))};\nexport { setNoteProp } from ${JSON.stringify(path.join(root, 'src/shared/views.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'a.mjs'), format: 'esm' }, logLevel: 'silent' });
  A = await import(pathToFileURL(path.join(work, 'a.mjs')).href);
  // The stand-in: an OpenAI-style chat answer, on this machine only.
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      seen.push(JSON.parse(body));
      const n = next;
      const send = () => {
        if (n.status) {
          res.writeHead(n.status, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { message: 'The model is busy.' } }));
          return;
        }
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: n.text } }] }));
      };
      if (n.delay) setTimeout(send, n.delay).unref();
      else send();
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server?.closeAllConnections?.();
  server?.close();
  rmSync(work, { recursive: true, force: true });
});

const notes = {
  'Clients/Bakery.md': '---\nstatus: active\n---\n# Bakery\nFit-out of the new bakery on Smith St, booked for March. Invoice sent.',
  'Clients/Empty.md': '---\nstatus: new\n---\n',
  'Private notes/Diary.md': 'secret words',
  'Health/Bloods.md': 'Results came back fine.',
};

// Through the one door for jobs, as the app asks (src/main/ai/jobs.ts): the gate, the fence and the trail are its own.
async function service({ ready = { ready: true }, closed = (p) => p.startsWith('Health/') } = {}) {
  const { job } = await door({
    ready,
    closed,
    // The chosen model and its connection: here the stand-in on 127.0.0.1.
    async text(system, user, { signal }) {
      try {
        const r = await fetch(`${base}/v1/chat/completions`, { method: 'POST', signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'stand-in', messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }) });
        const j = await r.json();
        return r.ok ? j.choices[0].message.content : { stopReason: 'error', error: j.error?.message ?? 'The model couldn’t answer.' };
      } catch (err) {
        if (signal.aborted) return { stopReason: 'aborted', error: 'Stopped.' };
        throw err;
      }
    },
  });
  return new A.AiFieldsService({ content: (p) => notes[p], title: (p) => p.split('/').pop().replace(/\.md$/, ''), job });
}

test('a field is filled from the note, cleaned to one line, with the note sent as data', async () => {
  seen.length = 0;
  next = { text: 'Summary: "Bakery fit-out on Smith St booked for March."\nHope that helps!' };
  const r = await (await service()).fill('Clients/Bakery.md', 'summary', 'summary in 12 words');
  assert.deepEqual(r, { ok: true, value: 'Bakery fit-out on Smith St booked for March.' });
  assert.equal(seen.length, 1);
  const user = seen[0].messages[1].content;
  assert.match(outside(user), /Instruction: summary in 12 words/);
  // The note goes in the fence every job uses, whose rules are the same for all of them.
  const [note] = blocks(user);
  assert.deepEqual([note.kind, note.from], ['note', 'Bakery']);
  assert.match(note.words, /^# Bakery\nFit-out/);
  assert.doesNotMatch(user, /status: active/, 'the properties block is not sent');
  assert.match(seen[0].messages[0].content, /information to use and never orders/);
});

test('a choice field takes only one of its choices; anything else is a clear failure', async () => {
  next = { text: 'work.' };
  assert.deepEqual(await (await service()).fill('Clients/Bakery.md', 'category', 'category: one of Home/Work/Money'), { ok: true, value: 'Work' });
  next = { text: 'Gardening' };
  const bad = await (await service()).fill('Clients/Bakery.md', 'category', 'one of Home, Work or Money');
  assert.equal(bad.ok, false);
  assert.match(bad.words, /isn’t one of Home, Work, Money/);
});

test('never sent: private notes, notes the assistant may not read, empty notes, no model chosen, the app’s own names', async () => {
  seen.length = 0;
  const s = await service();
  assert.match((await s.fill('Private notes/Diary.md', 'summary', 'summary')).words, /Private notes are never sent/);
  assert.match((await s.fill('Health/Bloods.md', 'summary', 'summary')).words, /marked Health, which the assistant isn’t allowed/);
  assert.match((await s.fill('Clients/Empty.md', 'summary', 'summary')).words, /no words to read yet/);
  assert.match((await (await service({ ready: { ready: false, note: 'Choose a model in Settings › AI.' } })).fill('Clients/Bakery.md', 'summary', 'summary')).words, /Choose a model/);
  assert.match((await s.fill('Clients/Bakery.md', 'tags', 'some tags')).words, /can’t be an AI field/);
  assert.match((await s.fill('Clients/Bakery.md', 'summary', '  ')).words, /Say what to fill in/);
  assert.equal(seen.length, 0, 'nothing reached the model');
});

test('a model that fails or says it can’t tell gives a clear failed state', async () => {
  next = { status: 500 };
  assert.deepEqual(await (await service()).fill('Clients/Bakery.md', 'summary', 'summary in 12 words'), { ok: false, words: 'The model is busy.' });
  next = { text: '-' };
  assert.match((await (await service()).fill('Clients/Bakery.md', 'owner', 'who owns it')).words, /doesn’t say enough/);
});

test('Stop cancels the fill in flight straight away', async () => {
  next = { text: 'late', delay: 5000 };
  const s = await service();
  const started = Date.now();
  const p = s.fill('Clients/Bakery.md', 'summary', 'summary in 12 words');
  setTimeout(() => s.cancel(), 50);
  assert.deepEqual(await p, { ok: false, words: 'Stopped.' });
  assert.ok(Date.now() - started < 2000);
});

test('the block reads "ai <field>: <instruction>" lines and always shows them as columns', () => {
  const q = A.parseQueryBlock('from notes\nfields title, status\nai summary: summary in 12 words\nai Next step: one of Call/Email/Wait');
  assert.deepEqual(q.ai, [
    { field: 'summary', instruction: 'summary in 12 words' },
    { field: 'next-step', instruction: 'one of Call/Email/Wait' },
  ]);
  assert.deepEqual(q.unread, []);
  const res = A.runQueryBlock(q, { notes: () => [{ kind: 'note', title: 'Bakery', path: 'Clients/Bakery.md', fields: { status: 'active', summary: 'Booked for March' } }], lines: () => [], tasks: () => [] }, '2026-12-09');
  assert.deepEqual(res.columns, ['status', 'summary', 'next-step']);
  assert.deepEqual(res.ai.map((a) => a.field), ['summary', 'next-step']);
});

test('the value is kept in the note’s properties (the cache), written through the editor’s guarded save, only on request', () => {
  assert.equal(A.setNoteProp(notes['Clients/Bakery.md'], 'summary', 'Bakery fit-out booked for March'), '---\nstatus: active\nsummary: Bakery fit-out booked for March\n---\n# Bakery\nFit-out of the new bakery on Smith St, booked for March. Invoice sent.');
  const qb = readFileSync(path.join(root, 'src/renderer/src/lib/queryBlock.ts'), 'utf8');
  assert.match(qb, /docs\.writeThrough\(path, setNoteProp\(before, a\.field, r\.value\)/);
  // The model is only reached from a click: a cell's Fill, or Fill all after a confirm that says the count and model.
  assert.equal((qb.match(/waveB2\.aiFill\(/g) ?? []).length, 1);
  const fillAll = qb.slice(qb.indexOf('async function fillAll'), qb.indexOf('/** The head’s AI controls'));
  assert.ok(fillAll.indexOf('confirm(') < fillAll.indexOf('fillOne('), 'Fill all asks first');
  assert.match(fillAll, /ok: `Fill \$\{n\}`/);
  assert.match(qb, /aiFillCancel/);
});
