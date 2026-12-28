// node --test tests/window-design.test.mjs — Design in the real window: a note becomes finished pages, a part left off and
// put back, a figure shown as a table, another style and kind, a title of its own, and real Word, PowerPoint and Excel
// files. Then a drawing in a note: a table shown as one and taken back to the very same table.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow, wait } from './window-kit.mjs';

const REL = 'Branch network.md';
const TABLE = `| Branch | Hours lost |
| --- | --- |
| Orchard Lane | 62 |
| Northfield | 44 |
| Eastgate | 31 |
| Millbrook | 18 |`;
const TEXT = `Six branches move to one network before the lease ends in May.

## Summary

Every branch loses its link twice a month. One shared network ends that.

## Lost hours

${TABLE}

## Plan

| Work | Start | End | Who |
| --- | --- | --- | --- |
| Survey the cabling | 2027-02-01 | 2027-02-12 | Priya |
| Order switches | 2027-02-08 | 2027-03-05 | Tom |
| Old network off | 2027-05-07 | | Tom |

## Next steps

- [ ] Ring the phone company
- [x] Book the van
`;
// A drawing with a shape and no size, as most logos are.
const SIGN = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 120"><rect width="420" height="120" fill="#ffffff"/><rect x="380" y="80" width="40" height="40" fill="#cc0000"/></svg>';
let w;
before(async () => {
  w = await openWindow({ notes: (dir) => writeFileSync(path.join(dir, REL), TEXT) });
  await w.size(1920, 1100);
  await w.go('Branch network', 700);
}, { timeout: 200000 });
after(() => w?.close());

const F = '.d-sheet[data-front]';
const pages = () => w.ev(`[...document.querySelectorAll('${F} .dn-page')].map((p) => p.textContent).join(' ')`);
const onPages = (words, what) => w.until(`[...document.querySelectorAll('${F} .dn-page')].some((p) => p.textContent.includes(${JSON.stringify(words)}))`, what, 15000);
const offPages = (words, what) => w.until(`document.querySelectorAll('${F} .dn-page').length && ![...document.querySelectorAll('${F} .dn-page')].some((p) => p.textContent.includes(${JSON.stringify(words)}))`, what, 15000);
const side = (name) => w.press(`${F} .dn-side button, ${F} .dn-side [role="radio"], ${F} .dn-side label`, name);

test('a note is finished pages at once, checked, with its drawings', async () => {
  await w.go('Make a report, slides or a poster of this note', 900);
  // Which kind, then its pages.
  if (!(await w.ev(`!!document.querySelector('${F} .dn-page')`))) await w.press(`${F} .dn-pages button, ${F} .dn-pages [role="button"]`, /Report/);
  await onPages('Orchard Lane', 'the report is made');
  const all = await pages();
  for (const x of ['Branch network', 'Survey the cabling', 'Ring the phone company', '62']) assert.ok(all.includes(x), x);
  assert.match(await w.ev(`document.querySelector('${F} .dn-check').innerText`), /nothing cut off/);
  assert.equal(w.file(REL), TEXT, 'the note is as it was');
});

test('a part is left off and put back, and a figure becomes its table', async () => {
  const at = await w.ev(`[...document.querySelectorAll('${F} .dn-part textarea')].findIndex((e) => e.value === 'Plan')`);
  assert.ok(at > 0);
  const flip = () => w.ev(`document.querySelectorAll('${F} .dn-parts > li')[${at}].querySelector('.d-switch, [role="switch"]').click()`);
  await flip();
  await offPages('Survey the cabling', 'the plan is off');
  await flip();
  await onPages('Survey the cabling', 'the plan is back');
  await w.press(`${F} .dn-figure .d-pick`);
  await w.press('[role^="menuitem"]', /plain table/);
  await w.until(`/table/i.test(document.querySelector('${F} .dn-figure .d-pick').innerText)`, 'it is a table');
});

