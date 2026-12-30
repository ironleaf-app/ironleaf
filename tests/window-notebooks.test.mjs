// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/window-notebooks.test.mjs — notebooks in the real window: sections as coloured tabs along the top, their
// pages down the side, and every way of making, moving, naming and deleting them.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow } from './window-kit.mjs';

const FRONT = '.d-sheet[data-front]';
let w;
const at = (rel) => path.join(w.h.vaultDir, rel);
const meta = (folder) => JSON.parse(readFileSync(at(`${folder}/.section.json`), 'utf8'));
const tabs = () => w.ev(`[...document.querySelectorAll('.nb-tabs > .nb-tab')].map((t) => t.innerText)`);
const pages = () => w.ev(`[...document.querySelectorAll('.nb-list .nb-pg > b')].map((t) => t.innerText)`);
const open = () => w.ev(`document.querySelector('.nb-tabs [aria-current]')?.innerText + ' > ' + (document.querySelector('.nb-pg[aria-current] > b')?.innerText ?? '')`);
const until = (js, what) => w.until(js, what);
const isOpen = (tab, page) => until(`(document.querySelector('.nb-tabs [aria-current]')?.innerText === ${JSON.stringify(tab)}) && (document.querySelector('.nb-pg[aria-current] > b')?.innerText ?? '') === ${JSON.stringify(page)}`, `${tab} > ${page} is open`);
const menu = async (sel, words, ...items) => {
  await w.press(sel, words, { button: 'right' });
  for (const i of items) await w.press('.d-menu button', i);
};
const undo = async () => { await w.press('.d-toast button, .d-said-toast button, [role="status"] button', /^\s*Undo/); await new Promise((r) => setTimeout(r, 500)); };

before(async () => {
  w = await openWindow({
    clock: '09:15',
    notes: (dir) => {
      const put = (rel, text) => { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeFileSync(path.join(dir, rel), text); };
      const kept = (folder, m) => put(`${folder}/.section.json`, `${JSON.stringify({ version: 1, ...m }, null, 2)}\n`);
      kept('Bakery move', { notebook: true });
      kept('Bakery move/The new shop', { color: 'blue', sectionOrder: 2, order: ['The old shop.md', 'Moving day.md', 'Who is on the van.md', 'Opening hours.md'] });
      kept('Bakery move/Planning', { color: 'amber', sectionOrder: 1 });
      put('Bakery move/Planning/Who does what.md', '# Who does what\n\nTheo has the van.\n');
      put('Bakery move/Planning/The sign.md', '# The sign\n\nGreen on cream.\n');
      put('Bakery move/The new shop/The old shop.md', '# The old shop\n\nIt closes on the Friday.\n');
      put('Bakery move/The new shop/Moving day.md', '---\ncreated: 2026-12-03T08:20\n---\n# Moving day\n\n- [ ] Turn off the gas\n- [x] Label every tin\n');
      put('Bakery move/The new shop/Who is on the van.md', '---\nparent: Moving day\n---\n# Who is on the van\n\nTheo and Priya.\n');
      put('Bakery move/The new shop/Opening hours.md', '# Opening hours\n\nSeven until three.\n');
      put('Allotment/.section.json', '{"version":1,"notebook":true}\n');
      put('Allotment/Beds/Bed one.md', '# Bed one\n\nBeans.\n');
      put('Recipes/Rye.md', '# Rye\n\nSlow and dark.\n');
    },
  });
  await w.size(1904, 1142);
}, { timeout: 200000 });
after(() => w?.close());

test('Notebooks stands in the side menu, and a notebook is in one place only', async () => {
  await until(`[...document.querySelectorAll('.d-contents .d-toc-row')].some((r) => /^Notebooks/.test(r.innerText))`, 'Notebooks in the side menu');
  const rows = await w.ev(`[...document.querySelectorAll('.d-contents .d-toc-row')].map((r) => r.innerText.replace(/\\s+\\d+$/, '').trim())`);
  assert.ok(!rows.slice(0, rows.indexOf('Projects')).includes('Notes'), 'Notes has become Notebooks');
  assert.ok(!rows.includes('Bakery move') && !rows.includes('Allotment'), 'a notebook is not among the folders too');
  assert.ok(rows.includes('Recipes'));
  await w.press('.d-contents .d-toc-row', /Notebooks/);
  await until(`document.querySelectorAll('.nb-tab').length > 0`, 'a notebook opens');
  await w.press('.nb-name');
  const menu = await until(`document.querySelector('.d-menu')?.innerText`, 'the notebooks');
  assert.match(menu, /Allotment\s+1 page\b[\s\S]*Bakery move\s+6 pages[\s\S]*All notes\s+\d+[\s\S]*Not in a notebook\s+\d+[\s\S]*New notebook[\s\S]*Bring one in from OneNote/);
  await w.press('.d-menu button', /Bakery move/);
  await isOpen('Planning', 'The sign');
  assert.deepEqual(await tabs(), ['Planning', 'The new shop']);
});

