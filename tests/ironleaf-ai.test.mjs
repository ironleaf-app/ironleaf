// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/ironleaf-ai.test.mjs — Ironleaf AI, the plans' built-in AI and voice (10 Dec 2026), against the
// stand-in cloud (tests/ironleaf-ai-standin.mjs: made-up answers, no AI, no key, nothing paid):
//   - the meter's words ("2,140 of 4,000 credits used, resets 3 Jan"), the equivalents, the warnings once each;
//   - every error code of the spec in plain words, never the code itself;
//   - the client: the token and the device on every call, chat as server-sent events, a recording written down in one
//     go or in pieces, read aloud, a top-up, and live voice over a WebSocket (audio echoed, usage, ending, ended);
//   - the service: on only when the plan has `ai` and the meter answers, the warnings kept once per period;
//   - the providers: Ironleaf AI first and the default, the person's own choice kept, transcription routed to it;
//   - the public-repo rules: no key, host or address in the new code.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startAiStandin } from './ironleaf-ai-standin.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-ironleaf-ai-'));
const read = (p) => readFileSync(path.join(root, p), 'utf8');
let M;
let cloud;

before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  const src = (p) => JSON.stringify(path.join(root, p));
  writeFileSync(
    entry,
    [
      `export * as shared from ${src('src/shared/ironleaf-ai.ts')};`,
      `export * as client from ${src('src/main/ironleaf-ai/client.ts')};`,
      `export * as service from ${src('src/main/ironleaf-ai/service.ts')};`,
      `export * as providers from ${src('src/main/providers/index.ts')};`,
      `export * as connections from ${src('src/main/providers/connections.ts')};`,
    ].join('\n'),
  );
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'a.mjs'), format: 'esm', inlineDynamicImports: true }, logLevel: 'silent' });
  M = await import(pathToFileURL(path.join(work, 'a.mjs')).href);
  cloud = await startAiStandin();
});
after(async () => {
  await cloud?.close();
  rmSync(work, { recursive: true, force: true });
});

const fetchLike = (url, init) => fetch(url, init);
const deps = (over = {}) => ({ apiBase: () => cloud.apiBase, token: async () => 'made-up-token', deviceId: () => 'device-1', fetch: fetchLike, WebSocket: globalThis.WebSocket, ...over });
const NOW = Date.parse('2026-12-10T10:00:00Z');

// ── The words ──────────────────────────────────────────────────────────────────────────────────────────────────────

test('the meter in words: used of allowance, the reset day, the slim line from 75%', () => {
  const { parseUsage, meterWords, usedPercent, slimMeterShown, equivalentRows, meterTone } = M.shared;
  const u = parseUsage({ ...cloudUsage(), used: 2140, remaining: 1860 });
  assert.equal(meterWords(u, NOW), '2,140 of 4,000 credits used, resets 3 Jan');
  assert.equal(usedPercent(u), 54);
  assert.equal(slimMeterShown(u), false, 'no slim meter below 75%');
  assert.equal(slimMeterShown(parseUsage({ ...cloudUsage(), used: 3000 })), true, 'from 75%');
  assert.equal(meterTone(parseUsage({ ...cloudUsage(), used: 3700 })), 'due');
  const rows = equivalentRows(u);
  assert.equal(rows.length, 6);
  assert.deepEqual(rows[0], { label: 'A question to your notes or a writing help', each: 'about 2 credits', left: '930 questions' });
  assert.equal(rows[3].each, 'about 1 credit');
  assert.ok(parseUsage(null) === null && parseUsage({}) === null, 'nothing read from nothing');
});

test('the warnings at 75, 90 and 100 per cent, each once (a later one covers the earlier)', () => {
  const { parseUsage, warningDue, warningWords } = M.shared;
  const at = (used) => parseUsage({ ...cloudUsage(), used });
  assert.equal(warningDue(at(2000), []), null);
  assert.equal(warningDue(at(3000), []), 75);
  assert.equal(warningDue(at(3000), [75]), null);
  assert.equal(warningDue(at(3700), [75]), 90);
  assert.equal(warningDue(at(4000), []), 100);
  assert.equal(warningDue(at(3700), [100]), null, 'none below one already shown');
  assert.match(warningWords(100, at(4000), NOW), /after-hours lane until 3 Jan/);
  assert.match(warningWords(75, at(3000), NOW), /^You’ve used 75% of this month’s Ironleaf AI allowance/);
});

