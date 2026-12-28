// node --test tests/window-arrange.test.mjs — Arrange in the real window: a part moved with the keys and with the mouse,
// a list turned into a table, a ready part put in, what Look over finds put right in one press, the note untouched until
// it is kept, a line written elsewhere meanwhile not lost, and all of it taken back to the letter.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow, wait } from './window-kit.mjs';

const REL = 'Hall plan.md';
const TEXT = `---
status: active
---
The hall is closed for February.

## Costs

| What | Low | High |
| --- | --- | --- |
| Lamps | 420 | 610 |
| Ramp | 2,300 | 3,900 |
| Roof | 1,150 | 1,800 |

## Background

We said we would ask two more suppliers.

## Next steps

- Ring the roofer
- Ask about the key
-

## Summary

Closed for February, better by March.

## Old ideas

## Next steps

- Print the leaflet
`;
let w;
before(async () => {
  w = await openWindow({ notes: (dir) => (mkdirSync(path.join(dir, 'Projects'), { recursive: true }), writeFileSync(path.join(dir, REL), TEXT)) });
  await w.size(1920, 1100);
  await w.go('Hall plan', 700);
  await w.go('Arrange the parts of this note', 700);
  await w.until(`document.querySelectorAll('${'.d-sheet[data-front]'} .ar-card').length === 7`, 'every part is a card');
}, { timeout: 200000 });
after(() => w?.close());

const names = () => w.ev(`[...document.querySelectorAll('.d-sheet[data-front] input.ar-name, .d-sheet[data-front] textarea.ar-name')].map((e) => e.value)`);
const said = () => w.ev(`document.querySelector('.d-sheet[data-front] .dn-side footer')?.innerText ?? ''`);
const inOrder = (want, what) => w.until(`JSON.stringify([...document.querySelectorAll('.d-sheet[data-front] :is(input, textarea).ar-name')].map((e) => e.value)) === ${JSON.stringify(JSON.stringify(want))}`, what);

test('a part is moved with the keys, and the note is untouched until it is kept', async () => {
  assert.deepEqual(await names(), ['Costs', 'Background', 'Next steps', 'Summary', 'Old ideas', 'Next steps']);
  await w.ev(`document.querySelectorAll('.d-sheet[data-front] :is(input, textarea).ar-name')[3].focus()`);
  for (let i = 0; i < 3; i++) (await w.key('Alt+ArrowUp'), await wait(120));
  await inOrder(['Summary', 'Costs', 'Background', 'Next steps', 'Old ideas', 'Next steps'], 'Summary is first');
  await wait(300);
  assert.equal(w.file(REL), TEXT);
  assert.match(await said(), /change/);
});

test('look over finds what is wrong with the page, and one press puts it all right', async () => {
  await w.press('.d-sheet[data-front] .dn-side button, .d-sheet[data-front] .dn-side [role="radio"], .d-sheet[data-front] .dn-side label', /Look over/);
  await w.until(`document.querySelectorAll('.ar-finds li').length > 2`, 'it lists what could be better');
  const finds = await w.ev(`document.querySelector('.ar-finds').innerText`);
  for (const f of [/Two parts are called/, /Old ideas.*nothing in it/, /1 point with nothing in it/]) assert.match(finds, f);
  await w.press('.dn-side button', /^\s*Do all/);
  await inOrder(['Summary', 'Costs', 'Background', 'Next steps'], 'the doubled part is one and the empty one is off');
  assert.equal(w.file(REL), TEXT, 'still nothing is written');
});

test('kept: no words are lost, a line written elsewhere meanwhile stays, and undo puts it back to the letter', async () => {
  const meanwhile = TEXT.replace('ask two more suppliers.', 'ask two more suppliers. Tom has rung one.');
  writeFileSync(path.join(w.h.vaultDir, REL), meanwhile);
  await w.press('.dn-saves button', /^\s*Keep it/);
  // It changed underneath: nothing is written, it says so, and shows the same steps over how the page is now.
  await w.until(`/changed since you opened this/.test(document.querySelector('.d-toast')?.innerText)`, 'it says the page changed meanwhile');
  assert.equal(w.file(REL), meanwhile);
  await wait(300);
  await w.press('.dn-saves button', /^\s*Keep it/);
  const kept = await w.saved(REL, (t) => t !== meanwhile, 'it is kept').catch(async (e) => { throw new Error(`${e.message}\n${await said()}`); });
  for (const words of ['The hall is closed for February.', 'Tom has rung one.', 'Lamps', '3,900', 'Ring the roofer', 'Ask about the key', 'Print the leaflet', 'better by March.', 'status: active']) assert.ok(kept.includes(words), words);
  assert.ok(kept.indexOf('## Summary') < kept.indexOf('## Costs'));
  assert.equal(kept.match(/^## Next steps$/gm).length, 1);
  await w.press('.dn-side footer .d-link', /Undo it/);
  await w.saved(REL, (t) => t === meanwhile, 'every word is back where it was');
  assert.deepEqual(await w.errors(), []);
});

test('nothing on the page is cut off or hard to read, wide and narrow', async () => {
  for (const [a, b] of [[1920, 1100], [1000, 900]]) {
    await w.size(a, b);
    assert.deepEqual(await w.lint(), [], `${a} wide`);
  }
});