test('a tab opens its section where it was left, and a page turns in the same sheet', async () => {
  await w.press('.nb-tab', /The new shop/);
  await isOpen('The new shop', 'The old shop');
  assert.deepEqual(await pages(), ['The old shop', 'Moving day', 'Who is on the van', 'Opening hours']);
  await w.press('.nb-pg', /Moving day/);
  await isOpen('The new shop', 'Moving day');
  assert.equal(await w.title(), 'Moving day');
  await until(`document.querySelector('${FRONT} .nb-day')?.innerText === 'Thursday 3 December 2026, 8:20 am'`, 'the day it was begun, under its name');
  assert.equal((await w.front('.n-head')).join().includes('Created'), false, 'its day is said once');
  assert.match(await w.ev(`document.querySelector('.nb-pg[aria-current] > small').innerText`), /^1 to do$/);
  assert.equal(await w.ev(`document.querySelectorAll('.d-sheet').length`), 1, 'one sheet all along');
  await w.press('.nb-tab', /Planning/);
  await isOpen('Planning', 'The sign');
  await w.press('.nb-tab', /The new shop/);
  await isOpen('The new shop', 'Moving day');
  await w.key('Alt+ArrowLeft');
  await isOpen('Planning', 'The sign');
  await w.key('Alt+ArrowRight');
  await isOpen('The new shop', 'Moving day');
  assert.deepEqual(await w.errors(), []);
});

test('a new page takes its name and its words, and one left empty leaves nothing', async () => {
  await w.press('.nb-new > button', /^\s*New page/);
  await until(`document.activeElement?.matches('.n-title')`, 'the name takes the keys');
  await w.type('Paint and tiles');
  await w.key('Enter');
  await until(`document.activeElement?.closest('.cm-content') != null`, 'the words take the keys');
  await w.type('Cream tiles to shoulder height.');
  const text = await w.saved('Bakery move/The new shop/Paint and tiles.md', /shoulder height/, 'the page is kept');
  assert.match(text, /^---\ncreated: \d{4}-\d{2}-\d{2}T09:\d{2}\n---/);
  await isOpen('The new shop', 'Paint and tiles');
  assert.equal((await pages()).at(-1), 'Paint and tiles');
  await w.press('.nb-new > button', /^\s*New page/);
  await until(`document.activeElement?.matches('.n-title')`, 'the name takes the keys');
  await w.press('.nb-pg', /Opening hours/);
  await isOpen('The new shop', 'Opening hours');
  await until(`!document.querySelector('.nb-list').innerText.includes('Untitled')`, 'the empty page is gone');
  assert.equal(existsSync(at('Bakery move/The new shop/Untitled.md')), false);
  assert.deepEqual(await w.errors(), []);
});

test('pages go under one another, fold away, and move with one Undo', async () => {
  await menu('.nb-pg', /Paint and tiles/, /New page under this one/);
  await until(`document.activeElement?.matches('.n-title')`, 'the name takes the keys');
  await w.type('Which grout');
  await w.key('Enter');
  await w.type('Grey.');
  await w.saved('Bakery move/The new shop/Which grout.md', /parent: Paint and tiles[\s\S]*Grey/, 'a page under it');
  assert.equal(await w.ev(`[...document.querySelectorAll('.nb-pg')].find((p) => /Which grout/.test(p.innerText)).getAttribute('aria-level')`), '2');
  await w.press('.nb-pg', /Opening hours/);
  await w.press('.nb-fold', /Fold the pages under Paint and tiles/);
  await until(`!document.querySelector('.nb-list').innerText.includes('Which grout')`, 'folded away');
  await w.press('.nb-fold', /Show the pages under Paint and tiles/);
  await until(`document.querySelector('.nb-list').innerText.includes('Which grout')`, 'and back');
  // By the keys: up one place.
  await w.ev(`[...document.querySelectorAll('.nb-pg')].find((p) => /Opening hours/.test(p.innerText)).focus()`);
  await w.key('Alt+ArrowUp');
  await until(`[...document.querySelectorAll('.nb-pg > b')].map((b) => b.innerText).indexOf('Opening hours') === 1`, 'a place up');
  assert.equal(meta('Bakery move/The new shop').order.indexOf('Opening hours.md') < meta('Bakery move/The new shop').order.indexOf('Moving day.md'), true);
  await undo();
  assert.equal((await pages()).indexOf('Opening hours'), 3);
  // To another section, with the page under it.
  await menu('.nb-pg', /Paint and tiles/, /^\s*Move to/, /^\s*Planning/);
  await until(`!document.querySelector('.nb-list').innerText.includes('Paint and tiles')`, 'gone from here');
  // The page goes first and the one under it straight after.
  for (let n = 0; n < 60 && !existsSync(at('Bakery move/Planning/Which grout.md')); n++) await new Promise((r) => setTimeout(r, 50));
  assert.ok(existsSync(at('Bakery move/Planning/Paint and tiles.md')) && existsSync(at('Bakery move/Planning/Which grout.md')), 'the page and the one under it');
  await undo();
  await until(`document.querySelector('.nb-list').innerText.includes('Which grout')`, 'both are back');
  assert.ok(existsSync(at('Bakery move/The new shop/Paint and tiles.md')) && existsSync(at('Bakery move/The new shop/Which grout.md')));
  assert.deepEqual(await w.errors(), []);
});

