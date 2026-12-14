import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import { appClient, appCore, attach, localRelay, runLiveE2E, waitFor } from '../tools/live-e2e.mjs';

let work, C;
const cloudDir = process.env.IRONLEAF_LIVE_CLOUD_DIR;
const note = 'Workshop.md';
before(async () => {
  work = await appCore();
  C = work.core;
});
after(async () => work?.close());

function rng(seed) {
  return (n) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 8) % n;
  };
}

test('900 random concurrent Markdown revisions retain every independent change', () => {
  const random = rng(27);
  for (let n = 0; n < 900; n++) {
    const lines = Array.from({ length: 40 }, (_, i) => `Line ${i} stays.\n`);
    const a = [...lines];
    const b = [...lines];
    const expected = [...lines];
    const available = [...lines.keys()];
    for (let i = 0; i < 15; i++) {
      const [at] = available.splice(random(available.length), 1);
      const target = random(2) ? a : b;
      target[at] = expected[at] = `New phrase ${n}-${i}.\n`;
    }
    assert.equal(C.mergeNote(lines.join(''), a.join(''), b.join('')), expected.join(''), `case ${n}`);
  }
});

test('merge retains unknown YAML blocks, raw line endings, insertions and genuine conflicts', () => {
  const base = '---\r\ntitle: Plans\r\nunknown:\r\n  nested: [some, items]\r\n---\r\nOne\r\nTwo\r\n';
  const mine = base.replace('Plans', 'Workshop').replace('One', 'First');
  const theirs = base.replace('Two', 'Second').replace('  nested:', '# Keep this\r\n  nested:');
  assert.equal(C.mergeNote(base, mine, theirs), theirs.replace('Plans', 'Workshop').replace('One', 'First'));
  assert.equal(C.mergeNote('First\nLast\n', 'First\nMine\nLast\n', 'First\nTheirs\nLast\n'), 'First\nTheirs\nMine\nLast\n');
  assert.equal(C.mergeNote('Base\n', 'Mine\n', 'Theirs\n'), null);
  assert.equal(C.mergeNote('---\na: 1\n---\n', '---\na: 2\n---\n', '---\na: 3\n---\n'), null);
  assert.equal(C.mergeNote('one\ntwo\n', 'ONE\ntwo\n', 'one\nTWO\n'), 'ONE\nTWO\n');
  assert.equal(C.mergeNote('one\ntwo\n', 'two\n', 'ONE\ntwo\n'), null);
});

async function enginePair() {
  const server = new C.MemoryServer();
  const api = server.api();
  const { id } = await api.createVault('{}');
  const key = new C.VaultKeys(randomBytes(32), id);
  const make = async () => {
    const parent = path.join(work.dir, randomUUID());
    const dir = path.join(parent, 'notes');
    await mkdir(dir, { recursive: true });
    const versions = [];
    const newEngine = () => new C.SyncEngine({
      api: server.api(), keys: key, root: dir, device: { id: randomUUID(), name: 'Another PC' },
      writer: new C.FsWriter(dir, { deviceName: 'Another PC', trash: async () => {} }),
      store: new C.FileStateStore(path.join(parent, 'state.json')),
      noteBases: new C.NoteBases(path.join(parent, 'bases'), key), excluded: () => [],
      keepVersions: async (...inputs) => { versions.push(inputs); },
    });
    return { dir, versions, engine: newEngine(), newEngine, write: (text) => writeFile(path.join(dir, note), text), read: () => readFile(path.join(dir, note), 'utf8') };
  };
  return { server, id, a: await make(), b: await make() };
}

