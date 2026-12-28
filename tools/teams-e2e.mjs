#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
// Ironleaf Teams end to end against Ironleaf Cloud: three made-up people in one team, made-up notes in temp folders,
// the app's own Teams core and sync engine over HTTP. Never point it at real notes or a real team.
//
// Usage:
//   TEST_DATABASE_URL=postgres://... node tools/teams-e2e.mjs <server-dir>
//   IRONLEAF_TEAMS_E2E_OWNER=… IRONLEAF_TEAMS_E2E_MEMBER=… IRONLEAF_TEAMS_E2E_THIRD=… node tools/teams-e2e.mjs <api-base-url>
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const [target] = process.argv.slice(2);
const isUrl = typeof target === 'string' && /^https?:\/\//i.test(target);
if (!target) {
  console.error('usage:\n  TEST_DATABASE_URL=postgres://... node tools/teams-e2e.mjs <server-dir>\n  IRONLEAF_TEAMS_E2E_OWNER=… IRONLEAF_TEAMS_E2E_MEMBER=… IRONLEAF_TEAMS_E2E_THIRD=… node tools/teams-e2e.mjs <api-base-url>');
  process.exit(2);
}

const work = mkdtempSync(path.join(tmpdir(), 'ironleaf-teams-e2e-'));
let harness = null;
let base = target;
const tokens = {
  owner: process.env.IRONLEAF_TEAMS_E2E_OWNER,
  member: process.env.IRONLEAF_TEAMS_E2E_MEMBER,
  third: process.env.IRONLEAF_TEAMS_E2E_THIRD,
};

if (!isUrl) {
  if (!process.env.TEST_DATABASE_URL) {
    console.log('skip - TEST_DATABASE_URL is not set; set TEST_DATABASE_URL to run teams-e2e against the server folder.');
    rmSync(work, { recursive: true, force: true });
    process.exit(0);
  }
  const serverDir = path.resolve(target);
  const helpersPath = path.join(serverDir, 'dist', 'test', 'helpers.js');
  if (!existsSync(helpersPath)) {
    const built = spawnSync('npm', ['run', 'build'], { cwd: serverDir, stdio: 'inherit' });
    if (built.status !== 0 || !existsSync(helpersPath)) {
      rmSync(work, { recursive: true, force: true });
      throw new Error(`Could not build server test helpers in ${serverDir}`);
    }
  }
  const { setup } = await import(pathToFileURL(helpersPath).href);
  harness = await setup({ SYNC_BLOB_DIR: path.join(work, 'blobs') });
  const address = await harness.app.listen({ host: '127.0.0.1', port: 0 });
  base = `${address}/api/v1`;
  await harness.team('avery-e2e', 4, { name: 'Oak Workshop' });
  await harness.account('blair-e2e', { email: 'blair-e2e@example.test', email_verified: true, name: 'Blair' });
  await harness.account('casey-e2e', { email: 'casey-e2e@example.test', email_verified: true, name: 'Casey' });
  tokens.owner = await harness.tokenFor('avery-e2e', { email: 'avery-e2e@example.test', email_verified: true, name: 'Avery' });
  tokens.member = await harness.tokenFor('blair-e2e', { email: 'blair-e2e@example.test', email_verified: true, name: 'Blair' });
  tokens.third = await harness.tokenFor('casey-e2e', { email: 'casey-e2e@example.test', email_verified: true, name: 'Casey' });
} else if (!tokens.owner || !tokens.member || !tokens.third) {
  rmSync(work, { recursive: true, force: true });
  console.error('usage: IRONLEAF_TEAMS_E2E_OWNER=… IRONLEAF_TEAMS_E2E_MEMBER=… IRONLEAF_TEAMS_E2E_THIRD=… node tools/teams-e2e.mjs <api-base-url>');
  process.exit(2);
}

