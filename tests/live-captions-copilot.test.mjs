// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/live-captions-copilot.test.mjs
// Verifies Pillar #2 (Real-Time Word-by-Word Streaming Live Captions & Live Meeting Copilot):
// - Overlap-aware mergeStreamingChunk + stabilizeTranscriptLines
// - Instant zero-latency offline spotLiveSignals (decisions, actions with owner/due, questions, figures, dedupe)
// - matchVaultContext relevance ranking, stop-word filtering, and open-risk/task reasons
// - mergeCopilotSignals cloud enrichment & note insertion helpers
// - meeting-recorder.ts 3.5s streaming cadence, X-Transcript-Tail cloud chunking, and seamless fallback
// - main IPC registerLiveCopilotIpc (`copilot:analyze`) local OmniIndex + cloud enrichment + privacy guard
// - phase6-copilot.css strict token-only guard (0 colour literals, 0 raw px spacing, 0 raw shadows, 0 999px, 0 !important)

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { door } from './job-door.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-live-copilot-'));

let LC, MR, IPC, REC, OMNI;

before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const compile = async (rel, outName) => {
    const out = path.join(work, outName);
    await build({
      input: path.join(root, rel),
      platform: 'node',
      external: [/^node:/],
      output: { file: out, format: 'esm' },
      logLevel: 'silent',
    });
    return import(pathToFileURL(out).href);
  };
  [LC, MR, IPC, REC, OMNI] = await Promise.all([
    compile('src/shared/live-copilot.ts', 'lc.mjs'),
    compile('src/main/meeting-recorder.ts', 'mr.mjs'),
    compile('src/main/ipc/live-copilot.ts', 'ipc.mjs'),
    compile('src/shared/recorder.ts', 'rec.mjs'),
    compile('src/main/omni-index.ts', 'omni.mjs'),
  ]);
});

after(() => rmSync(work, { recursive: true, force: true }));

function sampleWav(seconds = 1, rate = 16_000) {
  const samples = new Float32Array(Math.floor(seconds * rate));
  for (let i = 0; i < samples.length; i++) samples[i] = Math.sin((i / rate) * 440 * Math.PI * 2) * 0.25;
  return REC.encodeWav(samples, rate);
}

// ── 1. Overlap-aware mergeStreamingChunk ──────────────────────────────────────────────────────────

test('mergeStreamingChunk deduplicates overlapping tail words and yields exact freshWords', () => {
  const step1 = LC.mergeStreamingChunk([], 'We should finalise the Harbour Street', 3.5, 'Maya');
  assert.equal(step1.turns.length, 1);
  assert.deepEqual(step1.freshWords, ['We', 'should', 'finalise', 'the', 'Harbour', 'Street']);
  assert.equal(step1.overlapCount, 0);
  assert.equal(step1.turns[0].who, 'Maya');

  const step2 = LC.mergeStreamingChunk(step1.turns, 'the Harbour Street fit-out quote by Friday.', 7.0, 'Maya');
  assert.equal(step2.turns.length, 1, 'same speaker within window merges smoothly into the active turn');
  assert.equal(step2.overlapCount, 3);
  assert.deepEqual(step2.freshWords, ['fit-out', 'quote', 'by', 'Friday.']);
  assert.equal(step2.turns[0].text, 'We should finalise the Harbour Street fit-out quote by Friday.');

  // Speaker switch starts a fresh turn while still deduplicating any boundary bleed.
  const step3 = LC.mergeStreamingChunk(step2.turns, 'by Friday. Great, let us lock in option B.', 10.5, 'Sam');
  assert.equal(step3.turns.length, 2);
  assert.equal(step3.overlapCount, 2);
  assert.equal(step3.turns[1].who, 'Sam');
  assert.equal(step3.turns[1].text, 'Great, let us lock in option B.');
});

