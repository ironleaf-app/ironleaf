// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/phase6-notion-onenote-parity.test.mjs
// Comprehensive verification for Pillars #3 & #4 (Phase 6):
//   1. Visual side-by-side multi-column blocks: round-trip, ratio parsing/clamping, add/remove/unwrap/cell updates,
//      and backwards-compatibility with src/shared/page-columns.ts
//   2. Live inline-editable synced blocks: target resolution, live cross-note usage counting, local unsync expansion,
//      and in-window broadcast bus
//   3. Inline freehand stylus ink in notes: .nvdraw pen & highlighter stroke round-trip, hit-test erasing,
//      palm rejection, stylus barrel eraser detection, and fallback Markdown conversion
//   4. Always-on-top floating desktop sticky note windows: PopoutPlace sticky kind validation/query encoding/bounds
//      clamping, PopoutWindows sticky sizing & alwaysOnTop toggle, IPC handlers, and title/body splitting
//   5. Strict CSS token & clean-room hygiene guards on phase6-editor-stickies.css and owned files

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-phase6-'));
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
const src = (rel) => JSON.stringify(path.join(root, 'src', rel));

let SharedCols;
let VisualCols;
let Synced;
let Sketch;
let Drawing;
let PopoutShared;
let PopoutMain;
let InkIpc;
let StickyView;

const ELECTRON_STUB = `
import { EventEmitter } from 'node:events';
export const windows = [];
let next = 1;
class Contents extends EventEmitter {
  constructor() { super(); this.sent = []; }
  send(channel, payload) { this.sent.push({ channel, payload }); }
  setWindowOpenHandler() {}
  setZoomFactor() {}
  isDestroyed() { return false; }
  getURL() { return 'app://ironleaf'; }
}
export class BrowserWindow extends EventEmitter {
  constructor(o) {
    super();
    this.id = next++;
    this.o = o;
    this.destroyed = false;
    this._onTop = !!o.alwaysOnTop;
    this._onTopLevel = null;
    this.webContents = new Contents();
    windows.push(this);
  }
  isDestroyed() { return this.destroyed; }
  getNormalBounds() {
    return { x: this.o.x ?? 40, y: this.o.y ?? 40, width: this.o.width ?? 900, height: this.o.height ?? 1000 };
  }
  setAlwaysOnTop(flag, level) { this._onTop = !!flag; this._onTopLevel = level ?? null; }
  isAlwaysOnTop() { return this._onTop; }
  removeMenu() {}
  show() {}
  focus() {}
  isMinimized() { return false; }
  restore() {}
  setTitle(t) { this._title = t; }
  loadFile(file, opts) { this._loaded = { file, opts }; return Promise.resolve(); }
  loadURL(url) { this._loaded = { url }; return Promise.resolve(); }
  close() {
    let stopped = false;
    this.emit('close', { preventDefault: () => (stopped = true) });
    if (!stopped && !this.destroyed) { this.destroyed = true; this.emit('closed'); }
  }
}
export const shell = { openExternal() {} };
export const screen = {
  getAllDisplays: () => [{ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }],
  getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }),
};
`;

const RENDERER_STUBS = {
  'components/Icon': 'export const iconMarkup = () => "<svg/>"; export const Icon = () => null;',
  'lib/hydrate': 'export const hydrate = async () => {};',
  'lib/markdownRender': 'export const renderMarkdown = (s) => s; export const sectionOf = (s) => s;',
  'lib/errors': 'export const errorMessage = (e) => String(e?.message ?? e);',
  'lib/resolve': 'export const resolveNote = (t) => t; export const resolveFile = (t) => t;',
  'lib/links': 'export const linkTarget = (r) => r;',
  'lib/popout': 'export const POPOUT = null;',
  'state/actions': 'export const openPath = () => {}; export const activePath = () => null; export const newNote = async () => null;',
  'state/entityNav': 'export const openEntity = () => {};',
  'state/docs': 'export const docs = { text: () => undefined, update: () => {}, subscribe: () => () => {}, writeThrough: async () => null, readThrough: async () => "" };',
  'state/store': 'export const getState = () => ({ notes: [], canEdit: true }); export const toast = () => {}; export const showError = () => {}; export const useApp = () => true;',
  'views/ViewHeader': 'export const ViewHeader = () => null;',
};