test('every error code in plain words, never the code', () => {
  const { aiErrorWords, parseUsage } = M.shared;
  const usage = parseUsage(cloudUsage());
  const codes = ['ai_not_in_plan', 'ai_allowance_used', 'ai_rate_limited', 'ai_too_large', 'ai_paused', 'ai_provider_error', 'signed_out', 'device', 'offline', 'something_new'];
  for (const code of codes)
    for (const purpose of ['question', 'deep', 'dictation', 'meeting', 'voice', 'read']) {
      const w = aiErrorWords({ code, lane: 'after-hours', retryAfter: 20 }, { purpose, usage, now: NOW });
      assert.ok(w.words.length > 20, `${code}/${purpose} has words`);
      assert.ok(!/ai_|_|\b(4|5)\d\d\b/.test(w.words), `${code}/${purpose} shows no code: ${w.words}`);
    }
  assert.equal(aiErrorWords({ code: 'ai_allowance_used', lane: 'after-hours' }, { usage, now: NOW }).words, 'You’ve used this month’s allowance. Questions keep working on the after-hours lane until 3 Jan.');
  assert.equal(aiErrorWords({ code: 'ai_allowance_used', lane: 'after-hours' }, { usage }).next, 'topup');
  assert.match(aiErrorWords({ code: 'ai_allowance_used' }, { purpose: 'meeting', usage, now: NOW }).words, /recording is kept/);
  assert.match(aiErrorWords({ code: 'ai_rate_limited', retryAfter: 20 }).words, /Try again in 20 seconds/);
  assert.match(aiErrorWords({ code: 'ai_too_large' }, { purpose: 'read', usage }).words, /10,000 characters/);
  assert.match(aiErrorWords({ code: 'ai_paused' }).words, /own key or a model on this PC still works/);
});

test('live messages read leniently; the quiet end is announced in words', () => {
  const { parseLiveMessage, liveEndingWords, liveEndedWords, clockWords } = M.shared;
  assert.deepEqual(parseLiveMessage('{"type":"ending","reason":"silence","inSeconds":10}'), { type: 'ending', reason: 'silence', inSeconds: 10 });
  // The cloud's own shape: `in` seconds; "paused" is its own reason; what Ironleaf said arrives as `transcript`.
  assert.deepEqual(parseLiveMessage('{"type":"ending","reason":"paused","in":0}'), { type: 'ending', reason: 'paused', inSeconds: 0 });
  assert.deepEqual(parseLiveMessage('{"type":"transcript","text":"Hello"}'), { type: 'text', role: 'ironleaf', text: 'Hello' });
  assert.deepEqual(parseLiveMessage('{"type":"ended","reason":"silence","seconds":130,"credits":2.5,"remaining":1800}'), { type: 'ended', reason: 'silence', seconds: 130, credits: 2.5, remaining: 1800 });
  assert.equal(parseLiveMessage('not json'), null);
  assert.equal(parseLiveMessage('{"type":"mystery"}'), null);
  assert.match(liveEndingWords({ reason: 'silence', inSeconds: 10 }), /No one’s spoken for two minutes, so Ironleaf will hang up in 10 seconds/);
  assert.match(liveEndedWords('silence'), /two minutes of quiet/);
  assert.equal(clockWords(185), '3:05');
  assert.equal(clockWords(3730), '1:02:10');
});

// ── The client, against the stand-in ───────────────────────────────────────────────────────────────────────────────

test('every call carries the token and the device; usage reads; chat streams in pieces', async () => {
  const c = new M.client.IronleafAiClient(deps());
  const u = await c.usage();
  assert.equal(u.allowance, 4000);
  const pieces = [];
  const out = await c.chat({ role: 'ironleaf-lite', system: 'Be brief.', messages: [{ role: 'user', content: 'What is due?' }] }, { onText: (t) => pieces.push(t) });
  assert.ok(pieces.length > 3, 'streamed in pieces');
  assert.equal(out.text, pieces.join(''));
  assert.match(out.text, /What is due\?/);
  assert.equal(out.usage.credits, 2);
  assert.equal(out.remaining, 1858);
  const calls = cloud.state.calls.filter((x) => x.route.startsWith('/ai/'));
  assert.ok(calls.every((x) => x.device === 'device-1' && x.auth), 'token and device on every call');
});

