// node --test tests/will.test.mjs — a will for your notes: who gets what, never a private note, a file that opens with its
// words and with nothing else, and words that are kept only in the PC's own protected store.
import assert from 'node:assert/strict';
import { createDecipheriv, pbkdf2Sync } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { load } from './desk-load.mjs';

const [W, { willPage, WILL_ROUNDS }, { registerWill }, { VaultIndex }, { defaultConfig }] = await Promise.all(['src/shared/will.ts', 'src/shared/will-page.ts', 'src/main/parts/will.ts', 'src/main/indexer.ts', 'src/shared/areas.ts'].map((f) => load(f)));
const dir = mkdtempSync(path.join(tmpdir(), 'will-'));
after(() => rmSync(dir, { recursive: true, force: true }));

test('512 different words, all plain, and eight of them to a card', () => {
  assert.equal(new Set(W.WILL_WORDS).size, 512);
  assert.ok(W.WILL_WORDS.every((w) => /^[a-z]{3,10}$/.test(w)));
  assert.equal(W.wordsFrom(new Uint8Array(16).fill(255)).split(' ').length, W.HOW_MANY_WORDS);
  assert.equal(W.plainWords('  Acorn-ACTOR,\n album 1 '), 'acorn actor album');
});

const root = path.join(dir, 'notes');
const NOTES = {
  'Home/House.md': '# House\n\nThe meter is behind the blue door. ![[tap.png]] See [[Shed]].\n',
  'Home/Shed.md': '# Shed\n\nPull, then turn. </script><b>not markup</b>\n',
  'Work/Plan.md': '# Plan\n\nNot for home.\n',
  'Work/Boat/Boat.md': '---\ntype: project\n---\n# Boat\n',
  'Private notes/Key.md': '# Key\n\nThe one thing nobody gets.\n',
};
const FILES = { 'Assets/tap.png': Buffer.from([137, 80, 78, 71, 1, 2, 3]), 'Home/deeds.pdf': Buffer.from('deeds') };
const index = new VaultIndex();
/** What somebody wrote on the back of a page is theirs alone. */
const BACK = '\n## Back of the page\n\nI never did like that door.\n';
for (const [rel, text] of Object.entries(NOTES)) index.set(rel, text + (rel === 'Home/Shed.md' ? BACK : ''), Date.now() - 9e6, text.length);
for (const [rel, data] of Object.entries(FILES)) { mkdirSync(path.join(root, path.dirname(rel)), { recursive: true }); writeFileSync(path.join(root, rel), data); }
index.setFiles(Object.keys(FILES));
let to = path.join(dir, 'For Rosa.html');
let safe = true;
const calls = {};
registerWill((n, fn) => (calls[n] = fn), {
  root: () => root, dataDir: path.join(dir, 'data'), index, libraryKey: () => 'a', me: () => 'Sam Rivers', send: () => {}, log: () => {},
  areas: async () => ({ of: defaultConfig().areas, places: {} }), saveDialog: async () => ({ canceled: !to, filePath: to }),
  protect: { ready: async () => safe, seal: async (t) => Buffer.from(t).map((b) => b ^ 90), open: async (b) => Buffer.from(b.map((x) => x ^ 90)).toString() },
});
const unsealed = (file, words) => {
  const html = readFileSync(file, 'utf8');
  const given = JSON.parse(/id="given">(.*?)<\/script>/s.exec(html)[1]);
  const all = Buffer.from(/id="sealed">([A-Za-z0-9+/=]*)<\/script>/.exec(html)[1], 'base64');
  const d = createDecipheriv('aes-256-gcm', pbkdf2Sync(words, Buffer.from(given.salt, 'base64'), given.rounds, 32, 'sha256'), Buffer.from(given.iv, 'base64'));
  d.setAuthTag(all.subarray(-16));
  const inside = gunzipSync(Buffer.concat([d.update(all.subarray(0, -16)), d.final()]));
  const size = inside.readUInt32BE(0);
  return { html, given, it: JSON.parse(inside.subarray(4, 4 + size).toString()), bytes: inside.subarray(4 + size) };
};

test('each gets their part and what its notes show; a private note is never in it, whatever was chosen', async () => {
  const count = (...gets) => calls['will:count'](gets);
  assert.deepEqual(await count({ is: 'area', at: 'home', name: 'Home' }), { notes: 2, files: 2 }, 'the picture lies elsewhere and goes with the note that shows it');
  assert.deepEqual(await count({ is: 'project', at: 'Work/Boat/Boat.md', name: 'Boat' }), { notes: 1, files: 0 });
  assert.deepEqual(await count({ is: 'folder', at: 'Work', name: 'Work' }), { notes: 2, files: 0 });
  assert.deepEqual(await count({ is: 'all' }), { notes: 4, files: 2 });
  assert.deepEqual(await count({ is: 'folder', at: 'Private notes', name: 'x' }), { notes: 0, files: 0 });
});