test('guarded engine merges after restart and blob expiry, then converges without a copy', async () => {
  const { a, b, server, id } = await enginePair();
  const base = '---\nowner: A\nstate: Draft\n---\nFirst line\nOther line\n';
  await a.write(base);
  await a.engine.sync();
  await b.engine.sync();
  const vault = server.vaults.get(id);
  const expired = [...vault.blobs.keys()];
  const mine = base.replace('Draft', 'Ready').replace('First line', 'First words');
  const theirs = base.replace('owner: A', 'owner: AA').replace('Other line', 'More words');
  await a.write(mine);
  await b.write(theirs);
  await a.engine.sync();
  for (const hash of expired) vault.blobs.delete(hash);
  b.engine = b.newEngine();
  const result = await b.engine.sync();
  assert.equal(result.conflicts, 0);
  assert.deepEqual(b.versions, [[note, theirs, mine]]);
  await a.engine.sync();
  assert.equal(await a.read(), '---\nowner: AA\nstate: Ready\n---\nFirst words\nMore words\n');
  assert.equal(await b.read(), await a.read());
  assert.deepEqual(await readdir(b.dir), [note]);
});

test('guarded engine keeps both versions of a genuine same-line conflict', async () => {
  const { a, b } = await enginePair();
  await a.write('First line\n');
  await a.engine.sync();
  await b.engine.sync();
  await a.write('First line, watched\n');
  await b.write('First line, checked twice\n');
  await a.engine.sync();
  assert.equal((await b.engine.sync()).conflicts, 1);
  assert.deepEqual(b.versions, [[note, 'First line, checked twice\n', 'First line, watched\n']]);
  assert.equal((await readdir(b.dir)).length, 2);
});

test('deterministic Yjs seeds merge once and keep concurrent words with duplicate or reordered updates', () => {
  const base = 'Plans\nKeep 🌱 growing.\n';
  const docs = Array.from({ length: 3 }, () => new C.LiveDocument(() => {}));
  for (const doc of docs) doc.seed(base);
  const vectors = docs.map((doc) => doc.vector());
  for (const doc of docs) for (const peer of docs) doc.apply(peer.update());
  assert.ok(docs.every((doc) => doc.text === base));
  docs[0].edit(base, 'Plans\nKeep 🌱 growing.\nAdd stakes.\n');
  docs[1].edit(base, 'Plans\nKeep 🌿 growing.\n');
  docs[2].edit(base, '# Plans\nKeep 🌱 growing.\nMulch tomorrow.\n');
  const messages = docs.map((doc, index) => doc.update(vectors[index]));
  for (const [i, doc] of docs.entries()) {
    for (const ix of [i, (i + 2) % 3, (i + 1) % 3, i]) doc.apply(messages[ix]);
  }
  for (const doc of docs) assert.equal(doc.text, docs[0].text);
  for (const word of ['Add stakes.', 'Mulch tomorrow.', '🌿', '# Plans']) assert.ok(docs[0].text.includes(word));
  for (const doc of docs) doc.dispose();
});

test('cipher rejects replay, a changed envelope, wrong rooms and old connection identities', () => {
  const key = new C.VaultKeys(randomBytes(32), randomUUID());
  const a = randomBytes(16).toString('hex');
  const b = randomBytes(16).toString('hex');
  const room = 'a'.repeat(64);
  const from = new C.LiveCipher(key, room, 1, a);
  const to = new C.LiveCipher(key, room, 1, b);
  const other = new C.LiveCipher(key, 'b'.repeat(64), 1, b);
  const peers = new Map([[a, true]]);
  const first = from.encode('write', { text: 'A pencil mark' });
  const late = from.encode('write', { text: 'A second mark' });
  assert.ok(to.decode(late, peers));
  assert.equal(to.decode({ ...first, seq: 4 }, peers), null);
  assert.equal(to.decode(first, new Map([[a, false]])), null);
  assert.equal(other.decode(first, peers), null);
  assert.ok(to.decode(first, peers));
  assert.equal(to.decode(first, peers), null);
  to.retain(new Map());
  assert.equal(to.decode(late, new Map()), null);
  assert.equal(first.data.includes('pencil'), false);
});

test('two app cores exchange a note, comment and reply across the real local relay', { skip: !cloudDir && 'Set IRONLEAF_LIVE_CLOUD_DIR to the server checkout with its installed dependencies' }, async () => {
  assert.match(await runLiveE2E(cloudDir), /converged/);
});