before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  symlinkSync(path.join(root, 'node_modules'), path.join(work, 'node_modules'));
  writeFileSync(path.join(work, 'electron-stub.mjs'), ELECTRON_STUB);

  const rendererRoot = path.join(root, 'src', 'renderer', 'src');
  const stubPlugin = {
    name: 'phase6-stubs',
    resolveId(id, importer) {
      if (id === 'electron') return path.join(work, 'electron-stub.mjs');
      if (!importer || !id.startsWith('.')) return null;
      const abs = path.resolve(path.dirname(importer), id).replace(/\.tsx?$/, '');
      const rel = path.relative(rendererRoot, abs).split(path.sep).join('/');
      return RENDERER_STUBS[rel] ? `\0stub:${rel}` : null;
    },
    load(id) {
      return id.startsWith('\0stub:') ? RENDERER_STUBS[id.slice(6)] : null;
    },
  };

  const bundles = {
    sharedCols: `export * from ${src('shared/page-columns.ts')};`,
    visualCols: `export * from ${src('renderer/src/editor/columnsVisual.ts')};`,
    synced: `export * from ${src('renderer/src/editor/syncedBlockWidget.ts')};\nexport * from ${src('shared/synced-blocks.ts')};`,
    sketch: `export * from ${src('renderer/src/editor/sketchBlock.ts')};`,
    drawing: `export * from ${src('shared/drawing.ts')};`,
    popoutShared: `export * from ${src('shared/popout.ts')};`,
    popoutMain: `export * from ${src('main/popout.ts')};`,
    inkIpc: `export * from ${src('main/ipc/ink-stickies.ts')};`,
    stickyView: `export { splitStickyTitleAndBody, joinStickyTitleAndBody } from ${src('renderer/src/views/StickyPopoutView.tsx')};`,
  };

  const input = {};
  for (const [k, code] of Object.entries(bundles)) {
    const file = path.join(work, `${k}.ts`);
    writeFileSync(file, code);
    input[k] = file;
  }

  await build({
    input,
    platform: 'node',
    external: ['react', 'react/jsx-runtime'],
    plugins: [stubPlugin],
    output: { dir: path.join(work, 'out'), format: 'esm', entryFileNames: '[name].mjs' },
    logLevel: 'silent',
  });

  [SharedCols, VisualCols, Synced, Sketch, Drawing, PopoutShared, PopoutMain, InkIpc, StickyView] = await Promise.all(
    Object.keys(bundles).map((k) => import(pathToFileURL(path.join(work, 'out', `${k}.mjs`)).href)),
  );
});

after(() => rmSync(work, { recursive: true, force: true }));

// ── 1. Visual Multi-Column Blocks ───────────────────────────────────────────────────────────────────────────────────

