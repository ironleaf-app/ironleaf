// node --test tests/phase1-renderer-cohesion.test.mjs — Phase 1B renderer cohesion tests:
// 1) What a page was opened with, kept on its sheet (src/renderer/src/state/workspace.ts)
// 2) One way to open any of the fifteen kinds of thing (src/renderer/src/state/entityNav.ts)
// 3) A research notebook's conversations are kept (src/renderer/src/state/notebook.ts)
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = realpathSync(mkdtempSync(path.join(tmpdir(), 'nv-phase1b-')));

let W;
let EntityNav;
let EntityRefShared;
let NotebookState;
const actionCalls = [];

before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);

  // Write tiny real stub modules in temp dir for browser-heavy side-effect modules (react, actions, peek, layout, store).
  const stubReact = path.join(work, 'stub-react.ts');
  const stubActions = path.join(work, 'stub-actions.ts');
  const stubPeek = path.join(work, 'stub-peek.ts');
  const stubLayout = path.join(work, 'stub-layout.ts');
  const stubStore = path.join(work, 'stub-store.ts');
  writeFileSync(
    stubReact,
    `export const useCallback = <T>(fn: T): T => fn;\nexport const useSyncExternalStore = <T>(_sub: unknown, snap: () => T): T => snap();\n`,
  );
  writeFileSync(
    stubActions,
    [
      `export const calls: unknown[][] = [];`,
      `export const openPath = (p: string, o?: unknown) => calls.push(['openPath', p, o]);`,
      `export const openAtLine = (p: string, l: number, w?: string, n?: unknown) => calls.push(['openAtLine', p, l, w, n]);`,
      `export const openLink = (t: string, f?: string, w?: string) => calls.push(['openLink', t, f, w]);`,
      `export const openTag = (t: string, w?: string) => calls.push(['openTag', t, w]);`,
      `export const openFolderFile = (p: string, f: string, w?: string) => calls.push(['openFolderFile', p, f, w]);`,
      `export const openDay = (d: string, w?: string) => calls.push(['openDay', d, w]);`,
      `export const openToday = (w?: string) => calls.push(['openToday', w]);`,
    ].join('\n'),
  );
  writeFileSync(
    stubPeek,
    [
      `import { calls } from ${JSON.stringify(stubActions)};`,
      `export const openPersonByName = (name: string, w?: string) => calls.push(['openPersonByName', name, w]);`,
      `export const openPersonPage = (id: string, w?: string) => calls.push(['openPersonPage', id, w]);`,
    ].join('\n'),
  );
  writeFileSync(
    stubLayout,
    [
      `export const editorFor = () => undefined;`,
      `export const getWorkspace = () => ({ root: { kind: 'group', id: 'g1', tabs: [{ id: 't1', type: 'empty', back: [], forward: [] }], active: 't1' }, activeGroup: 'g1', left: { open: true, width: 292, panel: 'home' }, right: { open: false, width: 380, panel: 'chat' }, closed: [], recent: [] });`,
      `export const revealLater = () => {};`,
      `export const setWorkspace = () => {};`,
    ].join('\n'),
  );
  writeFileSync(
    stubStore,
    `export const prefs = () => ({ defaultMode: 'live' });\nexport const toast = () => {};\nexport const getState = () => ({ notes: [], byPath: new Map(), files: [], folders: [] });\n`,
  );

  const stubPlugin = {
    name: 'phase1b-stubs',
    resolveId(source, importer) {
      if (source === 'react') return stubReact;
      // Vite gives a file as its words (?raw) or its address (?url); neither matters here.
      if (/\?(?:raw|url)\b/.test(source)) return `\0file:${source}`;
      if (!importer) return null;
      const norm = importer.replace(/\\/g, '/');
      if (norm.endsWith('/state/entityNav.ts') || norm.endsWith('/state/notebook.ts')) {
        if (source === './actions') return stubActions;
        if (source === './openRef') return stubPeek;
        if (source === './layout') return stubLayout;
        if (source === './store') return stubStore;
      }
      return null;
    },
    load: (id) => (id.startsWith('\0file:') ? "export default '';" : null),
  };

  const entry = path.join(work, 'entry.ts');
  const rendererSrc = (rel) => JSON.stringify(path.join(root, 'src/renderer/src', rel));
  const sharedSrc = (rel) => JSON.stringify(path.join(root, 'src/shared', rel));
  writeFileSync(
    entry,
    [
      `export * as W from ${rendererSrc('state/workspace.ts')};`,
      `export * as EntityNav from ${rendererSrc('state/entityNav.ts')};`,
      `export * as EntityRefShared from ${sharedSrc('entity-ref.ts')};`,
      `export * as NotebookState from ${rendererSrc('state/notebook.ts')};`,
      `export { calls as stubCalls } from ${JSON.stringify(stubActions)};`,
    ].join('\n'),
  );
  await build({
    input: entry,
    platform: 'node',
    plugins: [stubPlugin],
    output: { file: path.join(work, 'bundle.mjs'), format: 'esm' },
    logLevel: 'silent',
  });
  const mod = await import(pathToFileURL(path.join(work, 'bundle.mjs')).href);
  W = mod.W;
  EntityNav = mod.EntityNav;
  EntityRefShared = mod.EntityRefShared;
  NotebookState = mod.NotebookState;
  actionCalls.push(mod.stubCalls);
});