test('the file opens with its words, whole, and says nothing of what is in it without them', async () => {
  await calls['will:save']({ id: 'r', name: 'Rosa <b>', gets: [{ is: 'area', at: 'home', name: 'Home' }], letter: 'Ring Tom first.' });
  const made = await calls['will:seal']('r');
  assert.deepEqual([made.notes, made.files, made.left, made.kept], [2, 2, [], true]);
  const { html, given, it, bytes } = unsealed(made.file, made.words);
  assert.equal(given.rounds, WILL_ROUNDS);
  assert.equal(it.letter, 'Ring Tom first.');
  assert.doesNotMatch(JSON.stringify(it), /never did like/, 'the back of a page goes to nobody');
  assert.deepEqual(it.notes.map((n) => [n.path, n.text]), Object.entries(NOTES).slice(0, 2));
  for (const f of it.files) assert.deepEqual(bytes.subarray(f.at, f.at + f.size), FILES[f.path], f.path);
  assert.doesNotMatch(html, /blue door|Ring Tom|deeds|Shed|<b>/);
  assert.match(html, /default-src 'none'/);
  assert.ok(!readdirSync(dir).some((f) => f.endsWith('.part')));
  assert.throws(() => unsealed(made.file, made.words.replace(/^\w+/, 'zebra')));
});

test('sealed again it keeps its words, in the PC’s own store and nowhere in the open', async () => {
  const words = await calls['will:words']('r');
  assert.equal((await calls['will:seal']('r')).words, words);
  const kept = readdirSync(path.join(dir, 'data/will')).map((f) => readFileSync(path.join(dir, 'data/will', f), 'utf8')).join('\n');
  for (const w of words.split(' ')) assert.doesNotMatch(kept, new RegExp(`\\b${w}\\b`));
  safe = false;
  assert.equal((await calls['will:seal']('r')).kept, false, 'and where there is no such store it says so');
  safe = true;
});

test('what has changed since is counted, and somebody taken off comes back whole', async () => {
  index.set('Home/Shed.md', '# Shed\n\nNew lock.\n', Date.now() + 5000, 20);
  const now = async () => (await calls['will:read']()).people;
  assert.equal((await now())[0].now.changed, 1);
  await calls['will:save']({ id: 't', name: 'Tom', gets: [], letter: '' });
  const words = await calls['will:words']('r');
  await calls['will:off']('r');
  assert.deepEqual((await now()).map((p) => p.name), ['Tom']);
  assert.equal(await calls['will:words']('r'), null);
  await calls['will:back']('r');
  assert.deepEqual((await now()).map((p) => p.name), ['Rosa <b>', 'Tom']);
  assert.equal(await calls['will:words']('r'), words);
  await assert.rejects(calls['will:seal']('t'), /nothing in it for Tom yet/);
});

test('it is never written among the notes, nowhere chosen writes nothing, and a choice follows a new name', async () => {
  to = path.join(root, 'For Rosa.html');
  await assert.rejects(calls['will:seal']('r'), /outside your notes/);
  to = '';
  assert.equal(await calls['will:seal']('r'), null);
  const moved = W.movedWill({ from: '', people: [{ id: 'a', name: 'A', letter: '', gets: [{ is: 'folder', at: 'Home/Old', name: 'Old' }, { is: 'project', at: 'Work/Boat/Boat.md', name: 'Boat' }, { is: 'area', at: 'home', name: 'Home' }] }] }, 'Home', 'House');
  assert.deepEqual(moved.people[0].gets.map((g) => g.at), ['House/Old', 'Work/Boat/Boat.md', 'home']);
});

test('the page inside never builds itself out of text, reaches nowhere, and is sound', () => {
  const [head, foot] = willPage({ to: 'A', from: '', day: '1 March 2027', words: 8, salt: '', iv: '', rounds: 1 });
  const script = /<script>([\s\S]*)<\/script>/.exec(foot)[1];
  assert.doesNotThrow(() => new Function(script));
  assert.doesNotMatch(script, /innerHTML|outerHTML|insertAdjacent|document\.write|\beval\b|fetch\(|XMLHttp|WebSocket|import\(/);
  assert.doesNotMatch(head + foot, /https?:\/\/(?!\[)/);
});

test('a sealed copy that has gone old is said, and one that still stands is not', async () => {
  const { will } = await load('src/shared/noticed/finders/will.ts');
  const said = (day, changed) => will.find({ today: '2027-05-01', wills: [{ id: 'r', name: 'Rosa', day, changed }] });
  assert.deepEqual([said('2027-04-01', 90), said('2027-02-01', 4), said('2026-01-01', 0), will.find({ today: '2027-05-01' })], [[], [], [], []]);
  assert.match(said('2027-02-01', 12)[0].words, /^What Rosa would open is from .*1 Feb/);
  assert.equal(said('2026-06-01', 1)[0].say, '1 note of theirs has changed since you sealed it.');
});
