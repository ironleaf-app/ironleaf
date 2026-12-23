// node --test tests/phase0-p0-fixes.test.mjs — Phase 0 P0 bug-fix verification (Bugs A–F).
// Synthetic notes, images, PDFs, calendars and pages only; no network or browser processes.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-phase0-p0-'));
let C, WA, CP, OCR, SCAN_OCR, W, H, R, B, CAL, RULES, S, PF;

before(async () => {
  process.env.TZ = 'Australia/Sydney';
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  mkdirSync(path.join(work, 'node_modules', 'react'), { recursive: true });
  writeFileSync(path.join(work, 'node_modules', 'react', 'package.json'), '{"name":"react","type":"module","exports":{".":"./index.js","./jsx-runtime":"./index.js"}}');
  writeFileSync(
    path.join(work, 'node_modules', 'react', 'index.js'),
    'export const useEffect = () => {}; export const useState = (v) => [v, () => {}]; export const jsx = () => null; export const jsxs = () => null; export const Fragment = null;',
  );
  const src = (rel) => JSON.stringify(path.join(root, rel));
  const entry = path.join(work, 'entry.ts');
  writeFileSync(
    entry,
    [
      `export * as C from ${src('src/shared/comments.ts')};`,
      `export * as WA from ${src('src/main/waveA.ts')};`,
      `export * as CP from ${src('src/shared/client-practice.ts')};`,
      `export * as OCR from ${src('src/main/ocr.ts')};`,
      `export * as SCAN_OCR from ${src('src/main/ocr-scan.ts')};`,
      `export * as W from ${src('src/renderer/src/state/workspace.ts')};`,
      `export * as H from ${src('src/shared/highlights-index.ts')};`,
      `export * as R from ${src('src/shared/resurface.ts')};`,
      `export * as B from ${src('src/shared/book-highlights.ts')};`,
      `export * as CAL from ${src('src/renderer/src/views/today/CalendarDayEvents.tsx')};`,
      `export * as RULES from ${src('src/main/rules.ts')};`,
      `export * as S from ${src('src/shared/scan.ts')};`,
      `export * as PF from ${src('src/shared/project-file.ts')};`,
    ].join('\n'),
  );
  await build({
    input: entry,
    platform: 'node',
    external: ['react', 'react/jsx-runtime', /^node:/],
    output: { file: path.join(work, 'bundle.mjs'), format: 'esm', codeSplitting: false },
    logLevel: 'silent',
  });
  ({ C, WA, CP, OCR, SCAN_OCR, W, H, R, B, CAL, RULES, S, PF } = await import(pathToFileURL(path.join(work, 'bundle.mjs')).href));
});

after(() => rmSync(work, { recursive: true, force: true }));

// ── Bug A: Comments anchors & rename tracking ────────────────────────────────────────────────────────────────────

