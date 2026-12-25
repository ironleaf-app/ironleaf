// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/phase2-phone.test.mjs — Phase 2A Phone Companion PWA & Team Spaces verification:
//   1. Team Spaces X25519 key wrapping parity (PC <-> Phone) and multi-epoch rotation decryption.
//   2. Controller Team Spaces discovery (both via /teams and info.team), switching, and strict viewer read-only guard.
//   3. Offline meeting audio capture queued under `Phone recordings/` and picked up by desktop watcher.
//   4. Phone PWA manifest, installable HTML shell, service worker cache security rules (never caching /api/ or vault data).
//   5. Clean-room compliance across all `phone/` files.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';

process.env.TZ = 'Australia/Melbourne';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-phase2-phone-'));
let M;

before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(
    path.join(work, 'pc.ts'),
    ['crypto.ts', 'team-keys.ts', 'protocol.ts', 'local.ts', 'engine.ts', 'memory-api.ts']
      .map((f) => `export * from ${JSON.stringify(path.join(root, 'src/main/sync', f))};`)
      .join('\n'),
  );
  writeFileSync(
    path.join(work, 'phone.ts'),
    [
      `export * from ${JSON.stringify(path.join(root, 'phone/src/sync/crypto.ts'))};`,
      `export * from ${JSON.stringify(path.join(root, 'phone/src/sync/team-keys.ts'))};`,
      `export * from ${JSON.stringify(path.join(root, 'phone/src/sync/engine.ts'))};`,
      `export * from ${JSON.stringify(path.join(root, 'phone/src/sync/store.ts'))};`,
      `export * from ${JSON.stringify(path.join(root, 'phone/src/controller.ts'))};`,
      `export * from ${JSON.stringify(path.join(root, 'phone/src/model.ts'))};`,
    ].join('\n'),
  );
  writeFileSync(
    entry,
    [
      `export * as PC from ${JSON.stringify(path.join(work, 'pc.ts'))};`,
      `export * as Phone from ${JSON.stringify(path.join(work, 'phone.ts'))};`,
      `export * from ${JSON.stringify(path.join(root, 'src/main/phone-recordings.ts'))};`,
      `export * from ${JSON.stringify(path.join(root, 'src/shared/phone-meeting.ts'))};`,
    ].join('\n'),
  );
  await build({
    input: entry,
    platform: 'node',
    external: ['yaml', /^node:/],
    output: { file: path.join(work, 'bundle.mjs'), format: 'esm' },
    logLevel: 'silent',
  });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  try {
    symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml'), 'junction');
  } catch {}
  M = await import(pathToFileURL(path.join(work, 'bundle.mjs')).href);
});

after(() => rmSync(work, { recursive: true, force: true }));

function makeMemoryKv() {
  const raw = new Map();
  const wrapped = new Map();
  return {
    raw,
    wrapped,
    async rawGet(k) {
      return raw.get(k);
    },
    async rawPut(k, v) {
      raw.set(k, v);
    },
    async getWrapped(k) {
      return wrapped.get(k) ?? null;
    },
    async putWrapped(k, v) {
      wrapped.set(k, new Uint8Array(v));
    },
    async dropWrapped(k) {
      wrapped.delete(k);
    },
    async wipe() {
      raw.clear();
      wrapped.clear();
    },
  };
}

