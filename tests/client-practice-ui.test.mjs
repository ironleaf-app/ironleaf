// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/client-practice-ui.test.mjs: the 4.0 client practice kit walked in the real renderer bundle over a
// real made-up vault (tests/vault-controls-harness.mjs). A new person on a fresh vault: Today offers "I run an
// accounting or bookkeeping practice"; one click sets up the practice with the starter firm and opens a new client
// page, its name ready to type. Then the Clients view (sortable, a row opens the client) and a client's page (key
// dates, documents, Write the request with nothing sent). Pictures at 1000 and 2560 px wide, light and dark, go to
// $NV_CLIENT_SHOTS when it is set; without it the walk still asserts everything.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SHOTS = process.env.NV_CLIENT_SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

let Harness = null;
let X = null;
const boots = [];
after(async () => {
  for (const b of boots.splice(0)) await b.close().catch(() => undefined);
});

before(async () => {
  Harness = await import('./vault-controls-harness.mjs');
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const dir = mkdtempSync(path.join(tmpdir(), 'nv-clients-core-'));
  boots.push({ close: async () => rmSync(dir, { recursive: true, force: true }) });
  const entry = path.join(dir, 'entry.ts');
  writeFileSync(entry, [`export { WELCOME_NOTE } from ${JSON.stringify(path.join(root, 'src/main/welcome.ts'))};`, `export { BUILT_INS, builtInPath } from ${JSON.stringify(path.join(root, 'src/main/templates.ts'))};`].join('\n'));
  const electron = { name: 'electron-stand-in', resolveId: (id) => (id === 'electron' ? '\0electron' : null), load: (id) => (id === '\0electron' ? 'export const shell = { trashItem: async () => {} }; export const app = { getPath: () => "", isPackaged: false };' : null) };
  await build({ input: entry, platform: 'node', plugins: [electron], output: { file: path.join(dir, 'x.mjs'), format: 'esm' }, logLevel: 'silent' });
  X = await import(pathToFileURL(path.join(dir, 'x.mjs')).href);
});

const put = (vaultDir, rel, data) => {
  const p = path.join(vaultDir, ...rel.split('/'));
  mkdirSync(path.dirname(p), { recursive: true });
  writeFileSync(p, data);
};

/** A fresh vault as the app's first start makes it, booted in the real renderer. */
async function boot() {
  const work = mkdtempSync(path.join(tmpdir(), 'nv-clients-'));
  const vaultDir = path.join(work, 'vault');
  mkdirSync(vaultDir, { recursive: true });
  put(vaultDir, 'Welcome to Ironleaf.md', X.WELCOME_NOTE);
  for (const b of X.BUILT_INS) put(vaultDir, X.builtInPath('Templates', b), b.text);
  const core = await Harness.loadCore(work);
  const distDir = await Harness.buildRenderer(work);
  const box = { current: await Harness.openServices(vaultDir, path.join(work, 'data'), core, { realChecks: true }) };
  const info = { path: vaultDir, name: path.basename(vaultDir), library: true };
  const mem = new Map();
  const sent = [];
  const services = {
    get vault() { return box.current.vault; },
    get index() { return box.current.index; },
    log: (...a) => box.current.log(...a),
    invoke: async (channel, args) => {
      const a = Array.isArray(args) ? args : [];
      if (/mail|smtp|send/i.test(channel)) sent.push(channel);
      if (channel === 'vault:current') return info;
      if (channel === 'workspace:save') return void mem.set(String(a[0]), String(a[1] ?? ''));
      if (channel === 'workspace:load') return mem.get(String(a[0])) ?? '';
      return box.current.invoke(channel, a);
    },
  };
  const server = await Harness.startServer(distDir, () => services);
  const browser = await Harness.startBrowser(server.origin);
  const h = { work, vaultDir, browser, sent, close: async () => { browser.close(); server.close(); rmSync(work, { recursive: true, force: true }); } };
  boots.push(h);
  for (let i = 0; i < 90; i++) {
    await sleep(500);
    try {
      if (await browser.ev(`!!document.querySelector('.app')`)) break;
    } catch {}
  }
  await sleep(2500);
  return h;
}

