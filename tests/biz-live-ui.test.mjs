import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'rolldown';
import { SHELL, NO_SHELL } from './test-browser.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const renderer = path.join(root, 'src/renderer/src');

function chrome(dir) {
  const child = spawn(SHELL, [
    '--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--disable-background-networking',
    '--no-first-run', '--remote-debugging-pipe', `--user-data-dir=${path.join(dir, 'browser')}`, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  const pending = new Map();
  let count = 0;
  let buffer = '';
  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-2000); });
  child.stdio[4].setEncoding('utf8');
  child.stdio[4].on('data', (chunk) => {
    buffer += chunk;
    const messages = buffer.split('\0');
    buffer = messages.pop();
    for (const source of messages) {
      if (!source) continue;
      const response = JSON.parse(source);
      const job = pending.get(response.id);
      if (!job) continue;
      pending.delete(response.id);
      if (response.error) job.reject(Error(response.error.message));
      else job.resolve(response.result);
    }
  });
  const fail = (error) => {
    for (const { reject } of pending.values()) reject(error);
    pending.clear();
  };
  child.on('error', fail);
  child.on('exit', (code) => fail(Error(`The test browser closed (${code}).`)));
  child.stdio[3].on('error', fail);
  child.stdio[4].on('error', (error) => fail(Error(stderr || error.message)));
  const call = (method, params, sessionId) => {
    const id = ++count;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      child.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
    });
  };
  return { child, call, diagnostics: () => stderr };
}

const entry = `
import React from 'react';
import { createRoot } from 'react-dom/client';
import { EditorState, Transaction } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { history, undo } from '@codemirror/commands';
import { Here } from '../../src/renderer/src/desk/sheets/note/Here';
import { liveDocs } from '../../src/renderer/src/state/biz-live';
import { liveEditor } from '../../src/renderer/src/editor/biz-live';
import { liveEdits } from '../../src/shared/biz-live-edits';
let receive;
let editCalls = 0;
let revision = 0;
const rel = 'Workshop.md';
const room = 'note-room';
const peer = { id: '01234567', name: 'Workshop editor', anchor: 1, head: 4 };
const updates = [];
const quiet = new Proxy(() => {}, { get: (_, k) => (k === 'then' ? undefined : quiet), apply: () => Promise.resolve(null) });
window.nv = new Proxy({ liveNotes: {
  open: async () => ({ path: rel, room, revision, cursors: [] }),
  changed: (handler) => { receive = handler; },
  activity: async () => ({ changes: [{ seq: 1, path: rel, who: 'Workshop editor', at: Date.now() }], unread: [rel] }),
  activityChanged: () => {},
  close: async () => {},
  touch: async () => true,
  edit: async (_path, _lease, _before, after) => {
    editCalls++;
    return { path: rel, room, text: after + (editCalls === 1 ? '\\nPeer paragraph.' : ''), revision: ++revision, cursors: [peer] };
  },
  select: async () => {},
} }, { get: (own, k) => own[k] ?? quiet });
const view = new EditorView({
  parent: document.querySelector('#editor'),
  state: EditorState.create({ doc: 'Plans', extensions: [history(), liveEditor(rel), EditorView.updateListener.of((update) => {
    if (update.docChanged && update.transactions.some((tr) => !tr.annotation(Transaction.remote))) {
      liveDocs.edit(rel, update.startState.doc.toString(), update.state.doc.toString());
    }
  })] }),
});
liveDocs.hold(rel, () => view.state.doc.toString(), (text) => {
  const changes = liveEdits(view.state.doc.toString(), text);
  if (changes.length) {
    updates.push(text);
    view.dispatch({ changes, annotations: [Transaction.addToHistory.of(false), Transaction.remote.of(true)] });
  }
});
createRoot(document.querySelector('#app')).render(<div className="d-app"><main className="d-sheet"><Here path={rel} /></main></div>);
window.fixture = {
  peer: () => receive({ path: rel, room, revision: ++revision, cursors: [peer] }),
  type: () => view.dispatch({ changes: { from: 0, insert: 'Local ' } }),
  compose: (on) => view.contentDOM.dispatchEvent(new CompositionEvent(on ? 'compositionstart' : 'compositionend', { bubbles: true })),
  undo: () => undo(view),
  state: () => ({ text: view.state.doc.toString(), editCalls, updates }),
};
`;