test('a page renamed keeps its place and the pages under it', async () => {
  await w.press('.nb-pg', /Paint and tiles/);
  await isOpen('The new shop', 'Paint and tiles');
  const place = (await pages()).indexOf('Paint and tiles');
  await until(`document.activeElement?.matches('.cm-content')`, 'the page has the keys');
  await w.ev(`document.querySelector('.nb-pg[aria-current]').focus()`);
  await w.key('F2');
  await until(`document.activeElement?.matches('.nb-naming')`, 'its name is typed over');
  await w.key('Control+a');
  await w.type('Walls and floor');
  await w.key('Enter');
  await isOpen('The new shop', 'Walls and floor');
  await w.saved('Bakery move/The new shop/Which grout.md', /parent: Walls and floor/, 'the page under it knows');
  await until(`[...document.querySelectorAll('.nb-pg')].find((p) => /Which grout/.test(p.innerText))?.getAttribute('aria-level') === '2'`, 'still under it');
  assert.equal((await pages()).indexOf('Walls and floor'), place);
});

test('sections: a new one, its name, its colour, its place, and back again', async () => {
  await w.press('.nb-plus');
  await until(`document.activeElement?.matches('.nb-naming')`, 'a name is asked for where the tab will stand');
  await w.type('Suppliers');
  await w.key('Enter');
  await until(`document.querySelector('.nb-tabs [aria-current]')?.innerText === 'Suppliers'`, 'it opens');
  await until(`document.activeElement?.matches('.n-title')`, 'on its first page, ready for a name');
  await w.type('Flour');
  await w.key('Enter');
  await w.type('The mill on Quarry Road.');
  await w.saved('Bakery move/Suppliers/Flour.md', /Quarry Road/, 'its first page');
  assert.deepEqual(await tabs(), ['Planning', 'The new shop', 'Suppliers']);
  const colour = meta('Bakery move/Suppliers').color;
  assert.ok(colour && colour !== 'blue' && colour !== 'amber', 'a colour of its own');
  await menu('.nb-tab', /Suppliers/, /^\s*Colour/, /^\s*Pink/);
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(meta('Bakery move/Suppliers').color, 'rose');
  await undo();
  assert.equal(meta('Bakery move/Suppliers').color, colour);
  await menu('.nb-tab', /Suppliers/, /^\s*Move left/);
  await until(`[...document.querySelectorAll('.nb-tabs > .nb-tab')].map((t) => t.innerText).join() === 'Planning,Suppliers,The new shop'`, 'a place to the left');
  await undo();
  assert.deepEqual(await tabs(), ['Planning', 'The new shop', 'Suppliers']);
  await w.press('.nb-tab', /Suppliers/, { clicks: 2 });
  await until(`document.activeElement?.matches('.nb-naming')`, 'its name is typed over');
  await w.key('Control+a');
  await w.type('Who sells what');
  await w.key('Enter');
  await until(`document.querySelector('.nb-tabs [aria-current]')?.innerText === 'Who sells what'`, 'under its new name, still open');
  assert.ok(existsSync(at('Bakery move/Who sells what/Flour.md')));
  assert.deepEqual(await w.errors(), []);
});

test('deleting the open page opens the one beside it, and Undo brings it back', async () => {
  await w.press('.nb-tab', /The new shop/);
  await w.press('.nb-pg', /Opening hours/);
  await isOpen('The new shop', 'Opening hours');
  // The page takes the keys as it opens; then somebody goes back to the list.
  await until(`document.activeElement?.matches('.cm-content')`, 'the page has the keys');
  await w.ev(`document.querySelector('.nb-pg[aria-current]').focus()`);
  await w.key('Delete');
  await until(`!document.querySelector('.nb-list')?.innerText.includes('Opening hours')`, 'it is gone from the list');
  assert.notEqual((await open()).split(' > ')[1], '', 'another page has taken its place');
  assert.equal(await w.ev(`document.querySelectorAll('.d-sheet').length`), 1);
  await undo();
  await until(`document.querySelector('.nb-list')?.innerText.includes('Opening hours')`, 'it is back');
  assert.deepEqual(await w.errors(), []);
});