const waitFor = async (h, js, ms = 15000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      if (await h.browser.ev(js)) return true;
    } catch {}
    await sleep(300);
  }
  return false;
};
const mainText = (h) => h.browser.ev(`document.querySelector('main')?.innerText ?? document.body.innerText`);
/** A real mouse click at the middle of the first visible match: what a person's click counts as. */
async function click(h, selector, words = '') {
  const pt = await h.browser.ev(`(() => {
    const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 2 && r.height > 2; };
    const el = [...document.querySelectorAll(${JSON.stringify(selector)})].filter(vis).find((e) => !${JSON.stringify(words)} || (e.innerText || e.getAttribute('aria-label') || '').includes(${JSON.stringify(words)}));
    if (!el) return null;
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  })()`);
  if (!pt) return false;
  for (const type of ['mousePressed', 'mouseReleased']) await h.browser.send('Input.dispatchMouseEvent', { type, x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
  await sleep(500);
  return true;
}

const SIZES = [[1000, 760], [2560, 1440]];
async function shot(h, name) {
  if (!SHOTS) return;
  for (const theme of ['light', 'dark']) {
    await h.browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] });
    await h.browser.ev(`document.documentElement.dataset.theme = ${JSON.stringify(theme)}`);
    for (const [w, hh] of SIZES) {
      await h.browser.send('Emulation.setDeviceMetricsOverride', { width: w, height: hh, deviceScaleFactor: 1, mobile: false });
      await sleep(900);
      const d = await h.browser.send('Page.captureScreenshot', { format: 'png' });
      if (d.result?.data) writeFileSync(path.join(SHOTS, `${name}-${w}-${theme}.png`), Buffer.from(d.result.data, 'base64'));
    }
  }
  await h.browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  await h.browser.ev(`document.documentElement.dataset.theme = 'light'`);
  await h.browser.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
  await sleep(600);
}

/** Every file under a folder, as paths from it. */
const filesUnder = (dir, rel = '') => (existsSync(path.join(dir, rel)) ? readdirSync(path.join(dir, rel), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesUnder(dir, rel ? `${rel}/${e.name}` : e.name) : [rel ? `${rel}/${e.name}` : e.name])) : []);

test('first start to a first client page: one click, then the name', async () => {
  const h = await boot();
  assert.ok(await waitFor(h, `!!document.querySelector('[data-path="practice"]')`), 'Today offers the practice path on a new vault (got: ' + (await mainText(h)).slice(0, 300) + ')');
  const words = await mainText(h);
  assert.match(words, /I run an accounting or bookkeeping practice/);
  assert.match(words, /Never their tax file number/);
  await shot(h, 'first-start');
  let clicks = 0;
  assert.ok(await click(h, '[data-path="practice"] button', 'Set up my practice'), 'the button is there');
  clicks++;
  // A new client page opens with its name ready to type.
  assert.ok(await waitFor(h, `!!document.querySelector('[data-client-panel]')`, 30000), 'a client page opens');
  const focused = await h.browser.ev(`(() => { const a = document.activeElement; return !!a && (a.matches('input, textarea, [contenteditable="true"]') || !!a.closest('[contenteditable="true"]')); })()`);
  assert.ok(focused, 'its name is ready to type, no further click');
  await h.browser.send('Input.insertText', { text: 'Bellbird Cafe Pty Ltd' });
  await h.browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await h.browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await sleep(2500);
  const files = filesUnder(h.vaultDir);
  assert.ok(files.some((f) => /^Accounts\/Clients\/.+\.md$/.test(f) && !f.includes('/Examples/')), 'the new client page is on disk: ' + files.filter((f) => f.startsWith('Accounts/Clients')).join(', '));
  assert.equal(files.filter((f) => f.startsWith('Accounts/Examples/Clients/')).length, 5, 'with the starter firm’s five clients');
  const mine = files.find((f) => /^Accounts\/Clients\/.+\.md$/.test(f));
  const text = readFileSync(path.join(h.vaultDir, mine), 'utf8');
  assert.match(text, /type: client/);
  assert.match(text, /Never write a tax file number/);
  assert.equal(clicks, 1, 'one click from the first screen to a client page');
  console.log(`# clicks from first start to a new client page: ${clicks} (then type the name)`);
});

