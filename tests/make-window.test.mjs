// node --test tests/make-window.test.mjs — tabs in a note and a table that answers, by a person at the real window: a tab
// opened, written in, named, added and undone; a table filtered, and a cell changed in the right row of the file.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow, wait } from './window-kit.mjs';

const TABS = 'The plan.\n\n<!-- tabs -->\n\n<!-- tab -->\n**Thursday**\n\nPick up the van.\n\n<!-- tab -->\n**Friday**\n\n## Beach first\n\nLow tide is early.\n\n<!-- /tabs -->\n\nAfter them. Go to [[#Beach first]].\n';
const COSTS = `What it costs.\n\n| What | Who | Cost |\n| --- | --- | ---: |\n${Array.from({ length: 12 }, (_, i) => `| Thing ${i + 1} | ${['Nadia', 'Ravi', 'Kirra'][i % 3]} | $${(i + 1) * 10} |`).join('\n')}\n\nThat is all.\n`;
let w;
before(async () => {
  w = await openWindow();
  writeFileSync(path.join(w.h.vaultDir, 'Four days.md'), TABS);
  writeFileSync(path.join(w.h.vaultDir, 'Costs.md'), COSTS);
  await w.h.services.rescanAll();
  await w.send('Page.reload');
  await wait(1200);
  await w.until(`!!document.querySelector('.d-sheet[data-front] h1, .d-sheet[data-front] .n-title')`, 'the window opens again', 30000);
  await w.size(1440, 900);
}, { timeout: 280000 });
after(() => w?.close());

const names = () => w.front('.x-make-strip [role=tab]');
const words = () => w.ev(`document.querySelector('.d-sheet[data-front] .cm-content').innerText`);

test('a tab is opened, written in, named and added, and Undo takes it all back', { timeout: 90000 }, async () => {
  await w.go('Four days', 900);
  assert.deepEqual(await names(), ['Thursday', 'Friday']);
  assert.doesNotMatch(await words(), /Low tide|<!--/, 'only the open one shows, and no marker');
  await w.press(`${w.FRONT} .x-make-strip [role=tab]`, /Friday/);
  await w.until(`document.querySelector('.d-sheet[data-front] .cm-content').innerText.includes('Low tide')`, 'its words show');
  assert.equal(w.file('Four days.md'), TABS, 'opening a tab writes nothing');
  await w.press(`${w.FRONT} .cm-line`, /Low tide/);
  await w.key('End');
  await w.type(' Bring shoes.');
  await w.saved('Four days.md', (t) => t === TABS.replace('is early.', 'is early. Bring shoes.'), 'typed in the open tab, and nowhere else');
  await w.press(`${w.FRONT} .x-make-strip [role=tab]`, /Thursday/, { clicks: 2 });
  await w.until(`document.activeElement?.className === 'x-make-rename'`, 'its name takes the keys');
  await w.type('Packing day');
  await w.key('Enter');
  await w.saved('Four days.md', /\*\*Packing day\*\*\n\nPick up/, 'the new name');
  await w.press(`${w.FRONT} .x-make-strip .d-tool`, /Add a tab/);
  await w.until(`document.activeElement?.className === 'x-make-rename'`, 'the new tab is named at once');
  await w.type('Sunday');
  await w.key('Enter');
  await wait(200);
  await w.type('Home by dark.');
  await w.saved('Four days.md', /<!-- tab -->\n\*\*Sunday\*\*\n\nHome by dark\.\n/, 'words in the new tab');
  assert.deepEqual(await names(), ['Packing day', 'Friday', 'Sunday']);
  for (let i = 0; i < 10; i++) await w.key('Control+z');
  await w.saved('Four days.md', (t) => t === TABS, 'undone, the file is what it was');
});

test('nothing at a tab’s edges can break the tabs', { timeout: 60000 }, async () => {
  await w.press(`${w.FRONT} .x-make-strip [role=tab]`, /Thursday/);
  await w.press(`${w.FRONT} .cm-line`, /Pick up the van/);
  await w.key('Home');
  await w.key('Backspace');
  await w.key('End');
  await w.key('Delete');
  await wait(400);
  assert.equal(w.file('Four days.md'), TABS);
  await w.key('Enter');
  await w.type('And ice.');
  await w.key('ArrowDown');
  await w.type('Below, ');
  const now = await w.saved('Four days.md', /And ice\./, 'a line more in the tab');
  assert.match(now, /Pick up the van\.\n+And ice\.\n\n<!-- tab -->\n\*\*Friday\*\*/);
  assert.match(await w.saved('Four days.md', /Below, /, 'and on past the tabs'), /<!-- \/tabs -->\n+(?:Below, |After.*Below, )/s);
  for (let i = 0; i < 10; i++) await w.key('Control+z');
  await w.saved('Four days.md', (t) => t === TABS, 'undone');
});