test('Team Spaces crypto parity: PC wraps X25519 key across epochs, Phone unwraps and decrypts pre- and post-rotation notes', async () => {
  const { PC, Phone } = M;
  const vaultId = '11111111-2222-4333-8444-555555555555';
  const phoneDeviceId = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
  const phoneKeys = await Phone.makeDeviceKeyPair();

  // PC creates a team vault at epoch 1 and seals a note under epoch 1.
  const created = PC.newTeamVault(vaultId, 'Harbour Project');
  const pcKeysE1 = new PC.TeamKeyRing(created.ring, vaultId);
  const slot = pcKeysE1.slot('Brief.md');
  const metaE1 = { v: 1, id: 'file-1', path: 'Brief.md', sha: 'a'.repeat(64), size: 5, mtime: 100, chunks: [], by: 'pc-1' };
  const sealedMetaE1 = pcKeysE1.sealMeta(slot, metaE1);
  const sealedChunkE1 = pcKeysE1.sealChunk(pcKeysE1.fileKey('file-1'), 'file-1', 0, Buffer.from('epoch one'));

  // PC rotates to epoch 2 and wraps epoch 2 key to the phone's X25519 public key.
  const ring2 = PC.rotateRing(created.ring);
  const env2 = PC.teamEnvelope(ring2, vaultId, 'Harbour Project');
  const wrapForPhone = PC.wrapVaultKey(PC.ringKey(ring2, 2), { device: phoneDeviceId, publicKey: phoneKeys.publicKey }, vaultId, 2);

  // Phone unwraps epoch 2, recovers epoch 1 from history, opens the space name, and decrypts epoch 1 + 2 data.
  const currentVk = await Phone.unwrapVaultKey(wrapForPhone, { device: phoneDeviceId, keys: phoneKeys }, vaultId, 2);
  assert.deepEqual(Buffer.from(currentVk), PC.ringKey(ring2, 2));

  const parsedEnv = Phone.parseTeamEnvelope(JSON.stringify(env2));
  const phoneRing = await Phone.ringFrom(parsedEnv, vaultId, currentVk, 'team-1');
  assert.equal(await Phone.openTeamName(parsedEnv, vaultId, phoneRing), 'Harbour Project');

  const phoneKeyRing = await Phone.TeamKeyRing.make(phoneRing, vaultId);
  assert.equal(phoneKeyRing.epoch, 2);
  assert.equal(await phoneKeyRing.slot('Brief.md'), slot, 'slot derivation stays anchored to epoch 1');
  assert.deepEqual(await phoneKeyRing.openMeta(slot, sealedMetaE1), metaE1);
  assert.equal(
    Buffer.from(await phoneKeyRing.openChunk(await phoneKeyRing.fileKey('file-1'), 'file-1', 0, new Uint8Array(sealedChunkE1))).toString(),
    'epoch one',
  );

  // Phone wraps a key back to a PC X25519 key pair -> PC unwraps cleanly.
  const pcDev = PC.makeDeviceKeyPair();
  const wrapForPc = await Phone.wrapVaultKey(currentVk, { device: 'pc-dev-1', publicKey: pcDev.publicKey }, vaultId, 2);
  assert.deepEqual(PC.unwrapVaultKey(wrapForPc, { device: 'pc-dev-1', keys: pcDev }, vaultId, 2), PC.ringKey(ring2, 2));

  // Wrong device ID, wrong vault ID, or wrong epoch is rejected.
  await assert.rejects(Phone.unwrapVaultKey(wrapForPhone, { device: 'wrong-device', keys: phoneKeys }, vaultId, 2), Phone.Tampered);
  await assert.rejects(Phone.unwrapVaultKey(wrapForPhone, { device: phoneDeviceId, keys: phoneKeys }, '99999999-2222-4333-8444-555555555555', 2), Phone.Tampered);
  await assert.rejects(Phone.unwrapVaultKey(wrapForPhone, { device: phoneDeviceId, keys: phoneKeys }, vaultId, 1), Phone.Tampered);
});