test('Multi-columns: round-trip, ratio parsing/adjusting, add/remove/unwrap, and page-columns.ts compatibility', () => {
  // Default 2-column build is byte-identical to src/shared/page-columns.ts buildColumns
  const built2 = VisualCols.buildVisualColumns(['# Goals\n\nShip v5.2', '- [ ] QA pass\n- [ ] Release notes']);
  const legacy2 = SharedCols.buildColumns(['# Goals\n\nShip v5.2', '- [ ] QA pass\n- [ ] Release notes']);
  assert.equal(built2, legacy2, 'equal-width columns stay byte-identical to buildColumns');

  const parsed2 = VisualCols.parseVisualColumns(`# Sprint\n\n${built2}\n`);
  assert.equal(parsed2.length, 1);
  assert.equal(parsed2[0].count, 2);
  assert.deepEqual(parsed2[0].ratios, [50, 50]);
  assert.equal(parsed2[0].hasCustomRatios, false);
  assert.deepEqual(parsed2[0].columns, ['# Goals\n\nShip v5.2', '- [ ] QA pass\n- [ ] Release notes']);

  // Custom ratios serialize with companion comment so shared page-columns.ts still parses the block
  const weighted = VisualCols.buildVisualColumns(['Left summary', 'Right notes'], [60, 40]);
  assert.match(weighted, /<!-- columns:2 -->/);
  assert.match(weighted, /<!-- column-ratios: 60\/40 -->/);
  assert.equal(SharedCols.parseColumns(weighted).length, 1, 'shared page-columns.ts still parses weighted blocks');

  const parsedWeighted = VisualCols.parseVisualColumns(weighted);
  assert.equal(parsedWeighted.length, 1);
  assert.deepEqual(parsedWeighted[0].ratios, [60, 40]);
  assert.equal(parsedWeighted[0].hasCustomRatios, true);
  assert.deepEqual(parsedWeighted[0].columns, ['Left summary', 'Right notes'], 'ratio comment stripped from column prose');

  // Also parses shorthand inline ratio + <!-- /columns --> closing marker
  const shorthand = [
    '<!-- columns:3 50/25/25 -->',
    'Overview',
    '<!-- column -->',
    'Risks',
    '<!-- column -->',
    'Owners',
    '<!-- /columns -->',
  ].join('\n');
  const parsedShort = VisualCols.parseVisualColumns(shorthand);
  assert.equal(parsedShort.length, 1);
  assert.equal(parsedShort[0].count, 3);
  assert.deepEqual(parsedShort[0].ratios, [50, 25, 25]);
  assert.equal(parsedShort[0].closeStyle, '/columns');
  assert.deepEqual(parsedShort[0].columns, ['Overview', 'Risks', 'Owners']);

  // Fenced code markers are ignored
  assert.deepEqual(VisualCols.parseVisualColumns('```md\n<!-- columns:2 -->\na\n<!-- column -->\nb\n<!-- /columns -->\n```'), []);

  // Ratio parsing & divider dragging clamped cleanly to MIN_COLUMN_PERCENT (15%)
  assert.deepEqual(VisualCols.parseColumnRatios('60/40', 2), [60, 40]);
  assert.deepEqual(VisualCols.parseColumnRatios('70:30', 2), [70, 30]);
  assert.equal(VisualCols.parseColumnRatios('60/40', 3), null);
  assert.deepEqual(VisualCols.adjustColumnRatios([50, 50], 0, 15), [65, 35]);
  assert.deepEqual(VisualCols.adjustColumnRatios([50, 50], 0, 80), [85, 15], 'clamps right column at 15% floor');
  assert.deepEqual(VisualCols.adjustColumnRatios([50, 50], 0, -80), [15, 85], 'clamps left column at 15% floor');
  assert.equal(VisualCols.columnsGridTemplate([60, 40]), 'minmax(0, 60fr) auto minmax(0, 40fr)');

  // Add, remove, cell edit, ratio update, and unwrap helpers
  const added = VisualCols.addVisualColumnText(weighted, 0);
  assert.ok(added);
  assert.equal(VisualCols.parseVisualColumns(added)[0].count, 3);

  const editedCell = VisualCols.updateVisualColumnCellText(weighted, 0, 1, 'Updated right column');
  assert.ok(editedCell);
  const parsedEdit = VisualCols.parseVisualColumns(editedCell)[0];
  assert.deepEqual(parsedEdit.columns, ['Left summary', 'Updated right column']);
  assert.deepEqual(parsedEdit.ratios, [60, 40], 'cell edit preserves custom ratios');

  const resized = VisualCols.updateVisualColumnRatiosText(editedCell, 0, [70, 30]);
  assert.ok(resized);
  assert.deepEqual(VisualCols.parseVisualColumns(resized)[0].ratios, [70, 30]);

  const removed = VisualCols.removeVisualColumnText(added, 0);
  assert.ok(removed);
  assert.equal(VisualCols.parseVisualColumns(removed)[0].count, 2);
  assert.equal(VisualCols.removeVisualColumnText(weighted, 0), null, 'cannot remove below 2 columns');

  const unwrapped = VisualCols.unwrapVisualColumnsText(`# Intro\n\n${weighted}\n`, 2);
  assert.ok(unwrapped && !unwrapped.includes('<!--'));
  assert.ok(unwrapped.includes('Left summary\n\nRight notes'));
});

