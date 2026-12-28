// node --test tests/marks-apart.test.mjs — on a line that is a year long, two days next to each other are two marks.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { apart } = await load('src/renderer/src/desk/kit/apart.ts');

test('marks keep clear of each other, in their order, and on the line', () => {
  assert.deepEqual(apart([10, 200, 700], 16, 800), [10, 200, 700], 'days with room are left where they fall');
  assert.deepEqual(apart([100, 102, 104], 16, 800), [100, 116, 132]);
  assert.deepEqual(apart([790, 795, 800], 16, 800), [768, 784, 800], 'at the end they go back instead of over it');
  const many = apart(Array.from({ length: 100 }, () => 400), 16, 800);
  assert.ok(many.every((x, i) => x >= -0.001 && x <= 800 && (!i || x > many[i - 1])), 'more than fit still each have a place');
  assert.deepEqual(apart([], 16, 800), []);
});