test('Controller lists personal vaults + Team Spaces, syncs team edits as member, and strictly enforces viewer read-only', async () => {
  const { PC, Phone } = M;
  const server = new PC.MemoryServer();
  const baseApi = server.api();

  // 1. Personal vault
  const personalEnv = await PC.createEnvelope('correct horse battery', { N: 1 << 14, r: 8, p: 1 });
  const personal = await baseApi.createVault(JSON.stringify(personalEnv.envelope));

  // 2. Team Space (member role — editable)
  const memberVaultId = '22222222-2222-4222-8222-222222222222';
  const memberTeam = PC.newTeamVault(memberVaultId, 'Studio Team');
  server.vaults.set(memberVaultId, {
    id: memberVaultId,
    created: Date.now(),
    envelope: JSON.stringify(memberTeam.envelope),
    log: [],
    heads: new Map(),
    blobs: new Map(),
    devices: new Map(),
  });

  // 3. Team Space (viewer role — read-only)
  const viewerVaultId = '33333333-3333-4333-8333-333333333333';
  const viewerTeam = PC.newTeamVault(viewerVaultId, 'Board Pack');
  server.vaults.set(viewerVaultId, {
    id: viewerVaultId,
    created: Date.now(),
    envelope: JSON.stringify(viewerTeam.envelope),
    log: [],
    heads: new Map(),
    blobs: new Map(),
    devices: new Map(),
  });

  // 4. Team Space (waiting for key — no wrap yet)
  const pendingVaultId = '44444444-4444-4444-8444-444444444444';
  const pendingTeam = PC.newTeamVault(pendingVaultId, 'Finance Ops');
  server.vaults.set(pendingVaultId, {
    id: pendingVaultId,
    created: Date.now(),
    envelope: JSON.stringify(pendingTeam.envelope),
    log: [],
    heads: new Map(),
    blobs: new Map(),
    devices: new Map(),
  });

  // Seed notes into both Team Spaces via PC SyncEngine.
  const seedSpace = async (vaultId, ring, files) => {
    const dir = mkdtempSync(path.join(work, 'team-seed-'));
    for (const [rel, content] of Object.entries(files)) {
      const full = path.join(dir, ...rel.split('/'));
      mkdirSync(path.dirname(full), { recursive: true });
      writeFileSync(full, content);
    }
    const engine = new PC.SyncEngine({
      api: baseApi,
      keys: new PC.TeamKeyRing(ring, vaultId),
      root: dir,
      device: { id: 'pc-admin-1', name: 'Admin PC' },
      writer: new PC.FsWriter(dir, { deviceName: 'Admin PC', trash: async (abs) => rmSync(abs) }),
      store: new PC.FileStateStore(path.join(dir, '..', `state-${path.basename(dir)}.json`)),
      excluded: () => [],
      log: () => {},
    });
    await engine.sync();
    return { dir, engine };
  };

  const memberDesk = await seedSpace(memberVaultId, memberTeam.ring, {
    'Inbox.md': '# Inbox\n\n## Captured\n\n- [ ] Confirm venue\n',
  });
  await seedSpace(viewerVaultId, viewerTeam.ring, {
    'Board Notes.md': '# Q4 Board Pack\n\n- [ ] Review financials\n',
  });

  // Track device registrations and simulate real server team metadata + viewer rejection.
  const registeredSyncDevices = [];
  const teamRoles = new Map([
    [memberVaultId, { id: 'team-studio', role: 'member', epoch: 1 }],
    [viewerVaultId, { id: 'team-board', role: 'viewer', epoch: 1 }],
    [pendingVaultId, { id: 'team-studio', role: 'member', epoch: 1 }],
  ]);

  const api = {
    ...baseApi,
    async listVaults() {
      // Include personal vault AND one team vault directly (verifying Controller does not skip info.team).
      const v = server.vaults.get(personal.id);
      const vt = server.vaults.get(viewerVaultId);
      return [
        { id: v.id, created: v.created, head: v.log.length },
        { id: vt.id, created: vt.created, head: vt.log.length },
      ];
    },
    async vault(id) {
      const info = await baseApi.vault(id);
      const t = teamRoles.get(id);
      return t ? { ...info, team: { ...t, rotationNeeded: false } } : info;
    },
    async addDevice(id, device, name) {
      registeredSyncDevices.push({ id, device });
      if (teamRoles.get(id)?.role === 'viewer') throw new PC.SyncHttpError(403, 'viewer_read_only');
      return baseApi.addDevice(id, device, name);
    },
  };

  // Mock TeamVaultClient: registers the phone's X25519 public key and wraps member + viewer vaults for it.
  let registeredPhoneDev = null;
  const wrapFor = (vaultId, ring) =>
    registeredPhoneDev ? PC.wrapVaultKey(PC.ringKey(ring, 1), { device: registeredPhoneDev.id, publicKey: registeredPhoneDev.publicKey }, vaultId, 1) : null;

  const teamsClient = {
    async registerDevice({ publicKey }) {
      registeredPhoneDev = { id: '55555555-5555-4555-8555-555555555555', publicKey };
      return registeredPhoneDev;
    },
    async teams() {
      return [
        { id: 'team-studio', name: 'Studio', seats: 5, role: 'member' },
        { id: 'team-board', name: 'Board', seats: 5, role: 'viewer' },
      ];
    },
    async teamVaults(teamId) {
      if (teamId === 'team-studio') {
        return [
          { id: memberVaultId, created: 1, head: 1, envelope: JSON.stringify(memberTeam.envelope), epoch: 1, rotationNeeded: false, wrap: wrapFor(memberVaultId, memberTeam.ring) },
          { id: pendingVaultId, created: 2, head: 0, envelope: JSON.stringify(pendingTeam.envelope), epoch: 1, rotationNeeded: false, wrap: null },
        ];
      }
      return [
        { id: viewerVaultId, created: 3, head: 1, envelope: JSON.stringify(viewerTeam.envelope), epoch: 1, rotationNeeded: false, wrap: wrapFor(viewerVaultId, viewerTeam.ring) },
      ];
    },
    async vaultKey(vaultId) {
      if (vaultId === memberVaultId) return { id: vaultId, epoch: 1, envelope: JSON.stringify(memberTeam.envelope), rotationNeeded: false, wrap: wrapFor(memberVaultId, memberTeam.ring) };
      if (vaultId === viewerVaultId) return { id: vaultId, epoch: 1, envelope: JSON.stringify(viewerTeam.envelope), rotationNeeded: false, wrap: wrapFor(viewerVaultId, viewerTeam.ring) };
      return { id: vaultId, epoch: 1, envelope: JSON.stringify(pendingTeam.envelope), rotationNeeded: false, wrap: null };
    },
  };

  const kv = makeMemoryKv();
  const stores = new Map();
  const ctrl = new Phone.Controller(undefined, undefined, {
    cfg: { issuer: 'https://id.test', client: 'c', project: 'p', redirect: 'https://app.test/', api: 'https://app.test/api/v1' },
    auth: {
      signedIn: async () => true,
      email: async () => 'alex@example.test',
      signIn: async () => {},
      complete: async () => {},
      token: async () => 'tok',
      refused: async () => {},
      signOut: async () => {},
    },
    api,
    teams: teamsClient,
    kv,
    storeFactory: async (vid) => {
      if (!stores.has(vid)) stores.set(vid, new Phone.MemoryStore());
      return stores.get(vid);
    },
    online: () => true,
    now: () => Date.UTC(2026, 11, 14, 9, 30),
  });

  try {
    // 1. Discover choices: must return Personal Vault + all 3 Team Spaces with decrypted names & roles.
    await ctrl.loadChoices();
    assert.equal(ctrl.s.phase, 'pick');
    assert.equal(ctrl.s.choices.length, 4);
    const byId = new Map(ctrl.s.choices.map((c) => [c.id, c]));
    assert.equal(byId.get(personal.id).kind, 'personal');
    assert.equal(byId.get(memberVaultId).name, 'Studio Team');
    assert.equal(byId.get(memberVaultId).team.role, 'member');
    assert.equal(byId.get(viewerVaultId).name, 'Board Pack');
    assert.equal(byId.get(viewerVaultId).team.role, 'viewer');
    assert.equal(byId.get(pendingVaultId).team.wrap, null);

    // 2. Opening a team space without a device wrap fails gracefully with plain guidance.
    assert.equal(await ctrl.openTeamSpace(byId.get(pendingVaultId)), false);
    assert.match(ctrl.s.problem, /doesn’t have the key/);

    // 3. Open the viewer Team Space -> strictly read-only, never calls addDevice, CAN read notes, CANNOT write.
    assert.equal(await ctrl.openTeamSpace(byId.get(viewerVaultId)), true);
    await ctrl.syncNow();
    assert.equal(ctrl.s.phase, 'open');
    assert.equal(ctrl.s.readOnly, true);
    assert.equal(registeredSyncDevices.some((d) => d.id === viewerVaultId), false, 'viewer must never register a sync writer device');
    assert.equal(ctrl.s.notes.length, 1);
    assert.match(ctrl.s.notes[0].text, /Review financials/);
    assert.equal(ctrl.s.tasks.length, 1);

    await assert.rejects(() => ctrl.tick(ctrl.s.tasks[0], true), Phone.ReadOnlyVaultError);
    await assert.rejects(() => ctrl.addTask('Blocked task', '2026-12-20'), Phone.ReadOnlyVaultError);
    await assert.rejects(() => ctrl.captureNote({ title: 'Blocked', body: 'No' }), Phone.ReadOnlyVaultError);
    await assert.rejects(() => ctrl.append('Board Notes.md', ['- nope']), Phone.ReadOnlyVaultError);
    await assert.rejects(() => ctrl.create('Secret.md', new TextEncoder().encode('no')), Phone.ReadOnlyVaultError);
    await assert.rejects(
      () => ctrl.recordMeeting({ title: 'Blocked', ms: 5000, mime: 'audio/webm', bytes: new Uint8Array([1, 2, 3]) }),
      Phone.ReadOnlyVaultError,
    );
    assert.equal(ctrl.sync.pending(), 0, 'viewer queued zero outbox operations');

    // 4. Switch to editable member Team Space -> syncs notes, ticks task, quick-adds task with due date, queues meeting recording!
    await ctrl.selectVault(byId.get(memberVaultId));
    await ctrl.syncNow();
    assert.equal(ctrl.s.readOnly, false);
    assert.equal(registeredSyncDevices.some((d) => d.id === memberVaultId), true);
    assert.equal(ctrl.s.tasks.length, 1);

    await ctrl.tick(ctrl.s.tasks[0], true);
    await ctrl.addTask('Send agenda', '2026-12-15');
    const audio = new Uint8Array(4096).map((_, i) => (i * 13) % 256);
    const rec = await ctrl.recordMeeting({ title: 'Weekly Standup', ms: 125_000, mime: 'audio/webm;codecs=opus', bytes: audio });
    assert.match(rec.note, /^Phone recordings\/2026-12-14 Weekly Standup\.md$/);
    assert.match(rec.audio, /^Phone recordings\/Files\/2026-12-14 Weekly Standup\/Recording/);
    await ctrl.syncNow();
    assert.equal(ctrl.s.waiting, 0);

    // PC pulls the member's edits & phone recording, and desktop watcher picks up the meeting automatically!
    await memberDesk.engine.sync();
    const inboxOnPc = readFileSync(path.join(memberDesk.dir, 'Inbox.md'), 'utf8');
    assert.match(inboxOnPc, /- \[x\] Confirm venue/);
    assert.match(inboxOnPc, /- \[ \] Send agenda 📅 2026-12-15/);

    const abs = (rel) => path.join(memberDesk.dir, ...rel.split('/'));
    assert.ok(existsSync(abs(rec.note)));
    assert.ok(existsSync(abs(rec.audio)));
    const watcher = M.createPhoneRecordings({
      notes: async () => [{ path: rec.note, text: readFileSync(abs(rec.note), 'utf8') }],
      read: async (rel) => (existsSync(abs(rel)) ? readFileSync(abs(rel), 'utf8') : null),
      exists: async (rel) => existsSync(abs(rel)),
      change: async (rel, fn) => writeFileSync(abs(rel), fn(readFileSync(abs(rel), 'utf8'))),
      plan: async () => ({ ready: true, route: 'ironleaf' }),
      notify: () => {},
    });
    const taken = await watcher.take();
    assert.equal(taken.length, 1);
    assert.equal(taken[0].title, 'Weekly Standup');
    assert.equal(taken[0].note, rec.note);
    assert.deepEqual(new Uint8Array(readFileSync(abs(taken[0].audio))), audio);
  } finally {
    ctrl.destroy();
  }
});