test('signed out or no device: no call is made, plain words', async () => {
  const before = cloud.state.calls.length;
  await assert.rejects(new M.client.IronleafAiClient(deps({ token: async () => null })).usage(), (e) => e.info.code === 'signed_out');
  await assert.rejects(new M.client.IronleafAiClient(deps({ deviceId: () => undefined })).usage(), (e) => e.info.code === 'device');
  assert.equal(cloud.state.calls.length, before, 'nothing sent');
});

test('each error code from the cloud reaches the client as its code (before and during a stream)', async () => {
  const c = new M.client.IronleafAiClient(deps());
  for (const code of ['ai_not_in_plan', 'ai_allowance_used', 'ai_rate_limited', 'ai_too_large', 'ai_paused', 'ai_provider_error']) {
    cloud.state.fail.chat = { code, ...(code === 'ai_rate_limited' ? { retryAfter: 12 } : {}), ...(code === 'ai_allowance_used' ? { lane: 'after-hours' } : {}) };
    await assert.rejects(c.chat({ role: 'ironleaf-lite', messages: [{ role: 'user', content: 'hi' }] }), (e) => {
      assert.equal(e.info.code, code);
      if (code === 'ai_rate_limited') assert.equal(e.info.retryAfter, 12);
      if (code === 'ai_allowance_used') assert.equal(e.info.lane, 'after-hours');
      return true;
    });
  }
  cloud.state.fail = {};
  cloud.state.failMidStream = 'ai_allowance_used';
  const pieces = [];
  await assert.rejects(c.chat({ role: 'ironleaf-lite', messages: [{ role: 'user', content: 'hello there' }] }, { onText: (t) => pieces.push(t) }), (e) => e.info.code === 'ai_allowance_used' && e.info.lane === 'after-hours');
  assert.ok(pieces.length >= 1, 'the words before the error arrived');
  cloud.state.failMidStream = '';
});

test('a recording written down: one request when small, in pieces when long', async () => {
  const c = new M.client.IronleafAiClient(deps());
  const small = await c.transcribe(new Uint8Array(4000).fill(1), 'audio/wav', { purpose: 'dictation', language: 'en' });
  assert.equal(small.text, 'Stand-in transcript for dictation.');
  assert.equal(small.segments[0].speaker, 'Speaker 1');
  const big = new Uint8Array(M.client.SINGLE_UPLOAD_MAX + 1000);
  const long = await c.transcribe(big, 'audio/webm', { purpose: 'meeting' });
  const n = Math.ceil(big.byteLength / M.client.CHUNK_BYTES);
  assert.equal(long.text, `Stand-in transcript of ${big.byteLength} bytes in ${n} pieces for meeting.`);
  assert.equal(cloud.state.calls.filter((x) => x.method === 'PUT').length, n);
});

test('read aloud: audio back with its cost; a top-up gives a Checkout address', async () => {
  const c = new M.client.IronleafAiClient(deps());
  const r = await c.speak('Read this, please.');
  assert.equal(r.mime, 'audio/wav');
  assert.equal(Buffer.from(r.audio.subarray(0, 4)).toString(), 'RIFF');
  assert.equal(r.credits, 1);
  assert.match(await c.topup(), /\/standin-checkout\?product=topup$/);
});

test('live voice: a WebSocket with the token and device; audio echoed, usage, then ended', async () => {
  const c = new M.client.IronleafAiClient(deps());
  const ws = await c.live();
  const got = { audio: 0, usage: 0, ended: null };
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('no answer from the live session')), 8000);
    ws.onopen = () => {
      ws.send(new Uint8Array(640).fill(7));
      setTimeout(() => ws.send(JSON.stringify({ type: 'end' })), 1300);
    };
    ws.onmessage = (ev) => {
      if (typeof ev.data === 'string') {
        const m = JSON.parse(ev.data);
        if (m.type === 'usage') got.usage++;
        if (m.type === 'ended') got.ended = m.reason;
      } else got.audio += ev.data.byteLength;
    };
    ws.onclose = () => (clearTimeout(t), resolve());
    ws.onerror = () => {};
  });
  assert.equal(got.audio, 640, 'the audio came back');
  assert.ok(got.usage >= 1, 'usage while talking');
  assert.equal(got.ended, 'client');
  const s = cloud.state.live.at(-1);
  assert.equal(s.device, 'device-1');
  assert.ok(s.auth);
});

