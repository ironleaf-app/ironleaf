// node --test tests/bills-conflict-card.test.mjs — a record changed on two PCs. A bill keeps each version in
// Me/Finance/Bills.md, and Systems keeps its machines, services and runbooks the same way; the record's page shows
// every version where they differ (desk/sheets/packs/pw/Lists.tsx TwoVersions), each with its own button to keep it.
// Proven with made-up lists: drawn in the headless shell, the choice calling once, and written once so the list holds
// one version after.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { NO_SHELL, SHELL } from './test-browser.mjs';

const require = createRequire(import.meta.url);
process.env.no_proxy = [process.env.no_proxy, '127.0.0.1,localhost'].filter(Boolean).join(',');
process.env.NO_PROXY = [process.env.NO_PROXY, '127.0.0.1,localhost'].filter(Boolean).join(',');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const work = mkdtempSync(path.join(tmpdir(), 'nv-bills-card-'));
let B;
let M;
let cardJs;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const src = (p) => JSON.stringify(path.join(root, p));
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * as B from ${src('src/shared/bills-table.ts')};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 's.mjs'), format: 'esm' }, logLevel: 'silent' });
  const main = path.join(work, 'main.ts');
  writeFileSync(main, [`export { resolveBillsConflictAt } from ${src('src/main/bills-tables.ts')};`, `export { VaultIndex } from ${src('src/main/indexer.ts')};`, ''].join('\n'));
  await build({ input: main, platform: 'node', external: ['yaml', 'electron', /^node:/], output: { file: path.join(work, 'm.mjs'), format: 'esm', codeSplitting: false }, logLevel: 'silent' });
  try {
    symlinkSync(path.join(root, 'node_modules'), path.join(work, 'node_modules'), 'junction');
  } catch {}
  ({ B } = await import(pathToFileURL(path.join(work, 's.mjs')).href));
  M = await import(pathToFileURL(path.join(work, 'm.mjs')).href);
  // The real thing for the shell, driven through React, with what keeps a version stubbed.
  const cardEntry = path.join(work, 'card.tsx');
  writeFileSync(
    cardEntry,
    [
      `import { createElement } from 'react';`,
      `import { createRoot } from 'react-dom/client';`,
      `import { TwoVersions } from ${src('src/renderer/src/desk/sheets/packs/pw/Lists.tsx')};`,
      `import { setState } from ${src('src/renderer/src/state/store.ts')};`,
      `const w = window as unknown as Record<string, any>;`,
      `setState({ canEdit: w.__canEdit });`,
      `createRoot(document.getElementById('root')!).render(createElement(TwoVersions, { conflict: w.__conflict, labels: w.__labels, keep: (i: number) => { w.__calls.push(i); return Promise.resolve({ words: 'Kept.' }); } }));`,
      '',
    ].join('\n'),
  );
  const assetStub = {
    name: 'asset-stub',
    resolveId: (id) => (id.endsWith('.css') || id.includes('?') ? '\0asset-stub' : null),
    load: (id) => (id === '\0asset-stub' ? 'export default "";\n' : null),
  };
  await build({ input: cardEntry, platform: 'browser', plugins: [assetStub], output: { dir: path.join(work, 'card'), entryFileNames: 'card.mjs', format: 'esm' }, logLevel: 'silent' });
  cardJs = pathToFileURL(path.join(work, 'card', 'card.mjs')).href;
});
after(() => rmSync(work, { recursive: true, force: true }));

