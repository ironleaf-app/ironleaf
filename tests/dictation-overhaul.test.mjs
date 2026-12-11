// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/dictation-overhaul.test.mjs — <=8 s quiet-point cuts, boundary dedup, out-of-order landing,
// failed audio retention, both-sides spacing & capitalisation, spoken commands, and Tidy.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-dictate-v2-'));
let D, M;

before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  await build({ input: path.join(root, 'src/shared/dictate.ts'), platform: 'node', output: { file: path.join(work, 'd.mjs'), format: 'esm' }, logLevel: 'silent' });
  await build({ input: path.join(root, 'src/main/dictation.ts'), platform: 'node', external: [/^node:/], output: { file: path.join(work, 'm.mjs'), format: 'esm' }, logLevel: 'silent' });
  D = await import(pathToFileURL(path.join(work, 'd.mjs')).href);
  M = await import(pathToFileURL(path.join(work, 'm.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('a long run is cut at the first short gap after 8 seconds, and findQuietestCut locates the silence dip', () => {
  assert.ok(D.DICTATE_TUNING.softSegmentMs <= 8000 && D.DICTATE_TUNING.maxSegmentMs <= 20000, 'words keep arriving');
  // Talking without a gap past 8 s is not cut; the first 260 ms gap after it is.
  let st = { ...D.dictateInitial(), phase: 'hearing', segmentAt: 0, lastVoiceAt: 0 };
  let cutAtMs = 0;
  for (let at = 0; at < 15000 && !cutAtMs; at += 40) {
    const gap = (at > 5000 && at < 5300) || (at > 9000 && at < 9400);
    const r = D.dictateStep(st, { type: 'level', level: gap ? 0 : 0.1, at });
    st = r.state;
    if (r.effects.some((e) => e.type === 'endSegment')) cutAtMs = at;
  }
  assert.ok(cutAtMs >= 9200 && cutAtMs <= 9400, `cut in the second gap, got ${cutAtMs}`);
  // A cut while someone is still talking: the stop between the pieces stays only if a new sentence begins.
  assert.equal(D.stopBetween('and forty-five dollars.'), '');
  assert.equal(D.stopBetween('She will send the invoice.'), '. ');
  const rate = 16000;
  const buf = new Float32Array(rate * 8).fill(0.25);
  // Carve a quiet dip around 7.0 s (between 6.9s and 7.1s)
  for (let i = Math.floor(rate * 6.9); i < Math.floor(rate * 7.1); i++) buf[i] = 0.001;
  const cut = D.findQuietestCut(buf, rate);
  assert.ok(cut >= rate * 6.85 && cut <= rate * 7.15, `expected cut near 7.0s, got ${cut / rate}s`);
});

test('dedupeBoundary removes overlapping words at a cut without losing content', () => {
  assert.equal(D.dedupeBoundary('We spoke with Helen Voss about the', 'about the October statement.'), 'October statement.');
  assert.equal(D.dedupeBoundary('Hello world.', 'world, how are you?'), 'how are you?');
  assert.equal(D.dedupeBoundary('Completely different', 'next sentence here'), 'next sentence here');
});

test('OrderedLandQueue preserves strict spoken order and holds failed WAV chunks for retry', () => {
  const q = new D.OrderedLandQueue();
  const wav1 = new Uint8Array([1, 2, 3, 4]);
  // Chunk 2 returns before 0 and 1
  assert.deepEqual(q.resolve(2, 'third part.').map((x) => x.text), []);
  assert.deepEqual(q.resolve(0, 'First part.').map((x) => x.text), ['First part.']);
  q.fail(1, wav1, 'Offline');
  assert.equal(q.failedChunks().length, 1);
  assert.equal(q.failedChunks()[0].seq, 1);
  // Retrying chunk 1 drains 1 AND 2 in exact order
  assert.deepEqual(q.resolve(1, 'Second part.').map((x) => x.text), ['Second part.', 'third part.']);
  assert.equal(q.failedChunks().length, 0);
});

test('formatDictatedInsert handles spacing and capitals right on both sides', () => {
  assert.equal(D.formatDictatedInsert('Hello there.', 'Start', 'next word'), ' hello there ');
  assert.equal(D.formatDictatedInsert('Hello there.', 'Start.', 'Next word'), ' Hello there. ');
  assert.equal(D.formatDictatedInsert('Helen Voss called.', 'Then', 'later', { vocabulary: ['Helen Voss'] }), ' Helen Voss called ');
  assert.equal(D.formatDictatedInsert('Hello there.', '', 'world'), 'Hello there. ');
  assert.equal(D.formatDictatedInsert('Hello there.', 'Line one.\n', ''), 'Hello there.');
});

test('spoken commands: bullet point, new line, new paragraph, full stop, comma, question mark, scratch that', () => {
  assert.equal(D.cleanDictation('bullet point send the quote'), '- Send the quote');
  assert.equal(D.cleanDictation('hello comma how are you question mark'), 'Hello, how are you?');
  assert.equal(D.cleanDictation('line one new paragraph line two'), 'Line one.\n\nLine two.');
  const s1 = D.applyScratchCommand('Send it Tuesday. Make that Wednesday scratch that Thursday.');
  assert.equal(s1.scratchPrevious, 0);
  assert.equal(s1.text, 'Send it Tuesday. Thursday.');
  const s2 = D.applyScratchCommand('scratch that Send it Friday.');
  assert.equal(s2.scratchPrevious, 1);
  assert.equal(s2.text, 'Send it Friday.');
});

test('dictationHandlers.tidy runs Tidy mode through the provided AI callback', async () => {
  let asked = null;
  const h = M.dictationHandlers({
    requireCreate: async () => undefined,
    tidy: async (system, user) => {
      asked = { system, user };
      return { text: '- Item one\n- Item two' };
    },
  });
  const res = await h.tidy('um item one and then item two', 'list');
  assert.deepEqual(res, { text: '- Item one\n- Item two' });
  assert.match(asked.system, /bullet list/i);
  assert.match(asked.user, /um item one/);
});
