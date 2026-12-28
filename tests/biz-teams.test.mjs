// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));
const work = mkdtempSync(path.join(tmpdir(), 'ironleaf-business-teams-'));
let S;
before(async () => {
  const { build } = await import(new URL('../node_modules/rolldown/dist/index.mjs', import.meta.url));
  const files = ['main/teams/join-proof', 'main/teams/core', 'main/teams/space-paths', 'main/teams/activity', 'main/teams/space-publication', 'main/sync/crypto', 'main/sync/team-keys', 'main/sync/memory-api', 'main/sync/local', 'main/sync/engine', 'main/sync-folder', 'main/sync/protocol', 'shared/team-people'];
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, files.map((file) => `export * from ${JSON.stringify(path.join(repo, 'src', file + '.ts'))};`).join('\n'));
  const bundle = path.join(work, 'teams.mjs');
  await build({ input: entry, platform: 'node', output: { file: bundle, format: 'esm' }, logLevel: 'silent' });
  S = await import(pathToFileURL(bundle));
});
after(() => rmSync(work, { recursive: true, force: true }));

const write = (root, rel, words) => {
  const file = path.join(root, rel);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, words);
};

function directory() {
  const team = randomUUID();
  const vaults = new Map();
  const invites = new Map();
  const people = new Map();
  const proofs = new Map();
  let substitute;
  const substituteProof = (proof) => substitute && substitute.account === proof.account ? { ...proof, publicKey: substitute.key } : proof;
  const makePerson = (name, role) => {
    const account = randomUUID();
    const device = randomUUID();
    const email = `${name}@example.invalid`;
    const person = { accountId: account, email, name, role, device };
    people.set(account, person);
    const inTeam = () => !!person.role;
    const summary = () => ({ id: team, name: 'Mock workshop', seats: 5, role: person.role });
    let kept;
    const binding = { folder() {}, current: () => ({ root: work, on: false }), rekey: async () => {}, ring: async () => null, begin: async () => {}, changed() {} };
    const api = {
      async teams() { return inTeam() ? [summary()] : []; },
      async team() {
        return { ...summary(), members: [...people.values()].filter((member) => member.role), invites: [...invites.values()].filter((invite) => !invite.accepted) };
      },
      async policy() { return { policy: null }; },
      async setDeviceKey(_device, publicKey) { person.publicKey = publicKey; },
      async teamVaults() {
        return [...vaults.values()].map((row) => ({ ...row, ...row.wraps.get(device), wrap: row.wraps.get(device)?.wrap ?? null }));
      },
      async joinProofs() { return [...proofs.values()].filter((proof) => invites.get(proof.invite).inviter === account).map(substituteProof); },
      async submitJoinProof(proof) { proofs.set(proof.invite, { ...proof, account }); },
      async invite(_team, address, invitedRole) {
        const id = randomUUID();
        const invite = { id, email: address, role: invitedRole, inviter: account, expiresAt: new Date(Date.now() + 60_000).toISOString() };
        invites.set(id, invite);
        return invite;
      },
      async acceptInvite(id) {
        const inv = invites.get(id);
        if (!inv || inv.email !== email || (inv.accepted && inv.accepted !== account)) throw new Error('Wrong account.');
        person.role = inv.role;
        inv.accepted = account;
        return { teamId: team, expiresAt: inv.expiresAt };
      },
      async createTeamVault({ id, envelope, wraps }) {
        vaults.set(id, { id, envelope, epoch: 1, rotationNeeded: false, wraps: new Map(wraps.map((wrap) => [wrap.device, wrap])) });
      },
      async vaultMembers(id) {
        const row = vaults.get(id);
        return { epoch: row.epoch, members: [...people.values()].filter((item) => item.role).map((item) => ({
          account: item.accountId, devices: [{ device: item.device, publicKey: item.publicKey, hasKey: row.wraps.has(item.device) }],
        })).map((member) => substitute && substitute.account === member.account
          ? { ...member, devices: member.devices.map((item) => ({ ...item, publicKey: substitute.key })) } : member) };
      },
      async addWraps(id, _epoch, wraps) {
        for (const wrap of wraps) vaults.get(id).wraps.set(wrap.device, wrap);
      },
    };
    const core = new S.TeamsCore({
      api, sync: binding,
      account: { signedIn: async () => true, hasEntitlement: inTeam, accountId: () => account, deviceId: () => device },
      keys: { available: () => true, load: async () => kept, save: async (keys) => { kept = keys; } },
      applyPolicy: () => ({ policy: {} }), policyWords: () => [],
    });
    return { account, device, email, core, api, person, saved: () => kept };
  };
  return { team, invites, proofs, vaults, makePerson, swap(account, key) { substitute = key ? { account, key } : null; } };
}