// ── The service ────────────────────────────────────────────────────────────────────────────────────────────────────

function service(over = {}) {
  const dir = mkdtempSync(path.join(work, 'svc-'));
  const views = [];
  const account = { signedIn: () => true, hasAi: () => true, ...(over.account ?? {}) };
  const s = new M.service.IronleafAiService({ ...deps(), account, dataDir: dir, changed: (v) => views.push(v), ...over, account });
  return { s, views, dir };
}

test('on only with a plan that has `ai` and a meter that answers; nothing is called without one', async () => {
  const before = cloud.state.calls.length;
  const none = service({ account: { hasAi: () => false } });
  assert.equal((await none.s.refresh()).status, 'no-plan');
  assert.equal(none.s.available(), false);
  assert.equal(cloud.state.calls.length, before, 'no plan: no call at all');
  const out = service({ account: { signedIn: () => false } });
  assert.equal((await out.s.refresh()).status, 'signed-out');
  const on = service();
  const v = await on.s.refresh();
  assert.equal(v.status, 'ready');
  assert.equal(on.s.available(), true);
  cloud.state.fail.usage = { code: 'ai_not_in_plan' };
  const lapsed = service();
  assert.equal((await lapsed.s.refresh()).status, 'no-plan');
  cloud.state.fail = {};
});

test('a warning is offered until shown, then kept once for the period (and a new run remembers)', async () => {
  cloud.state.usage.used = 3100;
  const a = service();
  let v = await a.s.refresh({ force: true });
  assert.equal(v.warn, 75);
  v = await a.s.ackWarning(75);
  assert.equal(v.warn, undefined);
  const again = new M.service.IronleafAiService({ ...deps(), account: { signedIn: () => true, hasAi: () => true }, dataDir: a.dir });
  await again.load();
  assert.equal((await again.refresh()).warn, undefined, 'remembered across runs');
  cloud.state.usage.used = 3700;
  assert.equal((await again.refresh({ force: true })).warn, 90, 'the next level still shows');
  cloud.state.usage.used = 2140;
  const told = await again.told('assistant');
  assert.deepEqual(told.told, ['assistant']);
});

test('the service answers in plain words: chat, transcription and speech refusals', async () => {
  const { s } = service();
  await s.refresh({ force: true });
  cloud.state.fail.chat = { code: 'ai_allowance_used', lane: 'after-hours' };
  const r = await s.chat({ role: 'ironleaf-lite', messages: [{ role: 'user', content: 'hi' }] }, {});
  assert.equal(r.ok, false);
  assert.equal(r.words, 'You’ve used this month’s allowance. Questions keep working on the after-hours lane until 3 Jan.');
  cloud.state.fail = { transcribe: { code: 'ai_allowance_used' } };
  const t = await s.transcribe(new Uint8Array(100), 'audio/wav', { purpose: 'meeting' });
  assert.equal(t.plain, true);
  assert.match(t.error, /The recording is kept/);
  cloud.state.fail = { speak: { code: 'ai_paused' } };
  const sp = await s.speak('Words');
  assert.match(sp.error, /paused for a short while/);
  cloud.state.fail = {};
  const big = await s.speak('x'.repeat(10_001));
  assert.match(big.error, /10,000 characters/, 'too long for the plan: said before any call');
});

test('live through the service: the session opens, audio and messages come back, a refusal is said in words', async () => {
  const { s } = service();
  await s.refresh({ force: true });
  const events = [];
  const r = await s.liveStart((e) => events.push(e));
  assert.ok(r.id);
  await waitFor(() => events.some((e) => e.type === 'open'));
  s.liveAudio(r.id, new Uint8Array(320));
  s.liveTurn(r.id, 'end');
  await waitFor(() => events.some((e) => e.type === 'audio'));
  s.liveEnd(r.id);
  await waitFor(() => events.some((e) => e.type === 'closed'));
  assert.ok(events.some((e) => e.kind === 'message' && e.type === 'ended'));
  assert.deepEqual(cloud.state.live.at(-1).texts.map((t) => t.type), ['turn', 'end']);
  cloud.state.fail.live = { code: 'ai_allowance_used' };
  const ev2 = [];
  const r2 = await s.liveStart((e) => ev2.push(e));
  assert.ok(r2.id);
  await waitFor(() => ev2.some((e) => e.type === 'closed'));
  assert.match(ev2.find((e) => e.type === 'closed').words, /talking with Ironleaf is paused until 3 Jan/);
  cloud.state.fail = {};
  // The quiet end, as the cloud says it: ending first, then ended.
  cloud.state.liveEndAfterMs = 1200;
  const ev3 = [];
  await s.liveStart((e) => ev3.push(e));
  await waitFor(() => ev3.some((e) => e.type === 'closed'), 6000);
  const kinds = ev3.filter((e) => e.kind === 'message').map((e) => e.type);
  assert.ok(kinds.indexOf('ending') >= 0 && kinds.indexOf('ending') < kinds.indexOf('ended'), `ending before ended (${kinds})`);
  cloud.state.liveEndAfterMs = 0;
});

