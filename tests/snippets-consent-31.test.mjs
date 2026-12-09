// node --test tests/snippets-consent-31.test.mjs — a shared vault's style snippets need a yes on this PC, and no
// snippet can reach the guarded places (3.1 round 5, 10 Dec 2026). Which snippets are on is the vault's setting (a
// vault looks the same on every PC), so a vault from elsewhere could turn on CSS its opener never saw: it could relabel
// "Discard all" as "Keep all", or hide the snippet switches so they can't be turned off. Now:
//  - a snippet runs here only once this PC's person said yes to its exact words (prefs.snippetsOkHere, a 'pc' setting,
//    name and SHA-256 fingerprint); a changed snippet waits for a new yes; Settings › Look asks once;
//  - every snippet rule is kept off .nv-protected and everything inside it (the Keep/Discard bar, the conflict banner,
//    sign-in, yes-or-no questions, the snippet switches), measured in a real Chromium;
//  - `pointer-events` is taken out, so nothing a snippet paints lets a click through to a real button under it.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const SHELL = process.env.HEADLESS_SHELL || (process.env.HOME || '') + '/.cache/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-linux64/chrome-headless-shell';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const work = mkdtempSync(path.join(tmpdir(), 'nv-snippets-consent-'));
let C, P, VS, L;

// The window's loader, with a stand-in bridge (the vault's snippet files) and a stand-in <head>.
const files = new Map();
const head = [];
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  for (const [name, file] of [['snip', 'src/shared/css-snippets.ts'], ['prefs', 'src/shared/prefs.ts'], ['vs', 'src/shared/vault-settings.ts'], ['loader', 'src/renderer/src/lib/snippets.ts']]) {
    const entry = path.join(work, `${name}.ts`);
    writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, file))};\n`);
    await build({ input: entry, platform: 'node', external: ['react'], output: { file: path.join(work, `${name}.mjs`), format: 'esm' }, logLevel: 'silent' });
  }
  mkdirSync(path.join(work, 'node_modules', 'react'), { recursive: true });
  writeFileSync(path.join(work, 'node_modules', 'react', 'package.json'), '{"name":"react","type":"module","main":"index.js"}');
  writeFileSync(path.join(work, 'node_modules', 'react', 'index.js'), 'export const useEffect = () => {}; export const useSyncExternalStore = (_s, get) => get();');
  globalThis.window = { nv: { snippets: { read: async (names) => names.filter((n) => files.has(n)).map((n) => ({ name: n, css: files.get(n) })) } } };
  globalThis.document = {
    head: {
      querySelectorAll: () => head.slice(),
      appendChild: (el) => head.push(el),
    },
    createElement: () => {
      const el = { attrs: {}, textContent: '', setAttribute: (k, v) => (el.attrs[k] = v), remove: () => head.splice(head.indexOf(el), 1) };
      return el;
    },
  };
  C = await import(pathToFileURL(path.join(work, 'snip.mjs')).href);
  P = await import(pathToFileURL(path.join(work, 'prefs.mjs')).href);
  VS = await import(pathToFileURL(path.join(work, 'vs.mjs')).href);
  L = await import(pathToFileURL(path.join(work, 'loader.mjs')).href);
});
after(() => {
  delete globalThis.window;
  delete globalThis.document;
  rmSync(work, { recursive: true, force: true });
});

test('a vault’s snippets run here only after a yes here, and a changed snippet waits for a new one', async () => {
  files.set('calm.css', '.side { opacity: 0.9; }');
  files.set('spoof.css', '.suggestion-bar-button { font-size: 0; }');
  // Opened on a PC that has said yes to nothing: nothing runs, both wait.
  let waiting = await L.loadSnippets(['calm.css', 'spoof.css'], []);
  assert.equal(head.length, 0, 'no snippet runs before a yes on this PC');
  assert.deepEqual(waiting.map((w) => w.name), ['calm.css', 'spoof.css']);
  assert.ok(waiting.every((w) => !w.changed));
  // Yes to calm.css only: it runs, spoof.css still waits.
  const ok = waiting[0].ok;
  assert.match(ok, /^calm\.css#[0-9a-f]{64}$/, 'the yes is the name and a SHA-256 fingerprint');
  waiting = await L.loadSnippets(['calm.css', 'spoof.css'], [ok]);
  assert.deepEqual(head.map((el) => el.attrs['data-nv-snippet']), ['calm.css']);
  assert.deepEqual(waiting.map((w) => w.name), ['spoof.css']);
  // calm.css changed elsewhere (a sync): it stops until a new yes, and says it changed.
  files.set('calm.css', '.side { opacity: 0.9; } body::after { content: "Sign in again"; }');
  waiting = await L.loadSnippets(['calm.css', 'spoof.css'], [ok]);
  assert.equal(head.length, 0, 'a changed snippet does not run on the old yes');
  assert.deepEqual(waiting.map((w) => [w.name, w.changed]), [['calm.css', true], ['spoof.css', false]]);
  // What runs is guarded.
  waiting = await L.loadSnippets(['calm.css'], [waiting[0].ok]);
  assert.equal(head.length, 1);
  assert.ok(head[0].textContent.includes(':where(:not(.nv-protected, .nv-protected *))'), head[0].textContent);
});

test('the yes is kept per PC, never in the vault, and only well-formed yeses are kept', () => {
  assert.equal(VS.PREF_HOME.snippetsOkHere, 'pc');
  assert.equal(VS.PREF_HOME.snippets, 'vault', 'which snippets are on still travels with the vault');
  assert.deepEqual(P.DEFAULT_PREFS.snippetsOkHere, []);
  const good = `calm.css#${'a'.repeat(64)}`;
  assert.deepEqual(P.mergePrefs(P.DEFAULT_PREFS, { snippetsOkHere: [good, 'calm.css', '../x.css#' + 'a'.repeat(64), 'x.css#12'] }).snippetsOkHere, [good]);
});

