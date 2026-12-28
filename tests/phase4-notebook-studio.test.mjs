// node --test tests/phase4-notebook-studio.test.mjs — Phase 4A Notebook Universal Sources, Expanded Studio &
// Interactive Audio Briefing Player tests (src/shared/notebook.ts, src/shared/notebook-sources.ts,
// src/main/notebook.ts, src/main/notebook-sources.ts).
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { door } from './job-door.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-phase4-nb-'));
let M;

before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  const stub = path.join(work, 'electron-stub.mjs');
  writeFileSync(stub, 'export const dialog = {};\nexport const shell = { trashItem: async () => {} };\nexport const app = {};\n');
  const src = (p) => JSON.stringify(path.join(root, p));
  writeFileSync(
    entry,
    [
      `export * from ${src('src/shared/notebook.ts')};`,
      `export * from ${src('src/shared/notebook-sources.ts')};`,
      `export * from ${src('src/main/notebook.ts')};`,
      `export * from ${src('src/main/notebook-sources.ts')};`,
      `export { VaultIndex } from ${src('src/main/indexer.ts')};`,
      `export { Vault } from ${src('src/main/vault.ts')};`,
    ].join('\n'),
  );
  await build({
    input: entry,
    platform: 'node',
    external: ['yaml', /^node:/],
    plugins: [{ name: 'electron-stub', resolveId: (id) => (id === 'electron' ? stub : null) }],
    output: { file: path.join(work, 'nb4.mjs'), format: 'esm' },
    logLevel: 'silent',
  });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  try {
    symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml'), 'junction');
  } catch {}
  M = await import(pathToFileURL(path.join(work, 'nb4.mjs')).href);
});

after(() => rmSync(work, { recursive: true, force: true }));

async function createFixture(opts = {}) {
  const dir = mkdtempSync(path.join(work, 'vault-'));
  const writeDisk = (rel, content) => {
    const abs = path.join(dir, ...rel.split('/'));
    mkdirSync(path.dirname(abs), { recursive: true });
    writeFileSync(abs, content);
  };
  const vault = await M.Vault.open(dir);
  const index = new M.VaultIndex();
  const handlers = new Map();

  const writeNote = async (rel, text) => {
    writeDisk(rel, text);
    index.set(rel, text, Date.now(), Buffer.byteLength(text));
  };

  const jobs = await door({
    text: async (system, user) => (opts.askText ? opts.askText(system, user) : { text: 'Answer from source [c1].' }),
    json: async (system, user) => (opts.askJson ? opts.askJson(system, user) : { reply: null, error: 'unused' }),
    closed: opts.closed,
  });

  const service = M.registerNotebook({
    handle: (ch, fn) => handlers.set(ch, fn),
    requireCreate: async () => {},
    vault: () => vault,
    index,
    jobs,
    modelName: () => 'TestModel',
    readFile: async () => ({ state: 'text', text: '' }),
    writeNote,
    freeName: async (folder, base, ext) => {
      let n = 0;
      for (;;) {
        const name = `${base}${n ? ` ${n + 1}` : ''}${ext}`;
        const rel = folder ? `${folder}/${name}` : name;
        if (!existsSync(path.join(dir, ...rel.split('/')))) return rel;
        n++;
      }
    },
    skip: () => false,
    today: () => '2026-10-21',
    ...(opts.webFetch ? { webFetch: opts.webFetch } : {}),
    ...(opts.webLookup ? { webLookup: opts.webLookup } : {}),
    ...(opts.transcribeAudio ? { transcribeAudio: opts.transcribeAudio } : {}),
    ...(opts.synthesizeAudioOverview ? { synthesizeAudioOverview: opts.synthesizeAudioOverview } : {}),
  });

  return { dir, vault, index, service, handlers, writeNote, writeDisk, jobs };
}