const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
const entry = path.join(work, 'entry.ts');
const src = (f) => JSON.stringify(path.join(root, 'src', 'main', f));
writeFileSync(entry, [...['sync/crypto.ts', 'sync/protocol.ts', 'sync/local.ts', 'sync/engine.ts', 'sync/team-keys.ts', 'teams/core.ts', 'teams/api.ts', 'teams/space-paths.ts'].map((f) => `export * from ${src(f)};`), `export * as P from ${src('policy.ts')};`].join('\n'));
await build({ input: entry, platform: 'node', output: { file: path.join(work, 'teams.mjs'), format: 'esm' }, logLevel: 'silent' });
const S = await import(pathToFileURL(path.join(work, 'teams.mjs')).href);
S.P.setPolicyForTests({});

const step = (m) => console.log(`ok - ${m}`);
const write = (file, data) => (mkdirSync(path.dirname(file), { recursive: true }), writeFileSync(file, data));
const walk = (dir, rel = '') => readdirSync(path.join(dir, rel), { withFileTypes: true }).filter((entry) => !entry.name.startsWith('.')).flatMap((e) => (e.isDirectory() ? walk(dir, rel ? `${rel}/${e.name}` : e.name) : [rel ? `${rel}/${e.name}` : e.name]));
const tree = (dir) => Object.fromEntries(walk(dir).sort().map((r) => [r, createHash('sha256').update(readFileSync(path.join(dir, r))).digest('hex')]));
const call = async (token, method, route, body) => {
  const res = await fetch(base + route, { method, headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
};

async function person(name, token, fetchTeams = fetch) {
  const me = (await call(token, 'GET', '/me')).body;
  const dev = await call(token, 'POST', '/devices', { name: `${name}-e2e`, platform: 'linux' });
  assert.equal(dev.status, 201, JSON.stringify(dev.body));
  const dir = path.join(work, name);
  mkdirSync(dir);
  let kept = null;
  let space = '';
  const syncDevice = randomUUID();
  const rings = new Map();
  const bound = { vaultId: null, teamId: null, on: false };
  const sync = {
    current: () => ({ root: dir, ...bound }),
    async mount(vaultId, teamId, teamName, label, ring) {
      const folder = S.spaceFolder(label);
      await S.saveMount(work, dir, { id: vaultId, team: teamId, teamName, folder });
      rings.set(vaultId, ring);
      space = path.join(dir, folder);
      Object.assign(bound, { vaultId, teamId, on: true });
    },
    folder: (id) => id === bound.vaultId && space ? path.relative(dir, space).split(path.sep).join('/') : undefined,
    rekey: async (vaultId, ring) => void (rings.has(vaultId) && rings.set(vaultId, ring)),
    ring: async (vaultId) => rings.get(vaultId) ?? null,
    changed: () => {},
  };
  const core = new S.TeamsCore({
    api: new S.HttpTeamsApi(() => base, async () => token, fetchTeams),
    account: { signedIn: async () => true, hasEntitlement: () => true, deviceId: () => dev.body.id, accountId: () => me.account.id },
    keys: { available: () => true, load: async () => kept, save: async (k) => void (kept = k) },
    sync,
    applyPolicy: (t) => S.P.setTeamPolicy(t),
    policyWords: (l) => S.P.policyView(l).locks.map((x) => x.words),
  });
  const api = new S.HttpSyncApi(base, async () => token);
  const engine = (readOnly = false) =>
    new S.SyncEngine({ api, keys: new S.TeamKeyRing(rings.get(bound.vaultId), bound.vaultId), root: space,
      device: { id: syncDevice, name }, writer: new S.FsWriter(space, { deviceName: name, trash: async (abs) => rmSync(abs) }),
      store: new S.FileStateStore(path.join(work, `state-${name}.json`)), excluded: () => [], readOnly: () => readOnly });
  return { token, me, deviceId: dev.body.id, core, api, engine, files: () => tree(space), file: (rel) => path.join(space, rel) };
}

async function invite(owner, member, role) {
  const view = await owner.core.invite(member.me.account.email, role);
  const link = view.invites.find((item) => item.email === member.me.account.email)?.link;
  assert.ok(link, 'the inviter has an app invite link');
  const joined = await member.core.join(link);
  assert.equal(joined.joinError, undefined);
  assert.equal(joined.team.role, role);
}

let vaultId;
try {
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
  const owner = await person('owner', tokens.owner, directory);
  const member = await person('member', tokens.member);
  const viewer = await person('viewer', tokens.third);
  const ownerView = await owner.core.refresh();
  assert.equal(ownerView.team?.role, 'owner');
  assert.ok(ownerView.team.seats >= 3);
  const made = await owner.core.createVault(`Workshop ${randomUUID().slice(0, 8)}`);
  vaultId = made.vaults.find((item) => item.here)?.id;
  assert.ok(vaultId);
  write(owner.file('Plans/Brief.md'), '# Draft brief\nA made-up plan.\n');
  await owner.engine().sync();

  await invite(owner, member, 'member');
  // Before the next invitation: it refreshes the owner's PC, which hands a genuine key over.
  swapDevice = member.deviceId;
  await invite(owner, viewer, 'viewer');
  await owner.core.refresh();
  const pending = await member.core.refresh();
  assert.equal(pending.vaults.find((item) => item.id === vaultId)?.hasKey, false);
  const wrapped = await call(member.token, 'GET', `/sync/${vaultId}/key?device=${member.deviceId}`);
  assert.equal(wrapped.body.wrap, null);
  assert.equal(handedOver, false, 'no key was wrapped for the swapped device');
  step('a substituted PC key receives no wrap');

  swapDevice = '';
  await owner.core.refresh();
  for (const person of [member, viewer]) {
    const view = await person.core.refresh();
    assert.equal(view.vaults.find((item) => item.id === vaultId)?.hasKey, true);
    const mounted = await person.core.joinVault(vaultId);
    assert.match(mounted.vaults.find((item) => item.id === vaultId)?.folder ?? '', /^Team\//);
    await person.engine(person === viewer).sync();
    assert.deepEqual(person.files(), owner.files());
  }
  write(member.file('Plans/Next.md'), 'A second made-up plan.\n');
  await member.engine().sync();
  await owner.engine().sync();
  await viewer.engine(true).sync();
  assert.deepEqual(viewer.files(), owner.files());
  step('all three PCs read the same shared space');

  const bytes = randomBytes(64);
  const hash = createHash('sha256').update(bytes).digest('hex');
  await assert.rejects(viewer.api.putBlob(vaultId, hash, bytes), (err) => err.status === 403 && err.code === 'viewer_read_only');
  await assert.rejects(viewer.api.postChanges(vaultId, randomUUID(), [{ slot: hash, base: 0, meta: bytes.toString('base64'), blobs: [], size: 0, deleted: true }]),
    (err) => err.status === 403 && err.code === 'viewer_read_only');
  step('a viewer reads, while the server refuses blob and note writes');

  await owner.core.remove(member.me.account.id);
  const after = await call(owner.token, 'GET', `/sync/${vaultId}/key?device=${owner.deviceId}`);
  assert.deepEqual([after.body.epoch, after.body.rotationNeeded], [2, false]);
  await assert.rejects(member.api.changes(vaultId, 0), (err) => err.status === 404 || err.status === 403);
  write(owner.file('Plans/After.md'), 'A new note after that member left.\n');
  await owner.engine().sync();
  await viewer.core.refresh();
  await viewer.engine(true).sync();
  assert.deepEqual(viewer.files(), owner.files());
  step('removal ends access and the viewer can still read new notes');
} finally {
  if (vaultId && !harness) await call(tokens.owner, 'DELETE', `/sync/${vaultId}`).catch(() => {});
  if (harness) await harness.close().catch(() => {});
  rmSync(work, { recursive: true, force: true });
}
