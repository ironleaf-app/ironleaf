// node --test tests/window-days.test.mjs — notes that stay true, in the real window: a word that leaned on its day says the
// day it meant and has it written in; a line that has gone by is dealt with by a key and comes back with Undo; and a note
// is marked as checked. Each read back from the plain file on the disk.
import assert from 'node:assert/strict';
import { mkdirSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow } from './window-kit.mjs';

const DAY = 86_400_000;
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const long = (d) => d.toLocaleDateString('en-AU', { day: 'numeric', month: 'long' });
const short = (d) => d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
const written = new Date(Date.now() - 12 * DAY);
const opening = new Date(Date.now() - 5 * DAY);
const NOTE = 'Notes/Shop opening plan.md';
const HIRE = 'Notes/Hire of the cart.md';
const WORDS = `We open on ${long(opening)}, doors at 7.\n\nThe signwriter comes tomorrow.\n\n> “I will come tomorrow,” they said\n`;

let w;
before(async () => {
  w = await openWindow({
    notes: (dir) => {
      mkdirSync(path.join(dir, 'Notes'), { recursive: true });
      writeFileSync(path.join(dir, NOTE), `---\ncreated: ${iso(written)}\n---\n${WORDS}`);
      utimesSync(path.join(dir, NOTE), written, written);
      writeFileSync(path.join(dir, HIRE), '---\nchecked: 2025-03-10\ncheck again: 2025-09-10\n---\nThe cart is $85 a day.\n');
    },
  });
  await w.size(1440, 900);
}, { timeout: 200000 });
after(() => w?.close());

test('opening the note changes nothing; the word says its day, and has it written in', { timeout: 60000 }, async () => {
  const was = w.file(NOTE);
  await w.go('Shop opening plan', 700);
  await w.until(`document.querySelectorAll('${w.FRONT} .x-days-word').length === 1`, 'one word leans, and the quoted one is left alone');
  assert.equal(w.file(NOTE), was);
  await w.hover(`${w.FRONT} .x-days-word`);
  const next = new Date(written.getTime() + DAY);
  await w.until(`document.querySelector('.x-days-tip p')?.innerText.startsWith('Tomorrow was')`, 'it says which day it was');
  await w.press('.x-days-tip button', /Write the day in/);
  await w.saved(NOTE, new RegExp(`tomorrow \\([A-Z][a-z]{2} ${short(next)}(?: \\d{4})?\\)\\.`), 'the day is written in after the word');
  await w.key('Control+z');
  await w.saved(NOTE, (t) => t.endsWith(WORDS), 'and Undo takes it out');
  assert.deepEqual(await w.errors(), []);
});

test('Gone by: a line is done with one key, and Undo brings it back', { timeout: 60000 }, async () => {
  await w.go('Gone by', 900);
  const mine = `[...document.querySelectorAll('${w.FRONT} .d-row[data-id]')].filter((r) => r.dataset.id.startsWith(${JSON.stringify(NOTE)}))`;
  await w.until(`${mine}.length === 2`, 'both lines are held up');
  await w.ev(`${mine}.find((r) => /We open/.test(r.innerText)).querySelector('.d-row-main').focus()`);
  await w.key('h');
  await w.saved(NOTE, /doors at 7, done\./, 'it says it is done');
  await w.until(`${mine}.length === 1`, 'and leaves the list');
  await w.until(`document.activeElement?.closest('.d-row[data-id]') != null`, 'the next line has the keys');
  await w.key('Control+z');
  await w.saved(NOTE, (t) => !/, done/.test(t), 'Undo puts the note back');
  await w.until(`${mine}.length === 2`, 'and the line in the list');
  await w.ev(`${mine}[0].querySelector('.d-row-main').focus()`);
  await w.key('n');
  await w.until(`${mine}.length === 1`, 'one that isn’t wanted goes, and the note is left alone');
  assert.ok(w.file(NOTE).endsWith(WORDS));
  assert.deepEqual(await w.errors(), []);
});

test('marked as checked, in plain details, with a tick at the note’s head', { timeout: 60000 }, async () => {
  await w.go('Shop opening plan', 700);
  await w.go('Mark as checked', 500);
  await w.press('dialog[open] button', /^Three months$/);
  const text = await w.saved(NOTE, /^check again: \d{4}-\d{2}-\d{2}$/m, 'the day to look again is in the note');
  assert.match(text, new RegExp(`^checked: ${iso(new Date())}$`, 'm'));
  assert.match(text, /^checked by: Sam Rivers$/m);
  await w.until(`/^Checked by you on/.test(document.querySelector('${w.FRONT} .x-days-check')?.title ?? '')`, 'the head says so');
  assert.deepEqual(await w.errors(), []);
});

test('one due to be checked is right for as long again, from the list, with the note never opened', { timeout: 60000 }, async () => {
  await w.go('Gone by', 900);
  const row = `[...document.querySelectorAll('${w.FRONT} .d-row[data-id]')].find((r) => r.dataset.id.startsWith(${JSON.stringify(HIRE)}))`;
  await w.until(row, 'it is due');
  await w.ev(`${row}.querySelector('.d-row-main').focus()`);
  await w.key('t');
  const half = new Date();
  half.setMonth(half.getMonth() + 6, 1);
  await w.saved(HIRE, new RegExp(`^check again: ${iso(half).slice(0, 7)}`, 'm'), 'six months again, as before');
  await w.until(`!${row}`, 'and it leaves the list');
  await w.key('Control+z');
  await w.saved(HIRE, /^check again: 2025-09-10$/m, 'Undo puts its days back');
  assert.deepEqual(await w.errors(), []);
});
