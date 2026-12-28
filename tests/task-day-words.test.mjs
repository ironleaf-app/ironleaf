// A task read rather than written in: its day stands as a small chip exactly where its words were, whatever marks stand before it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { renderMarkdown } = await load('src/renderer/src/lib/markdownRender.ts');
const now = new Date(2026, 11, 28, 9, 0);
const read = (md) => renderMarkdown(`- [ ] ${md}`, { now }).replace(/<input[^>]*>/g, '').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').trim();

test('no letter of the line is lost to its day', () => {
  assert.match(read('**Freight dispute (`204418350076612`):** send the **pallet** back by 9 Feb 2027 if nobody writes.'), /^Freight dispute \(204418350076612\): send the pallet back .*9 Feb 2027.* if nobody writes\.$/);
  assert.match(read('**Send** the `form` — Sam · by 4 Jan 2027'), /^Send the form — Sam · .*4 Jan 2027$/);
  assert.match(read('Ring *Tom* on 4 Jan 2027, then again by 4 Jan 2027'), /^Ring Tom .*4 Jan 2027.*, then again .*4 Jan 2027.*$/);
});

test('a day gone by that is only when something happened stays words', () => {
  const html = renderMarkdown('- [ ] Check whether the licence renewed on 27 Dec 2026.', { now });
  assert.doesNotMatch(html, /nv-due|chip-due/);
  assert.match(renderMarkdown('- [ ] Send the form by 27 Dec 2026', { now }), /27 Dec/);
});