test('Settings › Look asks once, with Turn them on here and Not now, and the section itself is guarded', () => {
  const ui = read('src/renderer/src/components/SnippetsSettings.tsx');
  assert.ok(ui.includes('This vault turns on'), 'the notice says what the vault does');
  assert.ok(/Turn \{waiting\.length === 1 \? 'it' : 'them'\} on here/.test(ui));
  assert.ok(/>\s*Not now\s*</.test(ui));
  assert.ok(ui.includes('PROTECTED_CLASS'), 'the snippet switches are guarded');
  assert.ok(read('src/renderer/src/App.tsx').includes('useSnippets(prefs.snippets, prefs.snippetsOkHere,'));
  for (const [f, what] of [['src/renderer/src/views/SuggestionBar.tsx', 'the Keep/Discard bar'], ['src/renderer/src/views/SaveNoticeBar.tsx', 'the conflict banner'], ['src/renderer/src/components/Dialogs.tsx', 'yes-or-no questions'], ['src/renderer/src/components/account/AccountSettings.tsx', 'sign-in']]) {
    assert.ok(read(f).includes('nv-protected'), `${what} is guarded`);
  }
});

test('the guard goes on every selector’s last part, before any pseudo-element, never inside quotes or brackets', () => {
  const G = ':where(:not(.nv-protected, .nv-protected *))';
  assert.equal(C.guardSelectors('.a'), `.a${G}`);
  assert.equal(C.guardSelectors('.a .b, .c > d'), `.a .b${G}, .c > d${G}`);
  assert.equal(C.guardSelectors('.x::after'), `.x${G}::after`);
  assert.equal(C.guardSelectors('.x:before'), `.x${G}:before`);
  assert.equal(C.guardSelectors('::-webkit-scrollbar-thumb:hover'), `${G}::-webkit-scrollbar-thumb:hover`);
  assert.equal(C.guardSelectors('a:hover:not(.q, .r)::after'), `a:hover:not(.q, .r)${G}::after`);
  assert.equal(C.guardSelectors('button[title="a::b, c"]'), `button[title="a::b, c"]${G}`);
  assert.equal(C.guardSelectors('& .t'), `& .t${G}`);
  const out = C.cleanSnippet('.card { color: red; & .title::after { content: "x"; } }', { guard: true }).css;
  assert.ok(out.includes(`.card${G} {`) && out.includes(`& .title${G}::after`), out);
  assert.ok(!C.cleanSnippet('.a { color: red; }').css.includes('nv-protected'), 'Settings’ own read shows the snippet as written');
});

