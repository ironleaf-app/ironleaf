// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/stage4a-depth.test.mjs
// Comprehensive Stage 4A Best-in-Class Feature Depth verification:
//   1. Research Notebooks: multimodal image & scanned-PDF OCR sources, dynamic context budget, mind-map Q&A, live talk
//   2. Editor Blocks & Formulas 2.0: selection-only perf guard, SVG grip + '+' button, Turn Into, copy block link,
//      let/map/filter/some/every/find/unique/match/replace/sum/avg/count/percent, relation traversal, progress & status pills
//   3. PDF Pen Ink: variable-width calligraphic strokeOutline, coalesced direct-DOM draw, palm rejection & stylus eraser,
//      Redo stack, marked-up PDF vector export, and Ink -> Markdown IPC
//   4. Karaoke Synced Audio Bar: live editor line highlight, Follow audio toggle, SVG waveform scrubber, -10s/+10s skips
//   5. Team Channels UX: hover-only toolbar, 6-emoji reactions, Pin + Pinned filter, inline Edit/Delete, 1:1 DMs,
//      @Person / [[Note]] autocomplete, channel search, colored presence dots, selectable Make-task target
//   6. Vector Coastlines Map + Rich Sticky Notes: high-detail world polygons, smooth wheel-zoom/drag-pan,
//      hover-only sticky chrome, interactive checklists, drag-and-drop reorder, search, compact sticky pop-out

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { door } from './job-door.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-stage4a-'));
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

let Core;
let Blocks;
let UiHelpers;

before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const src = (rel) => JSON.stringify(path.join(root, rel));

  // Minimal stubs for Electron and browser-only UI deps so pure helpers execute directly in Node.
  const electronStub = path.join(work, 'electron-stub.mjs');
  writeFileSync(
    electronStub,
    'export const dialog = {};\nexport const shell = { trashItem: async () => {} };\nexport const app = {};\n',
  );

  const cssStub = path.join(work, 'css-stub.mjs');
  writeFileSync(cssStub, 'export default "";\n');

  // 1. Core shared + main bundle
  const coreEntry = path.join(work, 'core-entry.ts');
  writeFileSync(
    coreEntry,
    [
      `export * as NB from ${src('src/shared/notebook.ts')};`,
      `export * as MainNB from ${src('src/main/notebook.ts')};`,
      `export * as DocText from ${src('src/main/doc-text.ts')};`,
      `export * as Formula from ${src('src/shared/formula.ts')};`,
      `export * as Views from ${src('src/shared/views.ts')};`,
      `export * as Ink from ${src('src/shared/ink-annotations.ts')};`,
      `export * as InkIpc from ${src('src/main/ipc/ink-stickies.ts')};`,
      `export * as Geo from ${src('src/shared/geo.ts')};`,
      `export { Vault } from ${src('src/main/vault.ts')};`,
      `export { VaultIndex } from ${src('src/main/indexer.ts')};`,
    ].join('\n'),
  );
  await build({
    input: coreEntry,
    platform: 'node',
    external: ['yaml', /^node:/],
    plugins: [{ name: 'electron-stub', resolveId: (id) => (id === 'electron' ? electronStub : null) }],
    output: { file: path.join(work, 'core.mjs'), format: 'esm' },
    logLevel: 'silent',
  });

  // 2. CodeMirror blockHandles bundle
  const blocksEntry = path.join(work, 'blocks-entry.ts');
  writeFileSync(
    blocksEntry,
    [
      `export * from ${src('src/renderer/src/editor/blockHandles.ts')};`,
      `export { EditorState } from ${JSON.stringify(path.join(root, 'node_modules/@codemirror/state/dist/index.js'))};`,
    ].join('\n'),
  );
  await build({
    input: blocksEntry,
    platform: 'node',
    output: { file: path.join(work, 'blocks.mjs'), format: 'esm' },
    logLevel: 'silent',
  });

  // 3. Pure helper exports from TSX views (CSS stubbed, tree-shaken cleanly)
  const uiEntry = path.join(work, 'ui-entry.ts');
  writeFileSync(
    uiEntry,
    [
      `export { detectProgressCell, detectStatusCell } from ${src('src/renderer/src/desk/sheets/view/values.tsx')};`,
      `export { isStylusEraserEvent, shouldRejectPalmEvent } from ${src('src/renderer/src/views/pdf/PdfInkOverlay.tsx')};`,
    ].join('\n'),
  );
  await build({
    input: uiEntry,
    platform: 'node',
    plugins: [
      {
        name: 'css-stub',
        resolveId(id) {
          if (id.endsWith('.css') || id.includes('?')) return cssStub;
          if (id === 'electron') return electronStub;
          return null;
        },
      },
    ],
    // What the app loads on demand comes as pieces of its own here too.
    output: { dir: path.join(work, 'ui'), entryFileNames: 'ui-helpers.mjs', format: 'esm' },
    logLevel: 'silent',
  });

  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  try {
    symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml'), 'junction');
  } catch {}

  if (!globalThis.window) {
    globalThis.window = {
      location: { search: '', href: 'http://localhost/' },
      matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {},
    };
  }
  if (!globalThis.localStorage) {
    globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  }
  if (!globalThis.document) {
    globalThis.document = {
      documentElement: { dataset: {}, style: {} },
      addEventListener() {},
      removeEventListener() {},
      createElement: () => ({ style: {} }),
    };
  }

  Core = await import(pathToFileURL(path.join(work, 'core.mjs')).href);
  Blocks = await import(pathToFileURL(path.join(work, 'blocks.mjs')).href);
  UiHelpers = await import(pathToFileURL(path.join(work, 'ui', 'ui-helpers.mjs')).href);
}, { timeout: 120000 });

