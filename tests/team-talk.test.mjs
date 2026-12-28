// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/team-talk.test.mjs: the team's conversation, what it works out and what a message can become.

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'ironleaf-team-talk-'));
let T;

before(async () => {
  const { build } = await import(new URL('../node_modules/rolldown/dist/index.mjs', import.meta.url));
  const file = path.join(work, 'talk.mjs');
  await build({ input: path.join(root, 'src/renderer/src/desk/sheets/team/talk.ts'), platform: 'node', output: { file, format: 'esm' }, logLevel: 'silent' });
  T = await import(pathToFileURL(file).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('a conversation between two people is told from a channel, and named after the person', () => {
  assert.equal(T.isDmChannel({ slug: 'general', name: 'general', topic: '', kind: 'channel' }), false);
  assert.equal(T.isDmChannel({ slug: 'dm-mia', name: 'Mia', topic: 'Direct message with Mia', kind: 'dm' }), true);
  assert.equal(T.isDmChannel({ slug: 'dm-tama', name: 'dm-tama', topic: '' }), true);
  assert.equal(T.dmDisplayName({ slug: 'dm-mia-chen', name: 'dm-mia-chen', topic: 'Direct message with Mia Chen' }), 'Mia Chen');
});

test('typing @ offers people and [[ offers notes, never inside an email address', () => {
  const at = T.detectComposerAutocomplete('Hey @mi', 7);
  assert.deepEqual(at, { kind: 'mention', query: 'mi', start: 4, end: 7 });
  assert.deepEqual(T.applyComposerAutocomplete('Hey @mi', at, 'Mia'), { text: 'Hey @Mia ', caret: 9 });
  assert.equal(T.detectComposerAutocomplete('email user@example', 18), null);

  const note = T.detectComposerAutocomplete('See [[Q3 Plan', 13);
  assert.deepEqual(note, { kind: 'note', query: 'Q3 Plan', start: 4, end: 13 });
  assert.equal(T.applyComposerAutocomplete('See [[Q3 Plan', note, 'Q3 Launch Plan').text, 'See [[Q3 Launch Plan]] ');
});

test('finding in a channel and showing only what is pinned', () => {
  const all = [
    { id: '1', body: 'Deploy checklist ready', authorName: 'Mia', mentions: ['Tama'], pinned: true },
    { id: '2', body: 'Coffee order at 10am', authorName: 'Tama', mentions: [], pinned: false },
    { id: '3', body: 'Checklist signed off', authorName: 'Sam', mentions: ['Mia'], pinned: false },
  ];
  const ids = (how) => T.filterChannelMessages(all, how).map((m) => m.id);
  assert.deepEqual(ids({ pinnedOnly: true, query: '' }), ['1']);
  assert.deepEqual(ids({ pinnedOnly: false, query: 'checklist' }), ['1', '3']);
  assert.deepEqual(ids({ pinnedOnly: true, query: 'coffee' }), []);
});

test('everything a message can become is in its menu, and deleting one asks first', () => {
  const talk = read('src/renderer/src/desk/sheets/team/Talking.tsx');
  const message = read('src/renderer/src/desk/sheets/team/Message.tsx');
  for (const call of ['react', 'pin', 'edit', 'delete']) assert.match(talk, new RegExp(`api\\.${call}\\(`), call);
  assert.match(talk, /api\[as === 'task' \? 'toTask' : 'toDecision'\]\(/);
  assert.match(talk, /confirm\('Delete this message\?'/);
  assert.match(message, /onKeyDown/, 'a message opens its menu from the keyboard');
});