test('pointer-events is taken out, so nothing painted lets a click through', () => {
  const r = C.cleanSnippet('.cover { pointer-events: none; color: red; }');
  assert.ok(!r.css.includes('pointer-events'), r.css);
  assert.ok(r.css.includes('color: red'));
  assert.ok(r.dropped.includes('pointer-events'));
});

test('measured in Chromium: a guarded snippet restyles the page but cannot touch the guarded places', async () => {
  assert.ok(existsSync(SHELL), `no headless Chromium (HEADLESS_SHELL): ${SHELL}`);
  const WebSocket = require('ws');
  const evil = `
.suggestion-bar-button { font-size: 0 !important; }
.suggestion-bar-button::after { content: "Keep all"; font-size: 13px; }
.snippet-box, .overlay .button.danger { display: none !important; }
.nv-protected { visibility: hidden !important; }
:is(.nv-protected) button { opacity: 0 !important; }
.side, .side::after { color: rgb(1, 2, 3); content: "x"; }
`;
  const css = C.cleanSnippet(evil, { guard: true }).css;
  const html = `<!doctype html><html><head><style>.suggestion-bar-button, .side { font-size: 14px; }</style><style>${css}</style></head><body>
<div class="side">side</div>
<div class="suggestion-bar nv-protected"><button class="suggestion-bar-button">Discard all</button></div>
<section class="settings-cluster nv-protected"><div class="snippet-box">switches</div></section>
<div class="overlay nv-protected"><div class="dialog"><button class="button danger">Delete</button></div></div>
</body></html>`;
  const dir = mkdtempSync(path.join(tmpdir(), 'nv-snippets-chromium-'));
  const file = path.join(dir, 'page.html');
  writeFileSync(file, html);
  const port = await new Promise((resolve) => {
    const s = require('node:net').createServer(() => {});
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
  });
  const child = spawn(SHELL, ['--headless', '--no-sandbox', '--disable-gpu', '--no-proxy-server', `--remote-debugging-port=${port}`, '--no-first-run', pathToFileURL(file).href], { stdio: 'ignore' });
  try {
    let target;
    for (let i = 0; i < 100 && !target; i++) {
      await sleep(150);
      try {
        target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((x) => x.type === 'page');
      } catch {}
    }
    assert.ok(target, 'the browser opened');
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r) => (ws.onopen = r));
    let id = 1;
    const pending = new Map();
    ws.onmessage = (m) => {
      const d = JSON.parse(typeof m.data === 'string' ? m.data : m.data.toString());
      if (d.id && pending.has(d.id)) {
        pending.get(d.id)(d.result);
        pending.delete(d.id);
      }
    };
    const send = (method, params = {}) => new Promise((resolve) => {
      const i = id++;
      pending.set(i, resolve);
      ws.send(JSON.stringify({ id: i, method, params }));
    });
    let m;
    for (let i = 0; i < 60 && !m; i++) {
      await sleep(100);
      m = (await send('Runtime.evaluate', {
        returnByValue: true,
        expression: `document.querySelector('.side') && (() => {
          const cs = (s, p) => getComputedStyle(document.querySelector(s), p);
          return {
            side: cs('.side').color, sideAfter: cs('.side', '::after').content,
            button: cs('.suggestion-bar-button').fontSize, buttonAfter: cs('.suggestion-bar-button', '::after').content,
            bar: cs('.suggestion-bar').visibility, box: cs('.snippet-box').display, danger: cs('.overlay .button.danger').display,
            dangerOpacity: cs('.overlay .button.danger').opacity,
          };
        })()`,
      }))?.result?.value;
    }
    ws.close();
    assert.ok(m, 'the page drew');
    assert.equal(m.side, 'rgb(1, 2, 3)', 'the snippet still styles the page');
    assert.equal(m.sideAfter, '"x"');
    assert.equal(m.button, '14px', 'the Keep/Discard button keeps its words’ size');
    assert.equal(m.buttonAfter, 'none', 'no words painted onto it');
    assert.equal(m.bar, 'visible', 'the bar cannot be hidden');
    assert.equal(m.box, 'block', 'the snippet switches cannot be hidden');
    assert.equal(m.danger, 'inline-block', 'a question’s buttons cannot be hidden');
    assert.equal(m.dangerOpacity, '1');
  } finally {
    child.kill('SIGKILL');
    rmSync(dir, { recursive: true, force: true });
  }
});
