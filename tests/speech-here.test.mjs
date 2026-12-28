// Speech written down on this PC (src/main/speech): what the model hears of a sound, the words read back out of it, the
// model fetched and held to its fingerprint, and the thread it runs on. The model itself is a stand-in here.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { build } from 'rolldown';

const root = path.join(import.meta.dirname, '..');
const work = mkdtempSync(path.join(tmpdir(), 'speech-here-'));
const at = (p) => JSON.stringify(path.join(root, p));
let M;
before(async () => {
  writeFileSync(path.join(work, 'e.ts'), `export * from ${at('src/main/speech/engine.ts')};\nexport * from ${at('src/main/speech/store.ts')};\nexport { SpeechHere, NOT_HERE } from ${at('src/main/speech/index.ts')};\nexport { encodeWav } from ${at('src/shared/recorder.ts')};\n`);
  await build({ input: path.join(work, 'e.ts'), platform: 'node', external: [/^node:/, 'electron'], output: { file: path.join(work, 'm.mjs'), format: 'esm', codeSplitting: false }, logLevel: 'silent' });
  M = await import(pathToFileURL(path.join(work, 'm.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const tone = (hz, seconds, loud = 0.4) => Float32Array.from({ length: Math.round(seconds * 16000) }, (_, i) => loud * Math.sin((2 * Math.PI * hz * i) / 16000));

test('what the model hears: eighty bands a hundredth of a second apart, evened out, the pitch in its own band', () => {
  const sound = new Float32Array(32000);
  sound.set(tone(440, 1), 0);
  sound.set(tone(3000, 1), 16000);
  const f = M.featuresOf(sound);
  assert.deepEqual([f.valid, f.frames, f.data.length], [200, 201, 80 * 201]);
  const loudest = (t) => Array.from({ length: 80 }, (_, b) => f.data[b * 201 + t]);
  for (let b = 0; b < 80; b++) {
    const row = f.data.subarray(b * 201, b * 201 + 200);
    const mean = row.reduce((a, x) => a + x, 0) / 200;
    assert.ok(Math.abs(mean) < 1e-3, `band ${b} is evened out`);
    assert.equal(f.data[b * 201 + 200], 0, 'the frame past the end is empty');
  }
  // 440 Hz sits in the low bands and 3 kHz high up: each band louder in its own second than in the other.
  const low = 11;
  const high = 53;
  assert.ok(loudest(50)[low] > loudest(150)[low] && loudest(150)[high] > loudest(50)[high]);
});

test('long sound is cut where it is quiet, none of it lost', () => {
  const sound = tone(300, 70);
  sound.fill(0, 20 * 16000, 21 * 16000);
  sound.fill(0, 44 * 16000, 45 * 16000);
  const cuts = M.piecesOf(sound);
  assert.equal(cuts[0][0], 0);
  assert.equal(cuts.at(-1)[1], sound.length);
  for (let i = 1; i < cuts.length; i++) assert.equal(cuts[i][0], cuts[i - 1][1]);
  assert.ok(cuts.every(([a, b]) => (b - a) / 16000 <= 28));
  assert.ok(cuts[0][1] >= 20 * 16000 && cuts[0][1] <= 21 * 16000, 'the first cut is in the first silence');
  assert.deepEqual(M.piecesOf(tone(300, 3)).length, 1);
});

/** A model that says these pieces of words: [frame, piece, frames to move on]. */
const VOCAB = ['<unk>', '▁We', '▁meet', '▁on', '▁Mon', 'day', '.', '▁Bring', '▁the', '▁key', 's', ...Array.from({ length: 1013 }, (_, i) => `x${i}`)];
const vocabulary = [...VOCAB, '<blk>'].map((p, i) => `${p} ${i}`).join('\n');
class Tensor {
  constructor(type, data, dims) {
    Object.assign(this, { type, data, dims });
  }
}
const BLANK = 1024;
function standIn(script, seen = {}) {
  const encoder = {
    inputNames: ['audio_signal', 'length'], outputNames: ['outputs', 'encoded_lengths'], inputMetadata: [{ name: 'length', type: 'int64' }],
    run: async (f) => {
      const frames = Math.ceil(Number(f.length.data[0]) / 8);
      (seen.pieces ??= []).push(frames);
      const data = new Float32Array(512 * frames);
      for (let t = 0; t < frames; t++) data[t] = t;
      return { outputs: new Tensor('float32', data, [1, 512, frames]), encoded_lengths: new Tensor('int64', BigInt64Array.of(BigInt(frames)), [1]) };
    },
    release: async () => undefined,
  };
  const decoder = {
    inputNames: ['encoder_outputs', 'targets', 'target_length', 'input_states_1', 'input_states_2'], outputNames: ['outputs', 'prednet_lengths', 'output_states_1', 'output_states_2'],
    inputMetadata: [{ name: 'targets', type: 'int32' }, { name: 'target_length', type: 'int32' }],
    run: async (f) => {
      const t = f.encoder_outputs.data[0];
      const last = f.targets.data[0];
      (seen.types ??= new Set()).add(f.targets.type);
      const said = f.input_states_1.data[0];
      const next = script[said];
      const out = new Float32Array(1030);
      const hit = next && next[0] === t && (last === (script[said - 1]?.[1] ?? BLANK));
      out[hit ? next[1] : BLANK] = 5;
      out[1025 + (hit ? next[2] : next ? Math.min(4, Math.max(1, next[0] - t)) : 4)] = 5;
      return { outputs: new Tensor('float32', out, [1, 1, 1, 1030]), prednet_lengths: new Tensor('int32', Int32Array.of(1), [1]), output_states_1: new Tensor('float32', new Float32Array(640).fill(said + 1), [1, 1, 640]), output_states_2: new Tensor('float32', new Float32Array(640), [1, 1, 640]) };
    },
    release: async () => undefined,
  };
  return [encoder, decoder];
}

test('the words come out whole, with their moments, and a stuck model still moves on', async () => {
  const seen = {};
  const [e, d] = standIn([[2, 1, 2], [4, 2, 0], [4, 3, 3], [7, 4, 1], [8, 5, 0], [8, 6, 4], [60, 7, 1], [61, 8, 1], [62, 9, 0], [62, 10, 0], [62, 6, 1]], seen);
  const words = await new M.SpeechEngine({ Tensor }, e, d, vocabulary).hear(tone(300, 8));
  assert.deepEqual(words.map((w) => w.text), ['We', 'meet', 'on', 'Monday.', 'Bring', 'the', 'keys.']);
  assert.deepEqual([words[0].start, words[3].start, words[4].start].map((n) => Math.round(n * 100) / 100), [0.16, 0.56, 4.8]);
  assert.deepEqual([...seen.types], ['int32'], 'whole numbers go in the size the model was saved with');
  assert.deepEqual(M.linesFrom(words), [{ start: 0.16, text: 'We meet on Monday.' }, { start: 4.8, text: 'Bring the keys.' }]);
  // Always the same piece and never a step on: ten at one moment at most, then the next.
  const stuck = { ...d, run: async () => ({ outputs: new Tensor('float32', Float32Array.from({ length: 1030 }, (_, i) => (i === 1 || i === 1025 ? 1 : 0)), [1, 1030]), output_states_1: new Tensor('float32', new Float32Array(640), [1, 1, 640]), output_states_2: new Tensor('float32', new Float32Array(640), [1, 1, 640]) }) };
  assert.equal((await new M.SpeechEngine({ Tensor }, e, stuck, vocabulary).hear(tone(300, 1))).length, 130);
});

test('a sound file is read whatever its rate and channels, and anything else is told apart', () => {
  const wav = M.encodeWav(tone(440, 0.5));
  assert.equal(M.soundOf(wav).length, 8000);
  assert.ok(Math.abs(M.soundOf(wav)[100] - tone(440, 0.5)[100]) < 0.001);
  assert.equal(M.soundOf(M.encodeWav(tone(440, 0.5), 48000)).length, 2666);
  assert.equal(M.soundOf(new Uint8Array(200)), null);
});

// ── Fetching it ──
const sum = (b) => createHash('sha256').update(b).digest('hex');
const bytes = (n, k) => Buffer.from(Uint8Array.from({ length: n }, (_, i) => (i * k) % 251));
const FILES = { 'vocab.txt': Buffer.from(vocabulary), 'decoder_joint-model.int8.onnx': bytes(40_000, 3), 'encoder-model.int8.onnx': bytes(3_000_000, 7) };
const LIST = Object.entries(FILES).map(([name, b]) => ({ name, size: b.length, sha256: sum(b) }));
async function serve(change = () => null) {
  const asked = [];
  const server = http.createServer((req, res) => {
    const name = req.url.slice(1);
    asked.push([name, req.headers.range ?? '']);
    const body = change(name, asked.length) ?? FILES[name];
    const from = Number(/bytes=(\d+)-/.exec(req.headers.range ?? '')?.[1] ?? 0);
    if (body === 'cut') {
      res.writeHead(200, { 'content-length': FILES[name].length });
      res.write(FILES[name].subarray(0, 1_000_000));
      return setTimeout(() => res.destroy(), 40);
    }
    res.writeHead(from ? 206 : 200).end(body.subarray(from));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return { asked, from: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() };
}
const folder = (n) => path.join(work, n);

test('the model is fetched once, carries on from where it stopped, and is taken off again', async () => {
  let cuts = 1;
  const s = await serve((name) => (name.startsWith('encoder') && cuts-- > 0 ? 'cut' : null));
  const store = new M.SpeechStore(folder('a'), fetch, LIST, s.from);
  const told = [];
  store.onChange(() => told.push(store.view()));
  await store.get();
  assert.equal(store.view().state, 'none');
  assert.match(store.view().problem, /carries on from where it stopped/);
  await store.get();
  assert.deepEqual([store.view().state, store.view().have, store.view().problem], ['ready', store.view().size, undefined]);
  assert.match(s.asked.at(-1)[1], /^bytes=\d+-$/, 'the rest only');
  assert.equal(s.asked.filter(([n]) => n === 'vocab.txt').length, 1, 'what was here already is not fetched twice');
  assert.equal(sum(readFileSync(path.join(folder('a'), 'encoder-model.int8.onnx'))), LIST[2].sha256);
  assert.ok(told.some((v) => v.state === 'fetching' && v.have > 0 && v.have < v.size), 'it says how far it is');
  const later = new M.SpeechStore(folder('a'), fetch, LIST, s.from);
  assert.equal((await later.look()).state, 'ready', 'known again another day');
  await later.remove();
  assert.equal(existsSync(folder('a')), false);
  assert.equal(later.view().state, 'none');
  s.close();
});

test('a file that isn’t the one known is thrown away and never used; Stop stops', async () => {
  const s = await serve((name) => (name.startsWith('decoder') ? bytes(40_000, 5) : null));
  const store = new M.SpeechStore(folder('b'), fetch, LIST, s.from);
  await store.get();
  assert.equal(store.view().state, 'none');
  assert.match(store.view().problem, /isn’t the speech model/);
  assert.equal(existsSync(path.join(folder('b'), 'decoder_joint-model.int8.onnx')), false);
  assert.equal(existsSync(path.join(folder('b'), 'decoder_joint-model.int8.onnx.part')), false);
  s.close();
  const slow = new M.SpeechStore(folder('c'), (_, { signal }) => new Promise((__, no) => signal.addEventListener('abort', () => no(new Error('aborted')))), LIST, 'x:');
  const going = slow.get();
  await new Promise((ok) => setTimeout(ok, 20));
  assert.equal(slow.view().state, 'fetching');
  slow.stop();
  await going;
  assert.deepEqual([slow.view().state, slow.view().problem], ['none', undefined], 'stopped by the person is no fault');
});

// ── The thread ──
function thread(answer) {
  const on = {};
  const sent = [];
  return { sent, on: (k, fn) => (on[k] = fn), postMessage: (m) => { sent.push(m); setTimeout(() => answer(m, on), 1); }, terminate: async () => sent.push('ended') };
}
test('sound is written down in order, a thread that dies is started afresh, and Stop is heard', async () => {
  const s = await serve();
  const made = [];
  let die = false;
  const open = () => {
    const t = thread((m, on) => {
      if (m.type === 'start') on.message({ id: m.id, ok: true, value: true });
      else if (m.type === 'hear' && die) on.error(new Error('out of memory'));
      else if (m.type === 'hear' && m.sound.length > 1000) on.message({ id: m.id, ok: true, value: [{ start: 0, text: 'Hello.' }, { start: 1.5, text: 'Bye.' }] });
    });
    made.push(t);
    return t;
  };
  const said = [];
  const here = new M.SpeechHere({ dir: folder('d'), fetch, files: LIST, from: s.from, open, log: (w) => said.push(w) });
  const wav = M.encodeWav(tone(300, 1));
  assert.deepEqual(await here.hear(wav), { error: M.NOT_HERE, code: 'not-set-up' });
  await here.store.get();
  assert.deepEqual(await here.hear(wav), { text: 'Hello. Bye.', segments: [{ start: 0, text: 'Hello.' }, { start: 1.5, text: 'Bye.' }] });
  assert.equal(made.length, 1);
  assert.equal((await here.hear(new Uint8Array(100))).code, 'kind');
  die = true;
  assert.match((await here.hear(wav)).error, /The recording is kept/);
  assert.match(said[0], /out of memory/);
  die = false;
  assert.equal((await here.hear(wav)).text, 'Hello. Bye.');
  assert.equal(made.length, 2);
  const stop = new AbortController();
  const waiting = here.hear(M.encodeWav(tone(300, 0.05)), stop.signal);
  setTimeout(() => stop.abort(), 20);
  assert.deepEqual(await waiting, { error: 'Stopped.', code: 'aborted' });
  assert.equal(made[1].sent.at(-1).type, 'stop');
  await here.remove();
  assert.equal(here.view().state, 'none');
  assert.equal(made[1].sent.at(-1), 'ended');
  s.close();
});