test('invite proves the original PC key, and the joiner opens only a genuine space', async () => {
  const cloud = directory();
  const owner = cloud.makePerson('lead', 'owner');
  const recipient = cloud.makePerson('reader');
  const intruder = cloud.makePerson('bystander');
  await owner.core.refresh();
  const made = await owner.core.createVault('Workshop');
  const id = made.vaults[0].id;
  const sent = await owner.core.invite(recipient.email, 'viewer');
  const invite = sent.invites[0];
  assert.match(invite.code, /^(?:[0-9A-HJKMNP-TV-Z]{4}-){2}[0-9A-HJKMNP-TV-Z]{4}$/);
  assert.equal(owner.core.pollQuickly(), true);
  assert.equal(JSON.stringify([...cloud.invites.values()]).includes(invite.code), false);
  assert.match((await intruder.core.join(invite.link)).joinError, /Wrong account/);
  assert.equal((await recipient.core.join(invite.link)).vaults[0].hasKey, false);

  const row = cloud.vaults.get(id);
  const injected = S.makeDeviceKeyPair();
  cloud.swap(recipient.account, injected.publicKey);
  await owner.core.refresh();
  assert.equal(row.wraps.has(recipient.device), false);

  const forged = S.newTeamVault(id, 'Forged');
  row.wraps.set(recipient.device, { wrap: S.wrapVaultKey(S.ringKey(forged.ring), { device: recipient.device, publicKey: recipient.person.publicKey }, id, 1) });
  const original = row.envelope;
  row.envelope = JSON.stringify(forged.envelope);
  assert.equal((await recipient.core.refresh()).vaults[0].hasKey, false);
  row.envelope = original;
  row.wraps.delete(recipient.device);

  cloud.swap(recipient.account);
  await owner.core.refresh();
  const read = await recipient.core.refresh();
  assert.equal(read.team.role, 'viewer');
  assert.equal(read.vaults[0].name, 'Workshop');
  assert.deepEqual(recipient.core.ringOf(id), owner.core.ringOf(id));
  assert.equal(JSON.stringify([...cloud.proofs.values()]).includes(invite.code), false);
  assert.ok(recipient.saved().joins[0].key);
  const wrap = row.wraps.get(recipient.device);
  assert.throws(() => S.unwrapVaultKey(wrap.wrap, { device: recipient.device, keys: injected }, id, 1));
});

test('space and personal engines stay separate, including files from an older personal PC', async () => {
  const data = path.join(work, 'isolation');
  const owner = path.join(data, 'owner');
  const other = path.join(data, 'other');
  const old = path.join(data, 'old');
  for (const root of [owner, other, old]) mkdirSync(root, { recursive: true });
  const folder = S.spaceFolder('Workshop');
  const id = randomUUID();
  const mount = { folder, id, team: randomUUID(), teamName: 'Mock workshop' };
  await S.saveMount(data, owner, mount);
  await S.saveMount(data, other, mount);
  write(owner, 'Only mine.md', 'Personal words');
  write(owner, `${folder}/Shared.md`, 'Shared words');
  const next = { ...mount, id: randomUUID(), folder: S.spaceFolder('Separate') };
  await S.saveMount(data, owner, next);
  write(owner, `${next.folder}/Other team.md`, 'Words for a separate space');

  const api = new S.MemoryServer().api();
  const personal = (await api.createVault('{}')).id;
  const team = (await api.createVault('{}')).id;
  const personalKey = new S.VaultKeys(randomBytes(32), personal);
  const sharedKey = new S.VaultKeys(randomBytes(32), team);
  const engine = (root, keys, excluded = () => [], readOnly = false) => new S.SyncEngine({
    api, root, keys,
    device: { id: randomUUID(), name: 'Mock PC' },
    writer: new S.FsWriter(root, { deviceName: 'Mock PC' }),
    store: new S.FileStateStore(path.join(data, randomUUID() + '.json')),
    excluded, pathAllowed: (rel) => S.physicalPath(root, rel), readOnly: () => readOnly,
  });
  const pers = (root) => engine(root, personalKey, () => S.spaceExclusions(data, root));
  const teamOwner = engine(path.join(owner, folder), sharedKey);
  const teamReader = engine(path.join(other, folder), sharedKey, undefined, true);
  await pers(owner).sync();
  await teamOwner.sync();
  await pers(other).sync();
  assert.equal(readFileSync(path.join(other, 'Only mine.md'), 'utf8'), 'Personal words');
  assert.equal(existsSync(path.join(other, folder, 'Shared.md')), false);
  await teamReader.sync();
  assert.equal(readFileSync(path.join(other, folder, 'Shared.md'), 'utf8'), 'Shared words');
  assert.equal(existsSync(path.join(other, folder, 'Only mine.md')), false);
  assert.equal(existsSync(path.join(other, next.folder, 'Other team.md')), false);

  write(old, `${folder}/Shared.md`, 'Older personal sync tried to replace it');
  await engine(old, personalKey).sync();
  await pers(owner).sync();
  assert.equal(readFileSync(path.join(owner, folder, 'Shared.md'), 'utf8'), 'Shared words');
  write(other, `${folder}/Viewer.md`, 'Local edit should never upload');
  assert.equal((await teamReader.sync()).pushed, 0);
  await teamOwner.sync();
  assert.equal(existsSync(path.join(owner, folder, 'Viewer.md')), false);

  assert.deepEqual(S.spaceExclusions(data, path.join(owner, folder)), ['']);
  assert.equal(S.inSpace('team/workshop/notes.md', folder), true);
  assert.equal(S.inSpace('Team/Workshops/notes.md', folder), false);
  await assert.rejects(() => S.saveMount(data, owner, { ...next, folder: 'Team/Workshop' }));
  if (process.platform !== 'win32') {
    symlinkSync(owner, path.join(other, folder, 'shortcut'));
    assert.equal(await S.physicalPath(other, `${folder}/shortcut/Only mine.md`), false);
  }
});