// ── The providers ──────────────────────────────────────────────────────────────────────────────────────────────────

test('the providers: Ironleaf AI first and the default; the person’s choice kept; transcription routed', async () => {
  const dir = mkdtempSync(path.join(work, 'prov-'));
  const keys = new Map();
  const store = new M.connections.ConnectionStore(dir);
  const p = new M.providers.ProviderService({ has: (id) => keys.has(id), get: (id) => keys.get(id), set: async (id, k) => void keys.set(id, k), remove: async (id) => void keys.delete(id) }, store);
  await p.start();
  assert.equal(p.effectiveChoice(null), null, 'nothing set up: nothing chosen');
  const { s } = service();
  await s.refresh({ force: true });
  let pinged = 0;
  p.onChange(() => pinged++);
  const ping = p.useIronleafAi(s);
  ping();
  const view = p.view();
  assert.equal(view.connections[0].id, 'ironleaf');
  assert.equal(view.connections[0].key, 'account');
  assert.deepEqual(view.connections[0].models.map((m) => m.id), ['ironleaf-lite', 'ironleaf-deep']);
  assert.deepEqual(p.effectiveChoice(null), { provider: 'ironleaf', model: 'ironleaf-lite' }, 'on by default');
  assert.deepEqual(p.effectiveChoice({ provider: 'ironleaf', model: 'ironleaf-deep' }), { provider: 'ironleaf', model: 'ironleaf-deep' });
  const id = await p.addConnection({ kind: 'ollama', models: ['llama-local'] });
  assert.deepEqual(p.effectiveChoice({ provider: id, model: 'llama-local' }), { provider: id, model: 'llama-local' }, 'a local model stays the person’s choice');
  const pieces = [];
  const r = await p.stream({ provider: 'ironleaf', model: 'ironleaf-deep' }, 'sys', [{ role: 'user', text: 'Plan it' }], { signal: AbortSignal.timeout(10_000), onText: (t) => pieces.push(t) });
  assert.equal(r.stopReason, 'stop');
  assert.match(r.text, /^Stand-in answer \(deep\)/);
  // A look-up goes back as the call it was, with its mark, and the answer to it: not as words from the person.
  const spec = [{ name: 'find_notes', description: 'Search', parameters: { type: 'object' } }];
  const first = { role: 'user', text: 'Which colour? [[tool]]' };
  const asked = await p.stream({ provider: 'ironleaf', model: 'ironleaf-lite' }, 'sys', [first], { signal: AbortSignal.timeout(10_000), tools: spec });
  assert.equal(asked.toolCalls[0].name, 'find_notes');
  assert.equal(asked.toolCalls[0].signature, 'stand-in-mark');
  await p.stream({ provider: 'ironleaf', model: 'ironleaf-lite' }, 'sys', [first, { role: 'assistant', text: '', toolCalls: asked.toolCalls }, { role: 'tool', callId: asked.toolCalls[0].id, name: 'find_notes', text: 'Violet.' }], { signal: AbortSignal.timeout(10_000), tools: spec });
  assert.deepEqual(cloud.state.lastChat.messages.slice(1), [
    { role: 'assistant', content: '', toolCalls: [{ name: 'find_notes', args: { q: 'stand-in' }, signature: 'stand-in-mark' }] },
    { role: 'tool', content: 'Violet.', name: 'find_notes' },
  ]);
  assert.deepEqual(p.transcribeStatus(), { ready: true, route: 'ironleaf', provider: 'Ironleaf AI', setUp: true });
  const heard = await p.transcribe(new Uint8Array(500), 'audio/wav', [], { language: 'en', purpose: 'meeting' });
  assert.equal(heard.text, 'Stand-in transcript for meeting.');
  await store.setTranscription({ connection: 'ironleaf', model: 'ironleaf-hear' });
  assert.deepEqual(store.transcription(), { connection: 'ironleaf', model: 'ironleaf-hear' }, 'Ironleaf AI can be chosen to write things down');
  // The allowance used: with tools, the answer should come the plain way (one of the free questions).
  cloud.state.fail.chat = { code: 'ai_allowance_used', lane: 'after-hours' };
  const free = (model, tools) => p.stream({ provider: 'ironleaf', model }, 'sys', [first], { signal: AbortSignal.timeout(10_000), ...(tools ? { tools } : {}) });
  assert.equal((await free('ironleaf-lite', spec)).plain, true);
  assert.equal((await free('ironleaf-lite')).plain, undefined, 'already plain: said, not asked again');
  assert.equal((await free('ironleaf-deep', spec)).plain, undefined, 'hard jobs wait');
  cloud.state.fail.chat = { code: 'ai_paused' };
  const paused = await p.stream(null, 'sys', [{ role: 'user', text: 'hi' }], { signal: AbortSignal.timeout(10_000) });
  assert.equal(paused.stopReason, 'error');
  assert.match(paused.error, /paused for a short while/);
  cloud.state.fail = {};
});