// A made-up list as OneDrive leaves it: this PC's Harbour Internet row, then the office PC's changed
// row merged under its own heading (amount, due day and autopay differ; the rest agrees).
const MINE = `---
type: bills-table
table: bills
version: 1
---
# Bills

One line per bill. You can read this file; the Money page reads it too.

| Name | Kind | Amount | Cycle | Due | Category | Account | Project | Autopay | Status | Paid | Note file |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Harbour Internet | Bill | 89.00 | Monthly | 2026-11-12 | Phone and internet | Everyday |  | No | Active |  |  |
| Streamly | Subscription | 16.99 | Monthly | 2026-11-10 | Subscriptions |  |  | Yes | Active |  |  |
`;
const THEIRS = MINE.replace('| Harbour Internet | Bill | 89.00 | Monthly | 2026-11-12 | Phone and internet | Everyday |  | No | Active |  |  |', '| Harbour Internet | Bill | 94.50 | Monthly | 2026-11-15 | Phone and internet | Everyday | [[Harbourview Fete]] | Yes | Active |  |  |');
const merged = () => B.mergeBillsTables(MINE, THEIRS, 'OFFICE-PC', '8 Nov 2026').text;
/** The disagreement as the Money page hands it to the bill's page (src/main/record-modules.ts finance()). */
const conflictOf = () => {
  const doc = B.readBillsTable(merged());
  const kept = doc.rows.find((r) => B.billNameKey(r.name) === B.billNameKey('Harbour Internet'));
  const others = doc.conflicts[B.billNameKey('Harbour Internet')] ?? [];
  return { name: kept.name, path: 'Me/Finance/Bills.md#harbour-internet', kept: kept.cells, keptNote: kept.note, others: others.map((x) => ({ name: x.name, cells: x.cells, note: x.note })) };
};

const BILL = { amount: 'Amount', due: 'Due', project: 'Project', autopay: 'Paid automatically', category: 'Category' };
// A made-up service changed on two PCs: what it runs on and what it needs differ as links, the rest agrees.
const SERVICE = { kind: 'Kind', runsOn: 'Runs on', dependsOn: 'Needs', runbook: 'Runbook', checked: 'Last checked' };
const service = {
  name: 'Photo library',
  kept: { kind: 'Web app', runsOn: '[[Juniper]]', dependsOn: '[[Backups]]', runbook: '', checked: '2026-11-07' },
  keptNote: null,
  others: [{ name: 'Photo library', cells: { kind: 'Web app', runsOn: '[[Socket box]]', dependsOn: '[[Backups]], [[Media scan]]', runbook: '[[Restart the library]]', checked: '2026-11-08' }, note: null }],
};

function harness(bundle, conflict, labels, canEdit = true) {
  return `<!doctype html><html lang="en-AU"><head><meta charset="utf-8"></head><body><div id="root"></div>
<script>window.__calls = []; window.__conflict = ${JSON.stringify(conflict)}; window.__labels = ${JSON.stringify(labels)}; window.__canEdit = ${canEdit}; window.nv = {};</script>
<script type="module" src="${bundle}"></script></body></html>`;
}

test('a bill changed on two PCs hands its page each version to choose', () => {
  const doc = B.readBillsTable(merged());
  assert.deepEqual(doc.dupes, ['Harbour Internet'], 'the changed bill is the one disagreement');
  assert.equal(doc.conflicts[B.billNameKey('Harbour Internet')].length, 1, 'their version kept beside the shown one');
  const c = conflictOf();
  assert.equal(c.kept.amount, '89.00', 'the shown version is this PC’s');
  assert.equal(c.others[0].cells.amount, '94.50', 'theirs is there to choose');
  assert.equal(c.others[0].cells.due, '2026-11-15');
  assert.equal(c.others[0].cells.project, '[[Harbourview Fete]]', 'their project rides along raw; the card reads it plain');
});

test('choosing writes the list once, holding one version after', async () => {
  const text = merged();
  const rel = 'Me/Finance/Bills.md';
  const fake = (onWrite) => {
    const index = new M.VaultIndex();
    index.set(rel, text, 0, text.length);
    return {
      root: work,
      index,
      writeNote: async (p, t) => onWrite(p, t),
      requireCreate: async () => {},
      areas: async () => [{ id: 'me', folder: 'Me' }],
      today: () => new Date(2026, 10, 8),
      options: async () => ({ version: 1, modules: {} }),
      setFinanceSettings: async () => {},
      billNotes: async () => [],
      newNote: async () => '',
    };
  };
  const writes = [];
  const at = await M.resolveBillsConflictAt(fake((p, t) => writes.push([p, t])), 'Harbour Internet', 1);
  assert.equal(writes.length, 1, 'the choice writes once');
  assert.equal(writes[0][0], rel, 'to the list itself');
  const after = B.readBillsTable(writes[0][1]);
  assert.deepEqual(after.dupes, [], 'no disagreement left');
  assert.equal(after.rows.find((r) => B.billNameKey(r.name) === B.billNameKey('Harbour Internet')).cells.amount, '94.50', 'their version is the bill’s now');
  assert.ok(at.startsWith(rel), 'the bill’s page stays the answer');
  const writes2 = [];
  await assert.rejects(() => M.resolveBillsConflictAt(fake((p, t) => writes2.push([p, t])), 'Harbour Internet', 5), /Choose one of the versions/, 'a choice past the versions refuses');
  assert.equal(writes2.length, 0, 'refusing writes nothing');
});