test('encrypted folder backups keep both personal uploads and older restores out of a space', async () => {
  const data = path.join(work, 'folder-backup');
  const owner = path.join(data, 'library');
  const old = path.join(data, 'earlier-library');
  const fresh = path.join(data, 'fresh-library');
  const remote = path.join(data, 'backup-location');
  for (const folder of [owner, old, fresh, remote]) mkdirSync(folder, { recursive: true });
  const mount = { folder: S.spaceFolder('Workshop'), id: randomUUID(), team: randomUUID(), teamName: 'Mock workshop' };
  await S.saveMount(data, owner, mount);
  const phrase = randomBytes(15).toString('base64url');
  write(owner, 'Personal.md', 'A personal note');
  write(owner, `${mount.folder}/Shared.md`, 'Space notes survive');
  const build = (root, exclude) => new S.SyncFolder({
    root: () => root, prefs: () => ({ folder: remote }), passphrase: async () => phrase,
    stateDir: () => path.join(data, `state-${path.basename(root)}`),
    device: { id: randomUUID(), name: 'Mock PC' },
    excluded: exclude ? () => S.spaceExclusions(data, root) : undefined,
    trash: async (file) => rmSync(file),
    scrypt: { N: 16384, r: 8, p: 1 },
  });
  const current = build(owner, true);
  const earlier = build(old, false);
  const newPc = build(fresh, false);
  await current.prepare(remote, phrase);
  assert.equal((await current.sync()).sent, 1);
  await newPc.sync();
  assert.equal(readFileSync(path.join(fresh, 'Personal.md'), 'utf8'), 'A personal note');
  assert.equal(existsSync(path.join(fresh, mount.folder, 'Shared.md')), false);
  await earlier.sync();
  write(old, `${mount.folder}/Shared.md`, 'An older backup tries to overwrite a shared note');
  await earlier.sync();
  await current.sync();
  assert.equal(readFileSync(path.join(owner, mount.folder, 'Shared.md'), 'utf8'), 'Space notes survive');
});

test('publishing excludes shared notes, embeds and aliases from the output', async () => {
  const data = path.join(work, 'publish');
  const root = path.join(data, 'library');
  mkdirSync(root, { recursive: true });
  const folder = S.spaceFolder('Work');
  await S.saveMount(data, root, { id: randomUUID(), team: randomUUID(), teamName: 'Mock workshop', folder });
  write(root, 'Personal.md', 'Personal note');
  write(root, `${folder}/Draft.md`, 'Shared note');
  write(root, `${folder}/Attachment.txt`, 'Shared attachment');
  const source = {
    root: () => root,
    notes: () => [{ path: 'Personal.md' }, { path: `${folder}/Draft.md` }],
    resolve: (target) => target,
    readText: (rel) => readFileSync(path.join(root, rel), 'utf8'),
    readFile: (rel) => readFileSync(path.join(root, rel)),
  };
  const site = S.personalPublication(data, source);
  assert.deepEqual(site.notes().map((note) => note.path), ['Personal.md']);
  assert.throws(() => site.readText(`${folder}/Draft.md`), /Team notes cannot be published/);
  assert.equal(site.resolve(`${folder}/Attachment.txt`, 'Personal.md'), null);
  assert.equal(site.readFile(`${folder}/Attachment.txt`), null);
  if (process.platform !== 'win32') {
    symlinkSync(path.join(root, folder, 'Attachment.txt'), path.join(root, 'alias.txt'));
    assert.equal(site.readFile('alias.txt'), null);
  }
  assert.equal(site.readText('Personal.md'), 'Personal note');
});