test('all the notes are one press away, with the notebook’s tabs still there', async () => {
  await w.press('.nb-all');
  await until(`document.querySelector('${FRONT} h1')?.innerText === 'All notes'`, 'all the notes');
  assert.equal(await w.ev(`document.querySelector('.nb-all').getAttribute('aria-current')`), 'page');
  await w.press(`${FRONT} button`, /not in a notebook/);
  await until(`/of \\d+, not in a notebook/.test(document.querySelector('${FRONT}').innerText)`, 'narrowed to the rest');
  assert.equal(await w.ev(`document.querySelector('${FRONT} .lb-spread')?.innerText.includes('Moving day')`), false);
  await w.press('.nb-tab', /Planning/);
  await until(`document.querySelector('.nb-tabs [aria-current]')?.innerText === 'Planning'`, 'back in the notebook');
  assert.deepEqual(await w.errors(), []);
});

test('a notebook is made, a folder becomes one and is a folder again', async () => {
  await w.press('.nb-name');
  await w.press('.d-menu button', /New notebook/);
  await until(`document.activeElement?.matches('dialog input')`, 'its name is asked for');
  await w.type('Choir');
  await w.key('Enter');
  await until(`document.querySelector('.nb-name')?.innerText.trim() === 'Choir' && document.activeElement?.matches('.n-title')`, 'open at its first page');
  assert.equal(meta('Choir').notebook, true);
  await w.type('Term dates');
  await w.key('Enter');
  await w.type('Tuesdays at seven.');
  await w.saved('Choir/Notes/Term dates.md', /Tuesdays/, 'its first page');
  await w.press('.nb-name');
  await w.press('.d-menu button', /Make a folder a notebook/);
  await w.press('.d-menu button', /^\s*Recipes/);
  await until(`document.querySelector('.nb-name')?.innerText.trim() === 'Recipes'`, 'the folder as a notebook');
  assert.deepEqual(await tabs(), ['Pages']);
  assert.deepEqual(await pages(), ['Rye']);
  await undo();
  await until(`[...document.querySelectorAll('.d-contents .d-toc-row')].some((r) => /^Recipes/.test(r.innerText))`, 'among the folders again');
  assert.deepEqual(await w.errors(), []);
});

test('by keys and by name: the next page and the one before, a new section, a new free page', async () => {
  await w.go('Moving day', 900);
  await isOpen('The new shop', 'Moving day');
  await w.key('Control+PageDown');
  await isOpen('The new shop', 'Who is on the van');
  await w.key('Control+PageUp');
  await isOpen('The new shop', 'Moving day');
  await w.go('New section', 400);
  await until(`document.activeElement?.matches('dialog input')`, 'its name is asked for');
  await w.type('Money');
  await w.key('Enter');
  await until(`document.querySelector('.nb-tabs [aria-current]')?.innerText === 'Money' && document.activeElement?.matches('.n-title')`, 'open at its first page');
  await w.type('What it costs');
  await w.key('Enter');
  await w.go('New free page', 900);
  await until(`!!document.querySelector('${FRONT} .fp-paper, ${FRONT} .fp-desk, ${FRONT} [data-free]') && document.activeElement?.matches('.n-title')`, 'a free page, its name first');
  await w.type('Shop window');
  await w.key('Enter');
  await w.type('Bread at eye height.');
  await w.saved('Bakery move/Money/Shop window.md', /^page: free$[\s\S]*<!-- box \d+ \d+ \d+ -->\nBread at eye height\./m, 'free from its first word');
  await isOpen('Money', 'Shop window');
  assert.deepEqual(await w.errors(), []);
});

test('on a narrow window the pages are behind one button', async () => {
  await w.press('.d-contents .d-toc-row', /Notebooks/);
  await w.size(1000, 720);
  await until(`!document.querySelector('.nb-list') && !!document.querySelector('.nb-pages')`, 'the list is put away');
  await w.press('.nb-pages');
  await until(`document.querySelector('.nb-list[data-over]')`, 'and comes when asked');
  await w.key('Escape');
  await until(`!document.querySelector('.nb-list')`, 'Escape puts it away');
  await w.size(1904, 1142);
  await until(`!!document.querySelector('.nb-list')`, 'with room it is back');
  assert.deepEqual(await w.errors(), []);
});