test('both versions stand side by side, only where they differ, and keeping one calls once', async () => {
  assert.ok(existsSync(SHELL), NO_SHELL);
  const WebSocket = require('ws');
  const dir = mkdtempSync(path.join(tmpdir(), 'nv-bills-card-'));
  const file = (name, ...args) => {
    writeFileSync(path.join(dir, name), harness(cardJs, ...args));
    return pathToFileURL(path.join(dir, name)).href;
  };
  const pages = [file('bill.html', conflictOf(), BILL), file('service.html', service, SERVICE), file('locked.html', conflictOf(), BILL, false)];
  const child = spawn(SHELL, ['--headless', '--no-sandbox', '--disable-gpu', '--no-proxy-server', '--allow-file-access-from-files', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
  try {
    const portFile = path.join(dir, 'DevToolsActivePort');
    for (let i = 0; i < 100 && !existsSync(portFile); i++) await sleep(150);
    const port = readFileSync(portFile, 'utf8').split('\n')[0];
    const target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((x) => x.type === 'page');
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r) => (ws.onopen = r));
    let id = 0;
    const pending = new Map();
    ws.onmessage = (m) => {
      const d = JSON.parse(String(m.data));
      pending.get(d.id)?.(d.result);
      pending.delete(d.id);
    };
    const send = (method, params = {}) => new Promise((resolve) => (pending.set(++id, resolve), ws.send(JSON.stringify({ id, method, params }))));
    const ev = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true })).result?.value;
    const open = async (url) => {
      await send('Page.navigate', { url });
      for (let i = 0; i < 60; i++) {
        await sleep(150);
        const rows = await ev(`[...document.querySelectorAll('tr')].map((r) => [...r.children].map((c) => c.innerText.trim()))`);
        if (rows?.length) return rows;
      }
      assert.fail(`${url} drew nothing`);
    };
    const bill = await open(pages[0]);
    assert.deepEqual(bill[0].slice(1), ['Shown now', 'The other version']);
    const row = (rows, name) => rows.find((r) => r[0] === name)?.slice(1);
    assert.deepEqual(row(bill, 'Amount'), ['89.00', '94.50']);
    assert.deepEqual(row(bill, 'Due'), ['Thu 12 Nov', 'Sun 15 Nov'], 'a day is said as one');
    assert.deepEqual(row(bill, 'Project'), ['Not set', 'Harbourview Fete'], 'a link reads as its name');
    assert.equal(row(bill, 'Category'), undefined, 'what agrees is not repeated');
    await ev(`[...document.querySelectorAll('button')].filter((b) => b.innerText === 'Keep this one')[1].click()`);
    await sleep(300);
    assert.deepEqual(await ev('window.__calls'), [1], 'the version pressed is kept, once');
    const svc = await open(pages[1]);
    assert.deepEqual(row(svc, 'Needs'), ['Backups', 'Backups, Media scan']);
    assert.deepEqual(row(svc, 'Runbook'), ['Not set', 'Restart the library']);
    await open(pages[2]);
    assert.ok(await ev(`[...document.querySelectorAll('button')].every((b) => b.disabled)`), 'read-only: nothing can be kept');
    ws.close();
  } finally {
    await new Promise((r) => (child.once('exit', r), child.kill()));
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
