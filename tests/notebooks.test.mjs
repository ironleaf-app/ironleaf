// node --test tests/notebooks.test.mjs — notebooks: which folders are one, their sections, colours and pages, where a
// page is, and what is opened when one goes.
import assert from 'node:assert/strict';
import test from 'node:test';
import { load } from './desk-load.mjs';

const N = await load('src/shared/notebooks.ts');
const B = await load('src/shared/binder.ts');
const note = (path, props = {}, title) => ({ path, title: title ?? path.split('/').pop().replace(/\.md$/, ''), props });

test('a folder that says so is a notebook, wherever it is; one that says not is not', () => {
  const folders = ['Bakery', 'Bakery/Plan', 'Work', 'Work/Clients', 'Work/Clients/Depot', 'Old'];
  assert.deepEqual(N.notebookFolders(folders, { Bakery: { version: 1, notebook: true }, 'Work/Clients/Depot': { version: 1, notebook: true } }), ['Bakery', 'Work/Clients/Depot']);
  assert.deepEqual(N.notebookFolders(folders, { Bakery: { version: 1, notebook: false }, 'Bakery/Plan': { version: 1, color: 'teal' } }), []);
  assert.deepEqual(N.notebookFolders(folders, { Gone: { version: 1, notebook: true } }), [], 'a folder that has gone is not one');
  assert.deepEqual(N.notebookFolders(folders, {}), [], 'folders are folders until somebody says');
});

test('older notebooks are known by what was kept beside their pages', () => {
  const folders = ['From OneNote', 'From OneNote/Choir', 'From OneNote/Choir/Songs', 'From OneNote/Home', 'Garden', 'Garden/Beds', 'Projects', 'Projects/Shed'];
  const metas = { 'Garden/Beds': { version: 1, order: ['One.md'] }, 'Projects/Shed': { version: 1, color: 'teal' } };
  assert.deepEqual(N.notebookFolders(folders, metas, (top) => top === 'Projects'), ['From OneNote/Choir', 'Garden', 'From OneNote/Home']);
  assert.deepEqual(N.notebookFolders(folders, { ...metas, 'From OneNote/Home': { version: 1, notebook: false }, Garden: { version: 1, notebook: false } }, (top) => top === 'Projects'), ['From OneNote/Choir']);
  assert.deepEqual(N.notebookFolders(['Garden', 'Garden/Beds', 'Garden/Beds/North'], { 'Garden/Beds': { version: 1, notebook: true }, 'Garden/Beds/North': { version: 1, color: 'red' } }), ['Garden/Beds'], 'a section of a notebook makes no other');
});

test('private and hidden folders are never notebooks', () => {
  const folders = ['Private notes', 'Private notes/Book', '.neuralvault'];
  assert.deepEqual(N.notebookFolders(folders, Object.fromEntries(folders.map((f) => [f, { version: 1, notebook: true }]))), []);
});

test('the notebook something is in: the nearest, by whole names', () => {
  const books = ['Bakery', 'Bakery/Shop two', 'Choir'];
  assert.equal(N.notebookOf('Bakery/Plan/List.md', books), 'Bakery');
  assert.equal(N.notebookOf('Bakery/Shop two/List.md', books), 'Bakery/Shop two');
  assert.equal(N.notebookOf('Bakery', books), 'Bakery');
  assert.equal(N.notebookOf('Bakery two/List.md', books), null);
  assert.equal(N.notebookOf('List.md', books), null);
});

test('notes and canvases are counted, each in one notebook', () => {
  const books = ['Bakery', 'Bakery/Shop two'];
  const n = N.countPages(['Bakery/A.md', 'Bakery/Plan/B.md', 'Bakery/Plan/C.canvas', 'Bakery/Plan/d.pdf', 'Bakery/Shop two/E.md', 'F.md'], books);
  assert.deepEqual([...n], [['Bakery', 3], ['Bakery/Shop two', 1]]);
});