after(() => rmSync(work, { recursive: true, force: true }));

// ── 1. Pane-scoped navigation params ─────────────────────────────────────────────────────────────────────────────

test('W.open and W.setTabNavParams preserve pane-scoped navParams across current, tab, beside and split opens', () => {
  let ws = W.defaultWorkspace();

  // Open a canvas with a targeted card navParam in current tab.
  ws = W.open(ws, { type: 'canvas', path: 'Boards/Plan.canvas', navParams: { nodeId: 'card-1', nonce: 101 } }, 'current');
  const canvasTab = W.activeTab(ws);
  assert.equal(canvasTab.path, 'Boards/Plan.canvas');
  assert.deepEqual(canvasTab.navParams, { nodeId: 'card-1', nonce: 101 });

  // Open a note with comment threadId in a split beside — must NOT clobber the canvas tab's navParams.
  ws = W.open(ws, { type: 'note', path: 'Notes/Spec.md', navParams: { threadId: 'c-42', line: 12, nonce: 202 } }, 'beside');
  const noteTab = W.activeTab(ws);
  assert.equal(noteTab.path, 'Notes/Spec.md');
  assert.deepEqual(noteTab.navParams, { threadId: 'c-42', line: 12, nonce: 202 });
  assert.deepEqual(W.findTab(ws, canvasTab.id)?.tab.navParams, { nodeId: 'card-1', nonce: 101 }, 'original pane navParams stay intact');

  // Re-opening the same canvas via W.open('current') reuses its tab and updates its navParams to the new card.
  ws = W.open(ws, { type: 'canvas', path: 'Boards/Plan.canvas', navParams: { nodeId: 'card-9', nonce: 303 } }, 'current');
  assert.equal(W.activeTab(ws).id, canvasTab.id);
  assert.deepEqual(W.activeTab(ws).navParams, { nodeId: 'card-9', nonce: 303 });

  // W.setTabNavParams updates one tab cleanly without disturbing other tabs.
  ws = W.setTabNavParams(ws, noteTab.id, { threadId: 'c-99', nonce: 404 });
  assert.deepEqual(W.findTab(ws, noteTab.id)?.tab.navParams, { threadId: 'c-99', nonce: 404 });
  assert.deepEqual(W.findTab(ws, canvasTab.id)?.tab.navParams, { nodeId: 'card-9', nonce: 303 });

  // Navigating to a different file in the same tab clears stale navParams if none are passed.
  ws = W.open(ws, { type: 'note', path: 'Notes/Other.md' }, 'current');
  assert.equal(W.activeTab(ws).path, 'Notes/Other.md');
  assert.equal(W.activeTab(ws).navParams, undefined);
});

