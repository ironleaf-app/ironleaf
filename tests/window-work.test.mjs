// node --test tests/window-work.test.mjs — a day's work in the real window, each thing done with the pointer or the keys
// and read back from the plain file on the disk: a task ticked and put back, one written in the line, a step added to a
// project and the project finished, a caught thing filed, what someone does changed on their page, and a meeting's
// action ticked where the project shows it.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openWindow, wait } from './window-kit.mjs';

let w;
before(async () => { w = await openWindow(); await w.size(1440, 900); }, { timeout: 200000 });
after(() => w?.close());

const PROJECT = 'Projects/Harbourline Cart Fix/Harbourline Cart Fix.md';
/** Where some words are among the notes. */
const holding = (words) => w.files().filter((f) => f.endsWith('.md')).find((f) => w.file(f).includes(words));

test('a task ticked in the list is ticked in its note, and Undo puts it back', { timeout: 40000 }, async () => {
  await w.go('Tasks', 700);
  await w.press('.d-sheet[data-front] .d-tick', /Water the plants/);
  await w.saved('Daily/2026-11-04.md', /- \[x\] Water the plants/i, 'ticked in the note');
  await w.press('.d-toast button', /Undo/);
  await w.saved('Daily/2026-11-04.md', /- \[ \] Water the plants/, 'Undo puts it back');
  assert.deepEqual(await w.errors(), []);
});

test('a task written in the line says its day before Enter, and lands in the list', { timeout: 40000 }, async () => {
  await w.key('Control+k');
  await w.until(`document.activeElement?.closest('.d-line') != null`, 'the line has the keys');
  await w.type('call the plumber on friday');
  await w.until(`/Call the plumber[^]*Friday/.test(document.querySelector('.d-found-row')?.innerText ?? '')`, 'the first thing offered is the task, with its day');
  await w.key('Enter');
  for (let i = 0; i < 80 && !holding('all the plumber'); i++) await wait(100);
  const at = holding('all the plumber');
  assert.ok(at, 'written in a note');
  assert.match(w.file(at), /- \[ \] Call the plumber .*20\d\d-\d\d-\d\d/, 'as a task with its day');
  await w.go('Tasks', 700);
  assert.ok((await w.front('.d-row b')).includes('Call the plumber'), 'and in the list');
});

test('a step added on a project’s page is written in the project', { timeout: 40000 }, async () => {
  await w.go('Harbourline Cart Fix', 900);
  await w.press('.d-sheet[data-front] .pj-add');
  await w.type('Order the new card readers');
  await w.key('Enter');
  await w.saved(PROJECT, /- \[ \] Order the new card readers/, 'written under What’s next');
  await w.until(`[...document.querySelectorAll('.d-sheet[data-front] .d-row b')].some((e) => e.innerText === 'Order the new card readers')`, 'and shown');
  await w.press('.d-sheet[data-front] .d-tick', /Order the new card readers/);
  await w.saved(PROJECT, /- \[x\] Order the new card readers/i, 'ticked');
  assert.deepEqual(await w.errors(), []);
});

test('finishing a project asks about what is still open, and says so in the file', { timeout: 60000 }, async () => {
  await w.go('Museum Late Shift', 900);
  await w.press('.d-sheet[data-front] .d-lede .d-pick');
  await w.press('.d-menu [role=menuitem]', /Finished|Done/);
  await w.until(`document.querySelector('.d-slip')`, 'one task is open, so it asks');
  await wait(400);
  assert.deepEqual((await w.lint()).filter((f) => /slip/.test(f)), []);
  assert.match(await w.ev(`document.querySelector('.d-slip').innerText`), /Publish the November roster/);
  await w.press('.d-slip .d-btn[data-kind=main]');
  await w.saved('Projects/Museum Late Shift/Museum Late Shift.md', /status: (done|finished|complete)/, 'the project is finished');
  assert.deepEqual(await w.errors(), []);
});

test('something caught is done with, and what is left moves up', { timeout: 40000 }, async () => {
  await w.go('Inbox', 900);
  const before = await w.ev(`document.querySelectorAll('.d-sheet[data-front] .pp-caught').length`);
  await w.press('.d-sheet[data-front] .pp-caught .d-row-main', /Buy milk/);
  await w.press('.d-sheet[data-front] .pp-caught[data-open] .d-btn', /Done/);
  await w.until(`document.querySelectorAll('.d-sheet[data-front] .pp-caught').length < ${before}`, 'one fewer to look at');
  await w.saved('Inbox.md', (t) => !/^- Buy milk$/m.test(t.split(/^## Done$/m)[0]), 'it is out of the inbox');
  assert.deepEqual(await w.errors(), []);
});

test('what someone does is changed on their page, where it shows', { timeout: 40000 }, async () => {
  await w.go('Alex Chen', 900);
  await w.press('.d-sheet[data-front] [data-field=role] .prop-text');
  await wait(300);
  await w.key('Control+a');
  await w.type('Lead developer');
  await w.key('Enter');
  await w.saved('People/Alex Chen.md', /role: Lead developer/, 'written in the note');
  assert.deepEqual(await w.errors(), []);
});

test('something deleted can be brought back from Recently deleted', { timeout: 60000 }, async () => {
  await w.go('Receipts v2', 900);
  await w.press('.d-sheet[data-front] [aria-label*="More"], .d-sheet[data-front] [title*="More"]');
  await w.press('.d-menu [role=menuitem]', /^Delete/);
  for (let i = 0; i < 60 && w.file('Notes/Receipts v2.md') !== null; i++) await wait(100);
  assert.equal(w.file('Notes/Receipts v2.md'), null, 'gone from its folder');
  await w.go('Recently deleted', 900);
  await w.press('.d-sheet[data-front] .d-row .d-btn', /Put back/);
  await w.saved('Notes/Receipts v2.md', /The new receipt/, 'back where it was');
  assert.deepEqual(await w.errors(), []);
});