// ── The rules ──────────────────────────────────────────────────────────────────────────────────────────────────────

test('public-repo rules: no key, host, address or person in the new code; the sheet on tokens under .app', () => {
  const files = ['src/shared/ironleaf-ai.ts', 'src/main/ironleaf-ai/client.ts', 'src/main/ironleaf-ai/service.ts', 'src/main/ironleaf-ai/index.ts', 'src/renderer/src/lib/ironleafAi.ts', 'src/renderer/src/components/ironleaf-ai/AiMeter.tsx', 'src/renderer/src/components/ironleaf-ai/TalkPanel.tsx'];
  for (const f of files) {
    const t = read(f);
    assert.ok(!/https?:\/\/[a-z0-9.-]+\.[a-z]{2,}/i.test(t), `${f}: no address`);
    assert.ok(!/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/.test(t), `${f}: no IP address`);
    assert.ok(!/AIza|sk-[A-Za-z0-9]{8}|GEMINI_API_KEY|api[_-]?key\s*[:=]/i.test(t), `${f}: no key`);
    assert.ok(!/\bthe owner\b|\bhis\b/i.test(t), `${f}: no people`);
  }
  const css = read('src/renderer/src/styles/premium-32-ai.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/#[0-9a-f]{3,8}\b|rgba?\(/i.test(css), 'no colour literals');
  for (const m of css.matchAll(/font-size:\s*([^;]+);/g)) assert.match(m[1], /^var\(--fs-[a-z]+\)$/, `font sizes from the scale (${m[1]})`);
  for (const m of css.matchAll(/box-shadow:\s*([^;]+);/g)) assert.match(m[1], /^(none|var\(--[a-z0-9-]+\))$/, `shadows are tokens (${m[1]})`);
  for (const m of css.matchAll(/(?:padding|margin|gap)[a-z-]*:\s*([^;]+);/g)) assert.ok(!/\d+px/.test(m[1]), `spacing on the scale (${m[1]})`);
  for (const m of css.matchAll(/border-radius:\s*([^;]+);/g)) assert.match(m[1], /^(var\(--r-[1-4]\)|50%|inherit)$/, `radii from the scale (${m[1]})`);
  for (const sel of css.matchAll(/(^|\})\s*([^{}@]+)\{/g)) {
    const s = sel[2].trim();
    if (!s || /^(from|to|\d)/.test(s)) continue;
    for (const one of s.replace(/\([^()]*(\([^()]*\))?[^()]*\)/g, '()').split(',')) assert.ok(one.trim().startsWith('.app'), `scoped under .app (${one.trim()})`);
  }
  const main = read('src/renderer/src/main.tsx');
  assert.ok(main.indexOf("premium-32-ai.css") < main.indexOf("import './styles/kit.css';"), 'loaded before kit.css');
});

test('the wiring: dictation and meetings say what they are for; Ironleaf AI’s refusals pass through as said', () => {
  assert.match(read('src/main/meeting-recorder.ts'), /language: 'en', purpose: 'meeting'/);
  assert.match(read('src/main/meeting-recorder.ts'), /\.plain === true/);
  assert.match(read('src/main/app.ts'), /purpose: 'dictation'/);
  assert.match(read('src/main/dictation.ts'), /'ironleaf'\]\.includes\(r\.route\)/);
  assert.match(read('src/preload/index.ts'), /ironleafAi: \{/);
  assert.match(read('src/renderer/src/panels/ChatPanel.tsx'), /<SlimMeter view=\{aiView\} where="assistant" \/>/);
  assert.match(read('src/renderer/src/components/account/AccountSettings.tsx'), /<FullMeter view=\{ai\} \/>/);
});

test('a plan is offered the same way everywhere: Standard, Plus and Pro, monthly or yearly, and Compare plans', () => {
  const { PLAN_OFFERS, planPrice } = M.shared;
  assert.deepEqual(PLAN_OFFERS.map((p) => [p.id, planPrice(p, 'month'), planPrice(p, 'year')]), [['standard', 'A$15', 'A$150'], ['plus', 'A$29', 'A$290'], ['pro', 'A$49', 'A$490']]);
  const meter = read('src/renderer/src/components/ironleaf-ai/AiMeter.tsx');
  assert.match(meter, /export function PlanRow/);
  assert.match(meter, /account\.checkout\(\{ product, interval \}\)/, 'the one Checkout call, with the plan and the interval');
  assert.match(meter, /openSite\('pricing'\)[\s\S]{0,80}Compare plans/);
  assert.match(meter, /<PlanRow compact=\{compact\} \/>/, 'the no-plan notes offer the three');
  assert.match(read('src/renderer/src/components/account/AccountSettings.tsx'), /<PlanRow \/>/, 'Settings › Account');
  assert.match(read('src/renderer/src/components/SyncSettings.tsx'), /<PlanRow \/>/, 'Sync’s upgrade');
  assert.doesNotMatch(read('src/renderer/src/components/SyncSettings.tsx'), /cloudSync\.upgrade\(\)/);
});

function cloudUsage() {
  return { plan: 'standard', period: { start: '2026-12-03T00:00:00Z', end: '2027-01-03T00:00:00Z' }, allowance: 4000, used: 2140, topup: 0, remaining: 1860, state: 'ok', lane: 'standard', limits: { speakChars: 10000, transcribeHours: 3, liveMinutes: 30 }, equivalents: { question: 2, deep: 25, meetingHour: 70, dictationMinute: 1, voiceMinute: 15, readMinute: 18 }, recent: [] };
}

async function waitFor(fn, ms = 4000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error('waited too long');
}
// ── Community ──────────────────────────────────────────────────────────────────────────────────────────────────────

test('without a plan that has AI nothing leaves this PC: no question, recording, text or voice', async () => {
  for (const [what, account] of [
    ['a free account', { signedIn: () => true, hasAi: () => false }],
    ['signed out', { signedIn: () => false, hasAi: () => false }],
    ['accounts turned off', { signedIn: () => true, hasAi: () => true, off: () => true }],
  ]) {
    const sent = [];
    class Socket {
      constructor(url) {
        sent.push(url);
      }
    }
    const s = new M.service.IronleafAiService({ ...deps({ fetch: async (url) => (sent.push(url), new Response('{}')), WebSocket: Socket }), account, dataDir: path.join(work, 'community') });
    assert.equal(s.available(), false, what);
    await s.refresh({ force: true });
    for (const role of ['ironleaf-lite', 'ironleaf-deep']) {
      const r = await s.chat({ role, messages: [{ role: 'user', content: 'my private note' }] });
      assert.equal(r.ok, false);
    }
    for (const purpose of ['dictation', 'meeting']) {
      assert.ok((await s.transcribe(new Uint8Array(1000), 'audio/wav', { purpose, seconds: 5 })).error, what);
      assert.ok((await s.transcribe(new Uint8Array(30_000_000), 'audio/wav', { purpose, seconds: 900 })).error, what);
    }
    assert.ok((await s.speak('my private note')).error, what);
    assert.ok((await s.liveStart(() => {})).error, what);
    await assert.rejects(() => s.client.live());
    await assert.rejects(() => s.topup());
    assert.deepEqual(sent, [], `${what}: something was sent`);
  }
});

test('a payment that did not go through is said plainly', () => {
  const w = M.shared.aiErrorWords({ code: 'ai_payment_due' });
  assert.match(w.words, /payment/);
  assert.doesNotMatch(w.words, /ai_/);
});
