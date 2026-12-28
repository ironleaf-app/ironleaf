// Words worked out once and kept (src/shared/remember.ts): the same answer, asked for once, and never more than it may hold.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './desk-load.mjs';

const { remember } = await load('src/shared/remember.ts');

test('the same words are worked out once, and an empty answer is an answer', () => {
  let worked = 0;
  const upper = remember((w) => (worked++, w.toUpperCase()));
  assert.deepEqual([upper('a'), upper('a'), upper(''), upper('')], ['A', 'A', '', '']);
  assert.equal(worked, 2);
});
test('it lets the oldest go, keeps what is still asked for, and never holds long text', () => {
  const asked = [];
  const f = remember((w) => (asked.push(w), w.length), 3, 5);
  for (const w of ['a', 'b', 'c', 'd', 'a', 'e', 'f', 'a']) f(w);
  assert.equal(asked.filter((w) => w === 'a').length, 1, 'asked for again before it was let go');
  for (const w of ['g', 'h', 'i', 'j', 'k', 'l']) f(w);
  f('b');
  assert.equal(asked.filter((w) => w === 'b').length, 2, 'let go, and worked out again');
  f('too long'); f('too long');
  assert.equal(asked.filter((w) => w === 'too long').length, 2);
});
