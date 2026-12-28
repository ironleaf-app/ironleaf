// A note with next to nothing in it names nobody (9.0): until it has a few words of its own, only a link or a tag relates it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './desk-load.mjs';

const { relatedTo } = await load('src/shared/related.ts');
const docs = ['Jobs', 'Shed', 'Boat'].map((t) => ({ path: `Notes/${t}.md`, title: t, tags: t === 'Boat' ? ['garden'] : [], links: [] }));
const counts = (words) => new Map(words.split(' ').map((w) => [w, 1]));
const list = (mine, tags = []) =>
  relatedTo('Notes/Jobs.md', docs.map((d) => (d.path === 'Notes/Jobs.md' ? { ...d, tags } : d)), {
    words: (p) => (p === 'Notes/Jobs.md' ? counts(mine) : counts('plumber milk shed paint ladder timber hinge gutter')),
    rarity: () => 2,
    vectors: () => [1, 0],
    enough: 8,
  });

test('two short lines and a date are not a subject', () => {
  assert.deepEqual(list('jobs ring plumber buy milk 2026 12 28 15 00'), []);
});
test('a sentence or two is', () => {
  assert.ok(list('plumber milk shed paint ladder timber hinge gutter fence').length > 0);
});
test('a tag they share always counts', () => {
  assert.deepEqual(list('jobs', ['garden']).map((r) => r.path), ['Notes/Boat.md']);
});