test('URL classification recognises open-web and YouTube links and rejects unsafe / private / credentialed addresses', () => {
  const web = M.classifySourceUrl('https://example.org/articles/flour-pricing#section-2');
  assert.deepEqual(web, {
    kind: 'web',
    url: 'https://example.org/articles/flour-pricing',
    host: 'example.org',
  });

  for (const yt of [
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s',
    'https://youtu.be/dQw4w9WgXcQ?si=abc',
    'https://m.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://www.youtube.com/shorts/dQw4w9WgXcQ',
    'https://www.youtube.com/embed/dQw4w9WgXcQ',
    'https://www.youtube.com/live/dQw4w9WgXcQ',
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
  ]) {
    const res = M.classifySourceUrl(yt);
    assert.equal(res.kind, 'youtube', yt);
    assert.equal(res.youtubeId, 'dQw4w9WgXcQ', yt);
    assert.equal(res.url, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  }
  assert.equal(M.parseYouTubeId('https://www.youtube.com/watch?v=short'), null);
  assert.equal(M.parseYouTubeId('https://example.com/watch?v=dQw4w9WgXcQ'), null);

  for (const bad of [
    'file:///etc/passwd',
    'javascript:alert(1)',
    'data:text/html,<h1>hi</h1>',
    'ftp://example.org/file.txt',
    'https://user:secret@example.org/private',
    'https://user@example.org/private',
    'http://localhost:3000/admin',
    'http://app.localhost/admin',
    'http://127.0.0.1/secret',
    'http://10.0.0.5/internal',
    'http://172.16.0.1/internal',
    'http://192.168.1.10/router',
    'http://169.254.169.254/latest/meta-data/',
    'http://[::1]/secret',
    'http://[::ffff:127.0.0.1]/secret',
    'http://2130706433/',
    'http://0x7f000001/',
    'http://printer.local/status',
    'http://api.internal/v1',
    'http://metadata/computeMetadata',
  ]) {
    assert.throws(() => M.classifySourceUrl(bad), `must reject ${bad}`);
  }
});

test('caption parser handles JSON3 and XML timedtext into [MM:SS] Markdown and gracefully handles missing captions', () => {
  const json3 = JSON.stringify({
    events: [
      { tStartMs: 0, dDurationMs: 3200, segs: [{ utf8: 'Welcome ' }, { utf8: 'to the bakery.' }] },
      { tStartMs: 65400, dDurationMs: 4000, segs: [{ utf8: 'Flour &amp; water ratios matter.' }] },
      { tStartMs: 3661000, dDurationMs: 2500, segs: [{ utf8: 'Closing thoughts.' }] },
    ],
  });
  const cuesJson = M.parseCaptionXmlOrJson(json3);
  assert.equal(cuesJson.length, 3);
  assert.equal(cuesJson[0].text, 'Welcome to the bakery.');
  assert.equal(cuesJson[1].text, 'Flour & water ratios matter.');
  assert.equal(M.formatTimestamp(cuesJson[0].startSeconds), '[00:00]');
  assert.equal(M.formatTimestamp(cuesJson[1].startSeconds), '[01:05]');
  assert.equal(M.formatTimestamp(cuesJson[2].startSeconds), '[1:01:01]');

  const xmlClassic = `<transcript><text start="12.5" dur="2.8">Oven&#39;s at 240&deg;C &amp; rising.</text><text start="74.1" dur="3.0">Steam for ten minutes.</text></transcript>`;
  const cuesXml = M.parseCaptionXmlOrJson(xmlClassic);
  assert.equal(cuesXml.length, 2);
  assert.equal(cuesXml[0].startSeconds, 12.5);
  assert.match(cuesXml[0].text, /Oven's at 240/);
  assert.equal(cuesXml[1].text, 'Steam for ten minutes.');

  const xmlFmt3 = `<timedtext><body><p t="5000" d="1500"><s>First</s> <s>phrase</s></p></body></timedtext>`;
  assert.deepEqual(M.parseCaptionXmlOrJson(xmlFmt3), [{ startSeconds: 5, durationSeconds: 1.5, text: 'First phrase' }]);

  const mdWithCues = M.formatYouTubeTranscriptMarkdown({
    title: 'Sourdough Steam Guide',
    url: 'https://www.youtube.com/watch?v=abcDEF12345',
    videoId: 'abcDEF12345',
    channel: 'Saltwater Kitchen',
    cues: cuesJson,
    capturedIso: '2026-10-21',
  });
  assert.match(mdWithCues, /^---\ntype: youtube-source\nsource_url: "https:\/\/www\.youtube\.com\/watch\?v=abcDEF12345"\nvideo_id: "abcDEF12345"\ncaptured: 2026-10-21\n---/);
  assert.match(mdWithCues, /\[00:00\] Welcome to the bakery\./);
  assert.match(mdWithCues, /\[01:05\] Flour & water ratios matter\./);

  const mdNoCues = M.formatYouTubeTranscriptMarkdown({
    title: 'Silent Workshop',
    url: 'https://www.youtube.com/watch?v=abcDEF12345',
    videoId: 'abcDEF12345',
    cues: [],
    capturedIso: '2026-10-21',
  });
  assert.match(mdNoCues, /## Transcript/);
  assert.match(mdNoCues, /Paste a transcript below/);
});

test('notebook:addUrl imports web pages and YouTube videos into Notebook/Sources, auto-ticks them, blocks SSRF redirects, and enables standalone canFind', async () => {
  const youtubeHtml = `<!doctype html><html><head><title>Mill Tour - YouTube</title></head><body><script>var ytInitialPlayerResponse = ${JSON.stringify({
    videoDetails: { title: 'Western Plains Mill Tour', author: 'Grain Craft', shortDescription: 'Inside the stone mill.' },
    captions: {
      playerCaptionsTracklistRenderer: {
        captionTracks: [{ baseUrl: 'https://www.youtube.com/api/timedtext?v=abcDEF12345&lang=en', languageCode: 'en' }],
      },
    },
  })};</script></body></html>`;

  const webFetch = async (url) => {
    if (url === 'https://example.org/grain-report') {
      return new Response('<html><head><title>Winter Grain Report</title></head><body><article><p>Organic wheat yields rose 12 percent in Victoria.</p></article></body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });
    }
    if (url === 'https://www.youtube.com/watch?v=abcDEF12345') {
      return new Response(youtubeHtml, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
    }
    if (url.startsWith('https://www.youtube.com/api/timedtext')) {
      return new Response(
        JSON.stringify({ events: [{ tStartMs: 14000, dDurationMs: 3000, segs: [{ utf8: 'Stone milling preserves the wheat germ.' }] }] }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    if (url === 'https://redirect.example/sneaky') {
      return new Response(null, { status: 302, headers: { location: 'http://127.0.0.1:8080/internal' } });
    }
    return new Response('Not found', { status: 404 });
  };
  const webLookup = async () => ['93.184.216.34'];

  const { dir, vault, service, handlers } = await createFixture({ webFetch, webLookup });
  mkdirSync(path.join(dir, 'Research'), { recursive: true });
  try {
    // Links are added by hand: nothing here searches the web, so nothing offers to.
    const initialState = await service.state('Research');
    assert.equal(initialState.canFind, true);
    assert.ok(!initialState.canWebSearch);
    assert.ok(!handlers.has('notebook:find') && !handlers.has('notebook:find-status'), 'and no channel is left that would promise it');

    // 1. Web URL import
    const webRes = await handlers.get('notebook:addUrl')('Research', 'https://example.org/grain-report');
    assert.equal(webRes.kind, 'web');
    assert.equal(webRes.title, 'Winter Grain Report');
    assert.equal(webRes.path, 'Research/Notebook/Sources/winter-grain-report.md');
    const savedWeb = readFileSync(path.join(dir, ...webRes.path.split('/')), 'utf8');
    assert.match(savedWeb, /type: web-source/);
    assert.match(savedWeb, /source_url: "https:\/\/example\.org\/grain-report"/);
    assert.match(savedWeb, /Organic wheat yields rose 12 percent/);

    // 2. YouTube URL import with timestamped captions
    const ytRes = await handlers.get('notebook:addUrl')('Research', 'https://youtu.be/abcDEF12345');
    assert.equal(ytRes.kind, 'youtube');
    assert.equal(ytRes.hasTranscript, true);
    assert.equal(ytRes.path, 'Research/Notebook/Sources/western-plains-mill-tour.md');
    const savedYt = readFileSync(path.join(dir, ...ytRes.path.split('/')), 'utf8');
    assert.match(savedYt, /\[00:14\] Stone milling preserves the wheat germ\./);

    // Both imported sources are auto-ticked in Sources.md and searchable via service.ask!
    const st = await service.state('Research');
    const paths = st.sources.filter((s) => s.ticked).map((s) => s.path);
    assert.ok(paths.includes(webRes.path));
    assert.ok(paths.includes(ytRes.path));

    const askAns = await service.ask('Research', 'What preserves the wheat germ?');
    assert.equal(askAns.refused, false);
    assert.equal(askAns.citations[0].path, ytRes.path);

    // 3. SSRF redirect to 127.0.0.1 is rejected cleanly
    await assert.rejects(() => handlers.get('notebook:addUrl')('Research', 'https://redirect.example/sneaky'), /open web/i);
  } finally {
    vault.close();
  }
});

test('audio recordings (.mp3/.wav/.m4a/.webm/.ogg) and meeting transcripts work as ticked Notebook sources', async () => {
  for (const ext of ['mp3', 'wav', 'm4a', 'webm', 'ogg']) {
    assert.equal(M.isSourcePath(`Calls/Rec.${ext}`), true, `.${ext} is a Notebook source`);
    assert.equal(M.isAudioSourcePath(`Calls/Rec.${ext}`), true);
  }

  const { vault, service, writeDisk, writeNote } = await createFixture({
    transcribeAudio: async (abs) => (abs.endsWith('Brief.wav') ? '[00:05] The bakery opens at six every Saturday.' : null),
  });
  try {
    writeDisk('Calls/Board Call.mp3', Buffer.from('ID3-stub'));
    await writeNote('Calls/Board Call (transcript).md', '# Board Call\n\n[01:20] Approved the solar battery upgrade for November.\n');
    writeDisk('Calls/Brief.wav', Buffer.from('RIFF-stub'));

    const st = await service.state('Calls');
    const mp3 = st.sources.find((s) => s.path === 'Calls/Board Call.mp3');
    const wav = st.sources.find((s) => s.path === 'Calls/Brief.wav');
    assert.equal(mp3?.kind, 'audio');
    assert.equal(mp3?.ticked, true);
    assert.equal(wav?.kind, 'audio');
    assert.equal(wav?.ticked, true);

    // Untick the separate transcript note so only the .mp3 audio source provides the passage!
    await service.writeChoice('Calls', { added: [], off: ['Calls/Board Call (transcript).md'] });
    const ans = await service.ask('Calls', 'What upgrade was approved for November?');
    assert.equal(ans.refused, false);
    assert.equal(ans.citations[0].path, 'Calls/Board Call.mp3');
    assert.equal(ans.citations[0].kind, 'audio');

    const ansHook = await service.ask('Calls', 'When does the bakery open on Saturday?');
    assert.equal(ansHook.refused, false);
    assert.equal(ansHook.citations[0].path, 'Calls/Brief.wav');
  } finally {
    vault.close();
  }
});

test('expanded Studio builds slides, timeline, faq and study-guide notes with strict citations and registers them via notebook:make', async () => {
  const sampleNote = '# Harbour Plan\n\n## Milestones\n\nOn 15 March the jetty timbers arrived.\n\nOn 4 April the harbour board signed the lease.\n';
  const given = M.chunkNote('Harbour/Plan.md', 'Harbour Plan', sampleNote);
  const o = { folder: 'Harbour', name: 'Harbour', iso: '2026-10-21' };

  // 1. Slides
  const slidesMd = M.slidesNote(
    {
      title: 'Harbour Upgrade Deck',
      subtitle: 'Autumn delivery overview',
      slides: [
        { heading: 'Timber delivery', bullets: ['Jetty timbers arrived 15 March'], notes: 'Mention dry storage conditions.', cites: ['c1'] },
        { heading: 'Lease approval', bullets: ['Board signed lease on 4 April'], notes: 'Confirm insurance certificate.', cites: ['c1'] },
      ],
    },
    given,
    o,
  );
  assert.match(slidesMd, /notebook-kind: slides/);
  assert.match(slidesMd, /slides: true/);
  assert.ok(slidesMd.split('\n---\n').length >= 3, 'uses --- slide separators');
  assert.match(slidesMd, /> \[!note\] Speaker notes/);
  assert.match(slidesMd, /## Sources/);
  assert.throws(() => M.slidesNote({ title: 'Bad', slides: [{ heading: 'X', bullets: ['Y'], cites: [] }] }, given, o), /didn’t cite/);

  // 2. Timeline with inline [1] citations
  const timelineMd = M.timelineNote(
    {
      title: 'Harbour Milestones',
      events: [
        { date: '15 March', event: 'Jetty timbers arrived', detail: 'Delivered to wharf shed', cites: ['c1'] },
        { date: '4 April', event: 'Board signed the lease', cites: ['c1'] },
      ],
    },
    given,
    o,
  );
  assert.match(timelineMd, /notebook-kind: timeline/);
  assert.match(timelineMd, /- \*\*15 March\*\*: Jetty timbers arrived\. Delivered to wharf shed \[1\]/);
  assert.match(timelineMd, /- \*\*4 April\*\*: Board signed the lease \[1\]/);
  assert.match(timelineMd, /## Sources/);

  // 3. FAQ
  const faqMd = M.faqNote(
    {
      title: 'Harbour Questions',
      items: [{ q: 'When did the timbers arrive?', a: 'They arrived on 15 March.', cites: ['c1'] }],
    },
    given,
    o,
  );
  assert.match(faqMd, /notebook-kind: faq/);
  assert.match(faqMd, /## When did the timbers arrive\?/);
  assert.match(faqMd, /They arrived on 15 March\. \(\[\[Harbour\/Plan#Milestones\|1\]\]\)/);

  // 4. Study guide
  const guideMd = M.studyGuideNote(
    {
      title: 'Harbour Study Guide',
      overview: 'Key milestones of the jetty rebuild.',
      overviewCites: ['c1'],
      concepts: [{ term: 'Lease sign-off', definition: 'Approved by the harbour board on 4 April.', cites: ['c1'] }],
      questions: [{ q: 'Which month did timbers arrive?', hint: 'Early autumn.', cites: ['c1'] }],
      checklist: [{ item: 'Verify lease date and board approval.', cites: ['c1'] }],
    },
    given,
    o,
  );
  assert.match(guideMd, /notebook-kind: study-guide/);
  assert.match(guideMd, /## Key concepts/);
  assert.match(guideMd, /## Review questions/);
  assert.match(guideMd, /## Self-test checklist/);
  assert.match(guideMd, /- \[ \] Verify lease date and board approval\./);

  // End-to-end IPC `notebook:make` for all 4 new Studio kinds
  const { vault, service, handlers, writeNote } = await createFixture({
    askJson: async (system) => {
      if (system.includes('slide deck')) {
        return { reply: { title: 'Deck', slides: [{ heading: 'Slide 1', bullets: ['Timbers arrived 15 March'], notes: 'Note', cites: ['c1'] }] } };
      }
      if (system.includes('chronological timeline')) {
        return { reply: { title: 'Timeline', events: [{ date: '15 March', event: 'Timbers arrived', cites: ['c1'] }] } };
      }
      if (system.includes('frequently asked questions')) {
        return { reply: { title: 'Questions', items: [{ q: 'When?', a: '15 March.', cites: ['c1'] }] } };
      }
      return {
        reply: {
          title: 'Guide',
          concepts: [{ term: 'Jetty', definition: 'Timber structure.', cites: ['c1'] }],
          questions: [{ q: 'What arrived?', hint: 'Wood.', cites: ['c1'] }],
          checklist: [{ item: 'Check lease date.', cites: ['c1'] }],
        },
      };
    },
  });
  try {
    await writeNote('Harbour/Plan.md', sampleNote);
    for (const kind of ['slides', 'timeline', 'faq', 'study-guide']) {
      const createdPath = await handlers.get('notebook:make')('Harbour', kind);
      assert.ok(createdPath.startsWith('Harbour/Notebook/'), `${kind} saved inside Notebook folder`);
    }
    const st = await service.state('Harbour');
    const outputKinds = new Set(st.outputs.map((x) => x.kind));
    for (const kind of ['slides', 'timeline', 'faq', 'study-guide']) {
      assert.equal(outputKinds.has(kind), true, `outputs list exposes kind ${kind}`);
    }
  } finally {
    vault.close();
  }
});

test('interactive Audio Briefing turn timings, playback speeds, Ask the hosts payload, and notebook:audioUrl IPC', async () => {
  const lines = [
    { voice: 'Alex', text: 'Welcome to the harbour audio briefing covering our timber schedule.' },
    { voice: 'Sam', text: 'When did the timbers arrive and when was the lease signed?' },
    { voice: 'Alex', text: 'Timbers arrived on fifteen March and the board signed the lease on four April.' },
  ];

  const timings = M.estimateTurnTimings(lines);
  assert.equal(timings.length, 3);
  assert.equal(timings[0].startRatio, 0);
  assert.equal(timings[2].endRatio, 1);
  assert.equal(M.turnAtProgress(timings, 0.05)?.index, 0);
  assert.equal(M.turnAtProgress(timings, 0.5)?.index, 1);
  assert.equal(M.turnAtProgress(timings, 0.95)?.index, 2);

  assert.deepEqual([...M.AUDIO_PLAYBACK_SPEEDS], [1, 1.25, 1.5, 2]);
  assert.equal(M.formatClockSeconds(0), '0:00');
  assert.equal(M.formatClockSeconds(75), '1:15');
  assert.equal(M.formatClockSeconds(3665), '1:01:05');

  const followup = M.buildAskHostsPayload({
    turn: lines[1],
    userQuestion: 'Did they note who signed for the board?',
  });
  assert.equal(followup.question, 'Did they note who signed for the board?');
  assert.match(followup.previous, /Sam/);
  assert.match(followup.previous, /lease signed/);

  // notebook:audioUrl IPC: returns null before synthesis, synthesizes via hook and saves .wav beside script, then resolves on next read!
  let synthCalls = 0;
  const { dir, vault, handlers, writeNote } = await createFixture({
    synthesizeAudioOverview: async ({ lines: script }) => {
      synthCalls++;
      assert.equal(script.length, 2);
      return { bytes: Buffer.from('RIFF0000WAVEfmt '), mime: 'audio/wav', ext: 'wav' };
    },
  });
  try {
    const scriptRel = 'Harbour/Notebook/Audio overview 21 Oct 2026.md';
    await writeNote(
      scriptRel,
      '---\nnotebook-kind: audio\nvoices: [Alex, Sam]\n---\n# Harbour talk\n\n**Alex:** Timbers arrived.\n\n**Sam:** Great news.\n',
    );

    const beforeSynth = await handlers.get('notebook:audioUrl')(scriptRel);
    assert.equal(beforeSynth.audioPath, null);
    assert.equal(beforeSynth.lines.length, 2);
    assert.deepEqual(beforeSynth.voices, ['Alex', 'Sam']);

    const afterSynth = await handlers.get('notebook:audioUrl')(scriptRel, { synthesize: true, format: 'wav' });
    assert.equal(synthCalls, 1);
    assert.equal(afterSynth.audioPath, 'Harbour/Notebook/Audio overview 21 Oct 2026.wav');
    assert.equal(afterSynth.mime, 'audio/wav');
    assert.ok(afterSynth.fileUrl?.startsWith('file://'));
    assert.equal(existsSync(path.join(dir, ...afterSynth.audioPath.split('/'))), true);

    // Subsequent call without synthesize finds the saved audio file directly without re-synthesizing.
    const cached = await handlers.get('notebook:audioUrl')(scriptRel);
    assert.equal(synthCalls, 1);
    assert.equal(cached.audioPath, afterSynth.audioPath);
  } finally {
    vault.close();
  }
});