test('mergeStreamingChunk handles empty chunks, silence, and exact duplicate chunks cleanly', () => {
  const base = [{ at: 4, text: 'Let us confirm the budget.', who: 'You' }];
  const empty = LC.mergeStreamingChunk(base, '   ', 7.5, 'You');
  assert.equal(empty.turns.length, 1);
  assert.deepEqual(empty.freshWords, []);
  assert.equal(empty.updatedIndex, -1);

  const dup = LC.mergeStreamingChunk(base, 'confirm the budget.', 7.5, 'You');
  assert.equal(dup.turns.length, 1);
  assert.deepEqual(dup.freshWords, []);
  assert.equal(dup.turns[0].text, 'Let us confirm the budget.');
});

test('stabilizeTranscriptLines collapses overlapping raw chunks and tailWordsOf extracts clean tail', () => {
  const stabilized = LC.stabilizeTranscriptLines([
    { at: 0, who: 'You', text: 'Morning everyone, let us review' },
    { at: 3.5, who: 'You', text: 'let us review the timber quote' },
    { at: 7.0, who: 'Maya', text: 'The quote came in at $42,500.' },
  ]);
  assert.equal(stabilized.length, 2);
  assert.equal(stabilized[0].text, 'Morning everyone, let us review the timber quote');
  assert.equal(stabilized[1].text, 'The quote came in at $42,500.');
});

// ── 2. Deterministic offline spotLiveSignals ──────────────────────────────────────────────────────

test('spotLiveSignals detects decisions, actions with owner and due, open questions, and figures', () => {
  const turns = [
    { at: 12, who: 'Maya', text: "Okay, we agreed to lock in the Harbour Street supplier at $42,500 with a 15% deposit." },
    { at: 24, who: 'You', text: "I'll send the updated schedule by Friday." },
    { at: 36, who: 'Maya', text: '@Sam will follow up with council before next week.' },
    { at: 48, who: 'Sam', text: 'Do we know whether the electrical permit clears before 14 May? Right?' },
    { at: 60, who: 'You', text: 'We are not sure whether the lift access is booked yet.' },
  ];

  // Warm up JIT once, then measure average latency across 20 runs so busy CI CPU doesn't cause spurious spikes.
  LC.spotLiveSignals(turns, { attendees: ['Maya Lin', 'Sam Okafor'], me: 'Alex' });
  const t0 = performance.now();
  let signals;
  for (let i = 0; i < 20; i++) {
    signals = LC.spotLiveSignals(turns, { attendees: ['Maya Lin', 'Sam Okafor'], me: 'Alex' });
  }
  const avgMs = (performance.now() - t0) / 20;

  assert.ok(avgMs < 25, `spotLiveSignals should be fast (<25 ms avg), got ${avgMs.toFixed(2)} ms`);
  assert.equal(signals.decisions.length, 1);
  assert.match(signals.decisions[0].text, /Harbour Street supplier/i);

  assert.equal(signals.actions.length, 2);
  assert.equal(signals.actions[0].owner, 'Alex');
  assert.equal(signals.actions[0].due, 'Friday');
  assert.equal(signals.actions[1].owner, 'Sam Okafor');
  assert.equal(signals.actions[1].due, 'next week');

  assert.equal(signals.questions.length, 2, 'spots real questions and ignores trivial "Right?" filler');
  assert.match(signals.questions[0].text, /electrical permit/i);
  assert.match(signals.questions[1].text, /lift access/i);

  const values = signals.figures.map((f) => f.value);
  assert.ok(values.some((v) => v.includes('$42,500')), 'spots dollar figure');
  assert.ok(values.some((v) => v.includes('15%')), 'spots percentage figure');
  assert.ok(values.some((v) => /14 May/i.test(v)), 'spots explicit date');
});

test('spotLiveSignals deduplicates repeated turns, already-spotted items, and lines already in the note', () => {
  const turns = [
    { at: 10, who: 'Maya', text: 'We agreed to use timber cladding for the lobby.' },
    { at: 20, who: 'Sam', text: 'Yes, we agreed to use timber cladding for the lobby.' },
    { at: 30, who: 'You', text: "I'll send the revised quote by Friday." },
    { at: 40, who: 'You', text: "I'll confirm delivery dates tomorrow." },
  ];
  const noteText = '## Actions\n- [ ] Send the revised quote by Friday\n';
  const alreadySpotted = {
    decisions: [{ id: 'd1', text: 'We agreed to use timber cladding for the lobby', at: 10, source: 'local' }],
  };

  const signals = LC.spotLiveSignals(turns, { existingNoteText: noteText, alreadySpotted });
  assert.equal(signals.decisions.length, 0, 'skips already-spotted decision and its repeat');
  assert.equal(signals.actions.length, 1, 'skips action already written in the note');
  assert.match(signals.actions[0].text, /delivery dates/i);
});

