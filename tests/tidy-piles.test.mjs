// node --test tests/tidy-piles.test.mjs — the weekly look as it is read (25 Dec 2026): one missing name linked from six
// notes is one thing to put right, and everything that says how many wait counts it once.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { tidyPiles } = await load('src/shared/tidy-piles.ts');
const unlink = (id, path, target) => ({ id, key: id, kind: 'broken-link', title: '', detail: '', paths: [path], action: { op: 'unlink', path, target } });
const relink = (id, path, from, to) => ({ id, key: id, kind: 'broken-link', title: '', detail: '', paths: [path, to], action: { op: 'relink', path, from, to } });
const empty = (id, path) => ({ id, key: id, kind: 'empty', title: '', detail: '', paths: [path], action: { op: 'bin', path } });

test('links to one missing name are one pile, however each note wrote it', () => {
  const piles = tidyPiles([unlink('a', 'A.md', 'Tasting'), unlink('b', 'B.md', 'Quay'), unlink('c', 'C.md', 'tasting#Notes'), unlink('d', 'D.md', 'Tasting ')]);
  assert.deepEqual(piles.map((p) => [p.target, p.lines.map((l) => l.id)]), [['Tasting', ['a', 'c', 'd']], ['Quay', ['b']]]);
});

test('the same name meant for two different notes stays two piles', () => {
  const piles = tidyPiles([relink('a', 'A.md', 'Harbor', 'Harbour.md'), relink('b', 'B.md', 'Harbor', 'Harbour.md'), relink('c', 'C.md', 'Harbor', 'Old/Harbour.md')]);
  assert.deepEqual(piles.map((p) => p.lines.length), [2, 1]);
});

test('notes stand alone, in the order they were found', () => {
  assert.deepEqual(tidyPiles([empty('a', 'A.md'), empty('b', 'B.md'), empty('c', 'C.md')]).map((p) => p.id), ['a', 'b', 'c']);
});

test('what was done stands apart from what was left', () => {
  const lines = [{ ...unlink('a', 'A.md', 'Tasting'), status: 'applied' }, { ...unlink('b', 'B.md', 'Tasting'), status: 'skipped' }];
  assert.equal(tidyPiles(lines, (l) => l.status).length, 2);
  assert.equal(tidyPiles(lines).length, 1);
});