test('three app cores recover dropped, reordered and offline typing and leave one starting text', { skip: !cloudDir && 'Local relay dependencies are unavailable' }, async () => {
  const relay = await localRelay(cloudDir);
  try {
    const base = 'Starting words.\nA second line.\n';
    const keys = new C.VaultKeys(randomBytes(32), relay.vault);
    const a = appClient(C, keys, base);
    const b = appClient(C, keys, base);
    const c = appClient(C, keys, base);
    const member = relay.enrol();
    await attach(relay, relay.enrol(), a);
    let holding = false;
    const held = [];
    await attach(relay, relay.enrol(), b, { incoming(frame) {
      if (!holding || JSON.parse(frame).kind !== 'write') return true;
      held.push(frame);
      return false;
    } });
    let socket = await attach(relay, member, c);
    await waitFor(() => [a, b, c].every((x) => x.session.cursors.length === 2));
    holding = true;
    a.session.edit(base, base + 'Fold paper.\n');
    a.session.edit(base + 'Fold paper.\n', base + 'Fold paper.\nMark the edges.\n');
    socket.close();
    await once(socket, 'close');
    const mine = c.session.text;
    c.session.edit(mine, 'Carry a ruler.\n' + mine);
    await waitFor(() => held.length >= 2);
    holding = false;
    b.session.receive(held[1]);
    // The first packet is lost. A state-vector exchange repairs the missing dependency.
    b.session.pulse();
    await waitFor(() => b.session.text.includes('Mark the edges.'));
    socket = await attach(relay, member, c);
    for (const x of [a, b, c]) x.session.pulse();
    await waitFor(() => [a, b, c].every((x) => x.session.text === a.session.text && x.session.text.includes('Carry a ruler.')));
    assert.equal(a.session.text.match(/Starting words\./g).length, 1);
    assert.equal(a.session.text.match(/Fold paper\./g).length, 1);
    socket.close();
  } finally {
    await relay.close();
  }
});

test('an arriving PC edits from its last synced text after taking the room state', { skip: !cloudDir && 'Local relay dependencies are unavailable' }, async () => {
  const relay = await localRelay(cloudDir);
  try {
    const base = 'Starting line.\nSecond line.\n';
    const keys = new C.VaultKeys(randomBytes(32), relay.vault);
    const a = appClient(C, keys, base);
    await attach(relay, relay.enrol(), a);
    await waitFor(() => a.session.canUpload);
    a.session.edit(base, 'Changed by the room.\nSecond line.\n');
    const b = appClient(C, keys, base, { text: 'Starting line.\nOffline notes.\n' });
    await attach(relay, relay.enrol(), b);
    await waitFor(() => a.session.text === b.session.text && a.session.text === 'Changed by the room.\nOffline notes.\n');
  } finally {
    await relay.close();
  }
});

test('relay rejects a stranger, removed member, viewer update, oversize frame and repeated sequence', { skip: !cloudDir && 'Local relay dependencies are unavailable' }, async () => {
  const relay = await localRelay(cloudDir, { checkEvery: 30 });
  try {
    const room = 'e'.repeat(64);
    const stranger = relay.enrol('member', { active: false });
    await assert.rejects(relay.connect(stranger, room, () => {}), /403/);
    await assert.rejects(relay.connect(relay.enrol('member', { seat: false }), room, () => {}), /403/);
    const frames = [];
    const observer = await relay.connect(relay.enrol(), room, (message) => frames.push(JSON.parse(message)));
    const member = relay.enrol();
    const removed = await relay.connect(member, room, () => {});
    const gone = once(removed, 'close');
    member.active = false;
    await relay.relay.teamChanged(member.team);
    assert.equal((await gone)[0], 1008);
    await assert.rejects(relay.connect(member, room, () => {}), /403/);
    const review = relay.enrol();
    const expired = await relay.connect(review, room, () => {});
    const denied = once(expired, 'close');
    review.entitled = false;
    assert.equal((await denied)[0], 1008);
    async function sender(role) {
      const messages = [];
      const socket = await relay.connect(relay.enrol(role), room, (message) => messages.push(JSON.parse(message)));
      await waitFor(() => !!messages.find((message) => message.type === 'roster'));
      const id = messages[0].you;
      return { socket, frame: (kind, seq) => JSON.stringify({ kind, sender: id, seq, data: randomBytes(60).toString('base64url') }) };
    }
    let connection = await sender('viewer');
    const present = connection.frame('presence', 1);
    connection.socket.send(present);
    await waitFor(() => frames.some((frame) => frame.data === JSON.parse(present).data));
    const closed = once(connection.socket, 'close');
    connection.socket.send(connection.frame('write', 2));
    assert.equal((await closed)[0], 1008);
    connection = await sender('member');
    const packet = connection.frame('write', 1);
    connection.socket.send(packet);
    const replay = once(connection.socket, 'close');
    connection.socket.send(packet);
    assert.equal((await replay)[0], 1008);
    assert.equal(frames.filter((frame) => frame.data === JSON.parse(packet).data).length, 1);
    connection = await sender('member');
    const large = once(connection.socket, 'close');
    connection.socket.send('a'.repeat(relay.maxFrame + 1));
    assert.ok([1009, 1011].includes((await large)[0]));
    observer.close();
  } finally {
    await relay.close();
  }
});

