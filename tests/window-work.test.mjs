// node --test tests/window-work.test.mjs — a day's work in the real window, each thing done with the pointer or the keys
// and read back from the plain file on the disk: a task ticked and put back, one written in the line, a step added to a
// project and the project finished, a caught thing filed, what someone does changed on their page, and a meeting's
// action ticked where the project shows it.
import assert from 'node:assert/strict';
import { chmodSync } from 'node:fs';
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
  await w.until(`[...document.querySelectorAll('.d-sheet[data-front] .d-row b')].some((e) => e.innerText === 'Call the plumber')`, 'and in the list');
});

test('the line opens a page at the part of it that was typed, and again after the page was turned', { timeout: 60000 }, async () => {
  const on = `[...document.querySelectorAll('.d-sheet[data-front] .d-bar :is([aria-selected="true"], [aria-checked="true"])')].map((e) => e.innerText.trim())`;
  const whose = `document.querySelector('.d-sheet[data-front] .d-bar')?.innerText ?? ''`;
  const say = async (words) => {
    await w.key('Control+k');
    await w.until(`document.activeElement?.closest('.d-line') != null`, 'the line has the keys');
    await w.type(words);
    await w.until(`/^Go to/.test(document.querySelector('.d-found-row')?.innerText ?? '')`, `“${words}” goes somewhere`);
    await w.key('Enter');
  };
  await say('waiting on');
  await w.until(`/Waiting on others/.test(${whose})`, 'Tasks, those waiting on others');
  await say('kanban');
  await w.until(`${on}.includes('Board')`, 'Tasks as a board, though Tasks was open');
  await say('decisions');
  await w.until(`document.querySelector('.d-sheet[data-front] h1')?.innerText === 'Meetings' && ${on}.includes('Decisions')`, 'Meetings, at its decisions');
  await say('calendar');
  await w.until(`${on}.includes('Month')`, 'Meetings by month');
  await w.press('.d-sheet[data-front] .d-bar [role="radio"]', /^List$/);
  await w.until(`${on}.includes('List')`, 'turned back to a list by hand');
  await say('calendar');
  await w.until(`${on}.includes('Month')`, 'and by month again when asked again');
  assert.deepEqual(await w.errors(), []);
});

test('what is written in the line while writing a note leaves the caret in the note, however fast it goes', { timeout: 60000 }, async () => {
  const NOTE = 'Notes/Receipts v2.md';
  const times = (words) => (w.file('Inbox.md') ?? '').split(words).length - 1;
  await w.go('Receipts v2', 900);
  await w.atEnd();
  await w.key('Enter');
  await w.type('The oven man came at nine');
  // Three things one after another, the next begun while the last is still being saved.
  for (const what of ['order more flour', 'ring the oven man', 'pay for the beans']) {
    await w.key('Control+k');
    await w.type(what);
    // Enter held a moment too long: its repeats are not more of the same, and don't break the line being written.
    const enter = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' };
    await w.send('Input.dispatchKeyEvent', { type: 'keyDown', ...enter });
    for (let i = 0; i < 4; i++) await w.send('Input.dispatchKeyEvent', { type: 'keyDown', autoRepeat: true, ...enter });
    await w.send('Input.dispatchKeyEvent', { type: 'keyUp', ...enter, text: undefined });
  }
  await wait(60);
  await w.type(' and left at ten.');
  await w.saved(NOTE, /The oven man came at nine and left at ten\.\s*$/, 'the note goes on where it was');
  await w.saved('Inbox.md', /ay for the beans/, 'the last of them');
  assert.deepEqual(['rder more flour', 'ing the oven man', 'ay for the beans'].map(times), [1, 1, 1], 'each written once');
  assert.equal(await w.ev(`document.querySelector('.d-line textarea').value`), '', 'and the line is clear');
  assert.deepEqual(await w.errors(), []);
});

test('words that can’t be saved come back to the line', { timeout: 40000, skip: (process.platform === 'win32' || process.getuid?.() === 0) && 'nothing is locked this way there' }, async () => {
  const lock = (on) => {
    chmodSync(`${w.h.vaultDir}/Inbox.md`, on ? 0o444 : 0o644);
    chmodSync(w.h.vaultDir, on ? 0o555 : 0o755);
  };
  lock(true);
  try {
    await w.key('Control+k');
    await w.type('order the new sign');
    await w.key('Enter');
    await w.until(`document.querySelector('.d-line textarea').value === 'order the new sign'`, 'the words come back');
  } finally {
    lock(false);
  }
  await w.key('Control+k');
  await w.until(`document.activeElement?.closest('.d-line') != null`, 'the line has the keys');
  await w.key('Enter');
  await w.saved('Inbox.md', /rder the new sign/, 'saved the second time');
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

test('nothing caught is offered a place in a finished project', { timeout: 40000 }, async () => {
  const caught = (text) => w.ev(`window.nv.capture.save({ kind: 'note', text: ${JSON.stringify(text)}, project: null, pictures: [], files: [], toAssets: false }).then(() => true)`);
  await caught('The Museum Late Shift posters are back from the printer');
  await caught('The Harbourline Cart Fix sign is up');
  await w.go('Inbox', 900);
  const place = (words) => w.ev(`[...document.querySelectorAll('.d-sheet[data-front] .pp-caught')].find((r) => ${words}.test(r.innerText))?.querySelector('.pp-place')?.innerText ?? null`);
  await w.until(`[...document.querySelectorAll('.d-sheet[data-front] .pp-caught')].some((r) => /Harbourline Cart Fix sign/.test(r.innerText) && /Harbourline Cart Fix/.test(r.querySelector('.pp-place')?.innerText ?? ''))`, 'one still going is offered');
  assert.doesNotMatch(String(await place('/Late Shift posters/')), /Museum Late Shift/, 'the finished one is not');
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
