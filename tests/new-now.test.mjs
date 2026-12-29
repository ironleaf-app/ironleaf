// node --test tests/new-now.test.mjs — New in 10 says what came last by the Index's own entries: each is one, once, and
// something can be done with it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { NEW_NOW } = await load('src/renderer/src/desk/sheets/new/things.ts');
const { ABILITIES, abilitiesHere } = await load('src/shared/abilities.ts');

test('everything it names is in the Index, and named once', () => {
  const all = NEW_NOW.flatMap((g) => g.of);
  const known = new Set(ABILITIES.map((a) => a.id));
  assert.deepEqual(all.filter((id) => !known.has(id)), []);
  assert.equal(new Set(all).size, all.length);
});
test('with AI off no kind is left empty', () => {
  const here = new Set(abilitiesHere(false).map((a) => a.id));
  for (const g of NEW_NOW) assert.ok(g.of.filter((id) => here.has(id)).length > 1, g.label);
});