// ── 3. Universal entity navigation router ────────────────────────────────────────────────────────────────────────

test('resolveEntityPlacement maps plain, Ctrl/Cmd, Alt and Shift modifiers uniformly', () => {
  assert.equal(EntityNav.resolveEntityPlacement(), 'current');
  assert.equal(EntityNav.resolveEntityPlacement({ event: {} }), 'current');
  assert.equal(EntityNav.resolveEntityPlacement({ event: { ctrlKey: true } }), 'beside');
  assert.equal(EntityNav.resolveEntityPlacement({ event: { metaKey: true } }), 'beside');
  assert.equal(EntityNav.resolveEntityPlacement({ event: { altKey: true } }), 'beside');
  assert.equal(EntityNav.resolveEntityPlacement({ event: { shiftKey: true } }), 'popout');
  assert.equal(EntityNav.resolveEntityPlacement({ where: 'right', event: { shiftKey: true } }), 'right');
});

test('routeEntity routes all 15 EntityKind values accurately and handles Shift pop-out + fallback', () => {
  const calls = [];
  const makeDeps = (withPopout = true) => ({
    openPath: (p, o) => calls.push(['openPath', p, o]),
    openAtLine: (p, l, w) => calls.push(['openAtLine', p, l, w]),
    openLink: (t, f, w) => calls.push(['openLink', t, f, w]),
    openPersonByName: (name, w) => calls.push(['openPersonByName', name, w]),
    openPersonPage: (id, w) => calls.push(['openPersonPage', id, w]),
    openNotebook: (folder, w) => calls.push(['openNotebook', folder, w]),
    openTag: (tag, w) => calls.push(['openTag', tag, w]),
    openFolderFile: (p, f, w) => calls.push(['openFolderFile', p, f, w]),
    openDay: (iso, w) => calls.push(['openDay', iso, w]),
    openToday: (w) => calls.push(['openToday', w]),
    ...(withPopout ? { openPopout: (place) => calls.push(['openPopout', place]) } : {}),
    now: () => 12345,
  });

  const deps = makeDeps(true);
  EntityNav.routeEntity({ kind: 'note', path: 'Notes/A.md', heading: 'Summary' }, undefined, deps);
  assert.deepEqual(calls.pop(), ['openPath', 'Notes/A.md', { where: 'current', heading: 'Summary', navParams: { heading: 'Summary', nonce: 12345 }, reuse: true }]);

  EntityNav.routeEntity({ kind: 'client', path: 'Clients/Acme.md', line: 5, endLine: 8 }, { event: { altKey: true } }, deps);
  assert.deepEqual(calls.pop(), ['openPath', 'Clients/Acme.md', { where: 'beside', line: 5, span: 3, navParams: { line: 5, endLine: 8, nonce: 12345 }, reuse: false }]);

  EntityNav.routeEntity({ kind: 'project', path: 'Projects/Harbour.md', block: 'b1' }, undefined, deps);
  assert.deepEqual(calls.pop(), ['openPath', 'Projects/Harbour.md', { where: 'current', heading: '^b1', navParams: { heading: '^b1', nonce: 12345 }, reuse: true }]);

  EntityNav.routeEntity({ kind: 'meeting', path: 'Meetings/Sync.md', line: 10 }, { event: { ctrlKey: true } }, deps);
  assert.deepEqual(calls.pop(), ['openAtLine', 'Meetings/Sync.md', 10, 'beside']);

  EntityNav.routeEntity({ kind: 'task', path: 'Projects/Harbour.md', line: 14 }, { event: { altKey: true } }, deps);
  assert.deepEqual(calls.pop(), ['openAtLine', 'Projects/Harbour.md', 14, 'beside']);

  // Person with note, person with card id only, person with name only.
  EntityNav.routeEntity({ kind: 'person', path: 'People/Sam.md' }, undefined, deps);
  assert.deepEqual(calls.pop(), ['openPath', 'People/Sam.md', { where: 'current', reuse: true }]);

  EntityNav.routeEntity({ kind: 'person', id: 'person:sam patel', name: 'Sam Patel' }, undefined, deps);
  assert.deepEqual(calls.pop(), ['openPersonPage', 'person:sam patel', 'current']);

  EntityNav.routeEntity({ kind: 'person', name: 'Alex Chen' }, { event: { ctrlKey: true } }, deps);
  assert.deepEqual(calls.pop(), ['openPersonByName', 'Alex Chen', 'beside']);

  // Canvas card jump attaches nodeId in navParams + card option.
  EntityNav.routeEntity({ kind: 'canvas', path: 'Boards/Arch.canvas', nodeId: 'n7' }, undefined, deps);
  assert.deepEqual(calls.pop(), ['openPath', 'Boards/Arch.canvas', { where: 'current', card: 'n7', navParams: { nodeId: 'n7', nonce: 12345 }, reuse: true }]);

  // Comment jump attaches threadId and line in navParams.
  EntityNav.routeEntity({ kind: 'comment', path: 'Notes/Draft.md', threadId: 'c9', line: 22 }, undefined, deps);
  assert.deepEqual(calls.pop(), ['openPath', 'Notes/Draft.md', { where: 'current', line: 22, navParams: { threadId: 'c9', line: 22, nonce: 12345 }, reuse: true }]);

  // PDF with page + quote uses pdfAnchor.
  EntityNav.routeEntity({ kind: 'pdf', path: 'Files/Report.pdf', page: 4, quote: 'Quarterly revenue…' }, undefined, deps);
  const pdfCall = calls.pop();
  assert.equal(pdfCall[0], 'openPath');
  assert.equal(pdfCall[1], 'Files/Report.pdf');
  assert.ok(String(pdfCall[2].heading).includes('page=4'), 'PDF heading carries page anchor');
  assert.ok(String(pdfCall[2].heading).includes('Quarterly'), 'PDF heading carries quote anchor');

  EntityNav.routeEntity({ kind: 'view', path: 'Views/Clients.view.json' }, undefined, deps);
  assert.deepEqual(calls.pop(), ['openPath', 'Views/Clients.view.json', { where: 'current', reuse: true }]);

  EntityNav.routeEntity({ kind: 'notebook', folder: 'Projects/Harbour' }, undefined, deps);
  assert.deepEqual(calls.pop(), ['openNotebook', 'Projects/Harbour', 'current']);

  EntityNav.routeEntity({ kind: 'tag', tag: '#finance' }, { event: { ctrlKey: true } }, deps);
  assert.deepEqual(calls.pop(), ['openTag', 'finance', 'beside']);

  EntityNav.routeEntity({ kind: 'folder-file', path: 'Projects/Harbour.md', folderFile: 'Invoices/inv-1.pdf' }, undefined, deps);
  assert.deepEqual(calls.pop(), ['openFolderFile', 'Projects/Harbour.md', 'Invoices/inv-1.pdf', 'current']);

  EntityNav.routeEntity({ kind: 'file', path: 'Assets/diagram.png' }, undefined, deps);
  assert.deepEqual(calls.pop(), ['openPath', 'Assets/diagram.png', { where: 'current' }]);

  EntityNav.routeEntity({ kind: 'day', date: '2026-10-15' }, undefined, deps);
  assert.deepEqual(calls.pop(), ['openDay', '2026-10-15', 'current']);

  // Shift+Click calls popout.open when available; falls back to new tab when popout API is absent.
  EntityNav.routeEntity({ kind: 'note', path: 'Notes/A.md' }, { event: { shiftKey: true } }, deps);
  assert.deepEqual(calls.pop(), ['openPopout', { type: 'note', path: 'Notes/A.md' }]);

  const noPopoutDeps = makeDeps(false);
  EntityNav.routeEntity({ kind: 'note', path: 'Notes/A.md' }, { event: { shiftKey: true } }, noPopoutDeps);
  assert.deepEqual(calls.pop(), ['openPath', 'Notes/A.md', { where: 'tab', reuse: false }]);

  // Also verify default openEntity(...) wrapper dispatches through the live router cleanly.
  const liveCalls = actionCalls[0];
  liveCalls.length = 0;
  EntityNav.openEntity({ kind: 'task', path: 'Projects/Alpha.md', line: 7 }, { event: { altKey: true } });
  assert.equal(liveCalls.length, 1);
  assert.equal(liveCalls[0][0], 'openAtLine');
  assert.equal(liveCalls[0][1], 'Projects/Alpha.md');
  assert.equal(liveCalls[0][2], 7);
  assert.equal(liveCalls[0][3], 'beside');
});