test('Bug A: comment anchors survive edits before/after, CRLF vs LF, and whitespace reflow, but mark edits inside as gone', () => {
  const original = 'First paragraph with intro.\r\n\r\nThe second paragraph has a steady anchor phrase in the middle of the note.\r\n\r\nClosing paragraph at the end.\r\n';
  const quote = 'steady anchor phrase';
  const at = original.indexOf(quote);
  const anchor = C.anchorFor(original, at, at + quote.length);

  // 1. LF copy (CodeMirror normalises CRLF to LF) must NOT falsely report "Words removed".
  const lfDoc = original.replace(/\r\n/g, '\n');
  const placedLf = C.placeAnchor(lfDoc, anchor);
  assert.ok(placedLf, 'LF editor buffer still matches anchor captured from CRLF disk text');
  assert.equal(lfDoc.slice(placedLf.from, placedLf.to), quote);

  // 2. Edit BEFORE the anchor.
  const beforeEdited = '# Added Heading\n\nA brand new opening paragraph pushed everything down.\n\n' + lfDoc;
  const placedBefore = C.placeAnchor(beforeEdited, anchor);
  assert.ok(placedBefore, 'edit before anchor still locates quoted span');
  assert.equal(beforeEdited.slice(placedBefore.from, placedBefore.to), quote);

  // 3. Edit AFTER the anchor.
  const afterEdited = lfDoc + '\n## Extra section\nLots of new words added below.\n';
  const placedAfter = C.placeAnchor(afterEdited, anchor);
  assert.ok(placedAfter, 'edit after anchor still locates quoted span');
  assert.equal(afterEdited.slice(placedAfter.from, placedAfter.to), quote);

  // 4. Multi-line anchor reflowed between space and newline.
  const multi = 'Intro line.\nKeep the\nwrapped words together here.\nTail line.';
  const multiStart = multi.indexOf('wrapped words');
  const multiAnchor = C.anchorFor(multi, multiStart, multiStart + 'wrapped words'.length);
  const reflowed = 'Intro line.\nKeep the\nwrapped\nwords together here.\nTail line.';
  const placedReflow = C.placeAnchor(reflowed, multiAnchor);
  assert.ok(placedReflow, 'whitespace reflow across line wrap still locates anchor');
  assert.equal(reflowed.slice(placedReflow.from, placedReflow.to), 'wrapped\nwords');

  // 5. Duplicate occurrences disambiguated by context across CRLF/LF.
  const dup = 'Section A\r\nrepeat phrase\r\nalpha\r\n\r\nSection B\r\nrepeat phrase\r\nbeta\r\n';
  const secondAt = dup.lastIndexOf('repeat phrase');
  const dupAnchor = C.anchorFor(dup, secondAt, secondAt + 'repeat phrase'.length);
  const dupLf = dup.replace(/\r\n/g, '\n');
  const placedDup = C.placeAnchor(dupLf, dupAnchor);
  assert.ok(placedDup);
  assert.equal(placedDup.from, dupLf.lastIndexOf('repeat phrase'));

  // 6. Edit INSIDE the anchor properly reports null ("Words removed").
  const insideEdited = lfDoc.replace('steady anchor phrase', 'steady modified anchor phrase');
  assert.equal(C.placeAnchor(insideEdited, anchor), null, 'edit inside anchor reports removed');
  const deleted = lfDoc.replace('steady anchor phrase', '');
  assert.equal(C.placeAnchor(deleted, anchor), null, 'deleted anchor reports removed');
});

test('Bug A: moving or renaming a note or folder carries its comments sidecar; moving to Private drops them', async () => {
  const vaultDir = mkdtempSync(path.join(work, 'comments-vault-'));
  const handlers = new Map();
  const api = WA.registerWaveA(
    (ch, fn) => handlers.set(ch, fn),
    {
      root: () => vaultDir,
      askText: async () => ({ text: '' }),
      sees: () => true,
      offer: () => 0,
    },
  );
  const writeComments = handlers.get('comments:write');
  const readComments = handlers.get('comments:read');

  const sample = {
    version: 1,
    threads: [
      {
        id: 't1',
        anchor: { quote: 'steady phrase', start: 0, prefix: '', suffix: '' },
        resolved: false,
        messages: [{ id: 'n1', author: 'A', at: '2026-12-23', text: 'Check this wording' }],
      },
    ],
  };
  await writeComments('Notes/Draft.md', sample);
  assert.equal((await readComments('Notes/Draft.md')).threads.length, 1);

  // Note rename carries comments to new path and cleans old path.
  await api.moveComments('Notes/Draft.md', 'Notes/Final.md');
  assert.equal((await readComments('Notes/Draft.md')).threads.length, 0);
  assert.equal((await readComments('Notes/Final.md')).threads[0].messages[0].text, 'Check this wording');

  // Folder rename carries nested note sidecars.
  await api.moveComments('Notes', 'Archive/2026');
  assert.equal((await readComments('Notes/Final.md')).threads.length, 0);
  assert.equal((await readComments('Archive/2026/Final.md')).threads[0].messages[0].text, 'Check this wording');

  // Moving into Private notes removes comments rather than leaking them.
  await api.moveComments('Archive/2026/Final.md', 'Private notes/Final.md');
  assert.equal((await readComments('Archive/2026/Final.md')).threads.length, 0);
  assert.equal((await readComments('Private notes/Final.md')).threads.length, 0);

  // Wired into app.ts movePath so every move/rename path updates sidecars.
  const app = read('src/main/app.ts');
  assert.match(app, /moveComments\?\.\(src, dest\)/, 'movePath invokes moveComments');
});

