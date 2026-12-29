// node --test tests/window-voice.test.mjs — "Put it my way" in the real window: the first time it asks what to learn from,
// sends that once and only when pressed, and then puts a message, a page and an update the way you write, with one Undo.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow, wait } from './window-kit.mjs';

const PAGE = 'Notes/Skip for the yard.md';
const LINES = '- Opens with Hi and the first name\n- Short sentences\n- Signs off with Cheers';
let w;
const file = (rel) => readFileSync(path.join(w.h.vaultDir, rel), 'utf8');
const soon = async (is, what) => { for (let i = 0; i < 60 && !is(); i++) await wait(100); assert.ok(is(), what); };
const undo = async () => { await wait(500); await w.press('button', /^Undo$/); };
/** On the back of the page itself. It goes nowhere, and stays through every change and every Undo. */
const BACK = '\n## Back of the page\n\nWe would do it for $390 if Mia asks\n';
const LETTER = (who, words) => `# To ${who}\n\nHi ${who},\n\nQuick one about the yard. ${words} I’ll bring the big trailer and you bring gloves, and we will have it cleared by lunch if it stays dry.\n\nIf it rains we do it on Friday instead. Nothing to pay until it is done, and the café can stay open while we work. Ring me if the gate is locked.\n\nCheers,\nSam\n\n## Back of the page\n\nWorried about the lease\n`;
before(async () => {
  w = await openWindow({
    clock: '10:00',
    notes: (dir) => {
      const make = (rel, text) => { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeFileSync(path.join(dir, rel), text); };
      make('Letters/To Mia.md', LETTER('Mia', 'The skip is booked for Thursday.'));
      make('Letters/To Tom.md', LETTER('Tom', 'The gate sticks when it is wet.'));
      make(PAGE, '---\nto: Mia\n---\n# Skip for the yard\n\nDear Mia,\n\nThe skip has been booked for 14 March and the cost is $480.\n\nPlease confirm that the yard will be cleared.\n\nKind regards,\nSam\n' + BACK);
    },
  });
  await w.size(1440, 900);
}, { timeout: 200000 });
after(() => w?.close());

const before_ = async () => {
  await w.go('Skip for the yard', 900);
  await w.go('Before it goes', 400);
  await w.until(`[...document.querySelectorAll('.x-bf-slip button')].some((b) => b.innerText === 'Put it my way')`, 'the press');
  await wait(500);
};
const says = (o) => (/how they write|how somebody writes|the way they write/i.test(o.system) && !/\d\| /.test(o.words) ? LINES : "1| Hi Mia,\n2| Skip's booked for 14 March and it's $480.\n3| Can you let me know the yard will be cleared?\n4| Cheers,\n5| Sam");

test('the first time it asks what to learn from, and nothing goes to an AI until it is pressed', { timeout: 90000 }, async () => {
  const { ai } = w.h.services;
  ai.says = says;
  await before_();
  await w.press('.x-bf-slip button', /^Put it my way$/);
  await w.until(`/These two pages go|these two pages go/.test(document.querySelector('.x-way-asks')?.innerText ?? '')`, 'which pages, and to whom');
  assert.match(await w.ev(`document.querySelector('.x-way-asks').innerText`), /To Mia[\s\S]*To Tom|To Tom[\s\S]*To Mia/);
  assert.equal(ai.asked.length, 0);
  await w.press('.x-way-asks button', /^Learn how I write$/);
  await soon(() => /Skip's booked for 14 March and it's \$480/.test(file(PAGE)), 'learnt, and the page put that way');
  assert.equal(ai.asked.length, 2);
  assert.doesNotMatch(ai.asked[0].words, /lease/, 'the back of a letter is not read');
  assert.doesNotMatch(ai.asked[1].words, /trailer|gloves/, 'after that only the lines and the draft go');
  assert.ok(ai.asked.every((o) => !/390|Mia asks/.test(o.words)), 'the back of the page goes to no AI');
  assert.ok(file(PAGE).endsWith(BACK), 'and is still there once the front is put another way');
  assert.match(file(PAGE), /^---\nto: Mia\n---\n# Skip for the yard\n\nHi Mia,/);
  await undo();
  await soon(() => /Dear Mia,[\s\S]*has been booked for 14 March/.test(file(PAGE)), 'one Undo');
  assert.ok(file(PAGE).endsWith(BACK), 'and after the Undo');
  await w.press('.x-bf-slip button', /^Close$/);
});

test('Settings has what it learnt, yours to change, and the next draft goes by that', { timeout: 90000 }, async () => {
  await w.go('How you write', 1200);
  await w.until(`document.querySelector('${w.FRONT} .x-way textarea')?.value.includes('Short sentences')`, 'the lines');
  await w.ev(`(() => { const t = document.querySelector('${w.FRONT} .x-way textarea'); t.focus(); t.setSelectionRange(t.value.length, t.value.length); })()`);
  await w.type('\n- Never says kind regards');
  await w.press(`${w.FRONT} h1, ${w.FRONT} h2`);
  await wait(500);
  const { ai } = w.h.services;
  await before_();
  await w.press('.x-bf-slip button', /^Put it my way$/);
  await soon(() => /Skip's booked/.test(file(PAGE)), 'put');
  assert.match(ai.asked.at(-1).words, /Never says kind regards/);
  assert.equal(ai.asked.length, 3, 'the pages are not read again');
  await wait(500);
  await w.press('.x-bf-slip button', /^Close$/);
  await wait(400);
  await undo();
  await soon(() => /Dear Mia,/.test(file(PAGE)), 'taken back');
  // The line's own way in, with the page open and no slip.
  await w.go('Put this page my way', 400);
  await soon(() => ai.asked.length === 4 && /Skip's booked/.test(file(PAGE)), 'put from the line too');
  assert.doesNotMatch(ai.asked.at(-1).words, /390|Mia asks/);
  assert.ok(file(PAGE).endsWith(BACK));
});