test('a notebook laid out: sections in their places, pages in theirs, sub-pages under theirs', () => {
  const notes = [note('Bakery/Read me.md'), note('Bakery/Fit out/Counter.md'), note('Bakery/Fit out/Tiles.md', { parent: 'Counter' }), note('Bakery/Fit out/Ovens.md'), note('Bakery/Money/Quotes.md'), note('Bakery/Money/2024/Old.md'), note('Other/X.md')];
  const files = [...notes.map((n) => ({ rel: n.path, kind: 'note' })), { rel: 'Bakery/Fit out/Floor.canvas', kind: 'canvas', mtime: 5 }, { rel: 'Bakery/Money/lease.pdf', kind: 'pdf' }, { rel: 'Bakery/Pictures/a.png', kind: 'image' }];
  const folders = ['Bakery', 'Bakery/Fit out', 'Bakery/Money', 'Bakery/Money/2024', 'Bakery/Pictures', 'Bakery/Ideas', 'Other'];
  const metas = { 'Bakery/Money': { version: 1, sectionOrder: 1 }, 'Bakery/Fit out': { version: 1, sectionOrder: 2, color: 'amber', order: ['Ovens.md', 'Floor.canvas', 'Counter.md'] } };
  const book = N.openNotebook('Bakery', { notes, files, folders, metas });
  assert.equal(book.name, 'Bakery');
  assert.deepEqual(book.sections.map((s) => s.name), ['Money', 'Fit out', 'Pages', 'Ideas', 'Money / 2024']);
  assert.equal(book.count, 7);
  const [money, fit] = book.sections;
  assert.deepEqual(N.pagesIn(fit).map((p) => `${p.depth} ${p.title}`), ['0 Ovens', '0 Floor', '0 Counter', '1 Tiles']);
  assert.deepEqual([fit.colour, fit.chosen, money.chosen], ['amber', true, false]);
  assert.deepEqual(money.files, ['Bakery/Money/lease.pdf']);
  assert.equal(N.sectionOf('Bakery/Money/Quotes.md', book), money);
  assert.equal(N.sectionOf('Bakery/Money/2024/Old.md', book).name, 'Money / 2024');
  assert.equal(N.sectionOf('Other/X.md', book), null);
});

test('one notebook in another keeps its own pages', () => {
  const notes = [note('Work/A.md'), note('Work/Depot/B.md')];
  const at = { notes, notebooks: ['Work', 'Work/Depot'], folders: ['Work', 'Work/Depot'] };
  assert.deepEqual(N.openNotebook('Work', at).sections.map((s) => [s.folder, s.count]), [['Work', 1]]);
  assert.deepEqual(N.openNotebook('Work/Depot', at).sections.map((s) => [s.folder, s.count]), [['Work/Depot', 1]]);
});

test('sections beside each other never wear the same colour unless somebody chose it', () => {
  const folders = ['N', ...Array.from({ length: 30 }, (_, i) => `N/S${String(i).padStart(2, '0')}`)];
  const metas = { 'N/S03': { version: 1, color: 'blue' }, 'N/S08': { version: 1, color: 'leaf' }, 'N/S16': { version: 1, color: 'blue' } };
  const { sections } = N.openNotebook('N', { notes: [], folders, metas });
  assert.equal(sections.length, 30);
  sections.forEach((s, i) => i && assert.notEqual(s.colour, sections[i - 1].colour, `${s.name} after ${sections[i - 1].name}`));
  assert.equal(new Set(sections.slice(0, 8).map((s) => s.colour)).size > 5, true);
  assert.equal(N.nextColour({ sections: sections.slice(0, 1) }) !== sections[0].colour, true);
  assert.equal(N.nextColour(null), 'blue');
});

test('what an older notebook kept in its pages is still read', () => {
  const notes = [note('N/S/B.md', { binder_order: 1, section_color: 'purple', section_order: 2 }), note('N/S/A.md', { binder_order: 2 }), note('N/T/C.md', { section_order: 1 })];
  const book = N.openNotebook('N', { notes, folders: ['N', 'N/S', 'N/T'] });
  assert.deepEqual(book.sections.map((s) => s.name), ['T', 'S']);
  assert.equal(book.sections[1].colour, 'indigo');
  assert.deepEqual(N.pagesIn(book.sections[1]).map((p) => p.title), ['B', 'A']);
});

test('pages under each other in a circle all show, once', () => {
  const notes = [note('N/S/A.md', { parent: 'B' }), note('N/S/B.md', { parent: 'A' }), note('N/S/C.md', { parent: 'C' }), note('N/S/D.md', { parent: 'Nobody' })];
  assert.deepEqual(N.pagesIn(N.openNotebook('N', { notes }).sections[0]).map((p) => p.title).sort(), ['A', 'B', 'C', 'D']);
});

test('the page to open when one goes is the next, else the one before', () => {
  const [s] = N.openNotebook('N', { notes: ['A', 'B', 'C'].map((n) => note(`N/${n}.md`)) }).sections;
  assert.equal(N.pageBeside('N/A.md', s).title, 'B');
  assert.equal(N.pageBeside('N/C.md', s).title, 'B');
  assert.equal(N.pageBeside('N/Z.md', s).title, 'A');
  assert.equal(N.pageBeside('N/A.md', N.openNotebook('N', { notes: [note('N/A.md')] }).sections[0]), null);
});

