// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/window-free-page.test.mjs — a page laid out freely, in the real window: a press anywhere starts a box,
// a box is dragged, widened, copied and taken away, and everything that works on a note works on what is in its boxes.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { load } from './desk-load.mjs';
import { openWindow, wait } from './window-kit.mjs';

const { readBoxes, halved } = await load('src/shared/free-page.ts');
const FRONT = '.d-sheet[data-front]';
const SHOP = 'Bakery move/The new shop';
let PAGE = '';
const BARE = `${SHOP}/Paint and tiles.md`;
const LINES = `${SHOP}/Moving day.md`;
const START = '---\npage: free\n---\n<!-- box 72 150 300 -->\n## The front\n\nGreen paint, cream letters.\n\n<!-- box 480 150 300 -->\n- [ ] Ask Priya about the sign\n- [x] Measure the door\n\n<!-- box 72 420 300 -->\nThe counter goes by the window.\n';
let w;

const mouse = (type, [x, y]) => w.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
const drag = async (from, to) => {
  await mouse('mouseMoved', from);
  await mouse('mousePressed', from);
  for (let i = 1; i <= 8; i++) await mouse('mouseMoved', [from[0] + ((to[0] - from[0]) * i) / 8, from[1] + ((to[1] - from[1]) * i) / 8]);
  await wait(60);
  await mouse('mouseReleased', to);
  await wait(120);
};
const boxes = (rel = PAGE) => readBoxes(halved(readFileSync(path.join(w.h.vaultDir, rel), 'utf8'))[1]);
/** The boxes on the screen: where they stand and what they say. */
const drawn = () => w.ev(`[...document.querySelectorAll('${FRONT} .fp-box')].map((b) => { const r = b.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, on: b.hasAttribute('data-on'), words: (b.querySelector('.cm-content') ?? b).innerText.trim() }; })`);
const box = async (words) => (await drawn()).find((b) => words.test(b.words));
const bar = (b) => [b.x + b.w / 2, b.y - 18];
const paper = () => w.ev(`(() => { const r = document.querySelector('${FRONT} .fp-paper').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
const saved = (test, what, rel = PAGE) => w.saved(rel, (t) => test(readBoxes(halved(t)[1]), t), what);
const inWords = () => w.until(`document.activeElement?.closest('.fp-box .cm-content') != null`, 'the keys are in a box');
/** The caret after the last word of a box. */
const into = async (words) => {
  const at = await w.until(`(() => { const b = [...document.querySelectorAll('${FRONT} .fp-box')].find((b) => ${words}.test(b.innerText)); const l = [...(b?.querySelectorAll('.cm-line') ?? [])].at(-1); if (!l) return null; l.scrollIntoView({ block: 'nearest' }); const r = l.getBoundingClientRect(); return { x: r.right - 5, y: r.top + r.height / 2 }; })()`, `a box saying ${words}`);
  await w.point(at);
  await inWords();
  await w.key('Control+End');
};
const page = async (name) => {
  await w.press('.nb-pg', name);
  await w.until(`!!document.querySelector('${FRONT} .fp-paper')`, `${name} opens as a free page`);
  await wait(250);
};
/** A page of its own for each test, as it is written above. */
let made = 0;
const fresh = async () => {
  const name = `Front ${String.fromCharCode(65 + made++)}`;
  PAGE = `${SHOP}/${name}.md`;
  await page(new RegExp(`${name}\\b`));
  await w.until(`document.querySelectorAll('${FRONT} .fp-box').length === 3`, 'its three boxes');
};
/** Another program saves the note. */
const outside = async (text) => {
  writeFileSync(path.join(w.h.vaultDir, PAGE), text);
  await w.h.services.rescanAll();
  await w.ev(`window.__nvVaultChanged(${JSON.stringify([PAGE])})`);
};

before(async () => {
  w = await openWindow({
    clock: '09:15',
    notes: (dir) => {
      const put = (rel, text) => { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeFileSync(path.join(dir, rel), text); };
      put('Bakery move/.section.json', '{"version":1,"notebook":true}\n');
      for (const c of 'ABCDEFGHIJKL') put(`${SHOP}/Front ${c}.md`, START);
      put(BARE, '---\npage: free\n---\n');
      put(LINES, '# Moving day\n\nThe van comes at seven.\n\n- [ ] Turn off the gas\n');
      put('Bakery move/The new shop/Opening hours.md', '# Opening hours\n\nSeven until three.\n');
    },
  });
  await w.size(1904, 1142);
  await w.press('.d-contents .d-toc-row', /Notebooks/);
  await w.until(`document.querySelectorAll('.nb-pg').length > 0`, 'the notebook opens');
}, { timeout: 200000 });
after(() => w?.close());

test('a press anywhere on an empty free page starts writing there, and nothing else is asked', async () => {
  await page(/Paint and tiles/);
  assert.match(await w.ev(`document.querySelector('${FRONT} .fp-hint').innerText`), /Click anywhere and type/);
  const at = await paper();
  await w.point({ x: at.x + 420, y: at.y + 260 });
  await inWords();
  await w.type('Cream on the walls');
  const [one] = await saved((b) => b.length === 1 && b[0].text === 'Cream on the walls', 'the first box', BARE).then(() => boxes(BARE));
  assert.ok(Math.abs(one.left - 420) < 6 && Math.abs(one.top - (260 + 130 - 14)) < 10, JSON.stringify(one));
  assert.equal(await w.ev(`document.querySelector('${FRONT} .fp-hint').hidden`), true);
  // A second press starts a second box; a press that is not typed in leaves nothing.
  await w.point({ x: at.x + 90, y: at.y + 60 });
  await wait(80);
  await w.point({ x: at.x + 800, y: at.y + 500 });
  await inWords();
  await w.type('Tiles');
  await saved((b) => b.length === 2, 'two boxes and no empty one', BARE);
  assert.deepEqual((await drawn()).map((b) => b.words).sort(), ['Cream on the walls', 'Tiles']);
  // Undo takes them back one at a time, and Redo puts them in again.
  for (let i = 0; i < 12 && boxes(BARE).length; i++) { await w.key('Control+z'); await wait(500); }
  assert.equal(boxes(BARE).length, 0, 'undone to an empty page');
  for (let i = 0; i < 12 && boxes(BARE).length < 2; i++) { await w.key('Control+Shift+z'); await wait(500); }
  assert.deepEqual(boxes(BARE).map((b) => b.text), ['Cream on the walls', 'Tiles']);
  assert.deepEqual(await w.errors(), []);
});

test('a box is dragged by its bar, widened by its edge, and Undo puts it back', async () => {
  await fresh();
  const b = await box(/The counter goes/);
  await w.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: b.x + 20, y: b.y + 10 });
  await drag(bar(b), [bar(b)[0] + 300, bar(b)[1] + 90]);
  await saved((all) => all.some((x) => /counter/.test(x.text) && Math.abs(x.left - 372) < 8 && Math.abs(x.top - 510) < 8), 'the box stands where it was put');
  const now = await box(/The counter goes/);
  assert.ok(Math.abs(now.x - b.x - 300) < 8);
  await drag([now.x + now.w + 16, now.y + now.h / 2], [now.x + now.w + 136, now.y + now.h / 2]);
  await saved((all) => all.some((x) => /counter/.test(x.text) && Math.abs(x.width - 420) < 8), 'the box is wider');
  await w.key('Control+z');
  await saved((all) => all.some((x) => /counter/.test(x.text) && x.width === 300 && x.left > 300), 'narrow again, still moved');
  await w.key('Control+z');
  await saved((_all, t) => t === START, 'as it began, letter for letter');
  // Near enough to another box's edge, it stands in line with it.
  const c = await box(/The counter goes/);
  await drag(bar(c), [bar(c)[0] + 411, bar(c)[1] + 5]);
  await saved((all) => all.some((x) => /counter/.test(x.text) && x.left === 480), 'in line with the box above');
  // Escape while it is held puts it back.
  const d = await box(/The counter goes/);
  await mouse('mousePressed', bar(d));
  for (const n of [10, 60, 160]) await mouse('mouseMoved', [bar(d)[0] - n, bar(d)[1] + n]);
  await w.key('Escape');
  await mouse('mouseReleased', [bar(d)[0] - 160, bar(d)[1] + 160]);
  await wait(200);
  assert.ok(Math.abs((await box(/The counter goes/)).x - d.x) < 2, 'put back');
  assert.deepEqual(await w.errors(), []);
});

test('with the keys alone: out to the bar, moved, widened, copied, taken away', async () => {
  await fresh();
  await into(/The counter goes/);
  await w.key('Escape');
  await w.until(`document.activeElement?.matches('.fp-bar')`, 'Escape goes to the bar of the box');
  for (let i = 0; i < 3; i++) await w.key('ArrowRight');
  await w.key('ArrowDown');
  for (let i = 0; i < 2; i++) await w.key('Shift+ArrowRight');
  await saved((all) => all.some((x) => /counter/.test(x.text) && x.left === 96 && x.top === 428 && x.width === 316), 'moved and widened by the arrows');
  await w.key('Enter');
  await inWords();
  await w.key('Control+End');
  await w.type(' Not by the door.');
  await saved((all) => all.some((x) => /by the window\. Not by the door\.$/.test(x.text)), 'typed on');
  await w.key('Escape');
  await w.key('Delete');
  await saved((all) => all.length === 2, 'taken away');
  await w.key('Control+z');
  await saved((all) => all.length === 3 && all.some((x) => /Not by the door/.test(x.text)), 'and back');
  await w.press('.fp-bar', /Move this box/, { button: 'right' });
  await w.press('.d-menu button', /Duplicate/);
  await saved((all) => all.length === 4, 'a copy of it beside');
  assert.deepEqual(await w.errors(), []);
});

test('a box that grows moves what stands under it, and nothing else', async () => {
  await fresh();
  await into(/Green paint/);
  await w.type('\n\nOne\n\nTwo\n\nThree\n\nFour\n\nFive\n\nSix\n\nSeven');
  await into(/Ask Priya/);
  await saved((all) => all.some((x) => /counter/.test(x.text) && x.top > 450), 'the box under it made way');
  const [front, sign, counter] = [await box(/Green paint/), await box(/Ask Priya/), await box(/The counter goes/)];
  assert.ok(counter.y >= front.y + front.h, 'and does not lie under it');
  assert.equal(boxes().find((x) => /Priya/.test(x.text)).top, 150);
  assert.ok(Math.abs(sign.y - front.y) < 2);
});

test('the tools along the top, a tick and the slash menu work on the box being written in', async () => {
  await fresh();
  assert.equal(await w.ev(`[...document.querySelectorAll('${FRONT} .n-tools button')].some((b) => /^Pages/.test(b.innerText))`), false, 'no sheets of paper on a free page');
  await into(/The counter goes/);
  await w.key('Shift+Home');
  await w.press(`${FRONT} .n-tools button`, /^Bold/);
  await saved((all) => all.some((x) => x.text === '**The counter goes by the window.**'), 'bold, in its own box');
  await w.press(`${FRONT} .fp-box .cm-nv-checkbox`);
  await saved((all) => all.some((x) => /- \[x\] Ask Priya/.test(x.text)), 'ticked');
  await into(/The counter goes/);
  await w.key('End');
  await w.type('\n\n/tab');
  await w.until(`[...document.querySelectorAll('.cm-tooltip-autocomplete li')].some((l) => /Table/.test(l.innerText))`, 'the slash menu opens in a box');
  await wait(150);
  await w.key('Enter');
  await saved((all) => all.some((x) => /counter[\s\S]*\n\|.*\|/.test(x.text)), 'a table in the box');
  await w.press(`${FRONT} .fp-box table td, ${FRONT} .fp-box table th`);
  await w.type('Paint');
  await saved((all) => all.some((x) => /counter[\s\S]*\|.*Paint/.test(x.text)), 'a cell of it typed in');
  assert.equal(boxes().length, 3);
  assert.deepEqual(await w.errors(), []);
});

test('Find goes from box to box, never to the marks between them, and Replace changes them all', async () => {
  await fresh();
  await into(/Green paint/);
  await w.key('Control+f');
  await w.until(`!!document.querySelector('.n-find input[name=search]')`, 'the find line');
  await w.type('the');
  await w.until(`/ of 5|^5$/.test(document.querySelector('.n-find output').textContent)`, 'counts those in the boxes');
  assert.equal(await w.ev(`document.querySelectorAll('${FRONT} .fp-box .cm-searchMatch').length`), 5);
  await w.key('Control+a');
  await w.type('box');
  await w.until(`document.querySelector('.n-find output').textContent === 'None'`, 'the marks are not words');
  await w.key('Control+a');
  await w.type('Priya');
  await w.until(`!!document.querySelector('${FRONT} .fp-box .cm-searchMatch-selected')`, 'the one it is on stands out');
  await w.press('.n-find button', /^Replace/);
  await w.until(`!document.querySelector('.n-find input[name=replace]').closest('div').hidden`, 'the second line');
  await w.type('Theo');
  await w.press('.n-find button[name=replaceAll]');
  await saved((all) => all.some((x) => /Ask Theo/.test(x.text)), 'replaced in its box');
  await w.press('.n-find button[name=close]');
  assert.deepEqual(await w.errors(), []);
});

test('one bar over the words chosen and one list while a link is typed, each whole and none from the note behind', async () => {
  await fresh();
  await into(/The counter goes/);
  await w.key('Shift+Home');
  const bars = `[...document.querySelectorAll('.nv-format-bar')].filter((x) => x.getBoundingClientRect().top > 0)`;
  await w.until(`${bars}.length > 0`, 'the bar over the words');
  await new Promise((r) => setTimeout(r, 300));
  const at = await w.ev(`${bars}.map((x) => { const r = x.getBoundingClientRect(); return [r.height, r.right <= innerWidth]; })`);
  assert.equal(at.length, 1, 'one bar, and not one for the note behind as well');
  assert.ok(at[0][0] < 60 && at[0][1], `the bar is one row, all of it in the window: ${JSON.stringify(at)}`);
  const page = await w.ev(`document.querySelector('${FRONT} .cm-scroller').getBoundingClientRect().height`);
  assert.ok(page > 300, `the page keeps its height: ${page}`);
  await w.press('.nv-format-bar [data-id="bold"]');
  await saved((all) => all.some((x) => /\*\*[^*]*window\.\*\*/.test(x.text)), 'bold from the bar');
  await w.key('Escape');
  await w.until(`${bars}.length === 0`, 'Escape puts the bar away');
  await w.key('End');
  await w.type(' See [[');
  await w.until(`document.querySelectorAll('.cm-tooltip-autocomplete').length > 0`, 'the notes to link to');
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(await w.ev(`document.querySelectorAll('.cm-tooltip-autocomplete').length`), 1, 'one list');
  await w.key('Escape');
  assert.deepEqual(await w.errors(), []);
});

test('comments and suggested changes stand in the box they are about', async () => {
  await fresh();
  await into(/The counter goes/);
  await w.key('Shift+Home');
  await w.key('Control+Alt+m');
  await w.until(`document.activeElement?.matches('.n-comments textarea')`, 'a comment is being written');
  await w.type('Is that right?');
  await w.press('.n-comments button', /^Comment/);
  await w.until(`/The counter goes/.test(document.querySelector('${FRONT} .fp-box .cm-nv-cmt')?.innerText ?? '')`, 'its words are marked in the box');
  // A change the assistant would make: in the box it is for, kept with one press.
  const text = w.file(PAGE);
  const event = { path: PAGE, base: text, after: text.replace('Green paint', 'Sage green paint').replace('- [x] Measure the door', '- [x] Measure the door\n- [ ] Order the hinges') };
  await w.ev(`window.__nvTell('on.suggestions', ${JSON.stringify(event)})`);
  await w.until(`document.querySelectorAll('${FRONT} .fp-box .cm-nv-sg-keep').length === 2`, 'both changes, each in its box');
  assert.match(await w.ev(`document.querySelectorAll('${FRONT} .fp-box')[1].innerText`), /Order the hinges/);
  await w.press(`${FRONT} .fp-box .cm-nv-sg-keep`);
  await saved((all) => /Sage green paint/i.test(all[0].text) && !/hinges/.test(all[1].text), 'the first is kept, the other still waits');
  await w.press(`${FRONT} .fp-box .cm-nv-sg-keep`);
  await saved((all) => /hinges/.test(all[1].text), 'and the other');
  assert.equal(boxes().length, 3);
  assert.deepEqual(await w.errors(), []);
});

test('what is copied and pasted on the paper is a box, and one pasted into words is only words', async () => {
  await fresh();
  await into(/The counter goes/);
  await w.key('Escape');
  await w.ev(`(() => { const d = new DataTransfer(); document.activeElement.dispatchEvent(new ClipboardEvent('copy', { clipboardData: d, bubbles: true, cancelable: true })); window.__d = d.getData('text/plain'); })()`);
  assert.equal(await w.ev(`window.__d`), 'The counter goes by the window.');
  await w.ev(`(() => { const d = new DataTransfer(); d.setData('text/plain', 'Brass handles'); document.querySelector('${FRONT} .fp-paper').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); })()`);
  await saved((all) => all.length === 4 && all.some((x) => x.text === 'Brass handles'), 'a new box of what was pasted');
  assert.deepEqual(await w.errors(), []);
});

test('changed in another program while it is open, only the box that changed is drawn again', async () => {
  await fresh();
  await into(/Ask Priya/);
  await w.ev(`document.querySelectorAll('${FRONT} .fp-box').forEach((b, i) => { b.dataset.was = i; })`);
  await outside(START.replace('Green paint', 'Blue paint').replace('480 150', '500 170'));
  await w.until(`/Blue paint/.test(document.querySelector('${FRONT} .fp-box')?.innerText ?? '')`, 'the change is there');
  assert.equal(await w.ev(`[...document.querySelectorAll('${FRONT} .fp-box')].filter((b) => b.dataset.was).length`), 3, 'the same boxes, not new ones');
  await inWords();
  assert.deepEqual(await w.errors(), []);
});

test('read, it is the same page in the same places; its ticks still work', async () => {
  await fresh();
  const [was] = [await drawn()];
  const top = await paper();
  await w.press(`${FRONT} button`, /^Read \(/);
  await w.until(`!!document.querySelector('${FRONT} .reading .fp-box')`, 'the page is read');
  await wait(200);
  const now = await drawn();
  const paperNow = await paper();
  for (const b of was) {
    const one = now.find((n) => n.words.slice(0, 9) === b.words.slice(0, 9));
    assert.ok(one, b.words);
    assert.ok(Math.abs(one.x - paperNow.x - (b.x - top.x)) < 1.5 && Math.abs(one.y - paperNow.y - (b.y - top.y)) < 1.5, `${b.words} stands where it did`);
  }
  await w.press(`${FRONT} .reading .fp-box input[type=checkbox]`);
  await saved((all) => all.some((x) => /- \[x\] Ask Priya/.test(x.text)), 'ticked while reading');
  await w.press(`${FRONT} button`, /^Write \(/);
  await w.until(`!!document.querySelector('${FRONT} .fp-box .cm-content')`, 'and written on again');
  assert.deepEqual(await w.errors(), []);
});

test('an ordinary page is made a free one and back again with nothing lost, and its name can change', async () => {
  await w.press('.nb-pg', /Moving day/);
  await w.until(`!document.querySelector('${FRONT} .fp-paper')`, 'an ordinary page');
  await w.press('.nb-pg', /Moving day/, { button: 'right' });
  await w.press('.d-menu button', /free page/i);
  await w.until(`document.querySelectorAll('${FRONT} .fp-box').length === 1`, 'its words are one box');
  const text = await w.saved(LINES, /page: free/, 'the page says it is free');
  assert.match(readBoxes(halved(text)[1])[0].text, /The van comes at seven\.[\s\S]*- \[ \] Turn off the gas/);
  await w.press('.nb-pg', /Moving day/, { button: 'right' });
  await wait(300);
  await w.press('.d-menu button', /ordinary page/i);
  await w.until(`!document.querySelector('${FRONT} .fp-paper')`, 'ordinary again');
  const back = await w.saved(LINES, (t) => !/page: free|<!-- box/.test(t), 'no trace of the boxes');
  assert.match(back, /The van comes at seven\.\n\n- \[ \] Turn off the gas/);
  assert.deepEqual(await w.errors(), []);
});

test('nothing is cut off or out of place at any width, light or dark', async () => {
  await fresh();
  await into(/Ask Priya/);
  for (const [width, height] of [[1000, 700], [1280, 800], [1904, 1142], [2560, 1300]]) {
    await w.size(width, height);
    for (const on of [false, true]) {
      await w.dark(on);
      await wait(150);
      assert.deepEqual(await w.lint(), [], `${width} wide, ${on ? 'dark' : 'light'}`);
    }
    await w.dark(false);
  }
  await w.size(1904, 1142);
});