test('large notes merge distant edits and retain distinct inserted words through adjacent changes', () => {
  const lines = Array.from({ length: 10_000 }, (_, i) => `Workshop item ${i}\n`);
  const mine = [...lines];
  const theirs = [...lines];
  mine[1] = 'First local edit\n';
  mine[9_000] = 'Last local edit\n';
  theirs[5_000] = 'Remote edit\n';
  const combined = [...mine];
  combined[5_000] = theirs[5_000];
  assert.equal(C.mergeNote(lines.join(''), mine.join(''), theirs.join('')), combined.join(''));
  assert.equal(C.mergeNote('Sentence', 'Sentence from here', 'Sentence from there'), 'Sentence from there from here');
});

test('concurrent comment sidecars retain replies and unknown fields after a guarded pull', async () => {
  const { a, b } = await enginePair();
  const rel = '.neuralvault/comments/Workshop.md.json';
  const save = async (pc, replies) => {
    await mkdir(path.dirname(path.join(pc.dir, rel)), { recursive: true });
    await writeFile(path.join(pc.dir, rel), JSON.stringify({
      version: 1, futureField: { retained: true },
      threads: [{ id: 'thread', anchor: { quote: 'Work', start: 0, futureAnchor: 'kept' }, resolved: false, messages: replies.map((id) => ({ id, text: id })) }],
    }));
  };
  await save(a, ['original']);
  await a.engine.sync();
  await b.engine.sync();
  await save(a, ['original', 'first reply']);
  await save(b, ['original', 'second reply']);
  await a.engine.sync();
  assert.equal((await b.engine.sync()).conflicts, 0);
  await a.engine.sync();
  const doc = JSON.parse(await readFile(path.join(a.dir, rel), 'utf8'));
  assert.deepEqual(doc.futureField, { retained: true });
  assert.equal(doc.threads[0].anchor.futureAnchor, 'kept');
  assert.deepEqual(new Set(doc.threads[0].messages.map(({ text }) => text)), new Set(['original', 'first reply', 'second reply']));
});

test('recent versions and each PC’s read marks are persisted through the protected store', async () => {
  const key = randomBytes(32);
  const file = path.join(work.dir, 'activity.bin');
  const protect = {
    available: () => true,
    encrypt: (value) => C.seal(key, Buffer.from(value), 'activity'),
    decrypt: (value) => C.open(key, value, 'activity').toString(),
  };
  let activity = new C.LiveActivity(file, protect, () => {});
  activity.record({ seq: 7, path: note, at: 123, who: 'Workshop editor' });
  assert.deepEqual(activity.view().unread, [note]);
  activity.read(note);
  await activity.flush();
  assert.equal((await readFile(file)).includes(Buffer.from(note)), false);
  activity = new C.LiveActivity(file, protect, () => {});
  await activity.load();
  assert.deepEqual(activity.view().unread, []);
  assert.equal(activity.view().changes[0].who, 'Workshop editor');
  activity.record({ seq: 8, path: note, at: 987, who: 'Workshop editor' });
  assert.deepEqual(activity.view().unread, [note]);
  await activity.flush();
});

