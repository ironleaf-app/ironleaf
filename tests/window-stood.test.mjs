// node --test tests/window-stood.test.mjs — a line an AI wrote, asked where it came from in the real window: the lines of
// yours it stands on, one press from each, what they don't say, and when it stands on nothing. And the same in an answer.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow, wait } from './window-kit.mjs';

const QUOTE = 'Notes/Kitchen quote.md';
const LETTER = 'Notes/Letter to Mia.md';
const SAID = '- Mia agreed to $4,850 for the kitchen, floor included';
let w;
const file = (rel) => readFileSync(path.join(w.h.vaultDir, rel), 'utf8');
const put = async (rel, text) => { await w.ev(`window.nv.notes.write(${JSON.stringify(rel)}, ${JSON.stringify(text)})`); await wait(400); };
const slip = () => w.until(`document.querySelector('.x-story-slip')?.innerText.length > 20 && !document.querySelector('.x-story-slip .d-wait') && document.querySelector('.x-story-slip').innerText`, 'the slip');
const ask = async (words) => {
  await w.press(`${w.FRONT} .cm-line`, words);
  await w.key('Control+Alt+h');
  return slip();
};
before(async () => {
  w = await openWindow({
    clock: '09:30',
    notes: (dir) => {
      const make = (rel, text) => { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeFileSync(path.join(dir, rel), text); };
      make(QUOTE, `# Kitchen quote\n\n${Array.from({ length: 30 }, (_, i) => `Shelf ${i + 1} was measured with the tiler on the second visit.`).join('\n\n')}\n\n${SAID}\n`);
      make(LETTER, '# Letter to Mia\n\nHi Mia,\n\nMine: I will ring about the oven myself.\n');
    },
  });
  await w.size(1440, 900);
}, { timeout: 200000 });
after(() => w?.close());

test('a line it wrote opens to your line, says what that doesn’t, and goes to it', { timeout: 60000 }, async () => {
  w.h.services.ai.hear({ rules: 'Write plainly.', given: [file(QUOTE), 'Write the letter'], said: 'The kitchen is agreed at $4,850 with the floor, ready by 14 March.\nFloors like this want a week to settle before anybody walks on them.' });
  await w.go('Letter to Mia', 700);
  await w.press(`${w.FRONT} .cm-line`, /Mine: I will ring/);
  await w.key('End');
  await w.type('\n\nThe kitchen is agreed at $4,850 with the floor, ready by 14 March.\n\nFloors like this want a week to settle before anybody walks on them.');
  await w.saved(LETTER, (t) => /walks on them/.test(t), 'the letter');
  await wait(500);
  const said = await ask(/The kitchen is agreed/);
  assert.match(said, /The assistant wrote this today/);
  assert.match(said, /It stands on this line of yours:\s+Mia agreed to \$4,850 for the kitchen, floor included\s+Kitchen quote/);
  assert.match(said, /“14 March” isn’t in it\./);
  assert.doesNotMatch(said, /You wrote this/);
  await wait(500);
  await w.press('.x-stands a', /^Kitchen quote$/);
  await w.until(`!document.querySelector('.x-story-slip')`, 'the slip goes');
  await w.until(`[...document.querySelectorAll('.d-sheet')].some((s) => s.getAttribute('aria-label') === 'Kitchen quote' && s.innerText.includes('Mia agreed to $4,850'))`, 'the quote lies open where that line is');
});

test('one that stands on nothing says so, and your own line is yours', { timeout: 60000 }, async () => {
  await w.go('Letter to Mia', 700);
  const none = await ask(/Floors like this/);
  assert.match(none, /It stands on no line of yours\. Nothing the AI was given says this, so check it before you lean on it\./);
  await w.key('Escape');
  const mine = await ask(/Mine: I will ring/);
  assert.doesNotMatch(mine, /stands on|assistant/);
  await w.key('Escape');
});

test('your line changed since: it says that, and doesn’t show other words in its place', { timeout: 60000 }, async () => {
  await put(QUOTE, file(QUOTE).replace(SAID, '- Nothing is agreed yet'));
  const said = await ask(/The kitchen is agreed/);
  assert.match(said, /It stood on a line of yours that has changed since, in Kitchen quote/);
  await w.key('Escape');
});

test('in an answer, a paragraph from no note says so, and the others don’t', { timeout: 60000 }, async () => {
  const none = await w.h.services.ai.none('Mia agreed to $4,850.[^1]\n\nMost kitchens want about six weeks from start to finish.', [SAID]);
  w.h.services.ai.chat = async () => ({ text: 'Mia agreed to $4,850.[^1]\n\nMost kitchens want about **six weeks** from start to finish.', sources: [{ path: QUOTE, title: 'Kitchen quote', section: '', n: 1, line: 62, quote: 'Mia agreed to $4,850' }], none });
  await w.key('Control+j');
  await w.until(`document.querySelector('.d-sheet[data-front] .a-page') != null`, 'the chat');
  await wait(600);
  await w.type('How long will the kitchen take?');
  await wait(500);
  await w.key('Enter');
  await w.until(`document.querySelector('.a-words .x-none')`, 'it says so');
  assert.deepEqual(await w.ev(`[...document.querySelectorAll('.a-words p')].map((p) => !!p.querySelector('.x-none'))`), [false, true]);
  assert.equal(await w.ev(`document.querySelector('.a-words .x-none').innerText`), 'From no note of yours');
});