// ── 2. Live Inline-Editable Synced Blocks ───────────────────────────────────────────────────────────────────────────

test('Synced blocks: reference resolution, usage counting across notes, unsync expansion, and live update bus', () => {
  const notes = [
    { path: 'Synced blocks/Client disclaimer.md', title: 'Client disclaimer', links: [] },
    {
      path: 'Proposals/Northwind.md',
      title: 'Northwind',
      links: [{ target: 'Synced blocks/Client disclaimer', embed: true }],
    },
    {
      path: 'Proposals/Fabrikam.md',
      title: 'Fabrikam',
      links: [{ target: 'Client disclaimer', embed: true }],
    },
    {
      path: 'Notes/Daily.md',
      title: 'Daily',
      links: [{ target: 'Proposals/Northwind', embed: false }],
    },
  ];

  assert.equal(Synced.resolveSyncedBlockTarget('Synced blocks/Client disclaimer', notes), 'Synced blocks/Client disclaimer.md');
  assert.equal(Synced.resolveSyncedBlockTarget('Client disclaimer', notes), 'Synced blocks/Client disclaimer.md');
  assert.equal(Synced.resolveSyncedBlockTarget('Northwind', notes), null, 'ordinary notes are never synced blocks');

  const usage = Synced.countSyncedBlockUsages('Synced blocks/Client disclaimer.md', notes);
  assert.equal(usage.count, 2);
  assert.deepEqual(usage.notes, ['Proposals/Fabrikam.md', 'Proposals/Northwind.md']);
  assert.equal(Synced.formatSyncedUsageLabel(usage.count), 'Used in 2 notes');
  assert.equal(Synced.formatSyncedUsageLabel(1), 'Used in 1 note');

  // Includes an unsaved/unindexed current note when passed
  const usageWithCurrent = Synced.countSyncedBlockUsages('Synced blocks/Client disclaimer.md', notes, 'Drafts/New quote.md');
  assert.equal(usageWithCurrent.count, 3);

  // Local unsync replaces only the targeted embed line
  const noteDoc = '# Quote\n\n![[Synced blocks/Client disclaimer]]\n\nClosing notes.';
  const expanded = Synced.expandSyncedBlockInline(noteDoc, 2, 'Prices exclude GST.\nValid for 30 days.\n');
  assert.equal(expanded, '# Quote\n\nPrices exclude GST.\nValid for 30 days.\n\nClosing notes.');
  assert.equal(Synced.expandSyncedBlockInline(noteDoc, 0, 'Nope'), null, 'non-embed lines are never overwritten');

  // Live in-window propagation bus
  const received = [];
  const off = Synced.subscribeSyncedBlock('Synced blocks/Client disclaimer.md', (body, origin) => {
    received.push({ body, origin });
  });
  Synced.notifySyncedBlockUpdated('Synced blocks/Client disclaimer.md', 'Updated legal text', 'widget-1');
  off();
  Synced.notifySyncedBlockUpdated('Synced blocks/Client disclaimer.md', 'After unsubscribe', 'widget-2');
  assert.deepEqual(received, [{ body: 'Updated legal text', origin: 'widget-1' }]);
});

// ── 3. Inline Freehand Stylus Ink in Notes ──────────────────────────────────────────────────────────────────────────

