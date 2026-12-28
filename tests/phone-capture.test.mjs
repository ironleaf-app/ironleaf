// node --test tests/phone-capture.test.mjs — Capture from your phone (3.1, 9 Dec 2026): which addresses count as the
// home network, the rate limit, what a capture may hold, the server (src/main/phone-capture.ts: off by default, the
// token, wrong links counted, notes and photos into the made-up Inbox, the page's locked-down headers) and the pairing
// QR code (src/shared/qr.ts), read back by an independent decoder written here from the standard.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

process.env.NO_PROXY = [...(process.env.NO_PROXY ? [process.env.NO_PROXY] : []), '127.0.0.1', 'localhost'].join(',');
process.env.no_proxy = process.env.NO_PROXY;

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-phone-'));
let M;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, ['src/main/phone-capture.ts', 'src/shared/phone-capture.ts', 'src/shared/qr.ts'].map((f) => `export * from ${JSON.stringify(path.join(root, f))};`).join('\n'));
  await build({ input: entry, platform: 'node', external: ['yaml', 'electron', /^node:/], output: { file: path.join(work, 'p.mjs'), format: 'esm' }, logLevel: 'silent' });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  try {
    symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml'), 'junction');
  } catch {}
  M = await import(pathToFileURL(path.join(work, 'p.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('only the home network: private ranges, link-local and this PC; never the internet or a carrier range', () => {
  for (const ip of ['10.1.2.3', '172.16.0.9', '172.31.255.1', '192.168.4.20', '127.0.0.1', '::1', '::ffff:192.168.1.9', 'fe80::1', 'fd12:3456::1', '169.254.3.3']) assert.equal(M.isLanAddress(ip), true, ip);
  for (const ip of ['8.8.8.8', '172.32.0.1', '100.64.0.1', '1.1.1.1', '2001:db8::1', '', null, 'not an ip', '192.168.1']) assert.equal(M.isLanAddress(ip), false, String(ip));
  assert.equal(M.isShareableLan('192.168.4.20'), true);
  assert.equal(M.isShareableLan('127.0.0.1'), false);
  // Wi-Fi first; container, VM and VPN adapters never offered.
  assert.deepEqual(M.rankLan([{ name: 'docker0', address: '172.17.0.1' }, { name: 'br-1a2b', address: '172.18.0.1' }, { name: 'eth0', address: '10.1.1.5' }, { name: 'wlan0', address: '192.168.4.20' }, { name: 'vEthernet (WSL)', address: '172.29.0.1' }, { name: 'tailscale0', address: '100.70.1.1' }]), ['192.168.4.20', '10.1.1.5']);
});

test('rate limit: so many a minute, and wrong links turn an address away', () => {
  const r = new M.RateLimit(3, 2);
  const t = 1_000_000;
  assert.equal(r.allow('a', t), true);
  assert.equal(r.allow('a', t + 1), true);
  assert.equal(r.allow('a', t + 2), true);
  assert.equal(r.allow('a', t + 3), false, 'the fourth in a minute waits');
  assert.equal(r.allow('a', t + 61_000), true, 'a minute later it goes again');
  r.wrong('b', t);
  r.wrong('b', t + 1);
  assert.equal(r.allow('b', t + 2), false, 'two wrong links: turned away');
  assert.equal(r.allow('b', t + 601_000), true, 'ten minutes later, allowed');
});

test('a capture is cleaned: a note or a task, no control characters, a size limit', () => {
  assert.deepEqual(M.cleanPhoneNote({ kind: 'task', text: '  Call the plumber Friday\r\n' }), { kind: 'task', text: 'Call the plumber Friday' });
  assert.deepEqual(M.cleanPhoneNote({ kind: 'weird', text: 'a\u0000b' }), { kind: 'note', text: 'ab' });
  assert.equal(M.cleanPhoneNote({ text: '   ' }), null);
  assert.equal(M.cleanPhoneNote('nope'), null);
  assert.equal(M.cleanPhoneNote({ text: 'x'.repeat(20000) }).text.length, M.PHONE_TEXT_MAX);
  assert.equal(M.tokenValid('abc'), false);
  assert.equal(M.tokenValid('A'.repeat(32)), true);
});

/** A PNG's first bytes (made-up picture). */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

test('the server: off by default, the link with its token, notes and photos into the Inbox, nothing else', async () => {
  const dataDir = mkdtempSync(path.join(work, 'data-'));
  const added = [];
  const photos = [];
  const pc = new M.PhoneCapture({ dataDir, bind: '127.0.0.1', addresses: () => ['127.0.0.1'], vaultName: () => 'Made-up vault', log: () => {}, add: async (n) => (added.push(n), 'Note in your Inbox.'), photo: async (b, ext, note) => (photos.push({ size: b.length, ext, note }), 'Photo in your Inbox.') });
  try {
    let s = await pc.start();
    assert.equal(s.on, false, 'off until switched on');
    assert.equal(s.listening, false);
    s = await pc.set(true);
    assert.equal(s.listening, true);
    assert.match(s.link, /^http:\/\/127\.0\.0\.1:\d+\/c\/[A-Za-z0-9_-]{30,}$/);
    const page = await fetch(s.link);
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.match(html, /Capture to Ironleaf/);
    assert.match(html, /Made-up vault/);
    const csp = page.headers.get('content-security-policy');
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /script-src 'nonce-/);
    assert.equal(page.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(page.headers.get('cache-control'), 'no-store');
    const nonce = /script-src 'nonce-([^']+)'/.exec(csp)[1];
    assert.ok(html.includes(`<script nonce="${nonce}">`), 'the page’s script runs under its nonce');

    const r = await fetch(`${s.link}/add`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'task', text: 'Buy milk tomorrow' }) });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).words, 'Note in your Inbox.');
    assert.deepEqual(added, [{ kind: 'task', text: 'Buy milk tomorrow' }]);

    const ph = await fetch(`${s.link}/photo`, { method: 'POST', headers: { 'content-type': 'image/png', 'x-note': encodeURIComponent('The fence post') }, body: PNG });
    assert.equal(ph.status, 200);
    assert.deepEqual(photos, [{ size: PNG.length, ext: 'png', note: 'The fence post' }]);
    const notPhoto = await fetch(`${s.link}/photo`, { method: 'POST', headers: { 'content-type': 'image/png' }, body: Buffer.from('<script>no</script>') });
    assert.equal(notPhoto.status, 415);

    // Another site can't post (it would need the link too); an empty note is refused.
    const cross = await fetch(`${s.link}/add`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://evil.invalid' }, body: JSON.stringify({ text: 'x' }) });
    assert.equal(cross.status, 403);
    assert.equal((await fetch(`${s.link}/add`, { method: 'POST', body: '{"text":""}' })).status, 400);
    assert.equal(added.length, 1);

    // A wrong link answers "not found", and a new link retires the old one.
    const base = s.link.replace(/\/c\/.*$/, '');
    assert.equal((await fetch(`${base}/c/${'x'.repeat(32)}`)).status, 404);
    assert.equal((await fetch(`${base}/`)).status, 404);
    const old = s.link;
    s = await pc.renew();
    assert.notEqual(s.link, old);
    assert.equal((await fetch(old)).status, 404);
    assert.equal((await fetch(s.link)).status, 200);

    s = await pc.set(false);
    assert.equal(s.listening, false);
    await assert.rejects(fetch(old), 'nothing listens once off');
  } finally {
    await pc.stop();
  }
});

