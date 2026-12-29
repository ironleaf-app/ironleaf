// node --test tests/ai-seen.test.mjs — what the AI has read: written down as it happens, one reading for one question,
// following its note, read back with care, and a note kept from every AI whoever asks.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { load } from './desk-load.mjs';

const [S, { aiNever }, { VaultIndex }, { registerSeen }, { fieldRows }] = await Promise.all(['src/shared/ai-seen.ts', 'src/shared/sensitivity.ts', 'src/main/indexer.ts', 'src/main/parts/seen.ts', 'src/shared/note-page.ts'].map((f) => load(f)));
const MIN = 60_000;
const empty = { since: 1, items: {} };

test('a search and then the whole note, for one question, is one reading of it', () => {
  let log = S.addSeen(empty, { name: 'The side chat', rels: ['Yard.md', 'Yard.md'], how: 'part', what: 'search for “tiles”', to: 'cloud' }, 100 * MIN);
  log = S.addSeen(log, { name: 'The side chat', rels: ['Yard.md'], how: 'read', to: 'cloud' }, 101 * MIN);
  assert.equal(log.items['Yard.md'].times, 1);
  assert.deepEqual(log.items['Yard.md'].by.map((b) => [b.what, b.whole]), [['an answer in the chat', true], ['a search for “tiles”', false]]);
  log = S.addSeen(log, { name: 'The side chat', rels: ['Yard.md'], how: 'read', to: 'cloud' }, 200 * MIN);
  assert.equal(log.items['Yard.md'].times, 2);
  assert.equal(log.items['Yard.md'].by[0].times, 2, 'the same thing later counts again');
});
test('it follows a note and a folder to a new name, and nothing that only starts like it', () => {
  const log = S.addSeen(empty, { name: 'x', rels: ['Home/A.md', 'Homely/B.md', 'C.md'], how: 'read' }, MIN);
  assert.deepEqual(Object.keys(S.movedSeen(log, 'Home', 'House').items), ['House/A.md', 'Homely/B.md', 'C.md']);
  assert.deepEqual(Object.keys(S.movedSeen(log, 'C.md', 'D.md').items), ['Home/A.md', 'Homely/B.md', 'D.md']);
});
test('a file changed by hand or half written is read for what is sound in it', () => {
  assert.deepEqual(S.cleanSeen(null, 9), { since: 9, items: {} });
  const got = S.cleanSeen({ since: 5, items: { a: { by: [{ what: 'x', who: 'y', at: 3 }, { what: 4 }, null] }, b: { by: 'no' }, c: 7 } }, 9);
  assert.deepEqual(got.items, { a: { first: 3, times: 1, by: [{ what: 'x', who: 'y', at: 3, times: 1, whole: false, to: null }] } });
});

const dir = mkdtempSync(path.join(tmpdir(), 'seen-'));
after(() => rmSync(dir, { recursive: true, force: true }));
test('one press keeps a note from every AI, in the note itself, and it is said once on its page', async () => {
  const index = new VaultIndex();
  const put = (rel, text) => index.set(rel, text, Date.now(), text.length);
  put('Diary.md', '---\nmood: fine\n---\n# Diary\n\nRain.\n');
  put('Private notes/Key.md', '# Key\n');
  const calls = {};
  let seen;
  const never = (rel) => aiNever(index.get(rel)?.props?.ai);
  registerSeen((n, fn) => (calls[n] = fn), { index, dataDir: dir, libraryKey: () => 'a', root: () => dir, onSeen: (fn) => (seen = fn), neverAi: never, mayWrite: async () => {}, write: async (rel, text) => put(rel, text), send: () => {}, log: () => {} });
  seen({ name: 'The side chat', rels: ['Diary.md', 'Private notes/Key.md'], how: 'read', to: 'here' });
  let { rows } = await calls['seen:all']();
  assert.deepEqual(rows.map((r) => [r.title, r.never, r.times]), [['Diary', false, 1]], 'a private note is never written down');
  await calls['seen:never']('Diary.md', true);
  assert.match(index.content('Diary.md'), /^---\nmood: fine\nai: never\n---\n# Diary\n\nRain\.\n$/);
  await calls['seen:forget']();
  ({ rows } = await calls['seen:all']());
  assert.deepEqual(rows.map((r) => [r.title, r.never, r.times]), [['Diary', true, 0]], 'forgetting the list keeps what is kept');
  assert.deepEqual(fieldRows(index.get('Diary.md').props, []).map((r) => r.name ?? r.key).filter((k) => /^ai$/i.test(k)), [], 'its page says so at the top, not again as a field');
  await calls['seen:never']('Diary.md', false);
  assert.equal(index.content('Diary.md'), '---\nmood: fine\n---\n# Diary\n\nRain.\n', 'and comes back exactly');
  await assert.rejects(calls['seen:never']('Private notes/Key.md', true));
});
test('no, off and never all mean it; anything else doesn’t', () => {
  for (const v of ['never', 'No', ' off ', 'none', false]) assert.equal(aiNever(v), true, String(v));
  for (const v of ['yes', '', undefined, null, true, 'not sure', 0]) assert.equal(aiNever(v), false, String(v));
});