test('Inline sketch: .nvdraw pen & highlighter stroke round-trip, eraser, palm rejection, and stylus barrel eraser', () => {
  const start = Sketch.loadInlineSketchState(Drawing.newDrawingText());
  assert.equal(start.elements.length, 0);
  assert.equal(start.highlighters.size, 0);

  // Append pressure-sensitive pen stroke + translucent highlighter stroke
  const withPen = Sketch.appendInlineStroke(
    start,
    [
      [10, 20, 0.3],
      [40, 25, 0.85],
      [80, 30, 0.45],
    ],
    { colour: 'green', width: 4.5, highlighter: false },
  );
  const withBoth = Sketch.appendInlineStroke(
    withPen,
    [
      [10, 80, 0.5],
      [120, 80, 0.5],
    ],
    { colour: 'orange', width: 4.5, highlighter: true },
  );
  assert.equal(withBoth.elements.length, 2);
  assert.equal(withBoth.highlighters.size, 1);

  // Serialize to .nvdraw JSON and reload via both Drawing.parseDrawing and Sketch.loadInlineSketchState
  const json = Sketch.serializeInlineSketchState(withBoth);
  const rawParsed = Drawing.parseDrawing(json);
  assert.equal(rawParsed.type, Drawing.DRAWING_TYPE);
  assert.equal(rawParsed.elements.length, 2);
  assert.equal(rawParsed.elements[0].colour, 'green');
  assert.equal(rawParsed.elements[1].colour, 'orange');
  assert.ok(rawParsed.elements[1].width > 10, 'highlighter width scaled cleanly');

  const reloaded = Sketch.loadInlineSketchState(json);
  assert.equal(reloaded.elements.length, 2);
  assert.equal(reloaded.highlighters.size, 1);
  assert.ok(reloaded.highlighters.has(reloaded.elements[1].id), 'highlighter metadata preserved across reload');

  // Hit-test eraser removes only the touched stroke and cleans highlighter metadata
  const afterErase = Sketch.eraseInlineSketchAt(reloaded, 60, 80, 12);
  assert.equal(afterErase.erased, 1);
  assert.equal(afterErase.state.elements.length, 1);
  assert.equal(afterErase.state.highlighters.size, 0);

  // Palm rejection & stylus barrel eraser
  assert.equal(Sketch.isPalmTouchRejected('touch', true, 1000, 1050), true, 'touch ignored while pen is down');
  assert.equal(Sketch.isPalmTouchRejected('touch', false, 1000, 1200), true, 'touch ignored briefly after pen lift');
  assert.equal(Sketch.isPalmTouchRejected('touch', false, 1000, 2000), false, 'touch allowed after palm window');
  assert.equal(Sketch.isPalmTouchRejected('pen', true, 1000, 1050), false, 'pen never rejected');
  assert.equal(Sketch.isStylusEraserEvent({ pointerType: 'pen', button: 5, buttons: 32 }), true);
  assert.equal(Sketch.isStylusEraserEvent({ pointerType: 'pen', button: 0, buttons: 1 }), false);
  assert.equal(Sketch.isStylusEraserEvent({ pointerType: 'mouse', button: 5, buttons: 32 }), false);

  // Fallback text conversion
  const md = Sketch.sketchToFallbackMarkdown('Notes/Arch sketch.nvdraw', reloaded.elements);
  assert.match(md, /Arch sketch notes/);
  assert.match(md, /2 ink strokes/);
});

// ── 4. Always-On-Top Floating Coloured Desktop Sticky Note Windows ──────────────────────────────────────────────────