test('only one live editor uploads and closing it hands the next save to the other writer', { skip: !cloudDir && 'Local relay dependencies are unavailable' }, async () => {
  const relay = await localRelay(cloudDir);
  try {
    const text = 'Workshop notes\n';
    const keys = new C.VaultKeys(randomBytes(32), relay.vault);
    const a = appClient(C, keys, text);
    const b = appClient(C, keys, text);
    const c = appClient(C, keys, text);
    const first = await attach(relay, relay.enrol(), a);
    const second = await attach(relay, relay.enrol(), b);
    const watcher = await attach(relay, relay.enrol('viewer'), c);
    await waitFor(() => [a, b, c].every(({ session }) => session.cursors.length === 2));
    await waitFor(() => Number(a.session.canUpload) + Number(b.session.canUpload) === 1);
    assert.equal(c.session.canUpload, false);
    assert.equal(c.session.readonly, true);
    const writer = a.session.canUpload ? a : b;
    writer.session.edit(text, text + 'This reaches every PC.\n');
    await waitFor(() => c.session.text.includes('This reaches every PC.'));
    const [leader, other] = writer === a ? [first, b] : [second, a];
    const left = once(leader, 'close');
    leader.terminate();
    await left;
    other.session.pulse();
    await waitFor(() => other.session.cursors.length === 1 && other.session.canUpload);
    watcher.close();
  } finally {
    await relay.close();
  }
});

test('a newcomer waits for a full snapshot when a live edit arrives first', { skip: !cloudDir && 'Local relay dependencies are unavailable' }, async () => {
  const relay = await localRelay(cloudDir);
  try {
    const base = 'First line.\nSecond line.\n';
    const keys = new C.VaultKeys(randomBytes(32), relay.vault);
    const a = appClient(C, keys, base);
    const b = appClient(C, keys, base, { text: 'First line.\nSecond line.\nNewcomer’s work.\n' });
    await attach(relay, relay.enrol(), a);
    await waitFor(() => a.session.canUpload);
    const delay = [];
    const receiver = randomBytes(16).toString('hex');
    const isFull = (frame) => {
      const packet = JSON.parse(frame);
      const ref = new C.LiveCipher(keys, b.session.room, 1, receiver);
      return ref.decode(packet, new Map([[packet.sender, true]]))?.message.full;
    };
    let hold = true;
    await attach(relay, relay.enrol(), b, { incoming(frame) {
      if (!hold || JSON.parse(frame).kind !== 'write') return true;
      delay.push(frame);
      return false;
    } });
    await waitFor(() => delay.some(isFull));
    a.session.edit(base, 'Already in the room.\n' + base);
    await waitFor(() => delay.some((frame) => isFull(frame) === false));
    b.session.receive(delay.find((frame) => isFull(frame) === false));
    assert.equal(b.session.text, 'First line.\nSecond line.\nNewcomer’s work.\n');
    b.session.receive(delay.find(isFull));
    hold = false;
    b.session.pulse();
    await waitFor(() => a.session.text === b.session.text && a.session.text === 'Already in the room.\nFirst line.\nSecond line.\nNewcomer’s work.\n');
  } finally {
    await relay.close();
  }
});