test('whether a folder is a notebook is kept with its colour and order, and read back', () => {
  const kept = B.parseSectionMeta(B.serializeSectionMeta({ notebook: true, color: 'red', order: ['A.md', 'B.canvas'], sectionOrder: 2 }));
  assert.deepEqual(kept, { version: 1, color: 'red', order: ['A.md', 'B.canvas'], sectionOrder: 2, notebook: true });
  assert.equal(B.parseSectionMeta('{"notebook":false}').notebook, false);
  assert.equal('notebook' in B.parseSectionMeta('{"notebook":"yes"}'), false);
  assert.equal(B.normalizeBinderColor('Blue'), 'blue');
});

test('a free page says so in its properties', () => {
  assert.equal(N.isFreePage({ page: 'free' }), true);
  assert.equal(N.isFreePage({ page: ' Free ' }), true);
  for (const p of [{}, undefined, { page: 12 }, { page: 'one' }]) assert.equal(N.isFreePage(p), false);
});

test('that a page is free is seen on the page, never listed as something in it', async () => {
  const [{ propFacts }, { knownProps }, { propsHtml }, { fieldRows }] = await Promise.all(['records', 'views', 'site-publish', 'note-page'].map((f) => load(`src/shared/${f}.ts`)));
  const [free, own] = [{ page: 'free', price: 900 }, { page: 'twelve', price: 900 }];
  for (const [props, keys] of [[free, ['price']], [own, ['page', 'price']]]) {
    assert.deepEqual(propFacts(props).map((f) => f.key).sort(), keys);
    assert.deepEqual(knownProps([{ path: 'A.md', title: 'A', folder: '', mtime: 0, tags: [], props }]).map((p) => p.key).filter((k) => /^(page|price)$/.test(k)).sort(), keys);
    assert.deepEqual([...propsHtml(props).matchAll(/<b>(.*?)<\/b>/g)].map((m) => m[1].toLowerCase()).sort(), keys);
    assert.deepEqual(fieldRows(props, []).map((r) => r.key).filter((k) => /^(page|price)$/.test(k)).sort(), keys);
  }
});

test('as many tabs as there is room for, and the open one always among them', () => {
  const wide = [100, 100, 100, 100, 100];
  assert.deepEqual(N.tabsThatFit(wide, 520, 60, 4, 0), [0, 1, 2, 3, 4]);
  assert.deepEqual(N.tabsThatFit(wide, 380, 60, 4, 0), [0, 1, 2]);
  assert.deepEqual(N.tabsThatFit(wide, 380, 60, 4, 4), [0, 1, 4], 'the open one stands last when it would not fit');
  assert.deepEqual(N.tabsThatFit(wide, 380, 60, 4, 1), [0, 1, 2]);
  assert.deepEqual(N.tabsThatFit(wide, 10, 60, 4, 2), [2], 'with no room at all, the open one');
  assert.deepEqual(N.tabsThatFit([], 300, 60, 4, -1), []);
});

test('the line under a page says what is left to do, else when it was last changed, else its day', () => {
  const now = new Date(2026, 11, 30, 9, 0);
  const at = (days) => new Date(2026, 11, 30 - days, 8, 0).getTime();
  assert.equal(N.pageSays({ mtime: at(0) }, { open: 3, done: 1 }, now), '3 to do');
  assert.equal(N.pageSays({ mtime: at(0) }, { open: 0, done: 2 }, now), 'All done');
  assert.equal(N.pageSays({ mtime: at(0) }, undefined, now), 'Changed today');
  assert.equal(N.pageSays({ mtime: at(1) }, { open: 0, done: 0 }, now), 'Changed yesterday');
  assert.equal(N.pageSays({ mtime: at(9), day: '2026-12-03' }, undefined, now), '3 December');
  assert.equal(N.pageSays({ mtime: at(9), day: '2025-08-11' }, undefined, now), '11 August 2025');
  assert.equal(N.pageSays({ mtime: at(0), free: true }, undefined, now), 'Free page');
  assert.equal(N.pageSays({ mtime: at(0), canvas: true }, undefined, now), 'Canvas');
  assert.equal(N.pageSays({}, undefined, now), '');
});

test('the keys beside a menu’s words are named as they are on the keyboard', async () => {
  const { formatHotkey } = await load('src/renderer/src/lib/hotkeys.ts');
  assert.deepEqual(['Alt+ArrowUp', 'Alt+Right', 'Mod+PageDown', 'Alt+PageUp', 'Mod+Shift+p'].map(formatHotkey), ['Alt+↑', 'Alt+→', 'Ctrl+Page Down', 'Alt+Page Up', 'Ctrl+Shift+P']);
});
