// node --test tests/window-files.test.mjs — every kind of file fills its page. A Word file once stood in a narrow strip
// at the left with its stars showing and two thirds of the window empty: here each kind is opened in the real window, at
// the sizes people have, and the biggest empty part of its page is measured.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { EMPTY } from './empty-share.mjs';
import { book, deck, folder, letter, table } from './made-files.mjs';
import { openWindow, wait } from './window-kit.mjs';

const KINDS = { 'Second_Shop_letter.docx': [/Opening the second shop/, 34], 'Second_Shop_deck.pptx': [/Part 2/, 30], 'Shop_costs.xlsx': [/\$18,400\.50/, 90], 'Deliveries.csv': [/Harbour Mill/, 20], 'Plan.txt': [/floor plan/, 40], 'Plans.zip': [/readme\.txt/, 90] };
let w;
before(async () => {
  w = await openWindow();
  const dir = path.join(w.h.vaultDir, 'Notes', 'Files');
  mkdirSync(dir, { recursive: true });
  const put = (n, data) => writeFileSync(path.join(dir, n), data);
  put('Second_Shop_letter.docx', await letter(30));
  put('Second_Shop_deck.pptx', await deck(5));
  put('Shop_costs.xlsx', await book());
  put('Deliveries.csv', table());
  put('Plan.txt', Array.from({ length: 160 }, (_, i) => `Step ${i + 1}: look at the floor plan and tick what is there.`).join('\n'));
  put('Plans.zip', await folder());
  writeFileSync(path.join(w.h.vaultDir, 'Notes', 'Shop files.md'), Object.keys(KINDS).map((n) => `- [[${n}|open ${n.split('.')[0]}]]`).join('\n') + '\n');
  await w.h.services.rescanAll();
  await w.ev(`localStorage.clear()`);
  await w.send('Page.reload');
  await wait(1200);
  await w.until(`!!document.querySelector('.d-sheet[data-front] h1')`, 'the window opens again', 30000);
}, { timeout: 200000 });
after(() => w?.close());

const FRONT = '.d-sheet[data-front]';
const open = async (n) => {
  // The pointer goes back to the edge first, so no preview is left lying over the list.
  await w.point({ x: 5, y: 5 }, 'none', 0);
  await w.go('Shop files', 700);
  await w.press(`${FRONT} .cm-nv-wikilink`, new RegExp(`open ${n.split('.')[0]}`));
  await w.until(`${KINDS[n][0]}.test(document.querySelector('${FRONT}')?.innerText ?? '')`, `${n} shows what is in it`, 15000);
  await wait(500);
};

for (const [wide, high] of [[2000, 1173], [3440, 1300], [1366, 800]]) {
  test(`every kind of file fills its page at ${wide} by ${high}`, { timeout: 200000 }, async () => {
    await w.size(wide, high);
    const faults = [];
    for (const n of Object.keys(KINDS)) {
      await open(n);
      await w.go('Put the other sheets away', 700);
      const got = await w.ev(EMPTY);
      // A small sheet goes on, ruled, to the foot and the side of its page.
      const short = /xlsx|zip/.test(n) && (await w.ev(`(() => { const b = document.querySelector('${FRONT} .rd-pdf').getBoundingClientRect(), c = document.querySelector('${FRONT} .rd-cells').getBoundingClientRect(); return Math.max(b.right - c.right, b.bottom - c.bottom); })()`));
      if (short > 130) faults.push(`${n}: its grid stops ${Math.round(short)} px short`);
      const text = await w.ev(`document.querySelector('${FRONT}').innerText`);
      if (!got || got.empty > KINDS[n][1]) faults.push(`${n}: ${JSON.stringify(got)}`);
      if (/\*\*|_x000|\[object/.test(text)) faults.push(`${n}: marks among its words`);
      if (/^\s*Second_Shop/m.test(text.slice(0, 200))) faults.push(`${n}: its raw name on the page`);
      faults.push(...(await w.lint()).map((f) => `${n}: ${f}`), ...(await w.errors()).map((e) => `${n}: ${e}`));
    }
    assert.deepEqual(faults, []);
  });
}

test('resting on a file’s link says what the file is', { timeout: 60000 }, async () => {
  await w.size(1600, 1000);
  await w.go('Shop files', 900);
  await w.hover(`${FRONT} .cm-nv-wikilink`, /open Second_Shop_letter/);
  await w.until(`/Second Shop letter[\\s\\S]*Word document, \\d+ KB/.test(document.body.innerText)`, 'its kind and size are said');
});

test('a file is found by its name from the line, and opens as itself', { timeout: 60000 }, async () => {
  w.h.services.fileNames();
  await w.ev(`document.querySelector('.d-line textarea').focus()`);
  await w.type('second shop letter');
  await w.until(`[...document.querySelectorAll('.d-found-row')].some((r) => /Second Shop letter/.test(r.textContent) && /Word document/.test(r.textContent))`, 'it is offered, with what it is');
  // What the notes themselves say arrives a moment later, and then the best of both stands first.
  await w.until(`/Second Shop letter/.test(document.querySelector('.d-found-row')?.innerText ?? '')`, 'its whole name puts it first');
  await w.key('Enter');
  await w.until(`/Opening the second shop/.test(document.querySelector('${FRONT}')?.innerText ?? '')`, 'and opens', 15000);
});

test('beside a note nothing comes and goes by itself, and the details stay away once put away', { timeout: 120000 }, async () => {
  for (const wide of [1500, 1740, 2000, 2300]) {
    await w.size(wide, 1100);
    await open('Second_Shop_deck.pptx');
    const seen = await w.ev(`(async () => { const n = []; for (let i = 0; i < 25; i++) { n.push(document.querySelectorAll('${FRONT} .pl-pdf-rail, ${FRONT} .rd-about').length); await new Promise((r) => setTimeout(r, 40)); } return [...new Set(n)]; })()`);
    assert.equal(seen.length, 1, `at ${wide}: ${seen}`);
  }
  await w.size(2000, 1173);
  await open('Second_Shop_letter.docx');
  await w.go('Put the other sheets away', 700);
  const about = `!!document.querySelector('${FRONT} .rd-about')`;
  const was = await w.ev(about);
  await w.press(`${FRONT} button`, was ? /Put its details away/ : /What is known about it/);
  await w.until(`${about} === ${!was}`, 'the details do as they are told');
  await wait(400);
  assert.equal(await w.ev(about), !was);
});
