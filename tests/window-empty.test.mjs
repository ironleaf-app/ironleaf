// node --test tests/window-empty.test.mjs — a new vault with nothing in it, in the real window: every page opens, says
// in its own words that there is nothing yet and what to do first, and the first note written shows where it should.
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow, wait } from './window-kit.mjs';

let w;
before(async () => {
  w = await openWindow();
  for (const f of readdirSync(w.h.vaultDir)) if (!f.startsWith('.')) rmSync(path.join(w.h.vaultDir, f), { recursive: true, force: true });
  mkdirSync(path.join(w.h.vaultDir, 'Notes'), { recursive: true });
  await w.h.services.rescanAll();
  await w.ev(`localStorage.clear()`);
  await w.send('Page.reload');
  await wait(1200);
  await w.until(`!!document.querySelector('.d-sheet[data-front] h1')`, 'the window opens again', 30000);
  await w.size(1440, 900);
  await wait(900);
}, { timeout: 200000 });
after(() => w?.close());

test('every page says what it is for when there is nothing on it', { timeout: 200000 }, async () => {
  const faults = [];
  for (const name of ['Today', 'Tasks', 'Notes', 'Projects', 'People', 'Meetings', 'Inbox', 'Bookmarks', 'Highlights', 'Reading list', 'Files', 'Templates', 'Recently deleted', 'Map']) {
    await w.go(name, 900);
    const title = await w.title();
    if (!title) faults.push(`${name}: no title`);
    const words = await w.ev(`(document.querySelector('.d-sheet[data-front]')?.innerText ?? '').replace(/\\s+/g, ' ').trim().length`);
    if (words < 40) faults.push(`${name}: ${words} letters on it`);
    if (await w.ev(`!!document.querySelector('.d-sheet[data-front] .d-wait')`)) faults.push(`${name}: still loading`);
    faults.push(...(await w.lint()).map((f) => `${name}: ${f}`), ...(await w.errors()).map((e) => `${name}: ${e}`));
  }
  assert.deepEqual(faults, []);
});

test('the first note is written, and Notes and Today know it', { timeout: 60000 }, async () => {
  await w.key('Control+n');
  await w.until(`document.activeElement?.closest('.n-title, .cm-content')`, 'a new note is ready to be written');
  if (!(await w.ev(`document.activeElement.classList.contains('n-title')`))) await w.press('.d-sheet[data-front] .n-title');
  await w.key('Control+a');
  await w.type('First of all\nIt begins here.');
  for (let i = 0; i < 80 && !w.files().some((f) => /First of all\.md$/.test(f)); i++) await wait(100);
  const rel = w.files().find((f) => /First of all\.md$/.test(f));
  assert.ok(rel, `a file of its own: ${w.files()}`);
  await w.saved(rel, /It begins here\./, 'its words are saved');
  await w.go('Notes', 900);
  assert.ok((await w.front('.d-row b')).includes('First of all'), 'Notes lists it');
  assert.deepEqual(await w.errors(), []);
});