test('two people on one page: typing never lands in the middle of a word being composed, and who is here is said', { skip: !SHELL && NO_SHELL, timeout: 20_000 }, async (t) => {
  const cache = path.join(root, '.smoke');
  await mkdir(cache, { recursive: true });
  const dir = await mkdtemp(path.join(cache, 'live-ui-'));
  try {
    const source = path.join(dir, 'ui.tsx');
    const bundle = path.join(dir, 'ui.js');
    await writeFile(source, entry);
    await build({ input: source, platform: 'browser', output: { file: bundle, format: 'iife' }, logLevel: 'silent' });
    const folder = path.join(renderer, 'desk/css');
    const order = [...(await readFile(path.join(folder, 'index.css'), 'utf8')).matchAll(/@import '\.\/([a-z]+\.css)'/g)].map((m) => m[1]);
    const css = (await Promise.all(order.map((file) => readFile(path.join(folder, file), 'utf8')))).join('\n');
    const page = path.join(dir, 'note.html');
    await writeFile(page, `<!doctype html><html lang="en-AU" data-theme="light"><meta charset="utf-8"><style>${css}</style><div id="app"></div><div id="editor"></div><script src="./ui.js"></script></html>`);
    const { child, call, diagnostics } = chrome(dir);
    const closed = once(child, 'close');
    try {
      const { targetInfos } = await call('Target.getTargets');
      const { sessionId } = await call('Target.attachToTarget', { targetId: targetInfos.find(({ type }) => type === 'page').targetId, flatten: true });
      const pageCall = (method, params) => call(method, params, sessionId);
      const value = async (expression) => {
        const result = await pageCall('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        assert.ok(!result.exceptionDetails, result.exceptionDetails?.exception?.description);
        return result.result.value;
      };
      await pageCall('Page.navigate', { url: pathToFileURL(page).href });
      for (let tries = 0; tries < 50 && !await value('Boolean(window.fixture && document.querySelector("#editor .cm-content"))'); tries++) await new Promise((resolve) => setTimeout(resolve, 25));
      assert.ok(await value('Boolean(window.fixture && document.querySelector("#editor .cm-content"))'));
      await value('fixture.peer()');
      await value('fixture.compose(true); fixture.type()');
      assert.equal((await value('fixture.state()')).editCalls, 0);
      await value('fixture.compose(false)');
      await value('new Promise((resolve) => setTimeout(resolve, 30))');
      assert.match((await value('fixture.state()')).text, /Peer paragraph/);
      await value('fixture.undo()');
      await value('Promise.resolve()');
      assert.equal((await value('fixture.state()')).text, 'Plans\nPeer paragraph.');
      await value('new Promise((resolve) => setTimeout(resolve, 60))');
      assert.match(await value('document.querySelector(".n-here").textContent'), /Workshop editor is here.*Changed by Workshop editor/);
      for (const [width, theme] of [[760, 'light'], [1920, 'dark'], [2560, 'light']]) {
        await pageCall('Emulation.setDeviceMetricsOverride', { width, height: 900, screenWidth: width, screenHeight: 900, deviceScaleFactor: 1, mobile: false });
        await value(`document.documentElement.dataset.theme = '${theme}'`);
        assert.equal(await value('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), true, `it fits at ${width}`);
        assert.equal(await value('document.querySelector(".n-here button").getBoundingClientRect().height > 0'), true);
      }
    } catch (error) {
      child.kill();
      await closed;
      if (/sandbox_host_linux.*shutdown: Operation not permitted/s.test(diagnostics())) {
        t.skip('The workspace sandbox prevents Chromium from starting');
      } else throw error;
    } finally {
      child.kill();
      await closed;
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