test('Popout sticky kind: validation, query encoding, bounds clamping, PopoutWindows, and IPC', async () => {
  // Query encoding & parsing (?popout=sticky:<id>)
  const stickyPlace = { kind: 'sticky', id: 'call-sam', color: 'leaf', alwaysOnTop: true };
  const encoded = PopoutShared.popoutQuery(stickyPlace);
  assert.equal(encoded, 'sticky:call-sam;color=leaf');
  assert.deepEqual(PopoutShared.parsePopout(encoded), stickyPlace);
  assert.deepEqual(PopoutShared.parsePopout('?popout=sticky:call-sam'), { kind: 'sticky', id: 'call-sam', alwaysOnTop: true });
  assert.deepEqual(PopoutShared.readPopoutQuery(`?popout=${encodeURIComponent(encoded)}`), stickyPlace);

  const unpinnedSticky = { kind: 'sticky', id: 'groceries', color: 'amber', alwaysOnTop: false };
  assert.equal(PopoutShared.popoutQuery(unpinnedSticky), 'sticky:groceries;color=amber;top=0');
  assert.deepEqual(PopoutShared.parsePopout(PopoutShared.popoutQuery(unpinnedSticky)), unpinnedSticky);

  // Regular page popout remains 100% backwards-compatible
  const pagePlace = { type: 'note', path: 'Projects/Garden.md' };
  assert.deepEqual(PopoutShared.readPopoutQuery(`?popout=${encodeURIComponent(PopoutShared.popoutQuery(pagePlace))}`), pagePlace);

  // Validation rejects traversal, null bytes, private paths, and dedupes stickies + clamps sticky bounds
  const cleaned = PopoutShared.cleanPopouts({
    windows: [
      { place: { kind: 'sticky', id: 'call-sam', color: 'leaf', alwaysOnTop: true }, bounds: { x: 100, y: 80, width: 180, height: 160 } },
      { place: { kind: 'sticky', id: 'call-sam', color: 'rose' } },
      { place: { kind: 'sticky', id: '../escape' } },
      { place: { kind: 'sticky', id: 'Private notes/secret' } },
      { place: { kind: 'sticky', id: 'bad\0id' } },
      { place: { type: 'note', path: 'Projects/Garden.md' }, bounds: { x: 10, y: 20, width: 900, height: 1000 } },
    ],
  });
  assert.equal(cleaned.length, 2);
  assert.deepEqual(cleaned[0], {
    place: { kind: 'sticky', id: 'call-sam', color: 'leaf', alwaysOnTop: true },
    bounds: { x: 100, y: 80, width: 240, height: 220 },
  });
  assert.deepEqual(cleaned[1], {
    place: { type: 'note', path: 'Projects/Garden.md' },
    bounds: { x: 10, y: 20, width: 900, height: 1000 },
  });

  // Explicit clampStickyBounds helper
  assert.deepEqual(PopoutShared.clampStickyBounds({ x: 50, y: 60, width: 100, height: 100 }), { x: 50, y: 60, width: 240, height: 220 });
  assert.deepEqual(PopoutShared.clampStickyBounds(), { x: 0, y: 0, width: 320, height: 360 });

  // PopoutWindows opens sticky as 320x360 always-on-top window and toggles alwaysOnTop
  const dataDir = mkdtempSync(path.join(work, 'pop-'));
  const manager = new PopoutMain.PopoutWindows({
    dataDir,
    preload: '',
    renderer: { file: 'index.html' },
    webPreferences: () => ({}),
    zoomFor: () => 1,
    channel: (n) => `nv:${n}`,
    closeRequest: 'app:close-request',
    flushMs: 100,
  });
  const win = manager.pop(stickyPlace);
  assert.equal(win.o.width, 320);
  assert.equal(win.o.height, 360);
  assert.equal(win.o.minWidth, 240);
  assert.equal(win.o.minHeight, 220);
  assert.equal(win.isAlwaysOnTop(), true);
  assert.equal(win._loaded.opts.query.popout, 'sticky:call-sam;color=leaf');

  assert.equal(manager.setAlwaysOnTop(win.webContents, false), false);
  assert.equal(win.isAlwaysOnTop(), false);
  assert.equal(manager.toggleAlwaysOnTop(win.webContents), true);
  assert.equal(win.isAlwaysOnTop(), true);
  manager.closeAll();

  // IPC stickies:pin-window and stickies:toggle-on-top
  const vaultDir = mkdtempSync(path.join(work, 'vault-'));
  const handlers = new Map();
  const openedStickies = [];
  let pinFlag = true;
  InkIpc.registerInkStickiesIpc(
    (ch, fn) => handlers.set(ch, fn),
    {
      vaultRoot: () => vaultDir,
      openStickyWindow: (place) => openedStickies.push(place),
      setStickyAlwaysOnTop: (_sender, next) => (pinFlag = next),
      toggleStickyAlwaysOnTop: () => (pinFlag = !pinFlag),
    },
  );
  const pinnedRes = await handlers.get('stickies:pin-window')({ id: 'call-sam', color: 'blue', alwaysOnTop: true });
  assert.equal(pinnedRes.ok, true);
  assert.equal(pinnedRes.id, 'call-sam');
  assert.equal(pinnedRes.path, 'Inbox/Stickies/call-sam.md');
  assert.deepEqual(openedStickies, [{ kind: 'sticky', id: 'call-sam', color: 'blue', alwaysOnTop: true }]);
  await assert.rejects(() => handlers.get('stickies:pin-window')({ id: '../evil' }));

  const toggledOff = await handlers.get('stickies:toggle-on-top')(false);
  assert.deepEqual(toggledOff, { ok: true, alwaysOnTop: false });
  const toggledBack = await handlers.get('stickies:toggle-on-top')();
  assert.deepEqual(toggledBack, { ok: true, alwaysOnTop: true });

  // StickyPopoutView lossless title/body split & join
  const split = StickyView.splitStickyTitleAndBody('Buy groceries\n- [ ] Milk\n- [x] Coffee');
  assert.deepEqual(split, { title: 'Buy groceries', body: '- [ ] Milk\n- [x] Coffee' });
  assert.equal(StickyView.joinStickyTitleAndBody(split.title, split.body), 'Buy groceries\n- [ ] Milk\n- [x] Coffee');
});

