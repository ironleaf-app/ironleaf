// node --test tests/relation-sync.test.mjs — the relations seam (src/main/relation-sync.ts; 10.0 Endless Tech, b1links):
// every note write plans the changed relation properties through the shared planner and writes the back-links back
// through the guarded write, whoever wrote — the editor, note fields, a view cell, an agent, the CLI, an import. Pure
// planning plus a host-injected applier, driven here on made-up bakery notes in memory.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-relation-sync-'));
let S;
let F;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * as S from ${JSON.stringify(path.join(root, 'src/main/relation-sync.ts'))};\nexport * as F from ${JSON.stringify(path.join(root, 'src/shared/frontmatter.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 's.mjs'), format: 'esm' }, logLevel: 'silent' });
  ({ S, F } = await import(pathToFileURL(path.join(work, 's.mjs')).href));
});
after(() => rmSync(work, { recursive: true, force: true }));

const note = (body, props = {}) => {
  const lines = Object.entries(props).map(([k, v]) => `${k}: ${JSON.stringify(v)}`);
  return lines.length ? `---\n${lines.join('\n')}\n---\n\n${body}\n` : `${body}\n`;
};

/** The seam's world in memory: texts by path, read fresh and written guarded (a write fails when told to). */
function world(texts, { fail = new Set() } = {}) {
  const disk = new Map(Object.entries(texts));
  const by = () => {
    const notes = [...disk.keys()].map((p) => ({ path: p, title: p.split('/').pop().replace(/\.md$/i, '') }));
    return { notes, propsOf: (p) => F.readProps(disk.get(p) ?? '') };
  };
  const host = {
    reads: 0,
    written: [],
    read: async (p) => {
      host.reads++;
      return disk.has(p) ? disk.get(p) : null;
    },
    write: async (p, text) => {
      if (fail.has(p) || !disk.has(p)) return false;
      disk.set(p, text);
      host.written.push(p);
      return true;
    },
  };
  return { disk, by, host };
}

const A = 'Bakery/Sourdough starter.md';
const B = 'Bakery/Loyalty cards.md';

test('linking plans the way back, and the applier writes it: every writer lands through the same seam', async () => {
  for (const [name, before, after] of [
    ['the editor', note('Crusty.', { links: ['[[Supplier call]]'] }), note('Crusty and airy.', { links: ['[[Supplier call]]', '[[Loyalty cards]]'] })],
    ['note fields', note('', { project: 'Harbour', links: '[[Supplier call]]' }), note('', { project: 'Harbour', links: ['[[Supplier call]]', '[[Loyalty cards]]'] })],
    ['an agent', note('', { task: 'Order flour', links: [] }), note('', { task: 'Order flour', links: ['[[Loyalty cards]]'] })],
    ['an import', note('', {}), note('', { links: ['[[Loyalty cards]]'] })],
  ]) {
    const w = world({ [A]: note('The starter.'), [B]: note('The cards.'), 'Meetings/Supplier call.md': note('The call.') });
    const writes = S.planSyncAfterWrite({ path: A, title: 'Sourdough starter' }, before, after, w.by());
    assert.equal(writes.length, 1, `${name}: one back-write planned`);
    assert.equal(writes[0].path, B);
    const r = await S.applyRelationWrites(writes, w.host);
    assert.deepEqual(r, { synced: [{ path: B, key: 'links' }], missed: 0 }, `${name}: written and reported`);
    assert.match(w.disk.get(B), /\[\[Sourdough starter\]\]/, `${name}: the way back is there`);
  }
});

test('unlinking takes the way back off; already right is left alone and never rewritten', async () => {
  const w = world({ [A]: note('A.'), [B]: note('B.', { links: ['[[Sourdough starter]]', '[[Supplier call]]'] }), 'Meetings/Supplier call.md': note('C.') });
  const writes = S.planSyncAfterWrite({ path: A, title: 'Sourdough starter' }, note('A.', { links: ['[[Loyalty cards]]'] }), note('A.', { links: [] }), w.by());
  assert.equal(writes.length, 1);
  const r = await S.applyRelationWrites(writes, w.host);
  assert.deepEqual(r.synced, [{ path: B, key: 'links' }]);
  assert.doesNotMatch(w.disk.get(B), /Sourdough starter/, 'the way back is gone');
  assert.match(w.disk.get(B), /\[\[Supplier call\]\]/, 'what else was there stays');
  // Already right: nothing planned, nothing written.
  const w2 = world({ [A]: note('A.', { links: ['[[Loyalty cards]]'] }), [B]: note('B.', { links: ['[[Sourdough starter]]'] }) });
  assert.deepEqual(S.planSyncAfterWrite({ path: A, title: 'Sourdough starter' }, note('A.', { links: [] }), note('A.', { links: ['[[Loyalty cards]]'] }), w2.by()), []);
});

test('a new note’s links link back to it; a note never links to itself', async () => {
  const w = world({ [A]: note('A.', { links: ['[[Loyalty cards]]'] }), [B]: note('B.') });
  const writes = S.planSyncAfterWrite({ path: A, title: 'Sourdough starter' }, '', w.disk.get(A), w.by());
  assert.equal(writes.length, 1);
  await S.applyRelationWrites(writes, w.host);
  assert.match(w.disk.get(B), /\[\[Sourdough starter\]\]/);
  const self = S.planSyncAfterWrite({ path: A, title: 'Sourdough starter' }, note('A.'), note('A.', { links: ['[[Sourdough starter]]'] }), w.by());
  assert.deepEqual(self, []);
});

test('kinds ride with the back-writes: expanded around an addition, shrunk with a removal', async () => {
  const w = world({ [A]: note('A.'), [B]: note('B.', { links: ['[[Supplier call]]'], 'links kind': 'works with' }), 'Meetings/Supplier call.md': note('C.') });
  const writes = S.planSyncAfterWrite({ path: A, title: 'Sourdough starter' }, note('A.'), note('A.', { links: ['[[Loyalty cards]]'] }), w.by());
  assert.deepEqual(writes[0].kindValue, ['works with', '']);
  await S.applyRelationWrites(writes, w.host);
  assert.deepEqual(F.readProps(w.disk.get(B))['links kind'], ['works with', '']);
  const drop = S.planSyncAfterWrite({ path: 'Meetings/Supplier call.md', title: 'Supplier call' }, note('C.', { links: ['[[Loyalty cards]]'] }), note('C.'), w.by());
  await S.applyRelationWrites(drop, w.host);
  assert.equal(F.readProps(w.disk.get(B))['links kind'], undefined, 'nothing kinded left, the sibling goes');
});

test('tags, type and aliases never sync, from any writer', () => {
  const w = world({ [A]: note('A.'), [B]: note('B.') });
  assert.deepEqual(S.planSyncAfterWrite({ path: A, title: 'Sourdough starter' }, note('A.'), note('A.', { tags: ['Loyalty cards'] }), w.by()), []);
  assert.deepEqual(S.planSyncAfterWrite({ path: A, title: 'Sourdough starter' }, note('A.', { type: 'person' }), note('A.', { type: 'Loyalty cards' }), w.by()), []);
  assert.deepEqual(S.planSyncAfterWrite({ path: A, title: 'Sourdough starter' }, note('A.'), note('A.', { aliases: ['Loyalty cards'] }), w.by()), []);
  assert.deepEqual(S.planSyncAfterWrite({ path: A, title: 'Sourdough starter' }, note('A.', { links: ['[[Loyalty cards]]'] }), note('A.', { links: ['[[Loyalty cards]]'], 'links kind': 'works with' }), w.by()), [], 'a kind set syncs nothing');
});

test('plain words follow properties already there; only an explicit [[link]] grows one', () => {
  const bare = world({ [A]: note('A.'), [B]: note('B.') });
  assert.deepEqual(S.planSyncAfterWrite({ path: A, title: 'Sourdough starter' }, note('A.'), note('A.', { links: 'Loyalty cards' }), bare.by()), [], 'plain words never invent');
  const homed = world({ [A]: note('A.'), [B]: note('B.', { links: ['[[Supplier call]]'] }), 'Meetings/Supplier call.md': note('C.') });
  assert.equal(S.planSyncAfterWrite({ path: A, title: 'Sourdough starter' }, note('A.'), note('A.', { links: 'Loyalty cards' }), homed.by()).length, 1, 'plain words follow');
  assert.equal(S.planSyncAfterWrite({ path: A, title: 'Sourdough starter' }, note('A.'), note('A.', { links: '[[Loyalty cards]]' }), bare.by()).length, 1, 'explicit links invent');
});

test('a write that cannot land is missed and said, never forced', async () => {
  const w = world({ [A]: note('A.'), [B]: note('B.') });
  const writes = S.planSyncAfterWrite({ path: A, title: 'Sourdough starter' }, note('A.'), note('A.', { links: ['[[Loyalty cards]]'] }), w.by());
  assert.equal(writes.length, 1);
  w.disk.delete(B);
  assert.deepEqual(await S.applyRelationWrites(writes, w.host), { synced: [], missed: 1 }, 'gone: missed, never recreated');
  const w2 = world({ [A]: note('A.'), [B]: note('B.') }, { fail: new Set([B]) });
  const writes2 = S.planSyncAfterWrite({ path: A, title: 'Sourdough starter' }, note('A.'), note('A.', { links: ['[[Loyalty cards]]'] }), w2.by());
  assert.deepEqual(await S.applyRelationWrites(writes2, w2.host), { synced: [], missed: 1 }, 'refused: missed, the words say so');
  assert.equal(w2.disk.get(B), note('B.'), 'untouched');
});

test('trash plans every other note’s properties without the trashed one, kinds and all', async () => {
  const w = world({
    [A]: note('A.', { links: ['[[Loyalty cards]]', '[[Supplier call]]'], 'links kind': ['works with', 'about'] }),
    [B]: note('B.'),
    'Meetings/Supplier call.md': note('C.', { links: '[[Loyalty cards]]', other: 1 }),
  });
  const plans = S.planUnlinkForTrash([B], w.by().notes, w.by().propsOf);
  assert.equal(plans.length, 2);
  const writes = plans.flatMap((p) => p.writes.map((x) => ({ path: p.path, key: x.key, value: x.value, ...(x.kindKey !== undefined ? { kindKey: x.kindKey, kindValue: x.kindValue ?? null } : {}) })));
  const r = await S.applyRelationWrites(writes, w.host);
  assert.equal(r.missed, 0);
  assert.deepEqual(F.readProps(w.disk.get(A)).links, ['[[Supplier call]]']);
  assert.equal(F.readProps(w.disk.get(A))['links kind'], 'about');
  assert.equal(F.readProps(w.disk.get('Meetings/Supplier call.md')).links, undefined, 'nothing left, the property goes');
  assert.deepEqual(S.planUnlinkForTrash([B], [{ path: B, title: 'Loyalty cards' }], w.by().propsOf), [], 'the trashed note itself is never rewritten');
});

test('a back-write’s echo plans nothing: the planner is a fixpoint, so no guard skips a real save', () => {
  const w = world({ [A]: note('A.', { links: ['[[Loyalty cards]]'] }), [B]: note('B.', { links: ['[[Sourdough starter]]'] }) });
  // The echo of the back-write to B (B-old without the way back, B-new with it) plans nothing on A.
  assert.deepEqual(S.planSyncAfterWrite({ path: B, title: 'Loyalty cards' }, note('B.'), w.disk.get(B), w.by()), []);
  // And the echo of a removal likewise.
  const w2 = world({ [A]: note('A.'), [B]: note('B.') });
  assert.deepEqual(S.planSyncAfterWrite({ path: B, title: 'Loyalty cards' }, note('B.', { links: ['[[Sourdough starter]]'] }), note('B.'), w2.by()), []);
});

// ── What came out of other notes when something was deleted goes back in with it ──

const P = 'People/Mia Tran.md';
const L = 'People/Leo Marsh.md';
/** Deletes some notes and says who named them, as the app does. */
async function takeOut(w, gone) {
  const plans = S.planUnlinkForTrash(gone, w.by().notes, w.by().propsOf);
  const named = plans.map((p) => S.namedIn(p.path, w.disk.get(p.path), p.writes));
  await S.applyRelationWrites(plans.flatMap((p) => p.writes.map((x) => ({ path: p.path, ...x }))), w.host);
  const kept = gone.map((g) => [g, w.disk.get(g)]);
  for (const g of gone) w.disk.delete(g);
  return { named: JSON.parse(JSON.stringify(named)), back: () => kept.forEach(([g, t]) => w.disk.set(g, t)) };
}
const putBack = (w, named, moved) => named.forEach((n) => w.disk.set(n.path, S.nameBack(w.disk.get(n.path), n, w.by().notes, moved)));

test('a deleted note’s name goes back word for word, its place and comments with it', async () => {
  const cafe = '---\ntype: project\n# who is on it\npeople:\n  - "[[Mia Tran]]"   # the roaster\n  - "[[Leo Marsh]]"\npeople kind: [works with, about]\ndue: 2027-02-12\n---\n\n# Cafe\n\nMia has the keys.\n';
  const one = '---\nowner: Mia Tran\n---\n# Sign\n';
  const w = world({ [P]: note('Mia.'), [L]: note('Leo.'), 'Work/Cafe.md': cafe, 'Work/Sign.md': one });
  const { named, back } = await takeOut(w, [P]);
  assert.deepEqual(F.readProps(w.disk.get('Work/Cafe.md')).people, ['[[Leo Marsh]]']);
  assert.equal(F.readProps(w.disk.get('Work/Sign.md')).owner, undefined);
  back();
  putBack(w, named);
  assert.equal(w.disk.get('Work/Cafe.md'), cafe);
  assert.equal(w.disk.get('Work/Sign.md'), one, 'even where it was the only property');
  putBack(w, named);
  assert.equal(w.disk.get('Work/Cafe.md'), cafe, 'and only once');
});

test('what was changed meanwhile keeps its change', async () => {
  const w = world({ [P]: note('Mia.'), [L]: note('Leo.'), 'People/Sam.md': note('Sam.'), 'Work/Cafe.md': note('# Cafe', { people: ['[[Mia Tran]]', '[[Leo Marsh]]'], owner: '[[Mia Tran]]' }) });
  const { named, back } = await takeOut(w, [P]);
  w.disk.set('Work/Cafe.md', note('# Cafe\n\nMore words.', { people: ['[[Leo Marsh]]', '[[Sam]]'], owner: '[[Sam]]', status: 'on hold' }));
  back();
  putBack(w, named);
  const said = F.readProps(w.disk.get('Work/Cafe.md'));
  assert.deepEqual(said.people, ['[[Leo Marsh]]', '[[Sam]]', '[[Mia Tran]]'], 'a list has the name added');
  assert.equal(said.owner, '[[Sam]]', 'one value somebody chose since is theirs');
  assert.equal(said.status, 'on hold');
  assert.match(w.disk.get('Work/Cafe.md'), /More words\./);
});

test('two that go together both leave a list, and both come back to it', async () => {
  const text = note('# Cafe', { people: ['[[Mia Tran]]', '[[Sam]]', '[[Leo Marsh]]'] });
  const w = world({ [P]: note('Mia.'), [L]: note('Leo.'), 'People/Sam.md': note('Sam.'), 'Work/Cafe.md': text });
  const { named, back } = await takeOut(w, [P, L]);
  assert.deepEqual(F.readProps(w.disk.get('Work/Cafe.md')).people, ['[[Sam]]'], 'neither is put back by the other going');
  back();
  putBack(w, named);
  assert.equal(w.disk.get('Work/Cafe.md'), text);
  // One after another, and back in the order they went, as Undo on several does it.
  const a = await takeOut(w, [P]);
  const b = await takeOut(w, [L]);
  a.back(); putBack(w, a.named);
  b.back(); putBack(w, b.named);
  assert.deepEqual(F.readProps(w.disk.get('Work/Cafe.md')).people.toSorted(), ['[[Leo Marsh]]', '[[Mia Tran]]', '[[Sam]]']);
});

test('one that came back under another name is called by it', async () => {
  const w = world({ [P]: note('Mia.'), 'Work/Cafe.md': note('# Cafe', { people: ['[[Mia Tran|Mia]]', '[[People/Mia Tran]]'], client: 'Mia Tran' }) });
  const { named } = await takeOut(w, [P]);
  w.disk.set(P, note('Another Mia.'));
  w.disk.set('People/Mia Tran (restored).md', note('Mia.'));
  putBack(w, named, S.newNames(P, 'People/Mia Tran (restored).md'));
  const said = F.readProps(w.disk.get('Work/Cafe.md'));
  assert.deepEqual(said.people, ['[[Mia Tran (restored)|Mia]]', '[[People/Mia Tran (restored)]]']);
  assert.equal(said.client, 'Mia Tran (restored)');
  assert.equal(S.newNames('Work/Clients', 'Work/Clients (restored)')('Work/Clients/Quay/Quay'), 'Work/Clients (restored)/Quay/Quay');
});

test('a big folder going from a big vault is planned at once', () => {
  const notes = Array.from({ length: 4000 }, (_, i) => ({ path: `N/Note ${i}.md`, title: `Note ${i}` }));
  const props = new Map(notes.map((n, i) => [n.path, { people: [`[[Note ${(i * 7) % 4000}]]`, `[[Note ${(i * 11) % 4000}]]`], status: 'open' }]));
  const start = performance.now();
  const plans = S.planUnlinkForTrash(notes.slice(0, 100).map((n) => n.path), notes, (p) => props.get(p));
  assert.ok(plans.length > 100 && plans.length < 260, `${plans.length} named one of them`);
  assert.ok(performance.now() - start < 8_000, `${Math.round(performance.now() - start)} ms`);
});