// ── 4. Persistent Notebook chat state graceful fallback ──────────────────────────────────────────────────────────

test('notebook chat persistence helpers fall back cleanly to in-memory store when preload API is absent', async () => {
  assert.deepEqual(await NotebookState.listSavedChats('Projects/Demo'), []);
  assert.equal(await NotebookState.loadSavedChat('Projects/Demo', 'missing'), null);
  const title = NotebookState.chatTitleFromTurns([{ question: '  What are the main risks in this folder?  ' }]);
  assert.equal(title, 'What are the main risks in this folder?');
  const id = NotebookState.newChatId();
  const turns = [{ question: 'What is due?' }];
  const saved = await NotebookState.saveNotebookChat('Projects/Demo', {
    id,
    title,
    folder: 'Projects/Demo',
    updated: '2026-10-01T00:00:00.000Z',
    turns,
  });
  assert.equal(saved, null, 'no preload bridge returns null gracefully');
  assert.deepEqual(NotebookState.threadOf('Projects/Demo'), turns, 'in-memory thread is still kept');
  assert.equal(NotebookState.activeChatIdOf('Projects/Demo'), id);
  // Verify Turn <-> NotebookChatTurn conversion preserves clickable citations losslessly.
  const stored = NotebookState.turnToStored(
    {
      question: 'What is due?',
      answer: {
        id: 'ans-1',
        question: 'What is due?',
        text: 'Permit review is due Friday [c1].',
        citations: [{ n: 1, path: 'Projects/Demo/Plan.md', title: 'Plan', kind: 'note', line: 12, quote: 'Permit review due Friday' }],
        refused: false,
        read: 3,
      },
    },
    0,
  );
  assert.equal(stored.id, 'ans-1');
  assert.equal(stored.answer, 'Permit review is due Friday [c1].');
  assert.equal(stored.citations.length, 1);
  const hydrated = NotebookState.storedToTurn(stored);
  assert.equal(hydrated.question, 'What is due?');
  assert.equal(hydrated.answer.text, 'Permit review is due Friday [c1].');
  assert.equal(hydrated.answer.citations[0].line, 12);
  assert.equal(hydrated.answer.read, 3);
  NotebookState.startNewChat('Projects/Demo');
  assert.deepEqual(NotebookState.threadOf('Projects/Demo'), []);
  assert.equal(NotebookState.activeChatIdOf('Projects/Demo'), null);
});

// ── 5. ConnectedRows extraction, zombie Peek retirement & zero broken imports ────────────────────────────────────

test('a canvas opens at the card it was asked for, and a notebook keeps its conversations', () => {
  const canvasViewSrc = readFileSync(path.join(root, 'src/renderer/src/desk/sheets/canvas/Whole.tsx'), 'utf8');
  const notebookViewSrc = readFileSync(path.join(root, 'src/renderer/src/desk/sheets/notebook/thread.ts'), 'utf8');

  assert.ok(canvasViewSrc.includes('tab.navParams?.nodeId'), 'CanvasView focuses node on tab.navParams.nodeId');
  assert.ok(notebookViewSrc.includes('listSavedChats') && notebookViewSrc.includes('saveNotebookChat') && notebookViewSrc.includes('deleteSavedChat'), 'NotebookView persists and switches saved chats');
});
