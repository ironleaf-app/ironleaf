// node --test tests/privacy-speech.test.mjs — what is said about a note kept to this computer stays on it: its recording
// isn't sent to a speech service run somewhere else, nor is dictation into it, and every other note works as before.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { load } from './desk-load.mjs';

const { registerRecorder } = await load('src/main/meeting-recorder.ts');
const { dictationHandlers } = await load('src/main/dictation.ts');
const work = mkdtempSync(path.join(tmpdir(), 'nv-speech-'));
after(() => rmSync(work, { recursive: true, force: true }));

const WHY = 'Everything in Health is kept to this computer, so the sound isn’t sent to a speech service.';
const keptHere = (note) => (note.startsWith('Health/') ? WHY : null);
/** Two seconds of a plain tone. */
const tone = () => {
  const rate = 16_000;
  const b = Buffer.alloc(44 + rate * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + rate * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(rate * 4, 40);
  for (let i = 0; i < rate * 2; i++) b.writeInt16LE(Math.round(9000 * Math.sin(i / 6)), 44 + i * 2);
  return new Uint8Array(b);
};

test('a recording of a kept note is not sent, and says why', async () => {
  const sent = [];
  const on = {};
  registerRecorder({
    handle: (name, fn) => (on[name] = fn),
    requireCreate: async () => {},
    job: async () => ({ reply: {} }),
    platform: 'linux',
    dataDir: work,
    saveFile: async () => 'Attachments/rec.m4a',
    keptHere,
    transcribe: async (audio) => (sent.push(audio.byteLength), { text: 'The lease was agreed on Tuesday.' }),
  });
  const kept = await on['recorder:transcribe'](tone(), 'audio/wav', [], { note: 'Health/GP visit.md' });
  assert.equal(kept.error, WHY);
  assert.deepEqual(sent, [], 'nothing left the computer');
  const other = await on['recorder:transcribe'](tone(), 'audio/wav', [], { note: 'Meetings/Lease.md' });
  assert.equal(other.text, 'The lease was agreed on Tuesday.');
  assert.equal(sent.length, 1);
});

test('dictation into a kept note is not heard by a service', async () => {
  const d = dictationHandlers({ transcribe: async () => ({ text: 'x' }), transcribeStatus: async () => ({ ready: true, route: 'openai' }), keptHere, requireCreate: async () => {} });
  assert.deepEqual(await d.status('Health/GP visit.md'), { hearing: 'windows', ready: false, route: '', live: '', words: WHY });
  assert.equal((await d.status('Meetings/Lease.md')).hearing, 'service');
  assert.equal((await d.status()).hearing, 'service', 'and with no note at all, as before');
});

test('sound counts as staying here only when what writes it down runs on this very computer', async () => {
  const { loadModels } = await import('./ai-models-load.mjs');
  const M = await loadModels();
  after(() => M.close());
  const s = await M.service([
    { id: 'mine', kind: 'custom', baseURL: 'http://127.0.0.1:9000/v1', noAuth: true, models: ['whisper-large'] },
    { id: 'shed', kind: 'custom', baseURL: 'http://192.0.2.7:9000/v1', noAuth: true, models: ['whisper-large'] },
    { id: 'openai', kind: 'openai', models: ['whisper-1'] },
  ]);
  assert.equal(s.speechTo(), 'cloud', 'nothing chosen');
  for (const [connection, model, to] of [['mine', 'whisper-large', 'here'], ['shed', 'whisper-large', 'cloud'], ['openai', 'whisper-1', 'cloud']]) {
    await s.setTranscription({ connection, model });
    assert.equal(s.speechTo(), to, connection);
  }
});
