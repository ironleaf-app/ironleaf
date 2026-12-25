// node --test tests/privacy-file.test.mjs — the vault's privacy file (.neuralvault/sensitivity.json) when it is damaged.
// It never opens a note: this PC's last good copy is used, and with none every note is closed to AI. Either way the
// window is told, the person can put it right, and a file that couldn't be read is put aside before anything is written.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { load } from './desk-load.mjs';

const work = mkdtempSync(path.join(tmpdir(), 'nv-privacy-file-'));
let Sensitivity, makeGate, S, Site, Bills;
before(async () => {
  ({ Sensitivity } = await load('src/main/sensitivity.ts'));
  ({ makeGate } = await load('src/main/agent-gate.ts'));
  S = await load('src/shared/sensitivity.ts');
  Site = await load('src/shared/site-publish.ts');
  Bills = await load('src/main/bills-move.ts');
});
after(() => rmSync(work, { recursive: true, force: true }));

const GOOD = JSON.stringify({ version: 1, folders: { Health: 'health', Family: 'family' }, types: {}, items: { 'Scans/letter.pdf': 'health' }, access: { agents: ['open'] }, photos: 'never', ignored: [] }, null, 1);
const NOTES = ['Notes/Oven.md', 'Health/Knee.md', 'Family/School.md', 'Work/Quote.md'];

let n = 0;
/** A vault on disk with its privacy file, and Ironleaf's own data folder beside it. */
function vault({ file = GOOD, id = 'vault-one-0001', dataDir = null } = {}) {
  const root = path.join(work, `vault-${++n}`);
  const data = dataDir ?? path.join(work, `data-${n}`);
  const at = path.join(root, '.neuralvault', 'sensitivity.json');
  mkdirSync(path.dirname(at), { recursive: true });
  if (file !== null) writeFileSync(at, file);
  let vaultId = id;
  const log = [];
  /** Ironleaf started: nothing remembered but what is on disk. */
  const start = () => new Sensitivity({ root: () => root, props: () => ({}), pc: 'desk', dataDir: data, vaultId: () => vaultId, log: (m) => log.push(m) });
  return { root, data, at, log, start, setId: (v) => (vaultId = v) };
}
/** The next question reads the file again, as it does a moment later. */
const later = (s) => {
  if (s.cache) s.cache.checked = 0;
};
let tick = Date.now() + 5000;
const write = (at, text) => {
  writeFileSync(at, text);
  tick += 2000;
  utimesSync(at, tick / 1000, tick / 1000);
};
const chat = (s) => makeGate(s, 'side-chat', 'The side chat', 'cloud');
const seen = (s) => NOTES.filter((r) => chat(s).sees(r));

const DAMAGED = {
  'cut short': GOOD.slice(0, Math.floor(GOOD.length / 2)),
  emptied: '',
  'only zeros, as a power cut leaves it': '\0'.repeat(200),
  'a list': '[]',
  'nothing in it': '{}',
  'another file’s words': '{"theme":"dark"}',
  'its folders gone wrong': '{"version":1,"folders":["Health"],"types":{},"items":{},"access":{}}',
  'a level nobody knows': '{"version":1,"folders":{"Health":"helth"},"types":{},"items":{},"access":{}}',
  'who may read, gone wrong': '{"version":1,"folders":{},"types":{},"items":{},"access":{"agents":"open"}}',
};

for (const [what, text] of Object.entries(DAMAGED)) {
  test(`a privacy file that is ${what}: this PC’s last good copy is used`, async () => {
    const v = vault();
    const s = v.start();
    assert.deepEqual(seen(s), ['Notes/Oven.md', 'Work/Quote.md'], 'Health and Family are closed to the side chat');
    await s.settled();
    write(v.at, text);
    later(s);
    assert.deepEqual(seen(s), ['Notes/Oven.md', 'Work/Quote.md'], 'still closed with the file damaged');
    assert.equal(s.level('Scans/letter.pdf'), 'health');
    assert.throws(() => chat(s).check('Health/Knee.md'), /marked Health/);
    assert.equal(s.health().state, 'copy');
    // And when Ironleaf starts again with the file as it is.
    const again = v.start();
    assert.deepEqual(seen(again), ['Notes/Oven.md', 'Work/Quote.md']);
    assert.equal(again.health().state, 'copy');
    assert.equal(readFileSync(v.at, 'utf8'), text, 'reading it changes nothing on disk');
  });

  test(`a privacy file that is ${what}, on a PC with no copy: every note is closed to AI`, () => {
    const v = vault({ file: text });
    const s = v.start();
    assert.deepEqual(seen(s), [], 'not even an unmarked note');
    assert.deepEqual(NOTES.filter((r) => makeGate(s, 'agents', 'An outside agent', 'outside app').sees(r)), []);
    assert.equal(chat(s).allowsLevel('open'), false);
    assert.throws(() => chat(s).check('Notes/Oven.md'), /can’t read .*privacy settings/);
    assert.equal(s.health().state, 'closed');
    assert.match(s.health().words, /couldn’t be read.*closed to AI/);
  });
}

