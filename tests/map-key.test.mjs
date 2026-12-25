// The key to the map: a colour for each sort, and numbers that are always what pressing one shows.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { load } from './desk-load.mjs';

let K;
before(async () => (K = await load('src/shared/map-key.ts')));

test('a sort keeps its own colour; where a bigger one has it, the next one free', () => {
  const inks = K.inksOf([{ id: 'work', own: 'slate' }, { id: 'home', own: 'ochre' }, { id: 'club', own: 'slate' }, { id: 'none' }]);
  assert.equal(inks.get('work'), 'slate');
  assert.equal(inks.get('home'), 'ochre');
  assert.equal(inks.get('club'), 'sky');
  assert.equal(inks.get('none'), 'clay');
});

test('no two sorts share a colour, and the small ones past the ninth go without', () => {
  const many = Array.from({ length: 14 }, (_, i) => ({ id: `s${i}`, own: { 3: 'stone', 4: 'clay', 12: 'teal' }[i] }));
  const inks = K.inksOf(many);
  assert.equal(new Set(inks.values()).size, 9);
  assert.deepEqual(Array.from(inks.keys()).sort(), many.slice(0, 9).map((s) => s.id), 'a small one never takes a colour from a big one');
  assert.equal(inks.get('s3'), 'stone');
  assert.equal(inks.get('s4'), 'clay');
  assert.equal(Array.from(K.inksOf(many.slice(5, 12)).values()).includes('stone'), false, 'stone is only for one whose own it is');
});

const notes = [
  { id: 'a', sort: 'work', tags: ['cafe', 'Green'] },
  { id: 'b', sort: 'work', tags: ['cafe'] },
  { id: 'c', sort: 'work', tags: [] },
  { id: 'd', sort: 'home', tags: ['green', 'green'] },
];

test('each number is what pressing it shows, and a line keeps its place', () => {
  assert.deepEqual(K.keySums(notes, 'sort', K.NO_KEYS), [{ id: 'work', n: 3, all: 3 }, { id: 'home', n: 1, all: 1 }]);
  const tagged = { sort: [], tag: ['green'] };
  assert.deepEqual(K.keySums(notes, 'sort', tagged).map((s) => [s.id, s.n]), [['work', 1], ['home', 1]]);
  for (const s of K.keySums(notes, 'sort', tagged)) assert.equal(notes.filter((n) => K.fitsKey(n, { ...tagged, sort: [s.id] })).length, s.n);
  assert.deepEqual(K.keySums(notes, 'tag', { sort: ['home'], tag: ['cafe'] }).map((s) => [s.id, s.n]), [['cafe', 0], ['green', 1]], 'a tag is one whatever its capitals, and counts a note once');
  assert.deepEqual(K.keySums(notes, 'sort', K.NO_KEYS, (n) => n.id !== 'a').map((s) => s.n), [2, 1]);
});

test('any of the sorts pressed, and any of the tags', () => {
  const left = (picks) => notes.filter((n) => K.fitsKey(n, picks)).map((n) => n.id).join('');
  assert.equal(left(K.NO_KEYS), 'abcd');
  assert.equal(left({ sort: ['work', 'home'], tag: ['green'] }), 'ad');
  assert.equal(left({ sort: ['home'], tag: ['cafe'] }), '');
});
