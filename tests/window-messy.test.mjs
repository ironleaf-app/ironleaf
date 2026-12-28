// node --test tests/window-messy.test.mjs — every page again, over notes the way people really keep them: a status that is
// a whole paragraph, names that run over two lines, addresses with nowhere to break, part numbers in code marks. Tidy
// notes hid a table that ran under the column beside it (7.2.1, 26 Dec 2026), so a page isn't right until it is right here.
// The packs are in window-messy-packs.test.mjs.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { load } from './desk-load.mjs';
import { messyWindow } from './messy-window.mjs';

const MAIN = 'Island and Coastal Lighthouse Refit Programme (Kelson)';
let w;
let visit;
let tabs;
let places;
before(async () => {
  places = (await load('src/renderer/src/desk/line/places.ts')).PLACES.map(([, name]) => name);
  ({ w, visit, tabs } = await messyWindow());
}, { timeout: 200000 });
after(() => w?.close());

test('every page holds up when the words on it are long', { timeout: 280000 }, async () => {
  const wrong = [];
  for (const name of places) wrong.push(...(await visit(name)));
  assert.deepEqual(wrong, []);
});

test('and so does every way of looking at one', { timeout: 200000 }, async () => {
  // Looks are tried on by pressing them, and Settings changes what it shows: neither is a tab.
  assert.deepEqual(await tabs(places.filter((n) => !['Look', 'Settings'].includes(n)), 12), []);
});

test('so do the projects, the people, the meetings and the notes themselves', { timeout: 200000 }, async () => {
  const wrong = [];
  for (const name of [MAIN, 'North Point Updates', 'Path Lamps, Stations 4 to 11', 'Dana Whitcombe-Okonkwo', 'Viktor Halloran-Reyes', 'Lighthouse refit plan', 'Harbourline Cart Fix', 'Tide desk move'])
    wrong.push(...(await visit(name, 1000)));
  assert.deepEqual(wrong, []);
});

test('a table with paragraphs in it keeps to its own room, on the project and in the note', { timeout: 60000 }, async () => {
  await w.size(2000, 1169);
  await w.dark(false);
  await w.go(MAIN, 1200);
  const at = await w.ev(`(() => {
    const table = document.querySelector('.d-sheet[data-front] .pj-table');
    if (!table) return { missing: document.querySelector('.d-sheet[data-front]')?.getAttribute('aria-label') };
    const box = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.right]; };
    const sheet = table.closest('.d-sheet');
    return { table: box(table), sheet: box(sheet), sideways: [...sheet.querySelectorAll('.d-scroll')].some((e) => e.scrollWidth > e.clientWidth + 2), marks: /[\\x60*]{1,2}\\w/.test(table.innerText) };
  })()`);
  assert.equal(at.missing, undefined, 'the project has its table');
  assert.ok(at.table[0] >= at.sheet[0] && at.table[1] <= at.sheet[1], JSON.stringify(at));
  assert.equal(at.sideways, false, 'the sheet scrolls sideways');
  assert.equal(at.marks, false, 'marks are shown as words');
  await w.go('Lighthouse refit plan', 1200);
  const cells = await w.ev(`[...document.querySelectorAll('.d-sheet[data-front] .cm-nv-table td')].filter((e) => e.innerText.length > 100).map((e) => Math.round(e.getBoundingClientRect().width))`);
  assert.ok(cells.length > 0 && cells.every((x) => x > 300), `long cells are ${cells.join(', ')} px wide`);
});

test('a day kept by a machine keeps to its own half of Today, and its boxed list keeps its numbers', { timeout: 60000 }, async () => {
  await w.size(2000, 1169);
  await w.dark(false);
  await w.go('Today', 1500);
  const at = await w.ev(`(() => {
    const ed = document.querySelector('.d-sheet[data-front] .cm-editor');
    if (!ed) return { missing: true };
    const wide = [...ed.querySelectorAll('.cm-scroller, .cm-content')].map((e) => e.scrollWidth - e.clientWidth);
    const names = [...ed.querySelectorAll('[class*=chip-owner], [class*=nv-chip]')].map((e) => e.textContent).filter((t) => t.length > 40);
    return { wide, names, marks: /[*]{2}/.test(ed.innerText) };
  })()`);
  assert.equal(at.missing, undefined, 'Today shows its note');
  assert.ok(at.wide.every((n) => n <= 1), `it slides sideways by ${at.wide.join(', ')} px`);
  assert.deepEqual(at.names, [], 'a sentence is drawn as a name');
  const box = await w.ev(`(async () => {
    const s = document.querySelector('.d-sheet[data-front] .d-fill, .d-sheet[data-front] .d-scroll');
    for (let y = 0; y < 6000; y += 400) {
      const l = [...document.querySelectorAll('.d-sheet[data-front] .cm-line.cm-nv-callout.cm-nv-list-line')];
      if (l.length > 1) return l.map((e) => { const r = document.createRange(); r.selectNodeContents(e); return Math.round(Math.min(...[...r.getClientRects()].filter((q) => q.width > 1).map((q) => q.left)) - e.getBoundingClientRect().left); });
      s.scrollTo(0, y); await new Promise((r) => setTimeout(r, 80));
    }
    return [];
  })()`);
  assert.ok(box.length > 1 && box.every((n) => n >= 0), `the numbers begin ${box.join(', ')} px from the box's edge`);
});

test('a project whose tasks stand under a heading of their own says so, and its names read plainly', { timeout: 60000 }, async () => {
  await w.go('Tide desk move', 1200);
  const at = await w.ev(`(() => {
    const s = document.querySelector('.d-sheet[data-front]');
    const part = [...s.querySelectorAll('.d-part')].find((e) => /^Next steps/.test(e.innerText));
    return { says: part?.innerText ?? '', heads: [...s.querySelectorAll('h2, h3, nav button')].map((e) => e.textContent).filter((t) => /[\x60*]/.test(t)), marks: /[\x60*]/.test(part?.innerText ?? '') };
  })()`);
  assert.match(at.says, /Hang charts\/tide-desk\.png/);
  assert.doesNotMatch(at.says, /Nothing (written down|left)/);
  assert.deepEqual(at.heads, []);
  assert.equal(at.marks, false, at.says);
});