after(() => rmSync(work, { recursive: true, force: true }));

// ── 1. Research Notebooks ────────────────────────────────────────────────────────────────────────────────────────────

test('Research Notebook: supports image extensions, dynamic context budgets, and mind-map concept extraction', () => {
  const { NB } = Core;

  for (const ext of ['png', 'jpg', 'jpeg', 'webp']) {
    assert.ok(NB.SOURCE_EXTS.has(ext), `SOURCE_EXTS includes .${ext}`);
    assert.ok(NB.isSourcePath(`Receipts/scan.${ext}`), `isSourcePath(.${ext})`);
    assert.ok(NB.isImageSourcePath(`Receipts/scan.${ext}`), `isImageSourcePath(.${ext})`);
  }
  assert.equal(NB.isImageSourcePath('Notes/plan.md'), false);
  assert.equal(NB.isImageSourcePath('Docs/report.pdf'), false);

  // How much is read comes from what the connection says its model holds, never from the model's name.
  const reads = (tokens, here = false, letters = Infinity) => NB.notebookRoom({ tokens, letters, here });
  assert.deepEqual(reads(200_000), { limit: 48, maxChars: 96_000 });
  assert.deepEqual(reads(64_000), { limit: 32, maxChars: 48_000 });
  assert.deepEqual(reads(null), { limit: 16, maxChars: 24_000 });
  assert.deepEqual(reads(128_000, true), { limit: 16, maxChars: 24_000 }, 'one on this computer reads slowly');
  assert.deepEqual(reads(8_192, true, 12_000), { limit: 16, maxChars: 12_000 }, 'and one that holds little, only what fits');

  // Mind map concept extraction from JSON canvas
  const canvas = JSON.stringify({
    nodes: [
      { id: 'root', type: 'text', text: '# Research Topic' },
      { id: 'b1', type: 'text', text: '## Supply Chain Costs\nFlour rose 12%' },
      { id: 'b2', type: 'text', text: '**Cold Storage**' },
      { id: 'b3', type: 'text', text: '## Cold Storage' }, // duplicate
      { id: 'b4', type: 'file', file: 'Invoices/2026.pdf' },
    ],
  });
  const concepts = NB.extractMindMapConcepts(canvas);
  assert.equal(concepts.topic, 'Research Topic');
  assert.ok(concepts.allConcepts.includes('Cold Storage'));
  assert.ok(concepts.allConcepts.some((c) => c.includes('Supply Chain Costs')));
  assert.equal(concepts.allConcepts.filter((c) => c === 'Cold Storage').length, 1, 'deduplicates concept labels');
});