// ── Bug B: Client Practice Kit cohesion ──────────────────────────────────────────────────────────────────────────

test('Bug B: deadlinesInRange filters client ATO/super deadlines cleanly and UI wiring preserves cohesion', () => {
  const clients = [
    CP.readClient({
      path: 'Clients/Acme Pty Ltd/Acme Pty Ltd.md',
      title: 'Acme Pty Ltd',
      props: { type: 'client', entity: 'company', bas: 'quarterly', gst: 'yes', payroll: 'yes', lodges: 'agent' },
      content: '',
      mtime: 1,
    }),
    CP.readClient({
      path: 'Clients/Harbour Bakery/Harbour Bakery.md',
      title: 'Harbour Bakery',
      props: { type: 'client', entity: 'sole trader', bas: 'monthly', gst: 'yes', payroll: 'no', lodges: 'self' },
      content: '',
      mtime: 1,
    }),
  ];
  const range = CP.deadlinesInRange(clients, '2026-10-01', '2026-11-30');
  assert.ok(range.length >= 3, 'Oct-Nov range includes quarterly BAS, monthly BAS, and super/STP deadlines');
  assert.ok(range.every((d) => d.date >= '2026-10-01' && d.date <= '2026-11-30'), 'every deadline falls within requested range');
  assert.ok(range.some((d) => d.client === 'Acme Pty Ltd'), 'company deadlines included');
  assert.ok(range.some((d) => d.client === 'Harbour Bakery'), 'monthly BAS deadlines included');
  for (let i = 1; i < range.length; i++) assert.ok(range[i - 1].date <= range[i].date, 'sorted by due date');
  assert.equal(CP.deadlinesInRange(clients, '2028-01-01', '2028-01-31').length, 0);

  // Cohesion wiring across ClientsView, ClientPanel, PersonPage, and WeekCalendar.
  const clientsView = read('src/renderer/src/views/client/ClientsView.tsx');
  assert.match(clientsView, /where:\s*A\.whereOf\(e\)/);
  const clientPanel = read('src/renderer/src/views/client/ClientPanel.tsx');
  assert.match(clientPanel, /A\.openPath\(m\.path,\s*\{\s*where:\s*A\.whereOf\(e\)\s*\}\)/);
  assert.match(clientPanel, /A\.openAtLine\(t\.path,\s*t\.line,\s*A\.whereOf\(e\)\)/);
  assert.match(clientPanel, /label:\s*'Undo'/);
  assert.match(clientPanel, /openPersonByName\(c\.name,\s*A\.whereOf\(e\)\)/);
  assert.match(clientPanel, /hoverProps/);
  const personPage = read('src/renderer/src/views/PersonPage.tsx');
  assert.match(personPage, /A\.whereOf\(e\)/);
  const weekCal = read('src/renderer/src/views/meetings/WeekCalendar.tsx');
  assert.match(weekCal, /deadlinesInRange/);
  assert.match(weekCal, /useClients/);
});

// ── Bug C: Linux/macOS Vault-wide OCR ────────────────────────────────────────────────────────────────────────────

