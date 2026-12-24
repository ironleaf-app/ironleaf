// node --test tests/privacy-destination.test.mjs — privacy levels that know where words go: "Only a model on my own
// computer", for a level or a folder (src/shared/sensitivity.ts, src/main/sensitivity.ts, src/main/agent-gate.ts). Every
// question to the gate says where its words would go; one that doesn't is refused. Settings without the choice mean what
// they always did.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { load } from './desk-load.mjs';

const work = mkdtempSync(path.join(tmpdir(), 'nv-destination-'));
let S, Sensitivity, makeGate, gateIndex, goesTo, VaultIndex, SensitiveWork;
before(async () => {
  S = await load('src/shared/sensitivity.ts');
  ({ Sensitivity } = await load('src/main/sensitivity.ts'));
  ({ makeGate, gateIndex, goesTo } = await load('src/main/agent-gate.ts'));
  ({ VaultIndex } = await load('src/main/indexer.ts'));
  ({ SensitiveWork } = await load('src/main/sensitive.ts'));
});
after(() => rmSync(work, { recursive: true, force: true }));

const NOTES = {
  'Notes/Oven.md': '# Oven\n\nServiced every March by the bakery’s plumber.\n',
  'Health/Knee.md': '# Knee\n\nThe plumber drove me to physio.\n',
  'Diary/2026/November.md': '# November\n\nA quiet month, one plumber.\n',
  'Notes/Loose page.md': '---\narea: Diary\n---\n# Loose page\n\nBelongs with the diary, plumber and all.\n',
  'Trips/Beach week/Beach week.md': '---\ntype: trip\nsensitivity: open\n---\n# Beach week\n',
  'Work/Quote.md': '# Quote\n\nThe plumber’s price.\n',
};
let n = 0;
function vault(store) {
  const root = path.join(work, `vault-${++n}`);
  const at = path.join(root, '.neuralvault', 'sensitivity.json');
  mkdirSync(path.dirname(at), { recursive: true });
  const write = (v) => writeFileSync(at, typeof v === 'string' ? v : JSON.stringify({ version: 1, folders: {}, types: {}, items: {}, access: {}, photos: 'ask', ignored: [], ...v }));
  if (store) write(store);
  const index = new VaultIndex();
  for (const [rel, text] of Object.entries(NOTES)) index.set(rel, text, Date.now(), text.length);
  const s = new Sensitivity({ root: () => root, props: (rel) => index.get(rel)?.props, pc: 'desk', dataDir: path.join(work, `data-${n}`) });
  return { root, at, index, s, write, chat: (to) => makeGate(s, 'side-chat', 'The side chat', to) };
}
const seen = (g) => Object.keys(NOTES).filter((r) => g.sees(r)).sort();
const later = (s) => {
  if (s.cache) s.cache.checked = 0;
};

test('a question that doesn’t say where its words would go is refused, whatever the note', () => {
  const v = vault({ access: { 'side-chat': ['open', 'work', 'personal', 'family', 'health'] } });
  for (const to of [undefined, null, 'anywhere', '']) {
    const g = v.chat(to);
    assert.deepEqual(seen(g), [], `told “${to}”`);
    assert.equal(g.allowsLevel('open'), false);
    assert.throws(() => g.check('Notes/Oven.md'), /wasn’t told where/);
    assert.deepEqual(gateIndex(v.index, g).search('plumber'), []);
  }
});

test('settings without the choice mean what they always did, wherever the words go', () => {
  const v = vault({ folders: { Health: 'health' } });
  for (const to of ['here', 'cloud', 'outside app']) {
    assert.deepEqual(seen(v.chat(to)), ['Diary/2026/November.md', 'Notes/Loose page.md', 'Notes/Oven.md', 'Trips/Beach week/Beach week.md', 'Work/Quote.md'], to);
    assert.equal(v.chat(to).allowsLevel('health'), false);
    assert.throws(() => v.chat(to).check('Health/Knee.md'), /marked Health and The side chat isn’t allowed Health/);
  }
});