test('the words say which day the copy is from', async () => {
  const v = vault();
  const s = v.start();
  s.store();
  await s.settled();
  write(v.at, 'not json');
  later(s);
  assert.equal(s.health().words, 'Your privacy settings couldn’t be read. Ironleaf is using the copy from earlier today.');
  const at = new Date(2026, 10, 3, 9, 0).getTime();
  const on = (y, m, d, h = 9) => S.privacyWords({ state: 'copy', copyAt: at }, new Date(y, m, d, h).getTime());
  assert.match(on(2026, 10, 4), /the copy from yesterday\.$/);
  assert.match(on(2026, 10, 6), /the copy from Tuesday\.$/, '3 November 2026 is a Tuesday');
  assert.match(on(2026, 10, 9), /the copy from Tuesday\.$/);
  assert.match(on(2026, 10, 10), /the copy from 3 November\.$/, 'a week on, “Tuesday” would mean another day');
  assert.match(on(2027, 0, 20), /the copy from 3 November 2026\.$/);
  assert.equal(S.privacyWords({ state: 'fine' }, at), '');
});

test('the copy is kept in Ironleaf’s own data, never in the vault', async () => {
  const v = vault();
  const s = v.start();
  s.store();
  await s.settled();
  assert.deepEqual(readdirSync(path.join(v.root, '.neuralvault')), ['sensitivity.json']);
  const files = readdirSync(v.data, { recursive: true }).map(String).filter((f) => f.endsWith('.json'));
  assert.equal(files.length, 1);
  assert.equal(JSON.parse(readFileSync(path.join(v.data, files[0]), 'utf8')).levels.folders.Health, 'health');
});

test('a change made while the copy is in use puts the damaged file aside first, whole, under a dated name', async () => {
  const v = vault();
  const s = v.start();
  s.store();
  await s.settled();
  const broken = GOOD.slice(0, 80);
  write(v.at, broken);
  await s.update((st) => (st.folders.Diary = 'personal'));
  const aside = readdirSync(path.dirname(v.at)).filter((f) => f !== 'sensitivity.json');
  assert.equal(aside.length, 1);
  assert.match(aside[0], /^sensitivity\.unreadable-\d{4}-\d{2}-\d{2}-\d{6}\.json$/);
  assert.equal(readFileSync(path.join(path.dirname(v.at), aside[0]), 'utf8'), broken, 'not a byte of it lost');
  assert.deepEqual(JSON.parse(readFileSync(v.at, 'utf8')).folders, { Diary: 'personal', Family: 'family', Health: 'health' }, 'the copy, with the change');
  assert.equal(s.health().state, 'fine');
});

test('with no copy, no small change opens the vault: only the person putting it right does', async () => {
  const v = vault({ file: 'not json' });
  const s = v.start();
  await assert.rejects(() => s.update((st) => (st.folders.Diary = 'personal')), /couldn’t be read/);
  assert.equal(readFileSync(v.at, 'utf8'), 'not json', 'left as it was');
  await assert.rejects(() => s.putRight('copy'), /no copy/);
  const h = await s.putRight('nothing-marked');
  assert.equal(h.state, 'fine');
  assert.deepEqual(seen(s), NOTES, 'nothing marked now: every note is as an unmarked one');
  const aside = readdirSync(path.dirname(v.at)).filter((f) => /unreadable/.test(f));
  assert.equal(aside.length, 1);
  assert.equal(readFileSync(path.join(path.dirname(v.at), aside[0]), 'utf8'), 'not json');
});

test('reading the file again writes nothing and opens nothing, whatever state it is in', async () => {
  const broken = GOOD.slice(0, 60);
  const v = vault();
  const s = v.start();
  s.store();
  await s.settled();
  write(v.at, broken);
  later(s);
  assert.equal((await s.putRight('again')).state, 'copy', 'still damaged, so the copy is still what counts');
  assert.deepEqual(seen(s), ['Notes/Oven.md', 'Work/Quote.md'], 'Health and Family stay closed');
  const none = vault({ file: broken });
  const t = none.start();
  assert.equal((await t.putRight('again')).state, 'closed');
  assert.deepEqual(seen(t), [], 'with no copy, everything stays closed');
  for (const x of [v, none]) {
    assert.equal(readFileSync(x.at, 'utf8'), broken, 'not a byte changed');
    assert.deepEqual(readdirSync(path.dirname(x.at)), ['sensitivity.json'], 'and nothing put aside');
  }
  // Mended meanwhile (a sync finished): it counts from the moment it is read, with no wait.
  let heard = 0;
  t.onChange(() => heard++);
  write(none.at, GOOD);
  assert.equal((await t.putRight('again')).state, 'fine');
  assert.deepEqual(seen(t), ['Notes/Oven.md', 'Work/Quote.md']);
  assert.equal(heard, 1, 'and the window hears');
});

