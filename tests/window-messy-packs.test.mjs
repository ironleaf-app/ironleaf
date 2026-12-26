// node --test tests/window-messy-packs.test.mjs — every pack over long, messy, made-up notes: each of its pages at three
// sizes, and each of its tabs.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { messyWindow, PACKS } from './messy-window.mjs';

let w;
let visit;
let tabs;
before(async () => ({ w, visit, tabs } = await messyWindow()), { timeout: 200000 });
after(() => w?.close());

test('every pack holds up when the words in it are long', { timeout: 200000 }, async () => {
  const wrong = [];
  for (const name of PACKS) wrong.push(...(await visit(name)));
  assert.deepEqual(wrong, []);
});

test('and so does every tab in it', { timeout: 280000 }, async () => {
  assert.deepEqual(await tabs(PACKS, 45), []);
});
