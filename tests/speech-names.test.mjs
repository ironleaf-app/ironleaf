// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/speech-names.test.mjs — vocabulary names sent to Ironleaf AI (/ai/transcribe and /finish):
// up to 100 names, each at most 60 chars, prioritised most likely first, and never sent without a plan.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startAiStandin } from './ironleaf-ai-standin.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-speech-names-'));
let M;
let cloud;

before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  const src = (p) => JSON.stringify(path.join(root, p));
  writeFileSync(
    entry,
    [
      `export * as names from ${src('src/shared/speech-names.ts')};`,
      `export * as client from ${src('src/main/ironleaf-ai/client.ts')};`,
      `export * as service from ${src('src/main/ironleaf-ai/service.ts')};`,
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

const deps = (over = {}) => ({
  apiBase: () => cloud.apiBase,
  token: async () => 'made-up-token',
  deviceId: () => 'device-1',
  fetch: (url, init) => fetch(url, init),
  ...over,
});

test('collectSpeechNames prioritises invite, speakers, project, fixes, title, people, companies, projects and caps at 100 x 60 chars', () => {
  const { collectSpeechNames, SPEECH_WORDS_MAX, SPEECH_WORD_MAX_LEN } = M.names;
  const longName = 'A'.repeat(90);
  const manyPeople = Array.from({ length: 120 }, (_, i) => `Person Number ${i + 1}`);
  const result = collectSpeechNames({
    invite: ['[[Helen Voss]]', 'Tom Akers'],
    speakers: ['Tom Akers', 'Priya Lall'],
    project: 'Saltbush Cafe fitout',
    fixes: ['Banksia Joinery'],
    title: '2026-12-11 Quarterly review',
    people: ['Helen Voss', longName, ...manyPeople],
    companies: ['Kestrel Plumbing Pty Ltd'],
    projects: ['Wattle Street kitchen'],
  });
  assert.equal(result.length, SPEECH_WORDS_MAX);
  assert.deepEqual(result.slice(0, 6), ['Helen Voss', 'Tom Akers', 'Priya Lall', 'Saltbush Cafe fitout', 'Banksia Joinery', 'Quarterly review']);
  assert.equal(result[6].length, SPEECH_WORD_MAX_LEN);
  assert.equal(result.filter((w) => w.toLowerCase() === 'helen voss').length, 1, 'deduplicated case-insensitively');
});

test('generic meeting titles are omitted from speech names', () => {
  const { collectSpeechNames } = M.names;
  assert.deepEqual(collectSpeechNames({ title: 'Meeting 11 Dec 2026', invite: ['Priya Lall'] }), ['Priya Lall']);
});

test('IronleafAiClient sends words as JSON array on /ai/transcribe and /finish, and sends nothing without a plan', async () => {
  const c = new M.client.IronleafAiClient(deps());
  const words = ['Helen Voss', 'Banksia Joinery', 'Saltbush Cafe fitout'];
  await c.transcribe(new Uint8Array(4000).fill(1), 'audio/wav', { purpose: 'dictation', words });
  assert.deepEqual(cloud.state.lastTranscribeWords, words);

  // Chunked upload (> SINGLE_UPLOAD_MAX = 8 MB) sends words on /finish
  const big = new Uint8Array(M.client.SINGLE_UPLOAD_MAX + 128).fill(2);
  await c.transcribe(big, 'audio/webm', { purpose: 'meeting', seconds: 600, words });
  assert.deepEqual(cloud.state.lastFinishBody.words, words);

  // Without a plan: nothing is sent at all
  const beforeCalls = cloud.state.calls.length;
  const blocked = new M.client.IronleafAiClient(deps({ allowed: () => false }));
  await assert.rejects(
    blocked.transcribe(new Uint8Array(4000).fill(1), 'audio/wav', { purpose: 'dictation', words }),
    (err) => err.info?.code === 'ai_not_in_plan',
  );
  assert.equal(cloud.state.calls.length, beforeCalls, 'zero requests made without a plan');
});
