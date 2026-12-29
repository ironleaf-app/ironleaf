// node --test tests/window-one-line.test.mjs — when several parts have something to say of one note, one line stands above it
// and the others are a press away; what is answered gives its place to the next, and nothing comes in under a moving hand.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow, wait } from './window-kit.mjs';

const at = new Date();
const iso = (n) => { const d = new Date(at.getFullYear(), at.getMonth(), at.getDate() + n, 12); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const FRONT = '.d-sheet[data-front]';
const FILE = 'Notes/Boiler room.md';
let w;
before(async () => {
  w = await openWindow({
    notes: (dir) => {
      mkdirSync(path.join(dir, 'Notes'), { recursive: true });
      writeFileSync(path.join(dir, FILE), `---\nchecked: ${iso(-40)}\ncheck again: ${iso(-2)}\n---\n# Boiler room\n\nThe meter is by the door.\n\n| Month | Water |\n| --- | --- |\n| January | 118 |\n| February | 121 |\n| March | 1,200 |\n| April | 117 |\n| May | 124 |\n| June | 119 |\n`);
      writeFileSync(path.join(dir, 'Notes/Plain.md'), '# Plain\n\nNothing to say about this one.\n');
    },
  });
  await w.size(1280, 900);
}, { timeout: 200000 });
after(() => w?.close());
/** The lines that can be seen above the note, and the press for the next. */
const lines = () => w.ev(`[...document.querySelectorAll('${FRONT} .n-strips > .n-bar')].filter((b) => b.checkVisibility()).map((b) => b.querySelector('p').innerText)`);
const next = () => w.ev(`document.querySelector('${FRONT} .n-strips-next')?.innerText ?? ''`);

test('two things to say of one note: one is shown, the other is a press away', async () => {
  await w.go('Boiler room', 600);
  await w.until(`document.querySelector('${FRONT} .n-strips-next')?.innerText === '1 of 2'`, 'both have come', 15000);
  let [is, ...more] = await lines();
  assert.equal(more.length, 0);
  assert.match(is, /This was good until .*Is it still right\?/);
  await w.press(`${FRONT} .n-strips-next`);
  [is, ...more] = await lines();
  assert.equal(more.length, 0);
  assert.match(is, /1,200 in March/);
  assert.equal(await next(), '2 of 2');
});

test('it stays the one it was while the note is written', async () => {
  await w.atEnd();
  await w.type(' It ticks.');
  await wait(2600);
  assert.match((await lines())[0], /1,200 in March/);
  assert.match(readFileSync(path.join(w.h.vaultDir, FILE), 'utf8'), /It ticks\./);
});

test('what is answered gives its place to the other, and then there is nothing to count', async () => {
  await w.press(`${FRONT} .n-bar button`, /^Make it 120$/);
  await w.saved(FILE, /\| March \| 120 \|/, 'the figure put right');
  await w.until(`!document.querySelector('${FRONT} .n-strips-next')`, 'only one left', 12000);
  assert.match((await lines()).join('|'), /^This was good until [^|]*$/);
  await w.press(`${FRONT} .n-bar button`, /^Still right$/);
  await w.until(`![...document.querySelectorAll('${FRONT} .n-bar')].some((b) => b.checkVisibility())`, 'and none');
  assert.ok(await w.ev(`document.querySelector('${FRONT} .n-strips').getBoundingClientRect().height === 0`), 'an empty box takes no room');
});

test('a note with nothing to say has nothing above it', async () => {
  await w.go('Plain', 1800);
  assert.deepEqual(await lines(), []);
});
