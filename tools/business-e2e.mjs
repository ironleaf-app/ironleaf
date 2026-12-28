#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
// End-to-end check for Ironleaf Teams + Live editing across three made-up people on three app cores against a real
// Ironleaf Cloud server and Postgres test database. Never point it at real notes or a real team.
//
// Usage:
//   TEST_DATABASE_URL=postgres://... node tools/business-e2e.mjs <server-dir>
//   (See <server-dir>/scripts/test.ts for how the server starts Postgres in Docker; skips cleanly if TEST_DATABASE_URL is unset.)
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const [serverArg] = process.argv.slice(2);
const serverDir = serverArg ? path.resolve(serverArg) : (process.env.IRONLEAF_CLOUD_DIR ? path.resolve(process.env.IRONLEAF_CLOUD_DIR) : '');

if (!serverDir) {
  console.error('usage: TEST_DATABASE_URL=postgres://... node tools/business-e2e.mjs <server-dir>');
  process.exit(2);
}

if (!process.env.TEST_DATABASE_URL) {
  console.log('skip - TEST_DATABASE_URL is not set; set TEST_DATABASE_URL (see server scripts/test.ts) to run business-e2e.');
  process.exit(0);
}

const helpersPath = path.join(serverDir, 'dist', 'test', 'helpers.js');
if (!existsSync(helpersPath)) {
  const built = spawnSync('npm', ['run', 'build'], { cwd: serverDir, stdio: 'inherit' });
  if (built.status !== 0 || !existsSync(helpersPath)) {
    throw new Error(`Could not build server test helpers in ${serverDir}`);
  }
}

const cache = path.join(root, '.smoke');
mkdirSync(cache, { recursive: true });
const work = mkdtempSync(path.join(cache, 'business-e2e-'));
const step = (message) => console.log(`ok - ${message}`);
const write = (file, data) => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, data); };
const walk = (dir, rel = '') => {
  if (!existsSync(path.join(dir, rel))) return [];
  return readdirSync(path.join(dir, rel), { withFileTypes: true })
    .filter((entry) => !entry.name.startsWith('.'))
    .flatMap((entry) => (entry.isDirectory() ? walk(dir, rel ? `${rel}/${entry.name}` : entry.name) : [rel ? `${rel}/${entry.name}` : entry.name]));
};
const tree = (dir) => Object.fromEntries(walk(dir).sort().map((rel) => [rel, createHash('sha256').update(readFileSync(path.join(dir, rel))).digest('hex')]));

async function waitFor(condition, words, timeoutMs = 8_000) {
  const until = Date.now() + timeoutMs;
  while (!condition()) {
    assert.ok(Date.now() < until, words);
    await delay(20);
  }
}

let harness = null;
const cleanupScopes = [];

