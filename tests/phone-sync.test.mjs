// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/phone-sync.test.mjs — the phone app's end-to-end encryption and sync (phone/src/sync/): byte-for-byte
// parity with the PC's sealing (src/main/sync/crypto.ts) in both directions, the key envelope opened on the phone with
// the passphrase or the recovery key, and a PC and a phone syncing a made-up vault through the in-memory server with
// the real one's rules: the phone reads the PC's notes, ticks a task and captures into the Inbox (offline first, sent
// when back), a tick made against an older version lands on the newer one, a photo goes up in chunks, and a tampered
// change is refused.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

process.env.TZ = 'Australia/Melbourne';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-phone-sync-'));
let S; // the PC's
let P; // the phone's
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const pcEntry = path.join(work, 'pc.ts');
  writeFileSync(pcEntry, ['crypto.ts', 'protocol.ts', 'local.ts', 'engine.ts', 'memory-api.ts'].map((f) => `export * from ${JSON.stringify(path.join(root, 'src/main/sync', f))};`).join('\n'));
  await build({ input: pcEntry, platform: 'node', output: { file: path.join(work, 'pc.mjs'), format: 'esm' }, logLevel: 'silent' });
  const phoneEntry = path.join(work, 'phone.ts');
  writeFileSync(phoneEntry, ['crypto.ts', 'engine.ts', 'store.ts', 'bytes.ts', 'ops.ts'].map((f) => `export * from ${JSON.stringify(path.join(root, 'phone/src/sync', f))};`).join('\n'));
  await build({ input: phoneEntry, platform: 'node', external: ['yaml'], output: { file: path.join(work, 'phone.mjs'), format: 'esm' }, logLevel: 'silent' });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  try {
    (await import('node:fs')).symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml'), 'junction');
  } catch {}
  S = await import(pathToFileURL(path.join(work, 'pc.mjs')).href);
  P = await import(pathToFileURL(path.join(work, 'phone.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const FAST = { N: 1 << 14, r: 8, p: 1 };
const key = (b) => Buffer.alloc(32, b);
const u8 = (b) => new Uint8Array(b);

test('sealing: what the PC seals the phone opens, and the other way round; the wrong place is refused on both', async () => {
  const k = key(7);
  const aad = 'ironleaf-sync/chunk/v1|f-1|0';
  const fromPc = S.seal(k, Buffer.from('Morning tea at 10'), aad);
  assert.equal(Buffer.from(await P.open(u8(k), u8(fromPc), aad)).toString(), 'Morning tea at 10');
  await assert.rejects(P.open(u8(k), u8(fromPc), 'ironleaf-sync/chunk/v1|f-1|1'), P.Tampered);
  const fromPhone = await P.seal(u8(k), new TextEncoder().encode('Ring the plumber'), aad);
  assert.equal(fromPhone[0], 1, 'the same version byte');
  assert.equal(fromPhone.length, 'Ring the plumber'.length + 29, 'version, nonce and tag');
  assert.equal(S.open(k, Buffer.from(fromPhone), aad).toString(), 'Ring the plumber');
  assert.throws(() => S.open(k, Buffer.from(fromPhone), 'ironleaf-sync/meta/v1|x|y'), S.Tampered);
  // A fixed nonce seals to the same bytes on both (resume depends on it).
  const nonce = Buffer.alloc(12, 3);
  assert.deepEqual(Buffer.from(await P.seal(u8(k), u8(Buffer.from('same')), aad, u8(nonce))), S.seal(k, Buffer.from('same'), aad, nonce));
});

test('vault keys: slots, file keys, change metadata, chunks and device names agree between PC and phone', async () => {
  const vk = key(9);
  const pc = new S.VaultKeys(vk, 'vault-1');
  const ph = await P.VaultKeys.make(u8(vk), 'vault-1');
  for (const rel of ['Inbox.md', 'Projects/Harbour Lane/Plan.md', 'Café notes/Ünïcode.md', 'MEETINGS/Weekly.MD']) assert.equal(await ph.slot(rel), pc.slot(rel), rel);
  assert.deepEqual(Buffer.from(ph.meta), pc.meta);
  assert.deepEqual(Buffer.from(await ph.fileKey('file-abc')), pc.fileKey('file-abc'));
  const slot = pc.slot('Inbox.md');
  const meta = { v: 1, id: 'file-abc', path: 'Inbox.md', sha: 'a'.repeat(64), size: 3, mtime: 1, chunks: [], by: 'dev' };
  assert.deepEqual(await ph.openMeta(slot, pc.sealMeta(slot, meta)), meta);
  assert.deepEqual(pc.openMeta(slot, await ph.sealMeta(slot, meta)), meta);
  await assert.rejects(ph.openMeta(pc.slot('Other.md'), pc.sealMeta(slot, meta)), P.Tampered, 'metadata moved to another slot');
  const fk = pc.fileKey('file-abc');
  const chunk = pc.sealChunk(fk, 'file-abc', 2, Buffer.from('chunk two'));
  assert.equal(Buffer.from(await ph.openChunk(await ph.fileKey('file-abc'), 'file-abc', 2, u8(chunk))).toString(), 'chunk two');
  const back = await ph.sealChunk(await ph.fileKey('file-abc'), 'file-abc', 0, u8(Buffer.from('from the phone')));
  assert.equal(pc.openChunk(fk, 'file-abc', 0, Buffer.from(back)).toString(), 'from the phone');
  assert.equal(await ph.openDeviceName('d1', pc.sealDeviceName('d1', 'Front desk')), 'Front desk');
  assert.equal(pc.openDeviceName('d2', await ph.sealDeviceName('d2', 'Phone')), 'Phone');
  assert.equal(await ph.openDeviceName('d3', pc.sealDeviceName('d1', 'Front desk')), 'Unknown PC');
  assert.equal(await P.sha256hex(u8(Buffer.from('x'))), S.sha256hex(Buffer.from('x')));
});

test('the envelope: the phone opens a PC-made vault with its passphrase or recovery key, never a wrong one', async () => {
  const { vaultKey, envelope, recovery } = await S.createEnvelope('correct horse battery', FAST);
  const e = P.parseEnvelope(JSON.stringify(envelope));
  assert.deepEqual(Buffer.from(await P.openWithPassphrase(e, 'correct horse battery')), vaultKey);
  await assert.rejects(P.openWithPassphrase(e, 'correct horse batter'), P.WrongKey);
  assert.ok(P.looksLikeRecovery(recovery));
  assert.ok(!P.looksLikeRecovery('correct horse battery'));
  assert.deepEqual(Buffer.from(await P.openWithRecovery(e, recovery.toLowerCase().replace(/-/g, ' '))), vaultKey);
  await assert.rejects(P.openWithRecovery(e, recovery.replace(/^./, (c) => (c === 'B' ? 'C' : 'B'))), P.WrongKey);
  assert.equal(P.recoveryWords(P.parseRecovery(recovery)), recovery);
  // The passphrase is NFC-normalised on both sides.
  const { vaultKey: vk2, envelope: e2 } = await S.createEnvelope('café au lait please', FAST);
  assert.deepEqual(Buffer.from(await P.openWithPassphrase(P.parseEnvelope(JSON.stringify(e2)), 'café au lait please')), vk2);
  assert.throws(() => P.parseEnvelope(JSON.stringify({ v: 1, kind: 'team', epoch: 1, name: 'x', history: [] })), /phone opens your own sync vault/);
});

// ── A PC and a phone on one vault ───────────────────────────────────────────────────────────────────────────────────

function pc(server, keys, name) {
  const dir = mkdtempSync(path.join(work, `${name}-`));
  const engine = new S.SyncEngine({
    api: server.api(),
    keys,
    root: dir,
    device: { id: `dev-${name}`, name },
    writer: new S.FsWriter(dir, { deviceName: name, trash: async (abs) => rmSync(abs), now: () => Date.UTC(2026, 11, 14, 1, 0) }),
    store: new S.FileStateStore(path.join(dir, `..`, `state-${path.basename(dir)}.json`)),
    excluded: () => [],
    log: () => {},
  });
  const file = (rel) => path.join(dir, ...rel.split('/'));
  return { dir, engine, file, write: (rel, data) => (mkdirSync(path.dirname(file(rel)), { recursive: true }), writeFileSync(file(rel), data)), read: (rel) => readFileSync(file(rel), 'utf8') };
}

/** An API whose calls fail while `offline` is set (no signal on the train). */
function flaky(api) {
  const state = { offline: false };
  const wrapped = {};
  for (const k of Object.keys(api)) wrapped[k] = (...a) => (state.offline ? Promise.reject(new TypeError('fetch failed')) : api[k](...a));
  return { api: wrapped, state };
}

async function setup() {
  const server = new S.MemoryServer();
  const { vaultKey, envelope } = await S.createEnvelope('correct horse battery', FAST);
  const { id } = await server.api().createVault(JSON.stringify(envelope));
  const desk = pc(server, new S.VaultKeys(vaultKey, id), 'DESK');
  // The phone joins as a new PC does: the envelope from the server, opened with the passphrase.
  const info = await server.api().vault(id);
  const vk = await P.openWithPassphrase(P.parseEnvelope(info.envelope), 'correct horse battery');
  const keys = await P.VaultKeys.make(vk, id);
  const net = flaky(server.api());
  const store = new P.MemoryStore();
  await net.api.addDevice(id, 'phone-test-1', await keys.sealDeviceName('phone-test-1', 'Phone'));
  const phone = new P.PhoneSync({ api: net.api, keys, store, device: 'phone-test-1', now: () => Date.UTC(2026, 11, 14, 2, 0) });
  return { server, id, desk, phone, net, store, keys };
}

test('a phone reads the PC’s notes, ticks a task and captures into the Inbox, and the PC gets both', async () => {
  const { desk, phone, server, id } = await setup();
  desk.write('Inbox.md', '# Inbox\n\n## Captured\n\n- 09:00 Order more flour\n');
  desk.write('Projects/Harbour Lane/Plan.md', '---\ntype: project\n---\n# Plan\n\n- [ ] Book the electrician — by 14 Dec 2026\n- [ ] Send the quote\n');
  desk.write('Projects/Harbour Lane/Files/site.png', Buffer.alloc(5000, 1));
  await desk.engine.sync();
  const r = await phone.sync();
  assert.ok(r.pulled >= 3);
  assert.match(await phone.text('Projects/Harbour Lane/Plan.md'), /Book the electrician/);
  assert.equal(phone.files().length, 3);
  assert.equal(server.vaults.get(id).devices.has('phone-test-1'), true);
  // Notes came down for reading offline; the picture waits until it's opened.
  const planEntry = phone.entry('Projects/Harbour Lane/Plan.md');
  assert.ok(await phone['d'].store.content(planEntry.slot, planEntry.sha));
  const pic = phone.entry('Projects/Harbour Lane/Files/site.png');
  assert.equal(await phone['d'].store.content(pic.slot, pic.sha), undefined);
  assert.equal((await phone.read('Projects/Harbour Lane/Files/site.png')).length, 5000);

  await phone.tick('Projects/Harbour Lane/Plan.md', 5, 'Book the electrician — by 14 Dec 2026', true);
  await phone.append('Inbox.md', ['- 11:30 Call the landlord about the lease']);
  assert.match(await phone.text('Projects/Harbour Lane/Plan.md'), /- \[x\] Book the electrician/, 'shown ticked at once');
  const sent = await phone.sync();
  assert.equal(sent.sent, 2);
  assert.equal(sent.waiting, 0);
  await desk.engine.sync();
  assert.match(desk.read('Projects/Harbour Lane/Plan.md'), /- \[x\] Book the electrician — by 14 Dec 2026\n- \[ \] Send the quote/);
  assert.match(desk.read('Inbox.md'), /- 09:00 Order more flour\n- 11:30 Call the landlord about the lease\n/);
});

test('offline: changes queue on the phone and go when the signal is back, on top of what the PC did meanwhile', async () => {
  const { desk, phone, net } = await setup();
  desk.write('Inbox.md', '# Inbox\n\n## Captured\n\n- 09:00 First\n');
  desk.write('Daily/2026-12-14.md', '# Monday\n\n- [ ] Water the plants\n- [ ] Pay the gas bill\n');
  await desk.engine.sync();
  await phone.sync();
  net.state.offline = true;
  await phone.tick('Daily/2026-12-14.md', 3, 'Pay the gas bill', true);
  await phone.append('Inbox.md', ['- 12:00 Typed on the train']);
  const photo = await phone.create('Inbox Files/Phone photo 2026-12-14 1200.jpg', new Uint8Array(4.5 * 1024 * 1024).fill(9));
  await assert.rejects(phone.sync(), /fetch failed/);
  assert.equal(phone.pending(), 3, 'all three kept');
  // Meanwhile the PC added a line above the task and another capture.
  desk.write('Daily/2026-12-14.md', '# Monday\n\nA busy day.\n\n- [ ] Water the plants\n- [ ] Pay the gas bill\n');
  desk.write('Inbox.md', '# Inbox\n\n## Captured\n\n- 09:00 First\n- 10:00 From the desk\n');
  await desk.engine.sync();
  net.state.offline = false;
  const r = await phone.sync();
  assert.equal(r.sent, 3);
  assert.deepEqual(r.dropped, []);
  await desk.engine.sync();
  assert.equal(desk.read('Daily/2026-12-14.md'), '# Monday\n\nA busy day.\n\n- [ ] Water the plants\n- [x] Pay the gas bill\n');
  assert.match(desk.read('Inbox.md'), /- 10:00 From the desk\n- 12:00 Typed on the train\n/);
  assert.equal(readFileSync(desk.file(photo)).length, 4.5 * 1024 * 1024, 'the photo came through in two chunks');
});

test('an interrupted photo upload resumes with the chunks already sent; a taken name gets the next free one', async () => {
  const { desk, phone, server } = await setup();
  await desk.engine.sync();
  const big = new Uint8Array(9 * 1024 * 1024).map((_, i) => i % 251);
  const name = await phone.create('Inbox Files/Scan.pdf', big);
  server.failPuts = 0;
  // The second chunk fails: the first stays on the server.
  let puts = 0;
  const realPut = phone['d'].api.putBlob;
  phone['d'].api.putBlob = async (...a) => {
    if (++puts === 2) throw new TypeError('fetch failed');
    return realPut(...a);
  };
  await assert.rejects(phone.sync());
  phone['d'].api.putBlob = realPut;
  // The PC made a file of the same name meanwhile.
  desk.write('Inbox Files/Scan.pdf', 'the desk’s own scan');
  await desk.engine.sync();
  const before = server.puts;
  await phone.sync();
  assert.equal(server.puts - before, 2, 'only the chunks not already there were sent again');
  await desk.engine.sync();
  assert.equal(desk.read('Inbox Files/Scan.pdf'), 'the desk’s own scan');
  assert.equal(createHash('sha256').update(readFileSync(desk.file('Inbox Files/Scan 2.pdf'))).digest('hex'), createHash('sha256').update(big).digest('hex'));
  assert.equal(name, 'Inbox Files/Scan.pdf');
});

test('a tick on a task the PC changed meanwhile is dropped with a reason, never put on another line', async () => {
  const { desk, phone } = await setup();
  desk.write('Tasks.md', '- [ ] Ring the bank\n');
  await desk.engine.sync();
  await phone.sync();
  await phone.tick('Tasks.md', 0, 'Ring the bank', true);
  desk.write('Tasks.md', '- [ ] Ring the bank about the loan\n');
  await desk.engine.sync();
  const r = await phone.sync();
  assert.equal(r.dropped.length, 1);
  assert.match(r.dropped[0], /changed on another device/);
  await desk.engine.sync();
  assert.equal(desk.read('Tasks.md'), '- [ ] Ring the bank about the loan\n');
});

test('a change whose metadata was tampered with, or moved to another slot, is never applied on the phone', async () => {
  const { desk, phone, server, id } = await setup();
  desk.write('A.md', 'alpha');
  desk.write('B.md', 'bravo');
  await desk.engine.sync();
  const log = server.vaults.get(id).log;
  // Swap the two changes' metadata: each now names the other's slot.
  const [a, b] = log;
  [a.meta, b.meta] = [b.meta, a.meta];
  await phone.sync();
  assert.equal(phone.files().length, 0);
  assert.equal(phone.rejected, 2);
});

test('deletes and renames on the PC follow on the phone', async () => {
  const { desk, phone } = await setup();
  desk.write('Old name.md', 'keep me');
  desk.write('Gone.md', 'bye');
  await desk.engine.sync();
  await phone.sync();
  rmSync(desk.file('Gone.md'));
  const { renameSync } = await import('node:fs');
  renameSync(desk.file('Old name.md'), desk.file('New name.md'));
  await desk.engine.sync();
  await phone.sync();
  assert.deepEqual(phone.files().map((f) => f.path).sort(), ['New name.md']);
  assert.equal(await phone.text('New name.md'), 'keep me');
  assert.equal(await phone.text('Gone.md'), null);
});