test('Bug C: imageDimensions and extractPdfPageJpeg handle raster images and multi-page scanned PDFs', () => {
  // Synthetic baseline JPEG (320 x 240, 3 channels).
  const jpg1 = Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0xf0, 0x01, 0x40, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9]);
  const jpg2 = Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x90, 0x00, 0xc8, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9]);
  assert.deepEqual(SCAN_OCR.imageDimensions(jpg1), { width: 320, height: 240 });

  // Synthetic PNG IHDR (640 x 480).
  const png = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png, 0);
  png.write('IHDR', 12, 'ascii');
  png.writeUInt32BE(640, 16);
  png.writeUInt32BE(480, 20);
  assert.deepEqual(SCAN_OCR.imageDimensions(png), { width: 640, height: 480 });

  // Synthetic GIF89a (120 x 90).
  const gif = Buffer.alloc(10);
  gif.write('GIF89a', 0, 'ascii');
  gif.writeUInt16LE(120, 6);
  gif.writeUInt16LE(90, 8);
  assert.deepEqual(SCAN_OCR.imageDimensions(gif), { width: 120, height: 90 });

  // Synthetic BMP (200 x 150, top-down negative height).
  const bmp = Buffer.alloc(26);
  bmp.write('BM', 0, 'ascii');
  bmp.writeInt32LE(200, 18);
  bmp.writeInt32LE(-150, 22);
  assert.deepEqual(SCAN_OCR.imageDimensions(bmp), { width: 200, height: 150 });

  // Extract individual JPEG pages from a 2-page PDF produced by jpegsToPdf.
  const pdf = S.jpegsToPdf([jpg1, jpg2], 'Two page scan');
  const p1 = SCAN_OCR.extractPdfPageJpeg(pdf, 1);
  const p2 = SCAN_OCR.extractPdfPageJpeg(pdf, 2);
  assert.ok(p1 && p2);
  assert.deepEqual(Array.from(p1), Array.from(jpg1));
  assert.deepEqual(Array.from(p2), Array.from(jpg2));
  assert.equal(SCAN_OCR.extractPdfPageJpeg(pdf, 3), null);
});

test('Bug C: FallbackOcrEngine falls back to TesseractOcrEngine on non-Windows and OcrQueue indexes images and PDFs', async () => {
  const vaultDir = mkdtempSync(path.join(work, 'ocr-vault-'));
  const dataDir = mkdtempSync(path.join(work, 'ocr-data-'));
  const jpg = Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x64, 0x00, 0xc8, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9]);
  writeFileSync(path.join(vaultDir, 'receipt.jpg'), jpg);
  writeFileSync(path.join(vaultDir, 'scan.pdf'), S.jpegsToPdf([jpg], 'Tax Invoice'));

  const fakeReader = {
    async read(pages) {
      return pages.map((buf) => {
        const dims = SCAN_OCR.imageDimensions(buf);
        assert.ok(dims, 'buffer handed to ScanReader is a valid image');
        return {
          width: dims.width,
          height: dims.height,
          lines: [{ text: 'Invoice 4092 Harbour Bakery', box: [10, 10, 180, 24], words: [{ text: 'Invoice', box: [10, 10, 40, 24] }, { text: '4092', box: [55, 10, 35, 24] }, { text: 'Harbour', box: [95, 10, 45, 24] }, { text: 'Bakery', box: [145, 10, 45, 24] }] }],
        };
      });
    },
  };
  const unavailableWindows = {
    available: async () => ({ ok: false, reason: 'Windows only' }),
    languages: async () => [],
    readImage: async () => {
      throw new Error('should not call unavailable primary');
    },
    readPdfPage: async () => {
      throw new Error('should not call unavailable primary');
    },
  };
  const tess = new SCAN_OCR.TesseractOcrEngine(fakeReader, { base: root, renderPdfPage: async () => null });
  const engine = new OCR.FallbackOcrEngine(unavailableWindows, tess);

  const avail = await engine.available();
  assert.equal(avail.ok, true, 'fallback engine is available with shipped eng.traineddata.gz');
  const langs = await engine.languages();
  assert.equal(langs[0].tag, 'en');

  const store = new OCR.OcrStore(dataDir, vaultDir);
  const queue = new OCR.OcrQueue({
    store,
    engine,
    pdfPages: async () => ({ pages: 1, empty: [true] }),
    prefs: () => ({ on: true, lang: '' }),
    gapMs: 0,
  });
  const pdfBuf = S.jpegsToPdf([jpg], 'Tax Invoice');
  writeFileSync(path.join(vaultDir, 'scan.pdf'), pdfBuf);
  queue.scan([
    { rel: 'receipt.jpg', abs: path.join(vaultDir, 'receipt.jpg'), kind: 'image', mtime: 1000, size: jpg.length },
    { rel: 'scan.pdf', abs: path.join(vaultDir, 'scan.pdf'), kind: 'pdf', mtime: 1000, size: pdfBuf.length },
  ]);
  await queue.idle();
  queue.stop();

  const hits = OCR.searchOcr(store.all(), 'Harbour Bakery');
  assert.equal(hits.length, 2, 'both vault image and scanned PDF are indexed and searchable');
  assert.deepEqual(hits.map((h) => h.path).sort(), ['receipt.jpg', 'scan.pdf']);

  const app = read('src/main/app.ts');
  assert.match(app, /new FallbackOcrEngine\(new WindowsOcrEngine\(\),\s*new TesseractOcrEngine\(scanReader/);
});