try {
  // 1. Bundle the desktop app core (Teams + Sync + Live editing)
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  const mainSrc = (file) => JSON.stringify(path.join(root, 'src', 'main', file));
  const sharedSrc = (file) => JSON.stringify(path.join(root, 'src', 'shared', file));
  writeFileSync(entry, [
    ...[
      'sync/crypto.ts', 'sync/protocol.ts', 'sync/local.ts', 'sync/engine.ts', 'sync/team-keys.ts',
      'sync/biz-live-scope.ts', 'sync/biz-live-service.ts', 'sync/biz-live-session.ts',
      'sync/biz-live-base.ts', 'sync/biz-live-activity.ts', 'sync/biz-live-crypto.ts',
      'teams/core.ts', 'teams/api.ts', 'teams/space-paths.ts', 'teams/space-sync.ts',
    ].map((file) => `export * from ${mainSrc(file)};`),
    `export * from ${sharedSrc('comments.ts')};`,
    `export * from ${sharedSrc('biz-live-wire.ts')};`,
    `export * as P from ${mainSrc('policy.ts')};`,
  ].join('\n'));
  const bundle = path.join(work, 'core.mjs');
  await build({ input: entry, platform: 'node', output: { file: bundle, format: 'esm' }, external: ['yjs'], logLevel: 'silent' });
  const S = await import(pathToFileURL(bundle).href);
  S.P.setPolicyForTests({});

  // 2. Start real Ironleaf Cloud server + fresh Postgres test database
  const { setup } = await import(pathToFileURL(helpersPath).href);
  harness = await setup({ SYNC_BLOB_DIR: path.join(work, 'blobs') });
  const address = await harness.app.listen({ host: '127.0.0.1', port: 0 });
  const base = `${address}/api/v1`;

  // 3. Create three made-up accounts and a 3-seat team
  const teamId = await harness.team('avery', 3, { name: 'Oak Workshop' });
  const averyAccount = await harness.account('avery', { email: 'avery@oak-workshop.example', email_verified: true, name: 'Avery' });
  await harness.grant({ accountId: averyAccount }, 'sync');
  await harness.account('blair', { email: 'blair@oak-workshop.example', email_verified: true, name: 'Blair' });
  await harness.account('casey', { email: 'casey@oak-workshop.example', email_verified: true, name: 'Casey' });
  const averyToken = await harness.tokenFor('avery', { email: 'avery@oak-workshop.example', email_verified: true, name: 'Avery' });
  const blairToken = await harness.tokenFor('blair', { email: 'blair@oak-workshop.example', email_verified: true, name: 'Blair' });
  const caseyToken = await harness.tokenFor('casey', { email: 'casey@oak-workshop.example', email_verified: true, name: 'Casey' });

  const call = async (token, method, route, body) => {
    const res = await fetch(base + route, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };

  const protectKey = randomBytes(32);
  const protect = {
    available: () => true,
    encrypt: (value) => S.seal(protectKey, Buffer.from(value), 'e2e-protect'),
    decrypt: (value) => S.open(protectKey, value, 'e2e-protect').toString('utf8'),
  };

  async function makePerson(name, token, fetchTeams = fetch) {
    const me = (await call(token, 'GET', '/me')).body;
    const dev = await call(token, 'POST', '/devices', { name: `${name}-pc`, platform: 'linux' });
    assert.equal(dev.status, 201, JSON.stringify(dev.body));
    const dataDir = path.join(work, `data-${name}`);
    const libDir = path.join(work, `lib-${name}`);
    mkdirSync(dataDir, { recursive: true });
    mkdirSync(libDir, { recursive: true });
    let kept = null;
    const syncDevice = randomUUID();
    const rings = new Map();
    const scopes = new Map();
    const updates = [];
    let spaceVaultId = null;
    let spaceFolderRel = '';
    const api = new S.HttpSyncApi(base, async () => token);

    function createScope(vaultId, folder, ring, role) {
      const spaceRoot = path.join(libDir, ...folder.split('/'));
      mkdirSync(spaceRoot, { recursive: true });
      const keys = new S.TeamKeyRing(ring, vaultId);
      const stateDir = path.join(dataDir, 'space-state', vaultId);
      mkdirSync(stateDir, { recursive: true });
      const scope = new S.NoteSyncScope({
        root: spaceRoot,
        folder,
        team: teamId,
        dir: stateDir,
        protect,
        device: syncDevice,
        keyDevice: () => dev.body.id,
        name: () => name,
        apiBase: () => base,
        token: async () => token,
        mayWrite: async () => true,
        initialAccess: role === 'viewer' ? 'read' : 'edit',
        excluded: () => [],
        paused: () => false,
        ready: () => S.checkTeamVault(api, scope, (access) => scope.setAccess(access), () => {}),
        update: (update) => updates.push(update),
        activityChanged: () => {},
      }, keys, ring.epoch);
      cleanupScopes.push(scope);
      const engine = new S.SyncEngine({
        api,
        keys,
        root: spaceRoot,
        device: { id: syncDevice, name },
        writer: new S.FsWriter(spaceRoot, { deviceName: name, trash: async (abs) => rmSync(abs, { force: true }) }),
        store: new S.FileStateStore(path.join(stateDir, 'state.json')),
        excluded: () => [],
        readOnly: () => role === 'viewer',
        ...scope.hooks(keys),
      });
      scope.engine = engine;
      scopes.set(vaultId, { scope, engine, spaceRoot, folder, role });
      return scopes.get(vaultId);
    }

    const sync = {
      current: () => ({ root: libDir, vaultId: null, teamId: null, on: false }),
      async mount(vaultId, tId, teamName, label, ring) {
        const folder = S.spaceFolder(label);
        await S.saveMount(dataDir, libDir, { id: vaultId, team: tId, teamName, folder });
        rings.set(vaultId, ring);
        spaceVaultId = vaultId;
        spaceFolderRel = folder;
        const role = core.view().team?.role ?? 'member';
        createScope(vaultId, folder, ring, role);
      },
      folder: (id) => (id === spaceVaultId && spaceFolderRel ? spaceFolderRel : undefined),
      async rekey(vaultId, ring) {
        if (!rings.has(vaultId)) return;
        rings.set(vaultId, ring);
        const existing = scopes.get(vaultId);
        if (existing) {
          const keys = new S.TeamKeyRing(ring, vaultId);
          existing.engine = new S.SyncEngine({
            api,
            keys,
            root: existing.spaceRoot,
            device: { id: syncDevice, name },
            writer: new S.FsWriter(existing.spaceRoot, { deviceName: name, trash: async (abs) => rmSync(abs, { force: true }) }),
            store: new S.FileStateStore(path.join(dataDir, 'space-state', vaultId, 'state.json')),
            excluded: () => [],
            readOnly: () => existing.role === 'viewer',
            ...existing.scope.hooks(keys),
          });
          existing.scope.engine = existing.engine;
          existing.scope.live.rekey(keys, ring.epoch);
        }
      },
      ring: async (vaultId) => rings.get(vaultId) ?? null,
      changed: () => {},
    };

    const core = new S.TeamsCore({
      api: new S.HttpTeamsApi(() => base, async () => token, fetchTeams),
      account: { signedIn: async () => true, hasEntitlement: () => true, deviceId: () => dev.body.id, accountId: () => me.account.id },
      keys: { available: () => true, load: async () => kept, save: async (k) => { kept = k; } },
      sync,
      applyPolicy: (t) => S.P.setTeamPolicy(t),
      policyWords: (l) => S.P.policyView(l).locks.map((x) => x.words),
    });

    return {
      name, token, me, deviceId: dev.body.id, syncDevice, dataDir, libDir, core, api, rings, updates,
      space: () => scopes.get(spaceVaultId),
      spaceFiles: () => tree(scopes.get(spaceVaultId).spaceRoot),
      spaceFile: (rel) => path.join(scopes.get(spaceVaultId).spaceRoot, rel),
      libFile: (rel) => path.join(libDir, rel),
    };
  }

  // Tamper hook for swapped device key test
  const fakeKey = S.makeDeviceKeyPair().publicKey;
  let swapDevice = '';
  let handedOver = false;
  const directory = async (url, options) => {
    // The server here is honest and would refuse this key itself. A lying one wouldn't: the app must never send it.
    if (typeof options?.body === 'string' && options.body.includes(fakeKey)) handedOver = true;
    const response = await fetch(url, options);
    if (!swapDevice || !response.ok) return response;
    const route = new URL(url).pathname;
    if (route.endsWith('/join-proofs')) {
      const data = await response.json();
      for (const proof of data.proofs) if (proof.device === swapDevice) proof.publicKey = fakeKey;
      return Response.json(data);
    }
    if (route.endsWith('/members')) {
      const data = await response.json();
      for (const member of data.members) for (const device of member.devices) if (device.device === swapDevice) device.publicKey = fakeKey;
      return Response.json(data);
    }
    return response;
  };

  const avery = await makePerson('Avery', averyToken, directory);
  const blair = await makePerson('Blair', blairToken);
  const casey = await makePerson('Casey', caseyToken);

  const ownerView = await avery.core.refresh();
  assert.equal(ownerView.team?.id, teamId);
  assert.equal(ownerView.team?.role, 'owner');

  // 4. Avery creates a personal note AND a shared space
  const made = await avery.core.createVault('Project Plans');
  const vaultId = made.vaults.find((item) => item.here)?.id;
  assert.ok(vaultId, 'shared space created');
  write(avery.libFile('Personal/Diary.md'), '# Personal Diary\nPrivate thoughts that never go to the team.\n');
  write(avery.spaceFile('Brief.md'), '# Project Brief\n\nInitial outline.\n');

  // Register Avery's sync device on the team vault and sync the space
  const averyKeys = new S.TeamKeyRing(avery.rings.get(vaultId), vaultId);
  await avery.api.addDevice(vaultId, avery.syncDevice, averyKeys.sealDeviceName(avery.syncDevice, avery.name));
  await avery.space().engine.sync();

  // Also sync Avery's personal vault with spaceExclusions to verify two-way isolation
  const personalEnv = await S.createEnvelope('test-passphrase-for-e2e');
  const { id: personalVaultId } = await avery.api.createVault(JSON.stringify(personalEnv.envelope));
  const personalKeys = new S.VaultKeys(personalEnv.vaultKey, personalVaultId);
  await avery.api.addDevice(personalVaultId, avery.syncDevice, personalKeys.sealDeviceName(avery.syncDevice, avery.name));
  const personalEngine = new S.SyncEngine({
    api: avery.api,
    keys: personalKeys,
    root: avery.libDir,
    device: { id: avery.syncDevice, name: avery.name },
    writer: new S.FsWriter(avery.libDir, { deviceName: avery.name, trash: async (abs) => rmSync(abs, { force: true }) }),
    store: new S.FileStateStore(path.join(avery.dataDir, 'personal-state.json')),
    excluded: () => S.spaceExclusions(avery.dataDir, avery.libDir),
  });
  await personalEngine.sync();
  const teamChanges = await harness.db.query('SELECT count(*)::int AS n FROM sync_changes WHERE vault_id = $1', [vaultId]);
  const personalChanges = await harness.db.query('SELECT count(*)::int AS n FROM sync_changes WHERE vault_id = $1', [personalVaultId]);
  assert.equal(teamChanges.rows[0].n, 1, 'only the shared space note was uploaded to the team vault');
  assert.equal(personalChanges.rows[0].n, 1, 'only the personal note was uploaded to the personal vault');
  step('personal notes never upload to the team vault and team spaces stay out of personal sync');

  // 5. Invite & join by link
  async function inviteAndJoin(target, role) {
    const view = await avery.core.invite(target.me.account.email, role);
    const link = view.invites.find((item) => item.email === target.me.account.email)?.link;
    assert.ok(link && link.startsWith('ironleaf:'), `invite link issued for ${target.name}`);
    const joined = await target.core.join(link);
    assert.equal(joined.joinError, undefined);
    assert.equal(joined.team?.role, role);
  }
  await inviteAndJoin(blair, 'member');
  // From here the directory lies about Blair's PC. (Set before the next invitation, which refreshes Avery's PC: a
  // refresh is when a genuine key is handed over.)
  swapDevice = blair.deviceId;
  await inviteAndJoin(casey, 'viewer');
  step('invite and join by link worked for member and viewer');

  // 6. Swapped device key refused
  await avery.core.refresh();
  const blairPending = await blair.core.refresh();
  assert.equal(blairPending.vaults.find((item) => item.id === vaultId)?.hasKey, false);
  const blairKeyRes = await call(blair.token, 'GET', `/sync/${vaultId}/key?device=${blair.deviceId}`);
  assert.equal(blairKeyRes.body.wrap, null);
  assert.equal(handedOver, false, 'no key was wrapped for the swapped device');
  step('a swapped device key was refused and received no wrap');

  // 7. Genuine key share -> all three read the same shared space
  swapDevice = '';
  await avery.core.refresh();
  for (const person of [blair, casey]) {
    const view = await person.core.refresh();
    assert.equal(view.vaults.find((item) => item.id === vaultId)?.hasKey, true);
    const mounted = await person.core.joinVault(vaultId);
    assert.match(mounted.vaults.find((item) => item.id === vaultId)?.folder ?? '', /^Team\//);
    if (person === blair) {
      const k = new S.TeamKeyRing(blair.rings.get(vaultId), vaultId);
      await blair.api.addDevice(vaultId, blair.syncDevice, k.sealDeviceName(blair.syncDevice, blair.name));
    }
    await person.space().engine.sync();
    assert.deepEqual(person.spaceFiles(), avery.spaceFiles());
    assert.equal(existsSync(person.spaceFile('Personal/Diary.md')), false);
    assert.equal(existsSync(person.libFile('Personal/Diary.md')), false);
  }
  step('all three PCs mounted and synced the shared space without seeing personal notes');

  // 8. Live editing between Avery and Blair + Casey views live and cannot write
  const initialText = readFileSync(avery.spaceFile('Brief.md'), 'utf8');
  const leaseA = randomUUID();
  const leaseB = randomUUID();
  const leaseC = randomUUID();
  const openA = await avery.space().scope.open('Brief.md', leaseA, initialText);
  const openB = await blair.space().scope.open('Brief.md', leaseB, initialText);
  const openC = await casey.space().scope.open('Brief.md', leaseC, initialText);
  assert.ok(openA && openB && openC);
  assert.equal(openC.readOnly, true);

  const latestText = (person, fallback) => {
    for (let i = person.updates.length - 1; i >= 0; i--) {
      if (typeof person.updates[i].text === 'string') return person.updates[i].text;
    }
    return fallback;
  };
  const latestCursors = (person) => {
    for (let i = person.updates.length - 1; i >= 0; i--) {
      if (Array.isArray(person.updates[i].cursors)) return person.updates[i].cursors;
    }
    return [];
  };

  await waitFor(
    () => latestCursors(avery).length >= 2 && latestCursors(blair).length >= 2 && latestCursors(casey).length >= 2,
    'all three PCs should join the space live room',
  );

  // Concurrent live edits by Avery and Blair
  avery.space().scope.edit('Brief.md', leaseA, initialText, initialText + 'Avery added a note.\n');
  blair.space().scope.edit('Brief.md', leaseB, initialText, 'Blair added a heading.\n' + initialText);
  // Viewer tries to edit -> ignored locally
  casey.space().scope.edit('Brief.md', leaseC, initialText, 'Viewer tried to type.\n');

  await waitFor(
    () => {
      const ta = latestText(avery, initialText);
      const tb = latestText(blair, initialText);
      const tc = latestText(casey, initialText);
      return ta === tb && tb === tc && ta.includes('Avery added a note.') && ta.includes('Blair added a heading.');
    },
    'live edits between Avery, Blair and viewer Casey did not converge',
  );
  assert.equal(latestText(avery, initialText).includes('Viewer tried to type.'), false);

  // Live comment sync inside the space
  const converged = latestText(avery, initialText);
  const at = converged.indexOf('Initial outline');
  const thread = {
    id: 't-space-1',
    anchor: S.anchorFor(converged, at, at + 7),
    resolved: false,
    messages: [{ id: 'm-space-1', author: 'Avery', text: 'Check the dates', at: new Date().toISOString() }],
  };
  avery.space().scope.live.comments('Brief.md', S.EMPTY_COMMENTS, { version: 1, threads: [thread] });
  await waitFor(
    () => blair.updates.some((u) => u.comments?.threads?.[0]?.messages?.[0]?.text === 'Check the dates')
      && casey.updates.some((u) => u.comments?.threads?.[0]?.messages?.[0]?.text === 'Check the dates'),
    'live comments did not reach Blair and viewer Casey',
  );
  step('live editing and comment sync converged between Avery and Blair, and viewer Casey saw them live');

  // 9. Viewer refused on HTTP writes
  const rawBlob = randomBytes(64);
  const blobHash = createHash('sha256').update(rawBlob).digest('hex');
  await assert.rejects(
    casey.api.putBlob(vaultId, blobHash, rawBlob, 1),
    (err) => err.status === 403 && err.code === 'viewer_read_only',
  );
  await assert.rejects(
    casey.api.postChanges(vaultId, randomUUID(), [{ slot: blobHash, base: 0, meta: rawBlob.toString('base64'), blobs: [], size: 0, deleted: true }], 1),
    (err) => err.status === 403 && err.code === 'viewer_read_only',
  );
  step('viewer writes were refused by the server');

  // 10. Removed person locked out & mid-edit key rotation carries on for remaining members
  await avery.core.remove(blair.me.account.id);
  const keyAfter = await call(avery.token, 'GET', `/sync/${vaultId}/key?device=${avery.deviceId}`);
  assert.deepEqual([keyAfter.body.epoch, keyAfter.body.rotationNeeded], [2, false]);

  // Blair's live session closes calmly with accessRemoved: true
  await waitFor(
    () => blair.updates.some((u) => u.accessRemoved === true && u.readOnly === true),
    'removed member live session should close with accessRemoved',
  );
  await assert.rejects(blair.api.changes(vaultId, 0), (err) => err.status === 404 || err.status === 403);

  // Casey refreshes to unwrap epoch 2; live session carries on under epoch 2!
  await casey.core.refresh();
  assert.equal(avery.space().scope.live.epoch, 2);
  assert.equal(casey.space().scope.live.epoch, 2);
  await waitFor(
    () => latestCursors(avery).length === 1 && latestCursors(casey).length === 1,
    'Avery and Casey should rejoin live session under epoch 2',
  );
  const beforeEpoch2Edit = latestText(avery, converged);
  avery.space().scope.edit('Brief.md', leaseA, beforeEpoch2Edit, beforeEpoch2Edit + 'Post-rotation line.\n');
  await waitFor(
    () => latestText(casey, '').includes('Post-rotation line.'),
    'viewer Casey should receive live edits under rotated epoch 2',
  );
  // Synced note under epoch 2
  write(avery.spaceFile('After.md'), '# After rotation\nVisible to remaining members only.\n');
  await avery.space().engine.sync();
  await casey.space().engine.sync();
  assert.deepEqual(casey.spaceFiles(), avery.spaceFiles());
  step('removed person was locked out, live session closed calmly, and key rotation carried on under epoch 2');
} finally {
  for (const scope of cleanupScopes) await scope.stop().catch(() => {});
  if (harness) await harness.close().catch(() => {});
  rmSync(work, { recursive: true, force: true });
}
