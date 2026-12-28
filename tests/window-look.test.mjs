// node --test tests/window-look.test.mjs — the two things to reach from everywhere, asking the AI and designing something,
// and how the window is dressed: in the real window, by the mouse and by the keys.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { load } from './desk-load.mjs';
import { openWindow, wait } from './window-kit.mjs';

const { LOOKS, lookColours, lookTokens } = await load('src/shared/looks.ts');

let w;
before(async () => { w = await openWindow(); await w.size(1440, 900); }, { timeout: 200000 });
after(() => w?.close());

const token = (name) => w.ev(`getComputedStyle(document.documentElement).getPropertyValue(${JSON.stringify(name)}).trim()`);
const wears = (id, dark = false) => w.until(`getComputedStyle(document.documentElement).getPropertyValue('--desk').trim() === ${JSON.stringify(lookColours(LOOKS.find((l) => l.id === id).parts, dark)['--desk'])}`, `the window is dressed in ${id}`);
const front = () => w.ev(`document.querySelector('.d-sheet[data-front]')?.getAttribute('aria-label')`);
const note = async () => { await w.go('Receipts spec', 500); assert.equal(await w.title(), 'Receipts spec'); };

test('asking and designing are one press away, on a small screen and a wide one', { timeout: 120000 }, async () => {
  for (const [width, height] of [[1000, 640], [1440, 900], [2560, 1440]]) {
    await w.size(width, height);
    await note();
    const words = await w.ev(`[...document.querySelectorAll('.d-contents button, .d-line button, .d-sheet[data-front] .d-doors button')].filter((b) => b.checkVisibility()).map((b) => b.innerText.trim())`);
    const at = `at ${width}: ${words.join(', ')}`;
    // Under 1060 the contents are put away, and the line and the note still say it.
    assert.equal(words.filter((x) => /^Ask AI/.test(x)).length, width < 1060 ? 2 : 3, at);
    assert.equal(words.filter((x) => x === 'Design').length, width < 1060 ? 1 : 2, at);
    if (width >= 1060) assert.ok(words.includes('Look'), at);
  }
  await w.size(1440, 900);
});

test('Ask AI opens the conversation beside the note, with the line ready for words', { timeout: 60000 }, async () => {
  await note();
  await w.press('.d-sheet[data-front] .d-doors button', /^Ask AI/);
  await w.until(`[...document.querySelectorAll('.d-sheet')].some((s) => /ask/i.test(s.getAttribute('aria-label') ?? ''))`, 'the conversation opens');
  await w.until(`document.activeElement?.closest('.d-line') != null`, 'the keys are in the line');
  // The words typed are asked by the button as they are by Enter.
  await w.send('Input.insertText', { text: 'What is still open here?' });
  await w.press('.d-line-ask');
  await w.until(`[...document.querySelectorAll('.d-sheet')].some((s) => s.innerText.includes('What is still open here?'))`, 'it is asked');
  await w.until(`document.querySelector('.d-line textarea').value === ''`, 'the line is empty again');
  assert.deepEqual((await w.lint()).filter((f) => !/^small \|/.test(f)), []);
  // Words said over a conversation go to it, so it is put away before going anywhere by name.
  await w.key('Control+w');
  assert.deepEqual(await w.errors(), []);
});