test('another style and words of its own, and undo', async () => {
  await side(/How it looks/);
  await w.press(`${F} .dn-styles button, ${F} .dn-styles [role="radio"]`, /Swiss/);
  await w.until(`document.querySelector('${F} .dn-styles [aria-checked="true"]')?.getAttribute('aria-label')?.includes('Swiss') || document.querySelector('${F} .dn-line b')?.innerText.includes('Swiss')`, 'it wears Swiss');
  await side(/Its words/);
  await w.press(`${F} .dn-words textarea`);
  await w.key('Control+a');
  await w.type('One network');
  await onPages('One network', 'its title is on the page');
  assert.equal(w.file(REL), TEXT);
});

test('Word and Excel files are real, and say where they went', async () => {
  for (const [button, ext] of [[/^\s*Word/, 'docx'], [/^\s*Excel/, 'xlsx']]) {
    await w.press(`${F} .dn-saves button`, button);
    await w.until(`document.querySelector('${F} .dn-side footer .dn-said')?.innerText.includes('.${ext}')`, `it says the ${ext} is saved`, 40000);
    const made = readFileSync(path.join(w.h.work, 'data', `design.${ext}`));
    assert.equal(made.toString('latin1', 0, 2), 'PK');
    assert.ok(made.length > 6000, `${made.length}`);
  }
  assert.deepEqual(await w.errors(), []);
});

test('nothing on it is cut off or hard to read, wide and narrow', async () => {
  for (const [a, b] of [[1920, 1100], [1000, 900]]) {
    await w.size(a, b);
    await wait(500);
    assert.deepEqual(await w.lint(), [], `${a} wide`);
  }
  await w.size(1920, 1100);
});

test('a table in a note is shown as a drawing, and is the very same table again', async () => {
  await w.go('Branch network', 900);
  await w.until(`document.querySelector('${F} .cm-content td')`, 'the table is on the page');
  await w.press(`${F} .cm-content td`, /Orchard Lane/);
  await wait(300);
  await w.press('button', /This table/);
  await wait(250);
  await w.hover('[role^="menuitem"]', /Show it as a drawing/);
  await w.press('[role^="menuitem"]', /^\s*Bars\s*$/);
  const drawn = await w.saved(REL, /```figure bars/, 'the table is a drawing');
  for (const x of ['Orchard Lane', '62', 'Millbrook', '18']) assert.ok(drawn.includes(x), x);
  await w.until(`document.querySelector('${F} .x-fig svg')?.textContent.includes('Orchard Lane')`, 'and it is drawn');
  await w.hover(`${F} .x-fig`);
  await w.press(`${F} .x-fig .d-tool`);
  await w.press('[role^="menuitem"]', /A plain table/);
  const back = await w.saved(REL, (t) => !t.includes('```figure'), 'it is a table again');
  assert.ok(back.includes(TABLE), back.slice(0, 500));
  assert.deepEqual(await w.errors(), []);
});

test('a drawing with no size of its own is given room in a note, and one with a size keeps it', async () => {
  // This window has no files to show, so the drawings are put on the page as a note puts them.
  const pic = (svg, style = '') => `<p><span class="nv-pic" style="${style}"><span class="nv-pic-frame"><img class="cm-nv-image" src="data:image/svg+xml,${encodeURIComponent(svg)}"></span></span></p>`;
  const html = pic(SIGN) + pic(SIGN.replace('viewBox', 'width="210" height="60" viewBox')) + pic(SIGN, 'width: 140px');
  await w.ev(`(() => { const d = document.createElement('div'); d.id = 'signs'; d.style.width = '600px'; d.innerHTML = ${JSON.stringify(html)}; document.querySelector('${F}').append(d); })()`);
  await w.until(`document.querySelector('#signs img')?.offsetWidth > 300`, 'the first is seen', 10000);
  assert.deepEqual(await w.ev(`[...document.querySelectorAll('#signs img')].map((i) => i.offsetWidth)`), [600, 210, 140]);
  await w.ev(`document.querySelector('#signs').remove()`);
});