test('Find and a link open the tab they go to, writing and reading', { timeout: 60000 }, async () => {
  await w.key('Control+f');
  await wait(300);
  await w.type('Low tide');
  await w.until(`document.querySelector('.d-sheet[data-front] .x-make-strip [aria-selected=true]')?.innerText === 'Friday'`, 'Find opens the tab');
  await w.key('Escape');
  await w.press(`${w.FRONT} .x-make-strip [role=tab]`, /Thursday/);
  await w.key('Control+e');
  await w.until(`document.querySelector('.d-sheet[data-front] .reading .x-make-strip')`, 'the tabs stand on the page being read');
  assert.equal(await w.ev(`document.querySelector('.d-sheet[data-front] .reading').innerText.includes('Low tide')`), false);
  await w.press(`${w.FRONT} .reading a`, /Beach first/);
  await w.until(`document.querySelector('.d-sheet[data-front] .reading').innerText.includes('Low tide')`, 'the link opens the tab its heading is in');
  assert.equal(w.file('Four days.md'), TABS);
  await w.key('Control+e');
});

test('a table is filtered, and a cell changed while it is goes to its own row', { timeout: 90000 }, async () => {
  await w.go('Costs', 900);
  await w.press(`${w.FRONT} .cm-nv-table td`, /Thing 4/);
  await w.go('filter it', 500);
  await w.until(`document.activeElement?.closest('.x-make-asks') != null`, 'the bar takes the keys');
  await w.type('ravi');
  await w.until(`document.querySelector('.x-make-answer')?.innerText.startsWith('4 of 12 rows, adding up to $260')`, 'it says how many, and what they add up to');
  assert.equal(w.file('Costs.md'), COSTS, 'nothing is written');
  const shown = () => w.ev(`[...document.querySelectorAll('.d-sheet[data-front] .cm-nv-table tbody tr')].filter((r) => r.checkVisibility()).map((r) => r.innerText.split(/\\t|\\n/)[0].trim())`);
  assert.deepEqual(await shown(), ['Thing 2', 'Thing 5', 'Thing 8', 'Thing 11']);
  await w.press(`${w.FRONT} .cm-nv-table th`, /Cost/);
  await w.press('.x-make-column [role=radio]', /Largest/);
  assert.deepEqual(await shown(), ['Thing 11', 'Thing 8', 'Thing 5', 'Thing 2']);
  await w.key('Escape');
  // The rows glide to their places before one is pressed.
  await wait(350);
  await w.press(`${w.FRONT} .cm-nv-table td`, /Thing 8/);
  await w.key('Control+a');
  await w.type('Eight');
  await w.key('Enter');
  await wait(100);
  await w.key('Control+a');
  await w.type('Five');
  assert.equal(await w.saved('Costs.md', /Five/, 'both cells'), COSTS.replace('Thing 8 ', 'Eight ').replace('Thing 5 ', 'Five '), 'Enter goes to the next row that shows, and each goes to its own row');
  await w.press(`${w.FRONT} .x-make-asks .d-btn`, /Show every row/);
  assert.equal((await shown()).length, 12);
  assert.equal(await w.ev(`document.querySelectorAll('.x-make-asks').length`), 0);
});

test('read, a table is filtered the same way, and its cells still go to their own rows', { timeout: 60000 }, async () => {
  await w.key('Control+e');
  await w.until(`document.querySelector('.d-sheet[data-front] .reading table[data-askable]')`, 'the table is read');
  await w.go('filter it', 500);
  await w.type('kirra');
  await w.press(`${w.FRONT} .reading th`, /Cost/);
  await w.press('.x-make-column [role=radio]', /Largest/);
  await w.key('Escape');
  await wait(350);
  const before = w.file('Costs.md');
  await w.press(`${w.FRONT} .reading td`, /Thing 9/, { clicks: 2 });
  await w.key('Control+a');
  await w.type('Nine');
  await w.key('Enter');
  assert.equal(await w.saved('Costs.md', /Nine/, 'the cell'), before.replace('Thing 9 ', 'Nine '));
  await w.until(`document.querySelector('.x-make-answer')?.innerText.startsWith('4 of 12 rows')`, 'drawn again, it is filtered as it was');
  assert.deepEqual(await w.errors(), []);
  assert.deepEqual((await w.lint()).filter((l) => l.includes('x-make')), []);
});
