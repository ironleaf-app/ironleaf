// node --test tests/inbox-away.test.mjs — what left the Inbox is counted and can come back (7.2): each thing put in
// its place, done with or thrown away is kept with its day; what comes back is not counted; the first time, what
// filing kept for its Undo is counted too. Made-up things only.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { load } from './desk-load.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const A = await load('src/shared/inbox-away.ts');
const I = await load('src/shared/inbox.ts');

const one = (id, at, more = {}) => ({ id, at, how: 'filed', words: id, ...more });

test('the record keeps twelve weeks, and one entry for a thing however often it leaves', () => {
  let r = { since: '2026-09-01T00:00:00.000Z', away: [] };
  r = A.putAway(r, one('line:a', '2026-09-02T01:00:00.000Z'));
  r = A.putAway(r, one('line:b', '2026-12-01T01:00:00.000Z', { to: 'Harbour Street', undo: 'inbox-auto-x' }));
  assert.deepEqual(r.away.map((x) => x.id), ['line:b'], 'older than twelve weeks falls off');
  r = A.putAway(r, one('line:b', '2026-12-03T01:00:00.000Z', { how: 'done' }));
  assert.equal(r.away.length, 1, 'it was waiting again, so its first leaving is not counted');
  assert.equal(r.away[0].how, 'done');
  r = A.putAway(r, one('line:c', '2026-12-04T01:00:00.000Z'));
  assert.deepEqual(A.stillAway(r, new Set()).map((x) => x.id), ['line:c', 'line:b'], 'newest first');
  assert.deepEqual(A.stillAway(r, new Set(['line:c'])).map((x) => x.id), ['line:b'], 'what is waiting again is not away');
});

test('a record that cannot be read is no record, and a bad entry is left out', () => {
  assert.equal(A.readAway(null), null);
  assert.equal(A.readAway('not json'), null);
  assert.equal(A.readAway('{"away":[]}'), null);
  const r = A.readAway(JSON.stringify({ since: '2026-12-01T00:00:00.000Z', away: [one('line:a', '2026-12-02T00:00:00.000Z'), { id: 'x' }, one('line:b', 'never'), one('line:c', '2026-12-02T00:00:00.000Z', { how: 'eaten' }), null] }));
  assert.deepEqual(r.away.map((x) => x.id), ['line:a']);
});

test('a line under Done or Deleted can be read, and taken out again', () => {
  const note = '# Inbox\n\n## Captured\n\n- One\n\n## Done\n\n- 4 Dec 2026 09:10 Two\n  and its second line\n\n## Deleted\n\n- Three\n\n## Ideas\n\n- Four\n';
  assert.deepEqual(I.inboxLines(note).map((x) => x.words), ['One', 'Four']);
  const dealt = I.inboxLines(note, I.INBOX_NOTE, true);
  assert.deepEqual(dealt.map((x) => x.words), ['Two and its second line', 'Three']);
  const without = I.withoutItem(note, dealt[0], true);
  assert.ok(!without.includes('second line') && without.includes('- Three') && without.includes('- One'));
  assert.equal(I.withoutItem(note, dealt[0]), null, 'a line dealt with is not one waiting');
});

test('the day is written on what is caught into the Inbox, not only the time', () => {
  for (const f of ['src/main/capture.ts', 'src/main/agent-access.ts', 'src/main/app.ts']) assert.ok(read(f).includes("'date-time')"), `${f} writes the day`);
  const [line] = I.inboxLines('## Captured\n\n- 10 Dec 2026 09:41 Ring the landlord\n');
  assert.deepEqual([line.stamp, line.words], ['10 Dec 2026 09:41', 'Ring the landlord']);
});