test('with nobody to ask yet, one is connected where the question was going to be asked', { timeout: 200000 }, async () => {
  const w = await openWindow({ aiReady: false });
  try {
    await w.size(1440, 900);
    await w.go('Receipts spec', 500);
    await w.press('.d-sheet[data-front] .d-doors button', /^Ask AI/);
    await w.until(`/Choose who answers/.test(document.querySelector('.d-sheet[data-front]')?.innerText ?? '')`, 'it says who could answer');
    assert.equal(await w.ev(`document.querySelectorAll('.d-sheet[data-front] button.d-row-main').length - document.querySelectorAll('.d-sheet[data-front] [aria-label="What can be made of this note"] button.d-row-main').length`), 5, 'five who could answer');
    assert.equal(await w.ev(`document.querySelectorAll('.d-sheet[data-front] [aria-label="What can be made of this note"] button.d-row-main').length`), 3, 'and three things that need nobody');
    assert.deepEqual((await w.lint()).filter((f) => !/^small \|/.test(f)), []);
    // Picked, thought better of, and picked again: the keys go with it.
    const at = () => w.ev(`document.activeElement.type === 'password' ? 'the key' : document.activeElement.innerText.split('\\n')[0]`);
    await w.press('.d-sheet[data-front] .d-row-main', /^Anthropic/);
    await w.until(`document.activeElement.type === 'password'`, 'the key is asked for');
    await w.key('Escape');
    await w.until(`document.activeElement.matches('.d-row-main')`, 'and put away');
    assert.equal(await at(), 'Anthropic');
    await w.key('Enter');
    await w.until(`document.activeElement.type === 'password'`, 'the key is asked for again');
    await w.type('made-up-key');
    await w.key('Enter');
    await w.until(`/Summarise/.test(document.querySelector('.d-sheet[data-front]')?.innerText ?? '')`, 'the page turns to what can be asked');
    await w.until(`document.activeElement?.closest('.d-line') != null`, 'and the line is ready');
    assert.ok(!(await w.ev(`document.documentElement.innerHTML`)).includes('made-up-key'), 'the key is not on the page');
    assert.deepEqual(await w.errors(), []);
  } finally {
    await w.close();
  }
});

test('a key that is refused says why, where it can be put right', { timeout: 100000 }, async () => {
  const w = await openWindow({ aiReady: false });
  try {
    await w.size(1440, 900);
    await w.go('Receipts spec', 500);
    await w.press('.d-sheet[data-front] .d-doors button', /^Ask AI/);
    await w.until(`/Choose who answers/.test(document.querySelector('.d-sheet[data-front]')?.innerText ?? '')`, 'it says who could answer');
    await w.press('.d-sheet[data-front] .d-row-main', /^Anthropic/);
    await w.until(`document.activeElement.type === 'password'`, 'the key is asked for');
    await w.type('wrong');
    await w.key('Enter');
    await w.until(`/says that key isn’t right/.test(document.querySelector('.d-toast')?.innerText ?? '')`, 'it says why');
    await w.until(`/^Settings/.test(document.querySelector('.d-sheet[data-front], dialog[open]')?.getAttribute('aria-label') ?? '')`, 'and opens where it is put right');
    await w.until(`/Anthropic/.test(document.querySelector('.d-sheet[data-front], dialog[open]').innerText)`, 'with the one that was refused');
    assert.deepEqual(await w.errors(), []);
  } finally {
    await w.close();
  }
});

test('a look dresses the whole window, is changed where it stands, kept, and put back', { timeout: 120000 }, async () => {
  await w.go('Look', 500);
  assert.equal(await w.title(), 'Look');
  assert.equal((await w.front('.lk-look')).length, LOOKS.length);
  await w.press('.lk-look > button', /^\s*Library|Library/);
  await wears('library');
  // The arrows go from one to the next, and a space wears it.
  await w.key('ArrowRight');
  await w.key(' ');
  await wears('harbour');
  assert.match(await w.ev(`document.querySelector('.lk-look > [aria-checked=true]').innerText`), /Harbour[\s\S]*On now/);

  await w.press('.d-sheet[data-front] [role=group] button, .d-sheet[data-front] [role=radiogroup] button', /^Corners Round|^\s*Round$/);
  await w.until(`getComputedStyle(document.documentElement).getPropertyValue('--r').trim() === '11px'`, 'the corners are round');
  await w.until(`/Harbour, with your changes/.test(document.querySelector('.lk-kept')?.innerText ?? '')`, 'it says it was changed');
  await w.press('.lk-kept button', /Keep as my own/);
  await w.until(`document.querySelector('dialog[open] input')`, 'it asks for a name');
  await w.key('Control+a');
  await w.type('Sunday');
  await w.key('Enter');
  await w.until(`[...document.querySelectorAll('.lk-look')].some((l) => /Sunday[\\s\\S]*On now/.test(l.innerText))`, 'it is one of theirs, and on');
  assert.ok(await w.ev(`!document.querySelector('.lk-kept')`));
  await wait(400);
  assert.ok(await w.ev(`!document.querySelector('dialog[open]')`), 'and it is asked for once');

  // It is still on when the window is opened again.
  await w.ev(`void location.reload()`);
  await wait(400);
  await w.until(`document.querySelector('.d-sheet[data-front]')`, 'the window opens again', 30000);
  await wears('harbour');
  assert.equal(await token('--r'), '11px');

  await w.go('Look', 500);
  await w.press('.lk-look .d-tool', /More for Sunday/);
  await w.press('[role=menu] button, [role=menuitem]', /^Delete/);
  await w.until(`![...document.querySelectorAll('.lk-look')].some((l) => /Sunday/.test(l.innerText))`, 'it is gone');
  assert.equal(await token('--r'), '3px', 'back to the look it was made from');
  await w.press('.d-toast button', /Undo/);
  await w.until(`[...document.querySelectorAll('.lk-look')].some((l) => /Sunday[\\s\\S]*On now/.test(l.innerText))`, 'and it can be had back');
  // Each shelf is a press away, and the one with the look that is on leads the page the next time it is opened.
  await w.press('.pj-jump button', /^Patterns/);
  await w.until(`(() => { const t = document.querySelector('#look-pattern').getBoundingClientRect().top - document.querySelector('.pj-jump').getBoundingClientRect().bottom; return t > -2 && t < 60; })()`, 'the patterns are at the top');
  await w.press('.lk-look > button', /Blueprint/);
  await wears('blueprint');
  await w.go('Today', 400);
  await w.go('Look', 500);
  assert.match(await w.ev(`document.querySelector('.d-part[id^=look-]').innerText`), /^The drawing office/);
  await w.press('.lk-look > button', /Ironleaf/);
  await wears('ironleaf');
  assert.deepEqual(await w.errors(), []);
});