// ── 3. Vault context matching ─────────────────────────────────────────────────────────────────────

test('matchVaultContext ranks relevant projects/clients above generic notes and filters stop words', () => {
  const candidates = [
    {
      path: 'Projects/Harbour Street Fit-out.md',
      kind: 'project',
      title: 'Harbour Street Fit-out',
      subtitle: 'Active',
      tags: ['fitout', 'commercial'],
      snippet: 'Timber cladding, lift booking, electrical permit sign-off',
      openRisks: 2,
      openTasks: 3,
    },
    {
      path: 'Clients/Harbour Bakery.md',
      kind: 'client',
      title: 'Harbour Bakery',
      subtitle: 'ABN 51 824 753 556',
      snippet: 'Weekly flour supply',
    },
    {
      path: 'Notes/Random Ideas.md',
      kind: 'note',
      title: 'Random Ideas',
      snippet: 'Good meeting today about things we really want to work on',
    },
    {
      path: 'Meetings/Current Call.md',
      kind: 'meeting',
      title: 'Harbour Street Fit-out Weekly',
      snippet: 'Current meeting note itself',
    },
  ];

  const hits = LC.matchVaultContext(
    'We need to review the Harbour Street fit-out timber cladding and electrical permit risks.',
    candidates,
    { excludePath: 'Meetings/Current Call.md', limit: 3 },
  );

  assert.ok(hits.length >= 1);
  assert.equal(hits[0].title, 'Harbour Street Fit-out');
  assert.equal(hits[0].reason, '2 open risks, 3 open tasks');
  assert.ok(!hits.some((h) => h.path === 'Meetings/Current Call.md'), 'never surfaces the active meeting note itself');
  assert.ok(!hits.some((h) => h.title === 'Random Ideas'), 'ignores unrelated notes');

  // Pure stop-word chatter yields zero vault hits.
  const quiet = LC.matchVaultContext('Yeah okay right, we really think this meeting today is good and fine.', candidates);
  assert.deepEqual(quiet, []);
});

// ── 4. Cloud copilot merger & note insertion helpers ──────────────────────────────────────────────

test('mergeCopilotSignals merges cloud insights on top of local detections without duplicates', () => {
  const local = {
    decisions: [{ id: 'dec-1', text: 'We agreed to ship the quote Monday', at: 15, who: 'Maya', source: 'local' }],
    actions: [{ id: 'act-1', text: "I'll send the quote", at: 20, who: 'You', source: 'local' }],
    questions: [],
    figures: [],
  };
  const cloud = {
    decisions: [
      { id: 'c-d1', text: 'Ship the revised quote on Monday', at: 15, source: 'cloud' },
      { id: 'c-d2', text: 'Keep the two-stage payment schedule', at: 45, source: 'cloud' },
    ],
    actions: [{ id: 'c-a1', text: 'Send the revised quote to Harbour Bakery', owner: 'Alex', due: 'Monday', at: 20, source: 'cloud' }],
    questions: [{ id: 'c-q1', text: 'Who signs off the council permit?', at: 50, source: 'cloud' }],
  };

  const merged = LC.mergeCopilotSignals(local, cloud);
  assert.equal(merged.decisions.length, 2, 'dedupes overlapping decision and keeps novel cloud decision');
  assert.equal(merged.actions.length, 1, 'enriches local action with cloud owner and due');
  assert.equal(merged.actions[0].owner, 'Alex');
  assert.equal(merged.actions[0].due, 'Monday');
  assert.equal(merged.actions[0].source, 'cloud');
  assert.equal(merged.questions.length, 1);
});