test('team space scope keeps space-relative rooms, rekeys mid-edit across epochs, and closes calmly on access removal', { skip: !cloudDir && 'Local relay dependencies are unavailable' }, async () => {
  const relay = await localRelay(cloudDir);
  try {
    const teamId = randomUUID();
    const { ring: ring1 } = C.newTeamVault(relay.vault, 'Design');
    const ring2 = C.rotateRing(ring1);
    const keys1 = new C.TeamKeyRing(ring1, relay.vault);
    const keys2 = new C.TeamKeyRing(ring2, relay.vault);
    const base = '# Space plan\n\nStarting line.\n';

    // 1. LiveSession mid-edit rekey across epoch 1 -> epoch 2 with space-relative path
    const editorA = appClient(C, keys1, base, { path: 'Specs/Plan.md', name: 'Avery' });
    const editorB = appClient(C, keys1, base, { path: 'Specs/Plan.md', name: 'Blair' });
    const viewerC = appClient(C, keys1, base, { path: 'Specs/Plan.md', name: 'Casey', writable: () => false });
    const memberA = relay.enrol('member');
    const memberB = relay.enrol('member');
    const memberC = relay.enrol('viewer');
    const sockA1 = await attach(relay, memberA, editorA);
    const sockB1 = await attach(relay, memberB, editorB);
    const sockC1 = await attach(relay, memberC, viewerC);
    await waitFor(() => [editorA, editorB, viewerC].every((c) => c.session.cursors.length === 2));
    assert.equal(viewerC.session.readonly, true);
    editorA.session.edit(base, base + 'Epoch 1 edit.\n');
    await waitFor(() => editorB.session.text.includes('Epoch 1 edit.') && viewerC.session.text.includes('Epoch 1 edit.'));

    // Rotate key mid-edit: room ID changes and epoch increments to 2
    const oldRoom = editorA.session.room;
    const closed1 = Promise.all([once(sockA1, 'close'), once(sockB1, 'close'), once(sockC1, 'close')]);
    sockA1.close();
    sockB1.close();
    sockC1.close();
    await closed1;
    for (const m of [memberA, memberB, memberC]) m.epoch = 2;
    editorA.session.rekey(keys2, 2);
    editorB.session.rekey(keys2, 2);
    viewerC.session.rekey(keys2, 2);
    assert.notEqual(editorA.session.room, oldRoom);
    // Offline edit while rekeying
    const mid = editorB.session.text;
    editorB.session.edit(mid, mid + 'During rotation.\n');
    const sockA2 = await attach(relay, memberA, editorA);
    const sockB2 = await attach(relay, memberB, editorB);
    const sockC2 = await attach(relay, memberC, viewerC);
    await waitFor(() => editorA.session.text.includes('During rotation.') && viewerC.session.text.includes('During rotation.'));
    const afterRot = editorA.session.text;
    editorA.session.edit(afterRot, afterRot + 'Epoch 2 edit.\n');
    await waitFor(() => editorB.session.text.includes('Epoch 2 edit.') && viewerC.session.text.includes('Epoch 2 edit.'));
    assert.equal(editorA.session.text.match(/Starting line\./g).length, 1);
    sockA2.close();
    sockB2.close();
    sockC2.close();

    // 2. NoteSyncScope maps space-relative paths to library paths, tags activity with vaultId/teamId, and closes calmly on removal
    const spaceDir = path.join(work.dir, 'space-scope', 'Team', 'Design');
    await mkdir(path.join(spaceDir, 'Specs'), { recursive: true });
    await writeFile(path.join(spaceDir, 'Specs', 'Plan.md'), base);
    const updates = [];
    let activityTicks = 0;
    const protectKey = randomBytes(32);
    const protect = {
      available: () => true,
      encrypt: (value) => C.seal(protectKey, Buffer.from(value), 'scope-act'),
      decrypt: (value) => C.open(protectKey, value, 'scope-act').toString('utf8'),
    };
    const scope = new C.NoteSyncScope({
      root: spaceDir,
      folder: 'Team/Design',
      team: teamId,
      dir: path.join(work.dir, 'space-meta'),
      protect,
      device: randomUUID(),
      keyDevice: () => randomUUID(),
      name: () => 'Avery',
      apiBase: () => 'https://127.0.0.1:1',
      token: async () => null,
      mayWrite: async () => true,
      initialAccess: 'edit',
      excluded: () => [],
      paused: () => false,
      update: (u) => updates.push(u),
      activityChanged: () => { activityTicks++; },
    }, keys1, 1);
    try {
      const lease = randomUUID();
      const opened = await scope.open('Specs/Plan.md', lease, base);
      assert.equal(opened?.path, 'Team/Design/Specs/Plan.md');
      assert.equal(opened?.readOnly, false);
      scope.activity.record({ seq: 1, path: 'Specs/Plan.md', at: Date.now(), who: 'Blair' });
      const act = scope.view();
      assert.equal(act.changes.length, 1);
      assert.equal(act.changes[0].path, 'Team/Design/Specs/Plan.md');
      assert.equal(act.changes[0].vaultId, relay.vault);
      assert.equal(act.changes[0].teamId, teamId);
      assert.deepEqual(act.unread, ['Team/Design/Specs/Plan.md']);
      // Pulling access closes the session calmly with accessRemoved and hides activity
      scope.setAccess('removed');
      const last = updates.at(-1);
      assert.equal(last?.path, 'Team/Design/Specs/Plan.md');
      assert.equal(last?.accessRemoved, true);
      assert.equal(last?.readOnly, true);
      assert.deepEqual(last?.cursors, []);
      assert.deepEqual(scope.view(), { changes: [], unread: [] });
      assert.ok(activityTicks >= 1);
      // Opening again after removal calmly reports accessRemoved
      const reopened = await scope.open('Specs/Plan.md', lease, base);
      assert.equal(reopened?.accessRemoved, true);
      assert.equal(reopened?.path, 'Team/Design/Specs/Plan.md');
    } finally {
      await scope.stop();
    }
  } finally {
    await relay.close();
  }
});