test('every look reads, by day and after dark, on the pages a day is spent on', { timeout: 280000 }, async () => {
  // Put on as lib/wear.ts puts it on; that it does is the test above.
  const dress = (id, dark) => {
    const tokens = lookTokens({ look: id, lookChanges: {}, looks: [] }, dark) ?? {};
    return w.ev(`(async () => {
      const { style, dataset } = document.documentElement;
      style.cssText = '';
      for (const [name, value] of Object.entries(${JSON.stringify(tokens)})) style.setProperty(name, value);
      dataset.theme = '${dark ? 'dark' : 'light'}'; dataset.look = '${id}${dark ? '-dark' : ''}';
      await document.fonts.ready;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    })()`);
  };
  // Read as it settles, not half way through a change of colour.
  await w.ev(`document.adoptedStyleSheets.push(Object.assign(new CSSStyleSheet(), { still: true })), document.adoptedStyleSheets.at(-1).replaceSync('*, ::before, ::after { transition: none !important; animation: none !important; }')`);
  const wrong = [];
  for (const place of ['Today', 'Receipts spec', 'Tasks', 'Settings', 'Look', 'Design']) {
    await w.go(place, 600);
    for (const { id } of LOOKS) for (const dark of [false, true]) {
      await dress(id, dark);
      for (const fault of await w.lint()) if (!/^small \|/.test(fault)) wrong.push(`${place} in ${id}${dark ? ' after dark' : ''}: ${fault}`);
    }
  }
  await dress('ironleaf', false);
  await w.ev(`document.adoptedStyleSheets = document.adoptedStyleSheets.filter((x) => !x.still)`);
  assert.deepEqual(wrong, []);
});

test('a design is chosen by sight, from the note it was opened from', { timeout: 90000 }, async () => {
  await note();
  await w.press('.d-sheet[data-front] .d-doors button', /^Design$/);
  await w.until(`/^Design/.test(document.querySelector('.d-sheet[data-front]')?.getAttribute('aria-label') ?? '')`, 'the page opens beside it');
  await w.until(`document.querySelectorAll('.d-sheet[data-front] .dn-pages > button').length >= 16`, 'every kind it could be is drawn');
  assert.ok((await w.front('.dn-bar')).join(' ').includes('Receipts spec'), 'it is made from that note');
  assert.equal(await w.ev(`document.querySelectorAll('.dn-pages script, .dn-pages iframe').length`), 0, 'the pages run nothing');
  // From the keyboard: the first one, and in.
  await w.ev(`document.querySelector('.d-sheet[data-front] .dn-pages > button').focus()`);
  await w.key('Enter');
  await w.until(`document.querySelectorAll('.d-sheet[data-front] .dn-sheets .dn-page').length > 0`, 'its pages are there');
  assert.ok((await w.front('.dn-sheets')).join(' ').includes('Receipts spec'), 'in the note’s own words');
  assert.deepEqual(await w.errors(), []);
});
