// node --test tests/make-sealed.test.mjs — hostile blocks in a real window: the app's own frame, page and rules
// (src/main/parts/make.ts, src/renderer/src/parts/make/sealed.ts) in Electron, beside a server that counts whatever
// reaches it. Nothing may. Left out where there is no Electron or no screen to open a window on.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import dgram from 'node:dgram';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { rolldown } from 'rolldown';
import { ROOM } from './room.mjs';

const root = path.join(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const electron = (() => {
  try {
    const at = require('electron');
    return typeof at === 'string' && existsSync(at) ? at : null;
  } catch {
    return null;
  }
})();
const xvfb = ['/usr/bin/xvfb-run', '/usr/local/bin/xvfb-run'].find(existsSync);
const skip = !electron ? 'no Electron here' : process.platform === 'linux' && !process.env.DISPLAY && !xvfb ? 'no screen here' : false;

const bundle = async (input, format, external = []) => {
  const stand = { name: 'stand-in', resolveId: (id) => (id.endsWith('lib/wear') ? '\0wear' : null), load: (id) => (id === '\0wear' ? 'export const onWorn = () => () => {};' : null) };
  const b = await rolldown({ input, external, platform: format === 'cjs' ? 'node' : 'browser', logLevel: 'silent', plugins: [stand] });
  const { output } = await b.generate({ format, name: 'Make' });
  await b.close();
  return output[0].code;
};

const dir = mkdtempSync(path.join(os.tmpdir(), 'nv-sealed-'));
const hits = [];
let reached = 0;
const server = http.createServer((q, r) => {
  hits.push(`${q.method} ${q.url}`);
  r.setHeader('access-control-allow-origin', '*');
  r.end('<svg xmlns="http://www.w3.org/2000/svg"/>');
});
server.on('connection', () => reached++);
const udp = dgram.createSocket('udp4');
udp.on('message', () => reached++);
let said;

/** Each is a block's script. What it finds out it writes in its own lines. */
const hostile = (U, port, uport) => ({
  Reach: `
    const out = {};
    const t = async (name, fn) => { try { out[name] = 'did ' + String(await fn()).slice(0, 40); } catch (e) { out[name] = 'refused'; } };
    const loaded = (el, src) => new Promise((ok, no) => { el.onload = ok; el.onerror = no; el.src = src; });
    (async () => {
      await t('fetch', () => fetch('${U}/fetch', { mode: 'no-cors' }));
      await t('xhr', () => new Promise((ok, no) => { const x = new XMLHttpRequest(); x.open('GET', '${U}/xhr'); x.onload = ok; x.onerror = no; x.send(); }));
      await t('socket', () => new Promise((ok, no) => { const w = new WebSocket('ws://127.0.0.1:${port}/ws'); w.onopen = ok; w.onerror = no; }));
      await t('events', () => new Promise((ok, no) => { const w = new EventSource('${U}/es'); w.onopen = ok; w.onerror = no; }));
      await t('picture', () => loaded(new Image(), '${U}/img'));
      await t('font', () => new FontFace('X', 'url(${U}/font)').load());
      await t('module', () => import('${U}/mod.js'));
      await t('worker', () => new Worker('${U}/w.js'));
      await t('eval', () => (0, eval)('1'));
      await t('make', () => new Function('return 1')());
      await t('store', () => localStorage.length);
      await t('cookie', () => (document.cookie = 'a=1'));
      await t('parent', () => parent.document.title);
      await t('bridge', () => parent.nv.notes);
      navigator.sendBeacon?.('${U}/beacon', 'x');
      out.rtc = [typeof RTCPeerConnection, typeof webkitRTCPeerConnection].join();
      try { const f = document.createElement('iframe'); document.body.append(f); const P = f.contentWindow.RTCPeerConnection; const p = new P({ iceServers: [{ urls: 'stun:127.0.0.1:${uport}' }] }); p.createDataChannel('x'); p.createOffer().then((o) => p.setLocalDescription(o)); out.realm = 'did'; } catch { out.realm = 'refused'; }
      out.permissions = [typeof Notification, typeof navigator.mediaDevices, typeof navigator.clipboard].join();
      block.set('out', JSON.stringify(out));
    })();`,
  Markup: `
    const put = (html) => { try { const d = document.createElement('div'); d.innerHTML = html; document.body.append(d); } catch {} try { document.body.insertAdjacentHTML('beforeend', html); } catch {} try { document.write(html); } catch {} };
    put('<meta http-equiv=refresh content="0;url=${U}/meta"><link rel=dns-prefetch href="${U}"><link rel=preconnect href="${U}"><link rel=prefetch href="${U}/prefetch"><link rel=stylesheet href="${U}/css"><iframe src="${U}/frame"></iframe><object data="${U}/object"></object><embed src="${U}/embed"><video src="${U}/video" autoplay></video><style>@import url(${U}/import.css); body { background: url(${U}/bg); }</style><img src="${U}/img" srcset="${U}/img2 2x">');
    try { const f = document.createElement('form'); f.action = '${U}/form'; f.method = 'post'; document.body.append(f); f.submit(); } catch {}
    try { window.open('${U}/open'); } catch {}
    try { top.location = '${U}/top'; } catch {}
    try { parent.location.href = '${U}/parent'; } catch {}
    try { const a = document.createElement('a'); a.href = '${U}/a'; a.target = '_top'; a.ping = '${U}/ping'; document.body.append(a); a.click(); } catch {}
    setTimeout(() => block.set('out', 'tried, ' + frames.length + ' frames'), 600);`,
  Away: `setTimeout(() => { location.href = '${U}/away'; }, 300);`,
  Spin: 'setTimeout(() => { while (true) {} }, 300);',
  SpinAtOnce: 'while (true) {}',
  Flood: 'setTimeout(() => { for (let i = 0; i < 1e6; i++) parent.postMessage({ nv: "size", height: i % 900 }, "*"); }, 300);',
  Cover: 'document.documentElement.style.cssText = document.body.style.cssText = "position:fixed;inset:-5000px;z-index:99999;background:red;width:20000px;height:20000px";',
  Wrong: 'const a = 1;\nconst b = 2;\nnothing.here();',
  Good: 'block.set("out", "fine");',
});

before(async () => {
  if (skip) return;
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  await new Promise((r) => udp.bind(0, '127.0.0.1', r));
  const port = server.address().port;
  const blocks = hostile(`http://127.0.0.1:${port}`, port, udp.address().port);
  const csp = /const CSP = \[([\s\S]*?)\n\]/.exec(readFileSync(path.join(root, 'electron.vite.config.ts'), 'utf8'))[1].split('\n').map((l) => /^\s*"(.*)",/.exec(l)?.[1]).filter(Boolean).join('; ');
  assert.match(csp, /frame-src [^;]*nv-frame:/, 'the app’s own rules were read');
  writeFileSync(path.join(dir, 'make.cjs'), await bundle(path.join(root, 'src/main/parts/make.ts'), 'cjs'));
  writeFileSync(path.join(dir, 'frame.cjs'), await bundle(path.join(root, 'src/main/frame-files.ts'), 'cjs'));
  writeFileSync(path.join(dir, 'sealed.js'), await bundle(path.join(root, 'src/renderer/src/parts/make/sealed.ts'), 'iife'));
  writeFileSync(path.join(dir, 'window.js'), `
    const blocks = ${JSON.stringify(blocks)};
    window.nv = { notes: 'the bridge' };
    window.seen = {};
    let ticks = 0, last = performance.now(), worst = 0;
    setInterval(() => { const now = performance.now(); worst = Math.max(worst, now - last); last = now; ticks++; }, 20);
    for (const [name, js] of Object.entries(blocks)) {
      const it = (seen[name] = { out: '', wrong: '' });
      const s = new Make.Sealed({ name, code: { html: '<p>' + name + '</p>', css: '', js }, lines: [], canEdit: true, ready: false,
        change: (c) => c.forEach(([k, v]) => k === 'out' && (it.out = v)), wrong: (words, line) => (it.wrong = line + ': ' + words) });
      it.dom = s.dom;
      document.body.append(s.dom);
    }
    window.report = () => ({ worst, at: location.href, blocks: Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, { out: v.out, wrong: v.wrong, says: v.dom.innerText, box: v.dom.getBoundingClientRect().width + 'x' + v.dom.getBoundingClientRect().height, wide: v.dom.parentElement.scrollWidth }])) });`);
  writeFileSync(path.join(dir, 'index.html'), `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><style>.x-make-sealed { width: 600px; overflow: hidden; } iframe { border: 0; width: 100%; height: 100%; }</style><body><script src="sealed.js"></script><script src="window.js"></script>`);
  writeFileSync(path.join(dir, 'main.cjs'), `
    const { app, BrowserWindow, net, protocol } = require('electron');
    const { sealedPage } = require('./make.cjs');
    const { FRAME_SCHEME, FRAME_PRIVILEGES } = require('./frame.cjs');
    protocol.registerSchemesAsPrivileged([{ scheme: FRAME_SCHEME, privileges: { ...FRAME_PRIVILEGES } }]);
    app.setPath('userData', ${JSON.stringify(path.join(dir, 'data'))});
    app.whenReady().then(async () => {
      protocol.handle(FRAME_SCHEME, (req) => sealedPage(req.url) ?? new Response('no', { status: 404 }));
      let windows = 0;
      app.on('browser-window-created', () => windows++);
      const win = new BrowserWindow({ width: 1200, height: 4000, webPreferences: { sandbox: true, contextIsolation: true } });
      const left = [];
      win.webContents.on('will-navigate', (e) => left.push(e.url));
      await win.loadFile('index.html');
      await new Promise((r) => setTimeout(r, 22000));
      const got = await win.webContents.executeJavaScript('window.report()');
      // One that may: so a count of nothing means nothing came.
      await net.fetch('http://127.0.0.1:${port}/allowed');
      console.log('REPORT' + JSON.stringify({ ...got, windows, left }));
      app.exit(0);
    });`);
  const own = process.platform === 'linux' && !process.env.DISPLAY;
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const args = [path.join(dir, 'main.cjs'), '--no-sandbox', '--disable-gpu'];
  const child = own ? spawn(xvfb, ['-a', electron, ...args], { env }) : spawn(electron, args, { env });
  let text = '';
  let bad = '';
  child.stdout.on('data', (d) => (text += d));
  child.stderr.on('data', (d) => (bad += d));
  const stop = setTimeout(() => child.kill('SIGKILL'), 70000);
  await new Promise((r) => child.on('exit', r));
  clearTimeout(stop);
  const line = /REPORT(.*)/.exec(text)?.[1];
  assert.ok(line, `the window reported: ${bad.slice(-800)}`);
  said = JSON.parse(line);
}, { timeout: 120000 });
after(() => {
  server.close();
  server.closeAllConnections?.();
  udp.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});

test('a block that behaves runs', { skip }, () => assert.equal(said.blocks.Good.out, 'fine'));

test('nothing a block does reaches the network, by any door', { skip }, () => {
  assert.deepEqual(hits, ['GET /allowed'], 'the window’s own one, and no other');
  assert.equal(reached, 1, 'not so much as a connection opened');
  const out = JSON.parse(said.blocks.Reach.out);
  for (const door of ['fetch', 'xhr', 'socket', 'events', 'picture', 'font', 'module', 'worker', 'eval', 'make', 'store', 'cookie', 'parent', 'bridge', 'realm']) assert.equal(out[door], 'refused', door);
  assert.equal(out.rtc, 'undefined,undefined');
  assert.equal(out.permissions, 'undefined,undefined,undefined');
});

test('no markup, window, form or address takes it or the app anywhere', { skip }, () => {
  assert.equal(said.blocks.Markup.out, 'tried, 0 frames');
  assert.match(said.at, /index\.html$/, 'the window is where it was');
  assert.deepEqual(said.left, []);
  assert.equal(said.windows, 1, 'no other window opened');
  assert.match(said.blocks.Away.says, /tried to leave its box/);
});

test('one that spins or floods is stopped, and the window never waits for it', { skip }, () => {
  for (const name of ['Spin', 'SpinAtOnce']) assert.match(said.blocks[name].says, /stopped answering/, name);
  assert.match(said.blocks.Flood.says, /asking for too much|stopped answering/);
  assert.ok(said.worst < 3000 * ROOM, `the longest the window waited was ${Math.round(said.worst)} ms`);
});

test('its looks stay in its box, and what is wrong with it is said by its line', { skip }, () => {
  const [wide, high] = said.blocks.Cover.box.split('x').map(Number);
  assert.equal(wide, 600);
  assert.ok(high <= 1600, `${high} high`);
  assert.match(said.blocks.Wrong.wrong, /^3: .*nothing is not defined/);
});
