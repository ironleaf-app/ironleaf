// node --test tests/decided.test.mjs — decisions are read where they were made, and one is brought up only for a paragraph
// about the same thing: the last word on it, never a passing likeness.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const D = await load('src/shared/decided.ts');
const n = (title, text, more = {}) => ({ path: `${title}.md`, title, text, day: '2026-05-01', with: [], ...more });
const read = (text) => D.decisionsIn(n('Slate samples', text)).map((d) => d.words);

test('a decision is a line under its heading, or one that says so', () => {
  assert.deepEqual(read('# Slate samples\n\n## Decisions\n\n- Keep the grey slate on the north side\n- **Agreed:** copper flashing, not lead\n- None\n\n## Actions\n\n- [ ] Order the nails'), ['Keep the grey slate on the north side', 'Copper flashing, not lead']);
  assert.deepEqual(read('We decided to keep the grey slate. It rained. Agreed with Ola: copper flashing on both valleys.\n\nWe’ve settled on the oak gutters.'), ['Keep the grey slate', 'The oak gutters']);
  assert.deepEqual(read('Decision: TBC\n\nAgreed to meet again on Tuesday.\n\nHave we decided on the slate?\n\nNot decided yet about the grey slate.\n\n- [ ] Decided slate colours to Ola\n\nIf we agreed to copper flashing it would cost more.'), []);
});

const all = [
  n('Slate samples', '## Decisions\n- Keep the grey slate on the north side', { day: '2026-05-01', with: ['Ola Finch'] }),
  n('Roof walk', '## Decisions\n- Copper flashing on both valleys, not lead', { day: '2026-05-08' }),
  n('Budget call', '## Decisions\n- Pay the roofer in three parts', { day: '2026-05-09' }),
].flatMap(D.decisionsIn).map(D.weighed);
const find = (words, more = {}, of = all) => D.decidedOn(words, of, { path: 'Plan.md', scope: () => 'Roof.md', rare: () => true, gone: new Set(), ...more })?.words ?? null;

test('a paragraph about the same thing brings it up', () => {
  assert.equal(find('Should we look at a red slate for the north side instead of the grey?'), 'Keep the grey slate on the north side');
  assert.equal(find('Thinking about lead for the flashing.'), 'Copper flashing on both valleys, not lead');
  assert.equal(find('Pay the roofer when it is done.'), 'Pay the roofer in three parts');
});

test('a passing likeness does not', () => {
  assert.equal(find('Walk along the north path with the dog.'), null);
  assert.equal(find('Slate.'), null);
  assert.equal(find('Pay the plumber on Friday.'), null);
  assert.equal(find('Grey paint for the north door', { scope: (p) => p }), null, 'another project, two words alike');
  assert.equal(find('A grey slate for the north side', { rare: () => false }), null, 'words that are everywhere');
  assert.equal(find('As in [[Slate samples]], grey slate on the north side'), null, 'already linked');
  assert.equal(find('Grey slate on the north side?', { path: 'Slate samples.md' }), null, 'its own note');
  assert.equal(find('Grey slate on the north side?', { gone: new Set([all[0].key]) }), null, 'put away');
});

test('settled again since: the last word on it', () => {
  const again = [...all, ...D.decisionsIn(n('Second walk', '## Decisions\n- Green slate on the north side after all', { day: '2026-05-20' })).map(D.weighed)];
  assert.equal(find('Order the grey slate for the north side', {}, again), 'Green slate on the north side after all');
  assert.equal(find('Order the grey slate for the north side', {}, again.toReversed()), 'Green slate on the north side after all');
});