// ── 5. Strict CSS Token & Clean-Room Guards ─────────────────────────────────────────────────────────────────────────

test('CSS guard: phase6-editor-stickies.css has 0 colour literals, 0 raw px spacing, 0 raw shadows, 0 !important, 0 999px', () => {
  const raw = read('src/renderer/src/styles/phase6-editor-stickies.css');
  const css = raw.replace(/\/\*[\s\S]*?\*\//g, '');

  const colourLiterals = [...css.matchAll(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(\s*[\d.]/g)].map((m) => m[0]);
  assert.deepEqual(colourLiterals, [], `Unexpected colour literals: ${colourLiterals.join(', ')}`);

  const rawSpacing = [...css.matchAll(/\b(?:padding|margin|gap|row-gap|column-gap)(?:-[a-z-]+)?\s*:\s*([^;}]*)/g)]
    .filter((m) => /(?<![\w.-])(?:\d*\.)?[1-9]\d*(?:\.\d+)?px\b/.test(m[1]))
    .map((m) => m[0]);
  assert.deepEqual(rawSpacing, [], `Unexpected raw px spacing: ${rawSpacing.join('; ')}`);

  const rawShadows = [...css.matchAll(/\bbox-shadow\s*:\s*([^;}]*)/g)]
    .filter((m) => !/^\s*(?:none|var\(--[\w-]+\)\s*)$/.test(m[1]))
    .map((m) => m[0]);
  assert.deepEqual(rawShadows, [], `Unexpected raw box-shadow: ${rawShadows.join('; ')}`);

  assert.equal(/!important/.test(css), false, 'No !important allowed');
  assert.equal(/999px/.test(css), false, 'No 999px radius allowed');
});

test('Wiring & clean-room checks across all Phase 6 owned source files', () => {
  const owned = [
    'src/renderer/src/editor/columns.ts',
    'src/renderer/src/editor/columnsVisual.ts',
    'src/renderer/src/editor/syncedBlocks.ts',
    'src/renderer/src/editor/syncedBlockWidget.ts',
    'src/renderer/src/editor/sketchBlock.ts',
    'src/renderer/src/editor/live-preview.ts',
    'src/shared/popout.ts',
    'src/main/popout.ts',
    'src/main/ipc/ink-stickies.ts',
    'src/renderer/src/views/StickiesBoard.tsx',
    'src/renderer/src/views/StickyPopoutView.tsx',
    'src/renderer/src/styles/phase6-editor-stickies.css',
  ];
  for (const rel of owned) {
    const content = read(rel);
    assert.equal(/obsidian/i.test(content), false, `Forbidden vendor word in ${rel}`);
    assert.equal(/\/(?:home|Users)\/[a-z0-9_-]+\//i.test(content), false, `Hardcoded user path leaked in ${rel}`);
  }

  const live = read('src/renderer/src/editor/live-preview.ts');
  assert.ok(live.includes('VisualColumnsWidget'), 'live-preview mounts VisualColumnsWidget');
  assert.ok(live.includes('syncedBlockWidget'), 'live-preview mounts syncedBlockWidget');

  const board = read('src/renderer/src/views/StickiesBoard.tsx');
  assert.ok(board.includes('Pin to desktop'), 'StickiesBoard renders Pin to desktop button');
});