test('a PC waiting for a newer key keeps its sync cursor on the last openable change', async () => {
  const id = randomUUID();
  const { ring } = S.newTeamVault(id, 'Workshop');
  const latest = S.rotateRing(ring);
  const root = path.join(work, 'epoch');
  mkdirSync(root);
  const state = path.join(root, '.state.json');
  const keys = new S.TeamKeyRing(latest, id);
  const rel = 'Draft.md';
  const slot = keys.slot(rel);
  const api = new S.MemoryServer().api();
  api.changes = async (_id, since) => ({
    head: 1,
    changes: since ? [] : [{ seq: 1, slot, epoch: 2, base: 0, device: randomUUID(), at: Date.now(), deleted: true, blobs: [], size: 0,
      meta: keys.sealMeta(slot, { v: 1, id: randomUUID(), path: rel, deleted: true, by: 'Mock PC' }) }],
  });
  let asked = 0;
  const engine = (keys) => new S.SyncEngine({
    api, root, keys, device: { id: randomUUID(), name: 'Mock PC' }, writer: new S.FsWriter(root, { deviceName: 'Mock PC' }),
    store: new S.FileStateStore(state), excluded: () => [], readOnly: () => true, needsKey: () => { asked++; },
  });
  await assert.rejects(() => engine(new S.TeamKeyRing(ring, id)).sync(), { code: 'stale_epoch' });
  assert.equal(asked, 1);
  assert.equal(JSON.parse(readFileSync(state, 'utf8')).cursor, 0);
  await engine(keys).sync();
  assert.equal(JSON.parse(readFileSync(state, 'utf8')).cursor, 1);
});

test('local team notices target the right account and ignore prose outside its space', () => {
  const a = { accountId: randomUUID(), name: 'Perrin Reed', email: 'perrin@example.invalid', me: true };
  const b = { accountId: randomUUID(), name: 'Perrin Reed', email: 'other@example.invalid', me: false };
  const c = { accountId: randomUUID(), name: 'Jory Quill', email: 'jory@example.invalid', me: false };
  const text = `# Work\n- [ ] Draft the brief — ${S.teamMark(a, 'owner')} 🆔 brief\n${S.teamMark(b, 'mention')} review this\n@Perrin Reed review this\n@Jory Quill review this\n\n\`\`\`\n${S.teamMark(a, 'mention')}\n\`\`\`\n`;
  const list = S.teamNoteEvents(text, [a, b, c]);
  assert.deepEqual(list.map(({ kind, account }) => [kind, account]), [['team-task', a.accountId], ['team-mention', b.accountId], ['team-mention', c.accountId]]);
  const mount = { id: randomUUID(), team: randomUUID(), folder: 'Team/Work' };
  const people = new Map([[mount.team, [a, b, c]]]);
  const notes = [{ path: 'Private.md', text }, { path: 'Team/Work/Shared.md', text }];
  const result = S.teamActivity(work, [mount], people, notes);
  assert.equal(result.notices.length, 1);
  assert.equal(result.notices[0].line, 1);
  assert.equal(result.assigned.has(mount.team), true);
  const edited = notes.map((note) => ({ ...note, text: note.text.replace('Draft the brief', 'Revise the brief') }));
  assert.equal(S.teamActivity(work, [mount], people, edited).notices[0].key, result.notices[0].key);
});

test('a join proof pinned but not used before the invite runs out gives the key to no one', async () => {
  const cloud = directory();
  const owner = cloud.makePerson('lead', 'owner');
  const recipient = cloud.makePerson('reader');
  await owner.core.refresh();
  const id = (await owner.core.createVault('Workshop')).vaults[0].id;
  const invite = (await owner.core.invite(recipient.email, 'member')).invites[0];
  await recipient.core.join(invite.link);
  // The owner's PC checks the proof, but the key can't be sent yet.
  const addWraps = owner.api.addWraps;
  owner.api.addWraps = async () => { throw new Error('offline'); };
  await owner.core.refresh();
  owner.api.addWraps = addWraps;
  const row = cloud.vaults.get(id);
  assert.equal(row.wraps.has(recipient.device), false);
  const realNow = Date.now;
  Date.now = () => realNow() + 5 * 60_000;
  try {
    await owner.core.refresh();
    assert.equal(row.wraps.has(recipient.device), false, 'the run-out join no longer vouches for the PC');
  } finally {
    Date.now = realNow;
  }
  await owner.core.refresh();
  assert.equal(row.wraps.has(recipient.device), true, 'while it was still open it did');
  // Once given the key through its join, the PC stays trusted after the invite runs out (a later new key reaches it).
  row.wraps.delete(recipient.device);
  Date.now = () => realNow() + 5 * 60_000;
  try {
    await owner.core.refresh();
  } finally {
    Date.now = realNow;
  }
  assert.equal(row.wraps.has(recipient.device), true);
});