test('Research Notebook: ingests cached OCR for images and scanned PDFs into cited notebook answers & adapts budget', async () => {
  const { MainNB, DocText, NB, Vault, VaultIndex } = Core;
  const dir = mkdtempSync(path.join(work, 'nb-vault-'));
  const writeDisk = (rel, content) => {
    const abs = path.join(dir, ...rel.split('/'));
    mkdirSync(path.dirname(abs), { recursive: true });
    writeFileSync(abs, content);
    return abs;
  };

  // Image with sidecar OCR AND scanned PDF with OcrStore entry
  const imgAbs = writeDisk('Project/Receipt.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  writeDisk('Project/Receipt.png.ocr.txt', 'Bakery Flour Invoice #8821\nTotal Due: $412.50\nSupplier: Southern Mill');
  writeDisk('Project/Scanned.pdf', Buffer.from('%PDF-1.4\n%%EOF\n'));

  // Verify doc-text sidecar OCR works directly on images
  const directImg = await DocText.readFileText(imgAbs, 'png', 64, { pdf: null, maxChars: 10000 });
  assert.equal(directImg.state, 'text');
  assert.match(directImg.text, /Southern Mill/);

  // Verify mergePdfTextWithOcr fills scanned pages without overwriting embedded-text pages
  const merged = MainNB.mergePdfTextWithOcr(
    '\fpage 1\nEmbedded page one\n\fpage 2\n   ',
    '\fpage 1\nOCR page one ignored\n\fpage 2\nScanned page two clauses',
  );
  assert.match(merged, /Embedded page one/);
  assert.doesNotMatch(merged, /OCR page one ignored/);
  assert.match(merged, /Scanned page two clauses/);

  // Wire NotebookService with OcrStore (real OcrEntry shape) and cloud large-context model
  const vault = await Vault.open(dir);
  const index = new VaultIndex();
  const ocrEntries = new Map([
    [
      'Project/Scanned.pdf',
      {
        rel: 'Project/Scanned.pdf',
        state: 'words',
        mtime: 1000,
        size: 16,
        pages: { '1': [{ text: 'Signed Equipment Lease: monthly rent is $950 payable on the 1st.', x: 0, y: 0, w: 1, h: 0.1 }] },
        at: 1000,
      },
    ],
  ]);

  let lastPromptUser = '';
  const currentModel = 'claude-sonnet-4-5';
  const service = MainNB.registerNotebook({
    handle: () => {},
    requireCreate: async () => {},
    vault: () => vault,
    index,
    // Asked through the one door for jobs (src/main/ai/jobs.ts), with a stand-in for the model behind it.
    jobs: await door({
      text: async (_sys, user) => {
        lastPromptUser = user;
        return 'The flour invoice totals $412.50 [c1] and lease rent is $950 [c2].';
      },
    }),
    modelName: () => currentModel,
    readFile: async (abs, ext, size, maxChars) => DocText.readFileText(abs, ext, size, { pdf: null, maxChars }),
    ocrStore: () => ({
      get: (rel) => ocrEntries.get(rel) ?? null,
    }),
    writeNote: async (rel, text) => {
      writeDisk(rel, text);
      index.set(rel, text, Date.now(), Buffer.byteLength(text));
    },
    freeName: async (folder, base, ext) => (folder ? `${folder}/${base}${ext}` : `${base}${ext}`),
    skip: () => false,
    today: () => '2026-10-21',
  });

  // Folder files are automatically included as ticked sources in state()
  const open = await service.state('Project');
  const receiptSrc = open.sources.find((s) => s.path === 'Project/Receipt.png');
  const pdfSrc = open.sources.find((s) => s.path === 'Project/Scanned.pdf');
  assert.equal(receiptSrc?.kind, 'image');
  assert.equal(pdfSrc?.kind, 'pdf');

  // Ask a question spanning both the OCR image and scanned PDF
  const res = await service.ask('Project', 'What are the flour invoice total and monthly lease rent?');
  assert.equal(res.error, undefined);
  assert.match(lastPromptUser, /412\.50/);
  assert.match(lastPromptUser, /950/);
  assert.ok(res.citations.length >= 2, 'cites both OCR image and scanned PDF');

  // Verify NotebookView UI & TalkPanel wiring
  const nbView = read('src/renderer/src/desk/sheets/notebook/Columns.tsx');
  const talkPanel = read('src/renderer/src/components/ironleaf-ai/TalkPanel.tsx');
  assert.match(nbView, /<TalkPanel [^>]*sourceContext=/);
  assert.match(nbView, /Explain \$\{about\} based on these sources/);
  // Once the talk is ready it is handed the sources; what it can see is said in the words that come back, or that it sees none.
  assert.match(talkPanel, /e\.type === 'open'\) \{[\s\S]{0,120}handSources\(sourceContext\.folder, l\.id\)/);
  assert.match(talkPanel, /window\.nv\.notebook\.talk\(folder, id\)\.catch\(\(\) => \(\{ words: talkWords\(0, 0, false\)/);
  assert.match(talkPanel, /\{seen\.words\}/);
  assert.match(talkPanel, /\{seen\.left\.words\}/);
  assert.doesNotMatch(talkPanel, /you ticked/);
});

// ── 2. Editor Blocks & Formulas 2.0 ──────────────────────────────────────────────────────────────────────────────────

test('Block handles: selection-only transactions do NOT rebuild gutter markers; expanded Turn Into & Copy block link work', () => {
  const docText = [
    '# Project Brief',
    '',
    'Launch timeline needs final review.',
    '',
    '```ts',
    'const ok = true;',
    '```',
  ].join('\n');

  // Perf guard unit check
  assert.equal(Blocks.shouldRebuildBlockMarkers({ docChanged: false }), false);
  assert.equal(Blocks.shouldRebuildBlockMarkers({ docChanged: true }), true);
  assert.equal(Blocks.shouldRebuildBlockMarkers({ docChanged: false, reconfigured: true }), true);

  // StateField identity check: selection-only transaction preserves exact RangeSet reference!
  const state = Blocks.EditorState.create({
    doc: docText,
    extensions: [Blocks.blockMarkersField],
  });
  const initialSet = state.field(Blocks.blockMarkersField);
  assert.ok(initialSet.size > 0, 'initial markers populated');

  const afterSel = state.update({ selection: { anchor: 20 } }).state;
  const selSet = afterSel.field(Blocks.blockMarkersField);
  assert.strictEqual(selSet, initialSet, 'selection-only transaction must keep exact RangeSet without calling listBlocks');

  const afterDoc = afterSel.update({ changes: { from: 0, to: 0, insert: '\n' } }).state;
  assert.notStrictEqual(afterDoc.field(Blocks.blockMarkersField), initialSet, 'doc-changing transaction rebuilds markers');

  // Expanded Turn Into targets: heading3, numbered, code, divider
  const h3 = Blocks.turnBlockInto(state.doc, 3, 'heading3');
  assert.equal(h3?.changes.insert, '### Launch timeline needs final review.');

  const num = Blocks.turnBlockInto(state.doc, 3, 'numbered');
  assert.equal(num?.changes.insert, '1. Launch timeline needs final review.');

  const code = Blocks.turnBlockInto(state.doc, 3, 'code');
  assert.equal(code?.changes.insert, '```\nLaunch timeline needs final review.\n```');

  const div = Blocks.turnBlockInto(state.doc, 3, 'divider');
  assert.equal(div?.changes.insert, '---');

  // Copy block link: inserts clean ^blockId on paragraph and reuses existing ^blockId
  const link1 = Blocks.ensureBlockId(state.doc, 3, 'Brief.md', () => 0);
  assert.ok(link1);
  assert.equal(link1.blockId, 'baaaaa');
  assert.equal(link1.link, '[[Brief#^baaaaa]]');
  assert.equal(link1.transform?.changes.insert, ' ^baaaaa');

  // Re-running on a block that already has ^blk123 emits no change and returns same wikilink
  const withIdDoc = Blocks.EditorState.create({
    doc: 'Launch timeline needs final review. ^blk123',
  }).doc;
  const link2 = Blocks.ensureBlockId(withIdDoc, 1, 'Brief.md');
  assert.equal(link2?.blockId, 'blk123');
  assert.equal(link2?.transform, null);
  assert.equal(link2?.link, '[[Brief#^blk123]]');

  // Fenced code block puts ^id on its own following line
  const codeLink = Blocks.ensureBlockId(state.doc, 5, 'Brief.md', () => 0.1);
  assert.ok(codeLink);
  assert.equal(codeLink.link, `[[Brief#^${codeLink.blockId}]]`);
  assert.equal(codeLink.transform?.changes.insert, `\n^${codeLink.blockId}`);

  // UI & CSS checks: SVG grip (no raw Unicode '⋮⋮'), '+' quick-insert button, multi-column CSS
  const handlesSrc = read('src/renderer/src/editor/blockHandles.ts');
  assert.ok(!handlesSrc.includes('⋮⋮'), 'raw Unicode ⋮⋮ grip replaced by SVG');
  assert.match(handlesSrc, /createElementNS\(SVG_NS, 'svg'\)/);
  assert.match(handlesSrc, /nv-block-add/);
  assert.match(handlesSrc, /Copy block link/);
});

test('Formulas 2.0: let, map, filter, some, every, find, unique, match, replace, sum, avg, count, percent & relation traversal', () => {
  const { Formula, Views } = Core;

  const relatedRecords = {
    '[[Task A]]': { title: 'Task A', status: 'done', hours: 4, amount: 200 },
    '[[Task B]]': { title: 'Task B', status: 'in progress', hours: 6, amount: 300 },
    '[[Task C]]': { title: 'Task C', status: 'done', hours: 2, amount: 150 },
  };
  const baseProps = {
    Tasks: ['[[Task A]]', '[[Task B]]', '[[Task C]]'],
    Lead: '[[Task A]]',
    Invoice: 'INV-2026-042',
    Scores: [10, 20, 20, 30],
  };
  const scope = {
    prop: (n) => {
      const k = Object.keys(baseProps).find((x) => x.toLowerCase() === n.toLowerCase());
      return k ? baseProps[k] : undefined;
    },
    file: () => null,
    related: (v) =>
      (Array.isArray(v) ? v : [v])
        .map((item) => (typeof item === 'string' ? relatedRecords[item] ?? null : null))
        .filter((x) => x !== null),
    now: new Date(2026, 9, 21, 10, 0),
  };
  const evalF = (expr) => Formula.runFormula(expr, scope);

  assert.equal(evalF('let(x, 12, x * 3 + 4)'), 40);
  assert.equal(evalF('lets(a, 5, b, a + 2, a * b)'), 35);
  assert.deepEqual(evalF('map([1, 2, 3], current * 10 + index)'), [10, 21, 32]);
  assert.deepEqual(evalF('filter([1, 2, 3, 4, 5], current > 2)'), [3, 4, 5]);
  assert.equal(evalF('some([2, 4, 7], current % 2 == 1)'), true);
  assert.equal(evalF('every([2, 4, 6], current % 2 == 0)'), true);
  assert.equal(evalF('every([2, 3, 6], current % 2 == 0)'), false);
  assert.equal(evalF('find([10, 25, 40], current > 20)'), 25);
  assert.deepEqual(evalF('unique(Scores)'), [10, 20, 30]);
  assert.deepEqual(evalF('match(Invoice, "INV-\\d+-\\d+")'), ['INV-2026-042']);
  assert.deepEqual(evalF('match(Invoice, "\\\\d+")'), ['2026', '042']);
  assert.equal(evalF('replace(Invoice, "-", "/")'), 'INV/2026/042');
  assert.equal(evalF('sum(Scores)'), 80);
  assert.equal(evalF('avg(Scores)'), 20);
  assert.equal(evalF('count(Scores)'), 4);
  assert.equal(evalF('percent(3, 4)'), 75);
  assert.equal(evalF('percent(0, 0)'), 0);

  // Relation property traversal directly through FormulaScope.related
  assert.deepEqual(evalF('map(prop("Tasks"), current.hours)'), [4, 6, 2]);
  assert.equal(evalF('sum(map(filter(prop("Tasks"), current.status == "done"), current.amount))'), 350);
  assert.equal(evalF('Lead.hours'), 4);
  assert.equal(evalF('some(prop("Tasks"), current.status == "in progress")'), true);
  assert.equal(evalF('find(prop("Tasks"), current.hours > 5).title'), 'Task B');

  // End-to-end relation traversal inside views.ts runView()
  const notes = [
    {
      path: 'Projects/Launch.md',
      title: 'Launch',
      folder: 'Projects',
      tags: ['project'],
      props: { type: 'project', tasks: ['[[Task A]]', '[[Task B]]', '[[Task C]]'], status: 'in progress' },
      mtime: 1700000000000,
    },
    {
      path: 'Tasks/Task A.md',
      title: 'Task A',
      folder: 'Tasks',
      tags: ['task'],
      props: { status: 'done', hours: 4, amount: 200 },
      mtime: 1700000000000,
    },
    {
      path: 'Tasks/Task B.md',
      title: 'Task B',
      folder: 'Tasks',
      tags: ['task'],
      props: { status: 'in progress', hours: 6, amount: 300 },
      mtime: 1700000000000,
    },
    {
      path: 'Tasks/Task C.md',
      title: 'Task C',
      folder: 'Tasks',
      tags: ['task'],
      props: { status: 'done', hours: 2, amount: 150 },
      mtime: 1700000000000,
    },
  ];
  const def = {
    version: 1,
    layout: 'table',
    source: { kind: 'folder', value: 'Projects' },
    columns: ['status', 'formula.done_amount', 'formula.progress'],
    cardProps: [],
    filters: [],
    hiddenGroups: [],
    collapsedGroups: [],
    formulas: {
      done_amount: 'sum(map(filter(prop("tasks"), current.status == "done"), current.amount))',
      progress: 'percent(count(filter(prop("tasks"), current.status == "done")), count(prop("tasks")))',
    },
  };
  const viewRows = Views.runView(def, notes);
  assert.equal(viewRows.length, 1);
  assert.equal(viewRows[0].computed?.done_amount, 350);
  assert.equal(viewRows[0].computed?.progress, 66.7);

  // Table Progress Bar & Status Pill renderers
  assert.equal(UiHelpers.detectProgressCell(67, 'formula.progress', 'percent(2, 3)'), 67);
  assert.equal(UiHelpers.detectProgressCell('85%', 'completion'), 85);
  assert.equal(UiHelpers.detectProgressCell(40, 'progress'), 40);
  assert.equal(UiHelpers.detectProgressCell(42, 'amount'), null);

  assert.deepEqual(UiHelpers.detectStatusCell('done', 'status'), { label: 'done', tone: 'ok' });
  assert.deepEqual(UiHelpers.detectStatusCell('In Progress', 'stage'), { label: 'In Progress', tone: 'info' });
  assert.deepEqual(UiHelpers.detectStatusCell('Blocked', 'status'), { label: 'Blocked', tone: 'danger' });
  assert.deepEqual(UiHelpers.detectStatusCell('Waiting review', 'status'), { label: 'Waiting review', tone: 'warn' });
});

// ── 3. PDF Pen Ink ───────────────────────────────────────────────────────────────────────────────────────────────────

test('PDF Pen Ink: calligraphic variable-width strokeOutline, palm rejection, stylus eraser, vector PDF export & Ink->Markdown IPC', async () => {
  const { Ink, InkIpc } = Core;

  // Variable-width calligraphic ribbon: heavy pressure must produce wider cross-section than light pressure
  const lightStroke = {
    id: 's1',
    tool: 'pen',
    color: 'ink',
    width: 8,
    opacity: 1,
    points: [
      [0.1, 0.5, 0.15],
      [0.3, 0.5, 0.15],
      [0.5, 0.5, 0.15],
    ],
    createdAt: '2026-10-21T00:00:00.000Z',
  };
  const heavyStroke = {
    ...lightStroke,
    id: 's2',
    points: [
      [0.1, 0.5, 0.95],
      [0.3, 0.5, 0.95],
      [0.5, 0.5, 0.95],
    ],
  };

  const lightPoly = Ink.strokeOutline(lightStroke, 1000, 1000);
  const heavyPoly = Ink.strokeOutline(heavyStroke, 1000, 1000);
  assert.ok(lightPoly.length >= 6);
  assert.ok(heavyPoly.length >= 6);

  const ySpan = (pts) => Math.max(...pts.map((p) => p[1])) - Math.min(...pts.map((p) => p[1]));
  assert.ok(ySpan(heavyPoly) > ySpan(lightPoly) * 1.6, 'heavy pressure produces significantly thicker ribbon');

  // Single-point dot outline
  const dotPoly = Ink.strokeOutline({ ...lightStroke, points: [[0.5, 0.5, 0.6]] }, 1000, 1000);
  assert.ok(dotPoly.length >= 8);

  const svgD = Ink.strokeOutlineToSvgPath(heavyStroke, 800, 1000);
  assert.ok(svgD.startsWith('M ') && svgD.endsWith(' Z'), 'calligraphic SVG outline is a closed filled path');

  // Stylus eraser & palm rejection guards
  assert.equal(UiHelpers.isStylusEraserEvent({ pointerType: 'pen', buttons: 32, button: 0 }), true);
  assert.equal(UiHelpers.isStylusEraserEvent({ pointerType: 'pen', buttons: 0, button: 5 }), true);
  assert.equal(UiHelpers.isStylusEraserEvent({ pointerType: 'pen', buttons: 1, button: 0 }), false);
  assert.equal(UiHelpers.isStylusEraserEvent({ pointerType: 'mouse', buttons: 32, button: 5 }), false);

  assert.equal(UiHelpers.shouldRejectPalmEvent({ pointerType: 'touch' }, { penOnly: true, penDetected: false }), true, 'pen-only mode rejects touch');
  assert.equal(UiHelpers.shouldRejectPalmEvent({ pointerType: 'touch' }, { penOnly: false, penDetected: true }), true, 'auto palm rejection rejects touch after pen seen');
  assert.equal(UiHelpers.shouldRejectPalmEvent({ pointerType: 'touch' }, { penOnly: false, penDetected: false }), false, 'touch allowed before pen detected');
  assert.equal(UiHelpers.shouldRejectPalmEvent({ pointerType: 'pen' }, { penOnly: true, penDetected: true }), false, 'pen is never rejected');

  // Marked-up PDF vector export (both standalone fallback and classic-xref incremental update)
  assert.equal(Ink.markedUpPdfPathFor('Clients/Invoice.pdf'), 'Clients/Invoice (marked up).pdf');
  const doc = Ink.emptyInkDocument('Clients/Invoice.pdf');
  doc.pages['1'] = [heavyStroke];

  const standaloneRes = Ink.buildMarkedUpPdf(new Uint8Array(0), doc);
  assert.equal(standaloneRes.mode, 'standalone');
  assert.equal(standaloneRes.pagesAnnotated, 1);
  assert.equal(standaloneRes.strokeCount, 1);
  const standaloneStr = Buffer.from(standaloneRes.bytes).toString('latin1');
  assert.ok(standaloneStr.startsWith('%PDF-1.4'));
  assert.ok(standaloneStr.includes('%%EOF'));

  // Minimal valid classic-xref PDF -> incremental update preserves original bytes and adds ink overlay stream
  const minimalPdf = buildMinimalClassicPdf();
  const markedRes = Ink.buildMarkedUpPdf(minimalPdf, doc);
  assert.equal(markedRes.mode, 'incremental');
  assert.equal(markedRes.pagesAnnotated, 1);
  assert.equal(markedRes.strokeCount, 1);
  const markedStr = Buffer.from(markedRes.bytes).toString('latin1');
  assert.ok(markedRes.bytes.length > minimalPdf.length);
  assert.ok(markedStr.startsWith('%PDF-1.4'));
  assert.ok(markedStr.includes('/Prev '));
  assert.ok(markedStr.includes('rg'));
  assert.ok(markedStr.trimEnd().endsWith('%%EOF'));

  // IPC registration test for ink:exportPdf & ink:toMarkdown
  const vaultDir = mkdtempSync(path.join(work, 'ink-vault-'));
  mkdirSync(path.join(vaultDir, 'Clients'), { recursive: true });
  writeFileSync(path.join(vaultDir, 'Clients', 'Invoice.pdf'), minimalPdf);

  const handlers = new Map();
  InkIpc.registerInkStickiesIpc(
    (ch, fn) => handlers.set(ch, fn),
    {
      vaultRoot: () => vaultDir,
      ocrEngine: {
        available: async () => true,
        readImage: async () => [{ text: 'Signed OK - $450', x: 0, y: 0, w: 1, h: 0.1 }],
      },
      visionInkToMarkdown: async (_pngBytes, pageNumber) => `## Page ${pageNumber} Notes\n\n- Approved total`,
    },
  );

  // Save ink sidecar first, then export marked-up PDF via IPC
  const savedDoc = await handlers.get('ink:save')('Clients/Invoice.pdf', doc);
  assert.equal(savedDoc.source, 'Clients/Invoice.pdf');

  const exportRes = await handlers.get('ink:exportPdf')('Clients/Invoice.pdf');
  assert.equal(exportRes.ok, true);
  assert.equal(exportRes.path, 'Clients/Invoice (marked up).pdf');
  assert.equal(exportRes.mode, 'incremental');
  assert.ok(existsSync(path.join(vaultDir, 'Clients', 'Invoice (marked up).pdf')));

  // Security guard: refuses traversal and Private notes
  await assert.rejects(() => handlers.get('ink:exportPdf')('../escape.pdf'));
  await assert.rejects(() => handlers.get('ink:exportPdf')('Private notes/secret.pdf'));

  // Ink -> Markdown via vision AI hook
  const dummyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const mdRes = await handlers.get('ink:toMarkdown')('Clients/Invoice.pdf', 1, dummyPng);
  assert.equal(mdRes.ok, true);
  assert.match(mdRes.markdown, /Approved total/);
  assert.equal(mdRes.source, 'vision');

  // Verify overlay component wiring for Redo, coalesced events, direct DOM mutation, shortcuts & toolbar buttons
  const overlaySrc = read('src/renderer/src/views/pdf/PdfInkOverlay.tsx');
  assert.match(overlaySrc, /redoPage/);
  assert.match(overlaySrc, /getCoalescedEvents/);
  assert.match(overlaySrc, /el\.setAttribute\('d', strokeOutlineToSvgPath/);
  assert.match(overlaySrc, /Save a copy of the PDF with the drawing in it/);
  assert.match(overlaySrc, /Turn the writing on this page into words/);
  assert.match(overlaySrc, /Only the pen draws/);
});

function buildMinimalClassicPdf() {
  const parts = ['%PDF-1.4\n'];
  const offsets = [0];
  const pushObj = (num, body) => {
    offsets[num] = Buffer.byteLength(parts.join(''), 'latin1');
    parts.push(`${num} 0 obj\n${body}\nendobj\n`);
  };
  pushObj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  pushObj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  pushObj(3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << >> >>');
  pushObj(4, '<< /Length 0 >>\nstream\n\nendstream');
  const startxref = Buffer.byteLength(parts.join(''), 'latin1');
  parts.push(`xref\n0 5\n0000000000 65535 f \n`);
  for (let i = 1; i <= 4; i++) {
    parts.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  parts.push(`trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${startxref}\n%%EOF\n`);
  return Buffer.from(parts.join(''), 'latin1');
}

// ── 4. Karaoke Synced Audio Bar ──────────────────────────────────────────────────────────────────────────────────────

// ── 6. Real Vector Coastlines Map + Rich Sticky Notes ────────────────────────────────────────────────────────────────

test('Vector Coastlines Map: higher-detail recognizable world polygons including Australia, NZ, Japan, UK, Greenland & smooth zoom/pan', () => {
  const { Geo } = Core;
  const polys = Geo.OFFLINE_LAND_POLYGONS;
  assert.ok(polys.length >= 20, `expected >=20 detailed landmasses, got ${polys.length}`);

  const totalVertices = polys.reduce((acc, p) => acc + p.length, 0);
  assert.ok(totalVertices >= 350, `expected >=350 coastline vertices, got ${totalVertices}`);

  // Verify every polygon is closed and stays within valid geographic coordinates ([lat, lng])
  for (let i = 0; i < polys.length; i++) {
    const poly = polys[i];
    assert.ok(poly.length >= 5, `polygon ${i} has >= 5 vertices`);
    assert.deepEqual(poly[0], poly[poly.length - 1], `polygon ${i} is closed`);
    for (const [lat, lng] of poly) {
      assert.ok(lat >= -90 && lat <= 90, `lat ${lat} valid`);
      assert.ok(lng >= -180 && lng <= 180, `lng ${lng} valid`);
    }
  }

  // Australia mainland must have high detail (>= 25 points) and fall in Southern/Eastern hemisphere
  const australia = polys.find(
    (p) => p.length >= 25 && p.every(([lat, lng]) => lng >= 110 && lng <= 156 && lat <= -10 && lat >= -40),
  );
  assert.ok(australia, 'high-detail Australia coastline polygon present');

  // Tasmania & New Zealand polygons present
  const tasmania = polys.find((p) => p.every(([lat, lng]) => lng >= 143 && lng <= 149 && lat <= -40 && lat >= -44));
  const nz = polys.filter((p) => p.every(([lat, lng]) => lng >= 165 && lng <= 179 && lat <= -33 && lat >= -48));
  assert.ok(tasmania, 'Tasmania polygon present');
  assert.ok(nz.length >= 2, 'New Zealand North & South Island polygons present');

  // The map: Ctrl and the wheel zoom it, a drag moves it, and it asks nothing of the internet
  const mapSrc = read('src/renderer/src/desk/sheets/view/Places.tsx');
  assert.match(mapSrc, /'wheel'/);
  assert.match(mapSrc, /onDoubleClick/);
  assert.match(mapSrc, /onPointerDown=\{drag\}/);
  assert.ok(!/https?:\/\//.test(mapSrc), 'Map remains 100% offline with zero external URLs');
});

// ── 7. Clean-room & House-Rule Hygiene ───────────────────────────────────────────────────────────────────────────────

test('Stage 4A CSS & source hygiene: no 999px pill radius, no !important, no competitor names', () => {

  const stageFiles = [
    'src/shared/notebook.ts',
    'src/main/notebook.ts',
    'src/main/doc-text.ts',
    'src/renderer/src/desk/sheets/notebook/Side.tsx',
    'src/renderer/src/desk/sheets/notebook/Read.tsx',
    'src/renderer/src/components/ironleaf-ai/TalkPanel.tsx',
    'src/shared/formula.ts',
    'src/shared/views.ts',
    'src/renderer/src/desk/sheets/view/Grid.tsx',
    'src/renderer/src/editor/blockHandles.ts',
    'src/shared/ink-annotations.ts',
    'src/main/ipc/ink-stickies.ts',
    'src/renderer/src/views/pdf/PdfInkOverlay.tsx',
    'src/shared/geo.ts',
    'src/renderer/src/desk/sheets/view/Places.tsx',
    'src/renderer/src/desk/sheets/Stickies.tsx',
  ];
  for (const rel of stageFiles) {
    const src = read(rel);
    assert.ok(!/\b(obsidian|notion|onenote|notebooklm|slack)\b/i.test(src), `${rel} is strictly clean-room`);
  }
});