/** A relay in this process: each connection gets an ID, rosters list writers in arrival order, frames fan out. */
function memoryRelay() {
  const members = new Map();
  const queue = [];
  const sent = [];
  return {
    sent,
    add(id, session, write = true) {
      members.set(id, { session, write });
      session.connect((frame) => (queue.push([id, frame]), sent.push([id, JSON.parse(frame)])));
    },
    roster() {
      const list = [...members].map(([id, m]) => ({ id, write: m.write }));
      for (const [id, m] of members) m.session.receive(JSON.stringify({ type: 'roster', you: id, members: list }));
    },
    flush() {
      for (let i = 0; queue.length && i < 1000; i++) {
        const [from, frame] = queue.shift();
        for (const [id, m] of members) if (id !== from) m.session.receive(frame);
      }
    },
  };
}
const peerId = () => randomBytes(16).toString('hex');

test('live joining: two current PCs still join and edit together', () => {
  const keys = new C.VaultKeys(randomBytes(32), randomUUID());
  const relay = memoryRelay();
  const a = appClient(C, keys, 'Plans\n');
  const b = appClient(C, keys, 'Plans\n');
  relay.add(peerId(), a.session);
  relay.roster();
  relay.flush();
  relay.add(peerId(), b.session);
  relay.roster();
  relay.flush();
  // The newcomer's typing reaches the first writer only once it has joined.
  b.session.edit('Plans\n', 'Plans\nBook the hall.\n');
  relay.flush();
  a.session.edit(a.session.text, `${a.session.text}Order chairs.\n`);
  relay.flush();
  assert.equal(a.session.text, 'Plans\nBook the hall.\nOrder chairs.\n');
  assert.equal(b.session.text, a.session.text);
});

test('live joining: an old full copy of the note sent again into a new session is never taken', () => {
  const keys = new C.VaultKeys(randomBytes(32), randomUUID());
  // An earlier session: A is the first writer and sends its full copy, answers B's request, and so on.
  const old = memoryRelay();
  const idA = peerId();
  const idB = peerId();
  const a = appClient(C, keys, 'Old figures\n');
  const b1 = appClient(C, keys, 'Old figures\n');
  old.add(idA, a.session);
  old.roster();
  old.add(idB, b1.session);
  old.roster();
  old.flush();
  const fulls = old.sent.filter(([from, f]) => from === idA && f.kind === 'write').map(([, f]) => JSON.stringify(f));
  assert.ok(fulls.length >= 2, 'a broadcast copy and the answer to B');
  // Later, B opens the note again; a relay that kept those frames names A (same ID) as the room's first writer.
  for (const [you, frame] of [[peerId(), fulls[0]], [idB, fulls[1]], [idB, fulls[0]]]) {
    const b = appClient(C, keys, 'Current figures\n');
    const writes = [];
    b.session.connect((f) => JSON.parse(f).kind === 'write' && writes.push(f));
    b.session.receive(JSON.stringify({ type: 'roster', you, members: [{ id: idA, write: true }, { id: you, write: true }] }));
    b.session.receive(frame);
    assert.equal(b.session.text, 'Current figures\n');
    assert.equal(b.session.canUpload, false, 'still joining');
    assert.deepEqual(writes, []);
  }
});