test('the window’s three ways to put it right: only the one that says so clears what is marked', async () => {
  const { SensitiveWork } = await load('src/main/sensitive.ts');
  const v = vault({ file: 'not json' });
  const s = v.start();
  let edits = 0;
  const w = new SensitiveWork({ dataDir: v.data, index: { allMeta: () => [], get: () => null }, sensitivity: s, root: () => v.root, canEdit: async () => void edits++, files: async () => [], noteTypes: async () => [], privateNotes: { status: async () => ({ exists: false, unlocked: false, count: 0 }) }, changed: () => {} });
  assert.equal((await w.putRight('again')).health.state, 'closed');
  assert.equal(edits, 0, 'reading is not an edit');
  for (const how of ['start-again', 'clear', '', undefined, null, true]) await assert.rejects(() => w.putRight(how), /start again with nothing marked/, `“${how}” is none of them`);
  await assert.rejects(() => w.putRight('copy'), /no copy/);
  assert.equal(readFileSync(v.at, 'utf8'), 'not json', 'all of that left the file as it was');
  assert.equal((await w.putRight('nothing-marked')).health.state, 'fine');
});

test('put right with the copy: the file is whole again and nothing is lost', async () => {
  const v = vault();
  const s = v.start();
  s.store();
  await s.settled();
  write(v.at, '');
  later(s);
  assert.equal((await s.putRight('copy')).state, 'fine');
  assert.equal(S.writeSensitivity(S.parseSensitivity(readFileSync(v.at, 'utf8'))), S.writeSensitivity(S.parseSensitivity(GOOD)));
  assert.deepEqual(seen(s), ['Notes/Oven.md', 'Work/Quote.md']);
});

test('a file half written by a sync comes right by itself, and the window hears both times', async () => {
  const v = vault();
  const s = v.start();
  s.store();
  await s.settled();
  let heard = 0;
  s.onChange(() => heard++);
  write(v.at, GOOD.slice(0, 40));
  later(s);
  const held = s.stamp();
  assert.equal(s.health().state, 'copy');
  assert.equal(heard, 1);
  write(v.at, GOOD);
  later(s);
  assert.equal(s.health().state, 'fine');
  assert.notEqual(s.stamp(), held, 'gates keep their records apart by the stamp');
  assert.equal(heard, 2);
});

test('a privacy file that vanished is not “nothing marked”', async () => {
  const v = vault();
  const s = v.start();
  s.store();
  await s.settled();
  rmSync(v.at);
  later(s);
  assert.deepEqual(seen(s), ['Notes/Oven.md', 'Work/Quote.md']);
  assert.equal(s.health().state, 'copy');
  assert.equal((await s.putRight('copy')).state, 'fine');
  assert.ok(existsSync(v.at));
  // Another vault made at the same place is not the one the copy belongs to.
  rmSync(v.at);
  v.setId('vault-two-0002');
  const other = v.start();
  assert.deepEqual(seen(other), NOTES);
  assert.equal(other.health().state, 'fine');
});

test('a vault that never had the file, and one with nothing marked, are as they always were', async () => {
  const fresh = vault({ file: null });
  assert.deepEqual(seen(fresh.start()), NOTES);
  assert.equal(fresh.start().health().state, 'fine');
  const plain = vault({ file: S.writeSensitivity(S.emptyStore()) });
  const s = plain.start();
  assert.deepEqual(seen(s), NOTES);
  await s.settled();
  rmSync(plain.at);
  later(s);
  assert.equal(s.health().state, 'fine', 'nothing was marked, so nothing is lost');
});

test('with the settings unreadable nothing is published and no bill is folded into the list', async () => {
  const v = vault({ file: GOOD.slice(0, 60) });
  const store = v.start().store();
  assert.match(Site.exclusionOf('Health/Knee.md', {}, store), /privacy settings/);
  const note = { path: 'Health/Physio bill.md', title: 'Physio bill', type: 'bill', props: { type: 'bill', amount: '90' }, content: '---\ntype: bill\namount: 90\n---\n', files: [] };
  const plan = (root) => Bills.planBillsMove({ root, index: { get: () => undefined, isExcluded: () => false }, areas: async () => [], filesOf: async () => [], options: async () => ({}), today: () => new Date(2026, 10, 3) }, [note]);
  assert.deepEqual((await plan(v.root)).fold, []);
  assert.match((await plan(v.root)).stay[0].why, /privacy settings can’t be read/);
  assert.equal((await plan(vault({ file: null }).root)).fold.length, 1, 'and with nothing marked, it folds');
});