// ── 5. meeting-recorder.ts 3.5s streaming cadence & cloud chunking ────────────────────────────────

test('meeting-recorder.ts streams every 3.5s (no more 20s wait) while preserving final pass and cloud fallback', async () => {
  assert.ok(MR.LIVE_CHUNK_SECONDS >= 3 && MR.LIVE_CHUNK_SECONDS <= 4, `expected 3.5-4s streaming cadence, got ${MR.LIVE_CHUNK_SECONDS}`);

  const cloudCalls = [];
  const fallbackCalls = [];
  let cloudOnline = true;
  const dataDir = path.join(work, 'mr-data');
  mkdirSync(dataDir, { recursive: true });
  const handlers = {};

  const rec = MR.registerRecorder({
    handle: (ch, fn) => {
      handlers[ch] = fn;
    },
    requireCreate: async () => {},
    job: async () => ({ reply: {} }),
    platform: 'linux',
    dataDir,
    saveFile: async () => 'Attachments/rec.m4a',
    cloudStreamChunk: {
      apiBase: () => 'https://api.ironleaf.example',
      getAccessToken: async () => 'tok-test-123',
      deviceId: () => 'dev-au-1',
      hasAi: () => true,
      fetch: async (url, init) => {
        cloudCalls.push({ url, headers: init.headers });
        if (!cloudOnline) return { ok: false, status: 503, json: async () => ({}) };
        return {
          ok: true,
          status: 200,
          json: async () => ({ text: 'We agreed to proceed with Harbour Street.' }),
        };
      },
    },
    transcribe: async (_audio, _mime, hints, opts) => {
      fallbackCalls.push({ hints, opts });
      return { text: 'Fallback transcription works offline.' };
    },
  });

  // Fast streaming cadence reported directly on status().
  assert.equal(rec.status().pieceSeconds, MR.LIVE_CHUNK_SECONDS);
  assert.ok(rec.status().pieceSeconds < 5, 'default live cadence must not wait 20 seconds');

  // 1st live streaming chunk routes through /api/v1/ai/transcribe-chunk.
  const first = await handlers['recorder:transcribe'](sampleWav(1), 'audio/wav', ['Harbour Street'], { mode: 'live' });
  assert.equal(first.text, 'We agreed to proceed with Harbour Street.');
  assert.equal(cloudCalls.length, 1);
  assert.equal(cloudCalls[0].url, 'https://api.ironleaf.example/api/v1/ai/transcribe-chunk');
  assert.equal(cloudCalls[0].headers.authorization, 'Bearer tok-test-123');
  assert.equal(cloudCalls[0].headers['x-ironleaf-device'], 'dev-au-1');

  // 2nd live streaming chunk automatically sends X-Transcript-Tail continuity context.
  await handlers['recorder:transcribe'](sampleWav(1), 'audio/wav', ['Harbour Street'], { mode: 'live' });
  assert.equal(cloudCalls.length, 2);
  assert.match(cloudCalls[1].headers['X-Transcript-Tail'], /Harbour Street/);

  // Final post-recording pass bypasses fast chunk endpoint and uses full-fidelity d.transcribe.
  const finalPass = await handlers['recorder:transcribe'](sampleWav(1), 'audio/wav', ['Harbour Street'], { mode: 'final' });
  assert.equal(finalPass.text, 'Fallback transcription works offline.');
  assert.equal(fallbackCalls.length, 1);
  assert.equal(fallbackCalls[0].opts.language, 'en');
  assert.equal(fallbackCalls[0].opts.purpose, 'meeting');

  // Cloud outage falls back seamlessly to local/existing transcriber without throwing.
  cloudOnline = false;
  const offlineFallback = await handlers['recorder:transcribe'](sampleWav(1), 'audio/wav', [], { mode: 'live' });
  assert.equal(offlineFallback.text, 'Fallback transcription works offline.');
  assert.equal(fallbackCalls.length, 2);
});

// ── 6. Main IPC copilot:analyze (local OmniIndex + optional cloud + privacy guard) ───────────────