test('wrong links from one address are turned away after eight tries', async () => {
  const dataDir = mkdtempSync(path.join(work, 'data-'));
  const pc = new M.PhoneCapture({ dataDir, bind: '127.0.0.1', addresses: () => ['127.0.0.1'], vaultName: () => null, log: () => {}, add: async () => 'ok', photo: async () => 'ok' });
  try {
    const s = await pc.set(true);
    const base = s.link.replace(/\/c\/.*$/, '');
    for (let i = 0; i < 8; i++) assert.equal((await fetch(`${base}/c/guess${i}${'y'.repeat(25)}`)).status, 404);
    assert.equal((await fetch(s.link)).status, 429, 'even the right link waits now');
  } finally {
    await pc.stop();
  }
});

// ── The QR code, read back independently ────────────────────────────────────────────────────────────────────────

const EXP = [];
const LOG = [];
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
}
const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);
const BLOCKS = { 1: [1, 10], 2: [1, 16], 3: [1, 26], 4: [2, 18], 5: [2, 24], 6: [4, 16], 7: [4, 18] };

/** Reads a level-M code: format bits (checked against every valid word), unmask, the zig-zag, de-interleave, RS
 *  syndromes all zero, then the byte-mode text. */
function decode(m) {
  const n = m.length;
  const ver = (n - 17) / 4;
  // Format: the 15 bits around the top-left finder.
  let f = 0;
  const fbits = [];
  for (let i = 0; i <= 5; i++) fbits.push(m[i][8]);
  fbits.push(m[7][8], m[8][8], m[8][7]);
  for (let i = 9; i < 15; i++) fbits.push(m[8][14 - i]);
  fbits.forEach((b, i) => (f |= (b ? 1 : 0) << i));
  let best = null;
  for (let data = 0; data < 32; data++) {
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const word = ((data << 10) | rem) ^ 0x5412;
    const dist = [...(word ^ f).toString(2)].filter((c) => c === '1').length;
    if (!best || dist < best.dist) best = { data, dist };
  }
  assert.equal(best.dist, 0, 'format bits are a valid word');
  assert.equal(best.data >> 3, 0, 'level M');
  const mask = best.data & 7;
  // Which modules are patterns (not data).
  const fixed = Array.from({ length: n }, () => new Array(n).fill(false));
  const mark = (x, y, w, h) => {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) if (xx >= 0 && yy >= 0 && xx < n && yy < n) fixed[yy][xx] = true;
  };
  mark(0, 0, 9, 9);
  mark(n - 8, 0, 8, 9);
  mark(0, n - 8, 9, 8);
  mark(6, 0, 1, n);
  mark(0, 6, n, 1);
  if (ver >= 2) {
    const k = Math.floor(ver / 7) + 2;
    const step = Math.ceil((ver * 4 + 4) / (k * 2 - 2)) * 2;
    const pos = [6];
    for (let p = n - 7; pos.length < k; p -= step) pos.splice(1, 0, p);
    for (const a of pos) for (const b of pos) if (!((a === 6 && b === 6) || (a === 6 && b === pos.at(-1)) || (a === pos.at(-1) && b === 6))) mark(a - 2, b - 2, 5, 5);
  }
  if (ver >= 7) {
    mark(n - 11, 0, 3, 6);
    mark(0, n - 11, 6, 3);
  }
  const masks = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0, (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0];
  const bits = [];
  let upward = true;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < n; v++) {
      const y = upward ? n - 1 - v : v;
      for (const x of [right, right - 1]) if (!fixed[y][x]) bits.push(m[y][x] !== masks[mask](x, y));
    }
    upward = !upward;
  }
  const words = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) words.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | (b ? 1 : 0), 0));
  const [blocks, ecc] = BLOCKS[ver];
  const total = words.length;
  const shortLen = Math.floor(total / blocks);
  const shortCount = blocks - (total % blocks);
  const lens = Array.from({ length: blocks }, (_, i) => shortLen - ecc + (i < shortCount ? 0 : 1));
  const data = lens.map(() => []);
  let k = 0;
  for (let i = 0; i < Math.max(...lens); i++) for (let b = 0; b < blocks; b++) if (i < lens[b]) data[b].push(words[k++]);
  const eccs = lens.map(() => []);
  for (let i = 0; i < ecc; i++) for (let b = 0; b < blocks; b++) eccs[b].push(words[k++]);
  // Each block's codeword polynomial is zero at α^0 … α^(ecc−1).
  for (let b = 0; b < blocks; b++) {
    const cw = [...data[b], ...eccs[b]];
    for (let i = 0; i < ecc; i++) {
      let s = 0;
      for (const c of cw) s = mul(s, EXP[i]) ^ c;
      assert.equal(s, 0, `block ${b}: syndrome ${i} is zero`);
    }
  }
  const all = data.flat();
  const stream = all.flatMap((w) => [7, 6, 5, 4, 3, 2, 1, 0].map((i) => (w >> i) & 1));
  const read = (at, len) => stream.slice(at, at + len).reduce((a, b) => (a << 1) | b, 0);
  assert.equal(read(0, 4), 0b0100, 'byte mode');
  const count = read(4, 8);
  const out = [];
  for (let i = 0; i < count; i++) out.push(read(12 + i * 8, 8));
  return { text: new TextDecoder().decode(Uint8Array.from(out)), mask, ver };
}

test('the pairing QR code reads back: every mask, several sizes', () => {
  const links = ['http://192.168.1.23:48620/c/' + 'Ab9_-x'.repeat(5) + 'Zq', 'hello', 'http://10.0.0.7:48620/c/' + 'k'.repeat(64)];
  for (const link of links) {
    for (let mask = 0; mask < 8; mask++) {
      const got = decode(M.qrMatrix(link, { mask }));
      assert.equal(got.text, link);
      assert.equal(got.mask, mask);
    }
    const chosen = decode(M.qrMatrix(link));
    assert.equal(chosen.text, link, 'the chosen mask reads too');
  }
  assert.equal(M.qrMatrix('hello').length, 21, 'short text: version 1');
  assert.ok(M.qrMatrix('x'.repeat(100)).length >= 41, 'longer text: a larger version');
  assert.throws(() => M.qrMatrix('x'.repeat(400)), /too long/);
  assert.match(M.qrPath([[true, true, false], [false, true, false], [false, false, false]], 4), /^M4 4h2v1h-2zM5 5h1v1h-1z$/);
});