test('Phone PWA manifest, HTML shell, and offline Service Worker security rules', () => {
  const html = readFileSync(path.join(root, 'phone/index.html'), 'utf8');
  assert.match(html, /rel="manifest"\s+href="\.\/manifest\.webmanifest"/);
  assert.match(html, /name="ironleaf-signin"/);
  // The bar over the page is the desk's colour, in each light.
  assert.match(html, /name="theme-color" content="#e2dccd" media="\(prefers-color-scheme: light\)"/);
  assert.match(html, /name="theme-color" content="#14171a" media="\(prefers-color-scheme: dark\)"/);
  // An iPhone takes no SVG for its home screen, and light words on a light bar can't be read.
  assert.match(html, /rel="apple-touch-icon" href="\/icon-180\.png"/);
  assert.match(html, /apple-mobile-web-app-status-bar-style" content="default"/);

  const manifest = JSON.parse(readFileSync(path.join(root, 'phone/manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.name, 'Ironleaf');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.background_color, '#e2dccd');
  assert.equal(manifest.theme_color, '#e2dccd');
  assert.ok(manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable'));
  const served = (rel) => [path.join(root, 'phone', rel), path.join(root, 'phone/public', rel)].some((f) => existsSync(f));
  for (const icon of manifest.icons) assert.ok(served(icon.src), `${icon.src} is there to serve`);

  // Evaluate phone/sw.js helper predicates in an isolated sandbox (no browser global needed).
  const swSource = readFileSync(path.join(root, 'phone/sw.js'), 'utf8');
  const sandbox = { URL, self: undefined };
  vm.createContext(sandbox);
  vm.runInContext(`${swSource}\nglobalThis.__sw = { isCacheableShellRequest, isCacheableShellResponse, CACHE_NAME, SHELL_ASSETS };`, sandbox);
  const sw = sandbox.__sw;
  // Everything the shell keeps for offline is really shipped: one missing file and the worker would never install.
  for (const file of sw.SHELL_ASSETS) assert.ok(file === './' || served(file), `${file} is there to keep`);
  assert.ok(sw.SHELL_ASSETS.filter((f) => f.endsWith('.woff2')).length >= 4, 'the type is there offline too');
  const origin = 'https://ironleaf.kaitiaki-it.com';
  const req = (url, opts = {}) => ({
    url,
    method: opts.method ?? 'GET',
    mode: opts.mode ?? 'cors',
    headers: new Headers(opts.headers ?? {}),
  });
  const res = (opts = {}) => ({
    ok: opts.ok ?? true,
    type: opts.type ?? 'basic',
    headers: new Headers(opts.headers ?? {}),
  });

  // Allowed shell assets:
  assert.equal(sw.isCacheableShellRequest(req(`${origin}/phone/`, { mode: 'navigate' }), origin), true);
  assert.equal(sw.isCacheableShellRequest(req(`${origin}/phone/index.html`), origin), true);
  assert.equal(sw.isCacheableShellRequest(req(`${origin}/phone/assets/index-abc123.js`), origin), true);
  assert.equal(sw.isCacheableShellRequest(req(`${origin}/phone/manifest.webmanifest`), origin), true);
  assert.equal(sw.isCacheableShellRequest(req(`${origin}/phone/icon.svg`), origin), true);

  // STRICTLY FORBIDDEN from Cache API:
  assert.equal(sw.isCacheableShellRequest(req(`${origin}/api/v1/sync/vaults`), origin), false, 'never cache /api/ requests');
  assert.equal(sw.isCacheableShellRequest(req(`${origin}/api/v1/sync/abc/blobs/deadbeef`), origin), false, 'never cache sync blobs');
  assert.equal(sw.isCacheableShellRequest(req(`${origin}/api/v1/ws-ticket`, { method: 'POST' }), origin), false);
  assert.equal(sw.isCacheableShellRequest(req(`${origin}/oauth/v2/token`), origin), false, 'never cache OIDC');
  assert.equal(sw.isCacheableShellRequest(req(`${origin}/phone/?code=abc&state=xyz`, { mode: 'navigate' }), origin), false, 'never cache OAuth callback');
  assert.equal(sw.isCacheableShellRequest(req(`${origin}/phone/index.html?ticket=secret`), origin), false, 'never cache ticket URLs');
  assert.equal(sw.isCacheableShellRequest(req(`${origin}/phone/index.html`, { headers: { authorization: 'Bearer tok' } }), origin), false, 'never cache authorized requests');
  assert.equal(sw.isCacheableShellRequest(req(`${origin}/phone/index.html`, { method: 'POST' }), origin), false, 'never cache mutations');
  assert.equal(sw.isCacheableShellRequest(req('https://other.example/index.html'), origin), false, 'never cache cross-origin');

  // Response safety checks:
  assert.equal(sw.isCacheableShellResponse(res({ headers: { 'content-type': 'text/html' } })), true);
  assert.equal(sw.isCacheableShellResponse(res({ headers: { 'cache-control': 'private, no-store', 'content-type': 'text/html' } })), false);
  assert.equal(sw.isCacheableShellResponse(res({ headers: { 'content-type': 'application/octet-stream' } })), false);
  assert.equal(sw.isCacheableShellResponse(res({ headers: { 'content-type': 'application/json' } })), false);
  assert.equal(sw.isCacheableShellResponse(res({ type: 'opaque' })), false);
});

test('Phone PWA files satisfy clean-room rules and avoid em dashes or innerHTML on note text', () => {
  const walk = (dir) =>
    readdirSync(dir).flatMap((name) => {
      if (name === 'dist' || name === 'node_modules') return [];
      const full = path.join(dir, name);
      return statSync(full).isDirectory() ? walk(full) : [full];
    });
  const phoneFiles = walk(path.join(root, 'phone'));
  assert.ok(phoneFiles.length >= 12);
  for (const file of phoneFiles) {
    const src = readFileSync(file, 'utf8');
    assert.equal(/obsidian/i.test(src), false, `clean-room: no vendor name in ${file}`);
  }
  const appSrc = readFileSync(path.join(root, 'phone/src/app.ts'), 'utf8');
  const codeWithoutComments = appSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.equal(/innerHTML/i.test(codeWithoutComments), false, 'Phone PWA never assigns innerHTML');
  assert.equal(/—/.test(codeWithoutComments), false, 'Phone PWA UI uses no em dashes');
});