test('a level kept to this computer: a model here reads it, a cloud service and another app don’t', async () => {
  const v = vault({ folders: { Health: 'health' }, access: { 'side-chat': ['open', 'health'], agents: ['open', 'health'] }, hereOnly: { levels: ['health'], folders: [] } });
  assert.equal(v.chat('here').sees('Health/Knee.md'), true);
  assert.equal(v.chat('here').allowsLevel('health'), true);
  assert.equal(v.chat('cloud').sees('Health/Knee.md'), false);
  assert.equal(v.chat('cloud').allowsLevel('health'), false);
  assert.equal(v.chat('cloud').sees('Notes/Oven.md'), true, 'nothing else is held back');
  assert.throws(() => v.chat('cloud').check('Health/Knee.md'), /Health items are only for a model on the person’s own computer.*Settings › AI/);
  const outside = makeGate(v.s, 'agent:helper', 'Helper', 'outside app');
  assert.throws(() => outside.check('Health/Knee.md'), /Helper is an app outside Ironleaf/);
  // Keeping a level here never opens it to one that isn't allowed it.
  v.write({ folders: { Health: 'health' }, hereOnly: { levels: ['health'], folders: [] } });
  later(v.s);
  assert.throws(() => v.chat('here').check('Health/Knee.md'), /isn’t allowed Health/);
  // Refusals are in the trail like any other.
  const trail = await v.s.trail();
  assert.ok(trail.some((e) => e.action === 'refused' && e.item === 'Health/Knee.md'));
});

test('a folder kept to this computer: all that is in it, a note that names it as its area, and files kept with its notes', () => {
  const v = vault({ hereOnly: { levels: [], folders: ['Diary', 'Trips/Beach week'] } });
  assert.deepEqual(seen(v.chat('cloud')), ['Health/Knee.md', 'Notes/Oven.md', 'Work/Quote.md']);
  assert.deepEqual(seen(v.chat('here')), Object.keys(NOTES).sort());
  assert.throws(() => v.chat('cloud').check('Diary/2026/November.md'), /The folder Diary is only for a model on the person’s own computer/);
  assert.equal(v.chat('cloud').sees('diary/other.md'), false, 'as Windows writes it, too');
  assert.equal(v.chat('cloud').sees('Diary plans.md'), true, 'a name that only starts the same is not in it');
  assert.equal(v.chat('cloud').sees('Trips/Beach week/Files/tickets.pdf'), false);
  assert.equal(v.chat('here').sees('Trips/Beach week/Files/tickets.pdf'), true);
  const found = (to) => gateIndex(v.index, v.chat(to)).search('plumber').map((h) => h.path).sort();
  assert.deepEqual(found('cloud'), ['Health/Knee.md', 'Notes/Oven.md', 'Work/Quote.md']);
  assert.equal(found('here').length, 5);
  assert.notEqual(v.chat('here').key(), v.chat('cloud').key(), 'records kept for one are never served to the other');
});

test('what is read of a kept folder is in the trail, though its notes are Open', async () => {
  const v = vault({ hereOnly: { levels: [], folders: ['Diary'] } });
  v.chat('here').note('Diary/2026/November.md', 'read');
  v.chat('here').note('Notes/Oven.md', 'read');
  assert.deepEqual((await v.s.trail()).map((e) => e.item), ['Diary/2026/November.md']);
});

test('where a model’s words go: only an address of this very computer is here', () => {
  const to = (baseURL, model = 'llama3') => S.destinationOf({ baseURL, model });
  for (const here of ['http://127.0.0.1:11434/v1', 'http://localhost:1234/v1', 'http://[::1]:8080', 'http://127.4.5.6']) assert.equal(to(here), 'here', here);
  for (const away of ['https://api.example.com/v1', 'http://192.168.1.20:11434/v1', 'http://10.0.0.5', 'http://studio.local:11434', 'http://localhost.example.com', 'http://127.0.0.1.example.com', '', 'not an address']) assert.equal(to(away), 'cloud', away || 'no address');
  assert.equal(S.destinationOf(null), 'cloud', 'no connection');
  assert.equal(to('http://127.0.0.1:11434/v1', 'gpt-oss:120b-cloud'), 'cloud', 'a cloud model handed out by a program on this computer');
  assert.equal(to('http://127.0.0.1:11434/v1', 'glm-4.6:cloud'), 'cloud');
  assert.equal(to('http://127.0.0.1:11434/v1', 'cloudy:7b'), 'here');
});

test('the model judged is the one that answers, not the one asked for', () => {
  const connections = [{ id: 'desk', baseURL: 'http://127.0.0.1:11434/v1' }, { id: 'service', baseURL: 'https://api.example.com/v1' }];
  // A chosen model that is gone falls back to another: where that one runs is what counts.
  const models = { effectiveChoice: (c) => (c?.provider === 'gone' ? { provider: 'service', model: 'big' } : (c ?? null)), view: () => ({ connections }) };
  assert.equal(goesTo(models, { provider: 'desk', model: 'llama3' }), 'here');
  assert.equal(goesTo(models, { provider: 'service', model: 'big' }), 'cloud');
  assert.equal(goesTo(models, { provider: 'gone', model: 'llama3' }), 'cloud');
  assert.equal(goesTo(models, null), 'cloud');
});