test('the Clients view and a client’s page, in the real window', async () => {
  const h = await boot();
  assert.ok(await waitFor(h, `!!document.querySelector('[data-path="practice"]')`), 'the practice path shows');
  assert.ok(await click(h, '[data-path="practice"] button', 'Set up my practice'));
  assert.ok(await waitFor(h, `!!document.querySelector('[data-client-panel]')`, 30000), 'a client page opens');
  // The Clients view, from Ctrl+K as a person finds it.
  await h.browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'k', code: 'KeyK', modifiers: 2, windowsVirtualKeyCode: 75 });
  await h.browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'k', code: 'KeyK', modifiers: 2, windowsVirtualKeyCode: 75 });
  assert.ok(await waitFor(h, `!!document.querySelector('.picker input')`), 'Ctrl+K opens');
  await h.browser.send('Input.insertText', { text: 'Open Clients' });
  await sleep(900);
  assert.ok(await click(h, '.picker-row', 'Open Clients'), 'Open Clients is offered');
  assert.ok(await waitFor(h, `!!document.querySelector('.cl-table tbody tr')`, 20000), 'the Clients table shows (got: ' + (await mainText(h)).slice(0, 300) + ')');
  const rows = await h.browser.ev(`[...document.querySelectorAll('.cl-table tbody tr')].map((r) => r.querySelector('.cl-open')?.innerText.trim())`);
  for (const name of ['Harbour Bakery Pty Ltd', 'Northside Dental Trust', 'Tom Reid Architect', 'Kestrel Freight Pty Ltd', 'Coastline Building Co Pty Ltd']) assert.ok(rows.includes(name), `${name} is listed`);
  // Sorted by next due by default; sorting by client puts them in name order and says so.
  assert.equal(await h.browser.ev(`document.querySelector('.cl-table th[aria-sort]')?.innerText.trim()`), 'Next due');
  assert.ok(await click(h, '.cl-table th button', 'Client'));
  assert.equal(await h.browser.ev(`document.querySelector('.cl-table th[aria-sort]')?.getAttribute('aria-sort')`), 'ascending');
  const sorted = await h.browser.ev(`[...document.querySelectorAll('.cl-table tbody .cl-open')].map((b) => b.innerText.trim())`);
  assert.deepEqual(sorted, [...sorted].sort((a, b) => a.localeCompare(b)), 'in name order');
  assert.ok(await click(h, '.cl-table th button', 'Next due'));
  await shot(h, 'clients-view');
  // The deadlines month.
  assert.ok(await click(h, '.cl-part', 'Deadlines'));
  assert.ok(await waitFor(h, `!!document.querySelector('.cl-grid')`), 'the month shows');
  await shot(h, 'clients-deadlines');
  assert.ok(await click(h, '.cl-part', 'List'));
  // A row opens its client.
  assert.ok(await click(h, '.cl-open', 'Harbour Bakery Pty Ltd'));
  assert.ok(await waitFor(h, `!!document.querySelector('[data-client-panel]') && document.querySelector('main').innerText.includes('Harbour Bakery Pty Ltd')`, 20000), 'the row opens the client page');
  const page = await mainText(h);
  assert.match(page, /Key dates/i);
  assert.match(page, /Quarterly BAS|IAS for/);
  assert.match(page, /Documents/i);
  assert.match(page, /Payday Super/, 'a client with payroll gets the Payday Super line');
  assert.ok(!(await h.browser.ev(`!!document.querySelector('.note-access')`)), 'a client page in a plain vault is editable, not a read-only shared space');
  assert.equal(await h.browser.ev(`(() => { const t = document.querySelector('.cm-nv-table table'); const p = document.querySelector('.cl-panel'); return !!t && !!p && Math.abs(t.getBoundingClientRect().width - p.getBoundingClientRect().width) < 24; })()`), true, 'the tables are as wide as the panel row');
  await shot(h, 'client-page');
  // Write the request: a polite email to copy; nothing is sent.
  assert.ok(await click(h, '.cl-write', 'Write the request'));
  assert.ok(await waitFor(h, `!!document.querySelector('dialog.cl-mail[open]')`), 'the request opens');
  const body = await h.browser.ev(`document.querySelector('.cl-mail-body').value`);
  assert.match(body, /^Hi /);
  assert.match(body, /tax file numbers/);
  await shot(h, 'client-request');
  assert.deepEqual(h.sent, [], 'nothing was sent anywhere');
});