test('registerLiveCopilotIpc runs local OmniIndex search, optional cloud enrichment, and protects private notes', async () => {
  const omni = new OMNI.OmniIndex({ forceMemory: true });
  const indexed = [
      {
        path: 'Projects/Harbour Street Fit-out.md',
        title: 'Harbour Street Fit-out',
        aliases: [],
        tags: ['fitout'],
        headings: ['Risks', 'Actions'],
        props: { type: 'project', status: 'Active' },
        content: '## Risks\n- Permit delay risk\n- Supplier lead time risk\n\n## Actions\n- [ ] Confirm timber order\n',
      },
      {
        path: 'Private notes/Secret Plan.md',
        title: 'Harbour Street Private Plan',
        aliases: [],
        tags: [],
        headings: [],
        props: {},
        content: 'Harbour Street confidential salaries',
      },
  ];
  omni.rebuild({ notes: indexed });

  const notesList = [
    {
      path: 'Projects/Harbour Street Fit-out.md',
      title: 'Harbour Street Fit-out',
      tags: ['fitout'],
      props: { type: 'project', status: 'Active' },
      content: '## Risks\n- Permit delay risk\n- Supplier lead time risk\n\n## Actions\n- [ ] Confirm timber order\n',
    },
    {
      path: 'Private notes/Secret Plan.md',
      title: 'Harbour Street Private Plan',
      props: {},
      content: 'Harbour Street confidential salaries',
    },
  ];

  const cloudReqs = [];
  const handlers = {};
  let every = 0;
  // What goes to the service passes the door for jobs first (src/main/ai/jobs.ts), with a stand-in for the privacy gate.
  const { give, trail } = await door({ closed: ['Meetings/Clinic call.md', 'Health/Harbour Street clinic.md'] });
  IPC.registerLiveCopilotIpc(
    (ch, fn) => {
      handlers[ch] = fn;
    },
    {
      getOmniIndex: () => omni,
      noteAt: (p) => notesList.find((n) => n.path === p) ?? null,
      listNotes: () => assert.fail('every note was read, though the index was ready'),
      get cloudEveryMs() {
        return every;
      },
      cloud: {
        give,
        apiBase: () => 'https://api.ironleaf.example/api/v1',
        getAccessToken: async () => 'tok-paid-ai',
        deviceId: () => 'dev-au-2',
        hasAi: () => true,
        fetch: async (url, init) => {
          cloudReqs.push({ url, body: JSON.parse(init.body) });
          return {
            ok: true,
            status: 200,
            json: async () => ({
              decisions: [{ text: 'Proceed with Harbour Street fit-out stage one', at: 10 }],
              actions: [{ text: 'Send timber quote to client', owner: 'Maya', due: 'Friday', at: 18 }],
            }),
          };
        },
      },
    },
  );

  assert.equal(typeof handlers['copilot:analyze'], 'function');

  const res = await handlers['copilot:analyze']({
    notePath: 'Meetings/Weekly Harbour Sync.md',
    turns: [
      { at: 10, who: 'You', text: 'We agreed to proceed with Harbour Street fit-out stage one today.' },
      { at: 18, who: 'Maya', text: "I'll send the timber quote by Friday." },
    ],
  });

  assert.equal(res.usedCloud, true);
  assert.equal(cloudReqs.length, 1);
  assert.equal(cloudReqs[0].url, 'https://api.ironleaf.example/api/v1/ai/meeting-copilot');
  assert.ok(res.decisions.length >= 1);
  assert.ok(res.actions.length >= 1);
  assert.equal(res.vaultHits[0].title, 'Harbour Street Fit-out');
  assert.equal(res.vaultHits[0].reason, '2 open risks, 1 open task');
  assert.ok(!res.vaultHits.some((h) => h.path?.startsWith('Private notes/')), 'private notes never appear in vault hits');

  // Private meeting notes must NEVER call Ironleaf Cloud.
  const privRes = await handlers['copilot:analyze']({
    notePath: 'Private notes/Confidential Call.md',
    turns: [{ at: 5, who: 'You', text: 'We agreed to keep Harbour Street private and confidential today.' }],
  });
  assert.equal(privRes.usedCloud, false);
  assert.equal(cloudReqs.length, 1, 'private meeting note made zero cloud requests');
  assert.ok(privRes.decisions.length >= 1, 'offline detector still works locally on private notes');

  // Nor a meeting whose note is closed to AI, and the panel can say why.
  const closed = await handlers['copilot:analyze']({ notePath: 'Meetings/Clinic call.md', turns: [{ at: 5, who: 'You', text: 'We agreed to move the clinic appointment to Friday morning.' }] });
  assert.equal(closed.usedCloud, false);
  assert.equal(closed.left.words, 'One note was left out: it is closed to AI.');
  assert.ok(closed.decisions.length >= 1);
  // Nor one that no note says anything about.
  assert.equal((await handlers['copilot:analyze']({ turns: [{ at: 5, who: 'You', text: 'We agreed to move the order to Friday morning.' }] })).usedCloud, false);
  assert.equal(cloudReqs.length, 1);

  // A closed note's title is never sent as a hint, and neither is a password somebody reads out.
  omni.rebuild({ notes: [...indexed, { path: 'Health/Harbour Street clinic.md', title: 'Harbour Street clinic results', aliases: [], tags: [], headings: [], props: {}, content: 'Harbour Street timber quote' }] });
  await handlers['copilot:analyze']({ notePath: 'Meetings/Weekly Harbour Sync.md', turns: [{ at: 10, who: 'Maya', text: 'The Harbour Street timber quote is in the shared folder, password: Wattle-Bird-77! and we agreed to sign it.' }] });
  const { body } = cloudReqs.at(-1);
  assert.equal(cloudReqs.length, 2);
  assert.deepEqual(body.vaultHints.map((h) => h.title), ['Harbour Street Fit-out']);
  assert.ok(!JSON.stringify(body).includes('Wattle-Bird'), 'no password');
  assert.match(body.turns[0].text, /left out: looks like a password/);
  assert.deepEqual(trail.map((t) => [t.action, t.rels[0]]), [
    ['read', 'Meetings/Weekly Harbour Sync.md'],
    ['refused', 'Private notes/Confidential Call.md'],
    ['refused', 'Meetings/Clinic call.md'],
  ], 'one line each in the trail, however often the helper asks');

  // People talk for an hour: the service is asked now and then, never each time somebody speaks.
  every = 30_000;
  const again = await handlers['copilot:analyze']({ notePath: 'Meetings/Weekly Harbour Sync.md', turns: [{ at: 40, who: 'You', text: 'We agreed to book the electrician for Monday morning.' }] });
  assert.equal(cloudReqs.length, 2, 'not asked again so soon');
  assert.equal(again.decisions.length, 1, 'and what is worked out on this PC still comes');
});