test('the file: unchanged until the choice is made, read back the same, and damaged when that part is', () => {
  const plain = S.writeSensitivity(S.emptyStore());
  assert.ok(!plain.includes('hereOnly'));
  const st = { ...S.emptyStore(), hereOnly: { levels: ['health', 'personal'], folders: ['Trips', 'Diary'] } };
  const text = S.writeSensitivity(st);
  assert.deepEqual(JSON.parse(text).hereOnly, { levels: ['personal', 'health'], folders: ['Diary', 'Trips'] });
  assert.equal(S.writeSensitivity(S.readSensitivity(text)), text);
  for (const bad of ['["health"]', '{"levels":["helth"],"folders":[]}', '{"levels":[]}', '{"levels":[],"folders":[3]}', '"yes"']) assert.equal(S.readSensitivity(text.replace(/"hereOnly": \{[\s\S]*?\n \}/, `"hereOnly": ${bad}`)), null, bad);
});

test('a version that doesn’t know the choice writes the file without it: it stands, and is written back', async () => {
  const v = vault({ hereOnly: { levels: [], folders: ['Diary'] } });
  assert.equal(v.chat('cloud').sees('Diary/2026/November.md'), false);
  await v.s.settled();
  v.write({ folders: { Health: 'health' } });
  later(v.s);
  assert.equal(v.chat('cloud').sees('Diary/2026/November.md'), false, 'still kept here');
  assert.equal(v.chat('cloud').sees('Health/Knee.md'), false, 'and what the other version did set counts');
  await v.s.update((st) => (st.photos = 'never'));
  assert.deepEqual(JSON.parse(readFileSync(v.at, 'utf8')).hereOnly.folders, ['Diary']);
  // Taken off by the person, it is written as empty, so no copy brings it back.
  await v.s.update((st) => (st.hereOnly = { levels: [], folders: [] }));
  await v.s.settled();
  later(v.s);
  assert.equal(v.chat('cloud').sees('Diary/2026/November.md'), true);
});

test('the choice follows a folder that is moved or renamed', () => {
  const move = (value, from, to) => (value === from ? to : value.startsWith(`${from}/`) ? to + value.slice(from.length) : value);
  assert.deepEqual(S.placesMoved(['Diary', 'Trips/Beach week'], 'Trips', 'Holidays', move), ['Diary', 'Holidays/Beach week']);
  assert.equal(S.placesMoved(['Diary'], 'Trips', 'Holidays', move), null);
});

test('Settings: the choice for a level and a folder, on and off, and what a note says of itself', async () => {
  const v = vault({ folders: { Health: 'health' }, access: { 'side-chat': ['open', 'health'] } });
  const w = new SensitiveWork({ dataDir: work, index: v.index, sensitivity: v.s, root: () => v.root, canEdit: async () => {}, files: async () => [], noteTypes: async () => [], privateNotes: { status: async () => ({ exists: false, unlocked: false, count: 0 }) }, changed: () => {} });
  let st = await w.setHereOnly({ level: 'health' }, true);
  assert.deepEqual(st.hereOnlyLevels, ['health']);
  st = await w.setHereOnly({ folder: 'Diary/2026' }, true);
  assert.equal(st.folders.find((f) => f.folder === 'Diary/2026').hereOnly, true);
  assert.equal(st.folders.find((f) => f.folder === 'Work').hereOnly, false);
  assert.deepEqual(w.levelOf('Diary/2026/November.md').keptHere, { by: 'folder', name: 'Diary/2026' });
  assert.deepEqual(w.levelOf('Diary/2026/November.md').readers, ['The side chat'], 'the picker names nobody who couldn’t read it');
  assert.ok(w.levelOf('Work/Quote.md').readers.length > 1);
  assert.deepEqual(w.levelOf('Health/Knee.md').keptHere, { by: 'level', name: 'Health' });
  assert.equal(w.levelOf('Work/Quote.md').keptHere, undefined);
  st = await w.setHereOnly({ folder: 'diary/2026' }, false);
  assert.ok(!st.folders.some((f) => f.hereOnly));
  await w.setHereOnly({ level: 'health' }, false);
  assert.equal(v.chat('cloud').sees('Health/Knee.md'), true);
  await assert.rejects(() => w.setHereOnly({ folder: '../Elsewhere' }, true), /Choose a level, or a folder/);
  const trail = await v.s.trail();
  assert.equal(trail.filter((e) => e.action === 'access-set').length, 4);
});