// ── Bug D: Notebook openPassage() in tabless mode ────────────────────────────────────────────────────────────────

test('Bug D: W.open(..., "beside") stays split in tabless mode so Notebook citations never close the Notebook', () => {
  W.showTabs(false);
  try {
    let ws = W.defaultWorkspace();
    ws = W.open(ws, { type: 'notebook', path: 'notebook:Research' }, 'current');
    assert.equal(W.groups(ws.root).length, 1);

    // Opening a cited note 'beside' in tabless mode must split into 2 panes and keep Notebook visible.
    ws = W.open(ws, { type: 'note', path: 'Research/Source A.md' }, 'beside');
    const twoPanes = W.groups(ws.root);
    assert.equal(twoPanes.length, 2, 'tabless mode keeps 2 panes when opening beside');
    assert.ok(twoPanes.some((g) => g.tabs.some((t) => t.type === 'notebook' && t.path === 'notebook:Research')), 'Notebook remains open');
    assert.ok(twoPanes.some((g) => g.tabs.some((t) => t.type === 'note' && t.path === 'Research/Source A.md')), 'cited note opened beside');

    // Opening a second citation 'beside' while Notebook is active reuses the beside pane (still 2 panes, Notebook intact).
    const nbGroup = twoPanes.find((g) => g.tabs.some((t) => t.type === 'notebook'));
    ws = { ...ws, activeGroup: nbGroup.id };
    ws = W.open(ws, { type: 'note', path: 'Research/Source B.md' }, 'beside');
    const afterSecond = W.groups(ws.root);
    assert.equal(afterSecond.length, 2, 'second citation reuses the beside pane instead of splitting to 3');
    assert.ok(afterSecond.some((g) => g.tabs.some((t) => t.type === 'notebook')), 'Notebook still visible');
    assert.ok(afterSecond.some((g) => g.tabs.some((t) => t.path === 'Research/Source B.md')), 'second citation shown beside');
  } finally {
    W.showTabs(true);
  }

  const nbSrc = read('src/renderer/src/state/notebook.ts');
  assert.match(nbSrc, /W\.open\(.*'beside'/);
});

// ── Bug E: Legacy SharedSpacesHome gated behind host/embedded mode ───────────────────────────────────────────────

test('Bug E: legacy Shared spaces UI, command, and Workspace route are gated behind embedded host mode', () => {
  const places = read('src/renderer/src/panels/Places.tsx');
  assert.match(places, /inHost\s*=\s*useApp/);
  assert.match(places, /\.\.\.\(inHost\s*\?\s*\[\{\s*label:\s*'Shared spaces'/);

  const cmds = read('src/renderer/src/state/commands.ts');
  const block = cmds.slice(cmds.indexOf("id: 'shared-spaces'"), cmds.indexOf("id: 'shared-spaces'") + 320);
  assert.match(block, /when:\s*\(\)\s*=>.*'embedded'/);

  const workspace = read('src/renderer/src/views/Workspace.tsx');
  assert.match(workspace, /isEmbedded\s*\?\s*<SharedSpacesHome/);
  assert.match(workspace, /isEmbedded\s*\?\s*<SharedSpacePage/);
});

// ── Bug F.1: Highlights & Resurface exclude fences and ASCII diagrams ────────────────────────────────────────────

test('Bug F.1: Highlights library and Resurface exclude fenced code (backticks, tildes, nested) and ASCII diagrams', () => {
  const note = [
    '---',
    'note: ==frontmatter highlight should never appear==',
    '---',
    '# Architecture',
    '',
    'Real prose ==important architectural takeaway== here.',
    '',
    '~~~',
    '==tilde fenced highlight should never appear==',
    '~~~',
    '',
    '````markdown',
    '```',
    '==nested fence highlight should never appear==',
    '```',
    '````',
    '',
    '+------------------------+',
    '| ==Server Node Label==  |',
    '| ==Single Box Service== |',
    '+-- ==Box Header Title== --+',
    '[Client] ---> ==Gateway Router== ---> [Database]',
    'Client --> ==Auth Middleware== --> Storage',
    '',
    '| Service | Purpose |',
    '| --- | --- |',
    '| API | ==Handles client requests== |',
  ].join('\n');

  const lib = H.noteLibrary({ path: 'Arch.md', title: 'Architecture', text: note, mtime: 1 }).map((h) => h.text);
  assert.deepEqual(lib, ['important architectural takeaway', 'Handles client requests']);

  const res = R.noteHighlights(note);
  assert.deepEqual(res, ['important architectural takeaway', 'Handles client requests']);
});

// ── Bug F.2: Kindle highlight parser ─────────────────────────────────────────────────────────────────────────────

test('Bug F.2: Kindle parser handles BOM, ZWSP lines, backtick-wrapped titles, stray 1-char lines and wrapped titles', () => {
  const clippings = [
    '\uFEFF`The Quiet Orchard (Mara Ellison)`',
    '- Your Highlight on page 10 | location 120-122 | Added on Monday, 3 March 2025 10:15:33',
    '',
    'Prune in winter while the sap is down.',
    '==========',
    '\u200B',
    '`',
    'T',
    '"The Quiet Orchard (Ellison, Mara)"',
    '- Your Highlight on page 14 | location 180-182 | Added on Tuesday, 4 March 2025 08:00:00',
    '',
    'Good soil outlives any fence.',
    '==========',
    '\uFEFFA Long',
    'Wrapped Title (Ada Lowe)',
    '- Your Highlight on location 40-42 | Added on Wednesday, 5 March 2025 09:00:00',
    '',
    'Write clearly for next year’s reader.',
    '==========',
  ].join('\r\n');

  assert.equal(B.isKindleClippings(clippings), true);
  assert.deepEqual(B.splitTitleLine('`The Quiet Orchard (Mara Ellison)`'), { title: 'The Quiet Orchard', author: 'Mara Ellison' });
  assert.deepEqual(B.splitTitleLine('"The Quiet Orchard (Mara Ellison)"'), { title: 'The Quiet Orchard', author: 'Mara Ellison' });
  const parsed = B.readKindleClippings(clippings);
  assert.deepEqual(
    parsed.books.map((b) => [b.title, b.author, b.highlights.length]),
    [
      ['The Quiet Orchard', 'Mara Ellison', 2],
      ['A Long Wrapped Title', 'Ada Lowe', 1],
    ],
  );
});

// ── Bug F.3: Today hero "Meetings" count ─────────────────────────────────────────────────────────────────────────

test('Bug F.3: calendarDayCounts counts synced events across providers and deduplicates events with meeting notes', () => {
  const events = [
    { id: 'caldav-1', start: '2026-12-23T09:00:00+11:00', end: '2026-12-23T10:00:00+11:00', allDay: false },
    { id: 'ics-2', start: '2026-12-23T11:00:00+11:00', end: '2026-12-23T11:30:00+11:00', allDay: false },
    { id: 'outlook-3', start: '2026-12-23T14:00:00+11:00', end: '2026-12-23T15:00:00+11:00', allDay: false },
    { id: 'google-4', start: '2026-12-23', end: '2026-12-24', allDay: true },
  ];
  assert.deepEqual(CAL.calendarDayCounts(events, '2026-12-23', '2026-12-23'), { '2026-12-23': 4 });
  assert.deepEqual(CAL.calendarDayCounts(events, '2026-12-23', '2026-12-23', new Set(['outlook-3'])), { '2026-12-23': 3 });

  const calEventsSrc = read('src/renderer/src/views/today/CalendarDayEvents.tsx');
  assert.match(calEventsSrc, /window\.nv\.connect\?\.onChanged/);
  const todaySrc = read('src/renderer/src/views/TodayView.tsx');
  assert.match(todaySrc, /useCalendarDays\(selected,\s*selected,\s*notedOnSelected\)/);
  const appSrc = read('src/main/app.ts');
  assert.match(appSrc, /const icsChanged = \(\) => \{\s*listKept = null;\s*calendarKept = null;\s*rangeKept\.clear\(\);\s*send\('connect:changed', null\);/);
});

// ── Bug F.4: Rules add-a-line conflict-checked write with stale index ────────────────────────────────────────────

test('Bug F.4: RulesService.appendLine reads fresh disk text on conflict retry even when index cache is stale', async () => {
  const dir = mkdtempSync(path.join(work, 'rules-fresh-'));
  const disk = new Map([['Log.md', '# Log\n- initial\n']]);
  // Simulate a stale index that is NOT updated when a concurrent save hits disk.
  const staleIndex = new Map([['Log.md', '# Log\n- initial\n']]);
  let attempts = 0;

  const svc = new RULES.RulesService({
    root: () => dir,
    index: {
      content: (p) => staleIndex.get(p),
      resolve: (n) => (n.toLowerCase() === 'log' ? 'Log.md' : null),
    },
    readFresh: async (rel) => disk.get(rel),
    write: async (rel, text, base) => {
      attempts++;
      // Concurrent external save lands right before the first write attempt.
      if (attempts === 1) disk.set(rel, '# Log\n- initial\n- concurrent save\n');
      const now = disk.get(rel);
      const expect = now === undefined ? null : PF.textVersion(now);
      if (base !== expect) throw new Error('conflict');
      disk.set(rel, text);
      staleIndex.set(rel, text);
    },
    openDaily: async () => 'Daily.md',
    fromTemplate: (t) => t,
    templatesFolder: () => 'Templates',
  });

  const where = await svc.appendLine('Log.md', '- rule line');
  assert.equal(where, 'file');
  assert.equal(attempts, 2, 'first attempt hit conflict, retry read fresh disk and succeeded');
  assert.equal(disk.get('Log.md'), '# Log\n- initial\n- concurrent save\n- rule line\n');

  const appSrc = read('src/main/app.ts');
  assert.match(appSrc, /new RulesService\(\{[^}]*readFresh:/);
});

// ── Bug F.5: Scanner perspective warp on synthetic rotated rectangles ────────────────────────────────────────────

function invert3(m) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const Bv = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * Bv + c * C;
  return [A, -(b * i - c * h), b * f - c * e, Bv, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d].map((v) => v / det);
}

function makeRotatedQuad(cx, cy, halfW, halfH, deg) {
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const rot = (x, y) => ({ x: cx + x * cos - y * sin, y: cy + x * sin + y * cos });
  return [rot(-halfW, -halfH), rot(halfW, -halfH), rot(halfW, halfH), rot(-halfW, halfH)];
}

function renderSynthPage(W, Hh, quad) {
  const m = S.squareToQuad(...quad);
  const inv = invert3(m);
  const px = new Uint8ClampedArray(W * Hh * 4);
  for (let y = 0; y < Hh; y++) {
    for (let x = 0; x < W; x++) {
      const X = x + 0.5;
      const Y = y + 0.5;
      const w = inv[6] * X + inv[7] * Y + inv[8];
      const u = (inv[0] * X + inv[1] * Y + inv[2]) / w;
      const v = (inv[3] * X + inv[4] * Y + inv[5]) / w;
      let g = 50;
      if (u >= 0 && u <= 1 && v >= 0 && v <= 1) {
        g = 240;
        if (Math.abs(v - 0.4) < 0.01 && u > 0.1 && u < 0.9) g = 15;
        if (Math.hypot(u - 0.14, v - 0.1) < 0.035) g = 15;
      }
      const o = (y * W + x) * 4;
      px[o] = px[o + 1] = px[o + 2] = g;
      px[o + 3] = 255;
    }
  }
  return px;
}

function measureRuleSlope(out, w, h) {
  const xs = [];
  const ys = [];
  for (let x = Math.round(w * 0.2); x < Math.round(w * 0.8); x++) {
    let sy = 0;
    let n = 0;
    for (let y = Math.round(h * 0.25); y < Math.round(h * 0.55); y++) {
      if (out[(y * w + x) * 4] < 110) {
        sy += y;
        n++;
      }
    }
    if (n) {
      xs.push(x);
      ys.push(sy / n);
    }
  }
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  return (Math.atan2(num, den) * 180) / Math.PI;
}

test('Bug F.5: scanner finds and warps strongly rotated rectangles (25°, -30°, 45°) and steep perspective quads cleanly', () => {
  const W = 700;
  const Hh = 700;
  const cases = [
    { name: 'rotated +25°', quad: makeRotatedQuad(350, 350, 120, 180, 25), checkRule: true },
    { name: 'rotated -30°', quad: makeRotatedQuad(350, 350, 120, 180, -30), checkRule: true },
    { name: 'rotated +45° (where x±y collapses)', quad: makeRotatedQuad(350, 350, 110, 170, 45), checkRule: false },
    { name: 'steep perspective tilt (top edge slope > 1)', quad: [{ x: 320, y: 110 }, { x: 430, y: 245 }, { x: 250, y: 540 }, { x: 115, y: 390 }], checkRule: false },
  ];

  for (const c of cases) {
    const px = renderSynthPage(W, Hh, c.quad);
    const lum = new Uint8Array(W * Hh);
    for (let i = 0; i < W * Hh; i++) lum[i] = px[i * 4];
    const found = S.findPageCorners(lum, W, Hh);
    assert.ok(found, `${c.name}: page found`);
    const q = found.map((p) => ({ x: p.x * W, y: p.y * Hh }));
    // Every true corner must be matched by one of the 4 detected corners within 6 pixels.
    for (const target of c.quad) {
      const dist = Math.min(...q.map((p) => Math.hypot(p.x - target.x, p.y - target.y)));
      assert.ok(dist < 6, `${c.name}: corner (${target.x.toFixed(0)},${target.y.toFixed(0)}) matched within 6px (got ${dist.toFixed(1)}px)`);
    }
    if (c.checkRule) {
      const { w, h } = S.flatSize(q, 800);
      const out = S.warpPage(px, W, Hh, q, w, h);
      const slope = measureRuleSlope(out, w, h);
      assert.ok(Math.abs(slope) < 1, `${c.name}: flattened rule is level within 1° (${slope.toFixed(2)}°)`);
    }
  }

  // Degenerate homogeneous w === 0 yields NaN instead of huge bogus coords.
  const bad = S.mapPoint([1, 0, 10, 0, 1, 10, -1, 0, 1], 1, 0);
  assert.ok(Number.isNaN(bad.x) && Number.isNaN(bad.y));
});