test('a line kept from the talk goes under its heading, above what was said, and once', () => {
  const note = '---\ntype: meeting\n---\n\n## Agenda\n\n- Menus\n\n## Actions\n\n- [ ] \n\n## Transcript\n\nWords.\n';
  const one = LC.underHeading(note, 'Actions', '- [ ] Ring the printer — Sam · by Friday');
  assert.match(one, /## Actions\n\n- \[ \] Ring the printer — Sam · by Friday\n\n## Transcript\n\nWords\.\n$/, 'the empty box from the template is written on');
  const two = LC.underHeading(one, 'Actions', '- [ ] Order the glasses');
  assert.match(two, /- \[ \] Ring the printer — Sam · by Friday\n- \[ \] Order the glasses\n\n## Transcript/);
  assert.equal(LC.underHeading(two, 'actions', '- [ ] Order the glasses'), two, 'said once only');
  assert.match(LC.underHeading('## Agenda\n\n- Menus\n\n## Transcript\n\nWords.\n', 'Actions', '- [ ] Ring the printer'), /- Menus\n\n## Actions\n\n- \[ \] Ring the printer\n\n## Transcript\n\nWords\.\n$/, 'a new part goes above what was said');
  assert.equal(LC.underHeading('', 'Actions', '- [ ] Ring the printer'), '## Actions\n\n- [ ] Ring the printer\n');
});
