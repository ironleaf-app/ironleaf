// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/window-push-out.test.mjs — a page pushed out to fill the window, on every kind of page, by its button,
// its key and its menu; one page opened at a time, two only when asked for; and one notebook's tabs over the desk.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow } from './window-kit.mjs';

const FRONT = '.d-sheet[data-front]';
let w;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** What is on the desk: how wide it is, the pages open on it, the column beside, and the notebooks' tabs. */
const desk = () => w.ev(`(() => {
  const shown = (e) => e.checkVisibility() && e.getBoundingClientRect().width > 60;
  const wide = (e) => Math.round(e.getBoundingClientRect().width);
  const d = document.querySelector('.d-desk') ?? document.querySelector('.d-sheet').parentElement;
  const open = [...document.querySelectorAll('.d-sheet')].filter(shown);
  return { desk: wide(d), open: open.map((e) => e.getAttribute('aria-label')), wide: open.map(wide), near: [...document.querySelectorAll('.d-near')].filter(shown).map(wide), strips: [...document.querySelectorAll('.nb-strip')].filter(shown).map(wide), push: document.querySelector('${FRONT} .d-push')?.getAttribute('aria-label') ?? null };
})()`);
const words = () => w.ev(`(() => { const s = document.querySelector('${FRONT}').getBoundingClientRect(); const p = [...document.querySelectorAll('${FRONT} .cm-line, ${FRONT} .markdown p')].find((e) => e.innerText.length > 200)?.getBoundingClientRect(); return p ? { left: Math.round(p.left - s.left), right: Math.round(s.right - p.right) } : null; })()`);

before(async () => {
  w = await openWindow({
    clock: '09:15',
    notes: (dir) => {
      const put = (rel, text) => { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeFileSync(path.join(dir, rel), text); };
      put('Bakery move/.section.json', '{"version":1,"notebook":true}\n');
      put('Bakery move/The new shop/.section.json', '{"version":1,"color":"blue"}\n');
      put('Bakery move/The new shop/Moving day.md', '# Moving day\n\n- [ ] Turn off the gas\n');
      put('Bakery move/The new shop/Opening hours.md', '# Opening hours\n\nSeven until three. See [[Moving day]].\n');
      put('Notes/Oven manual.md', `# Oven manual\n\n${'The oven is slow to warm and quick to burn, so it is lit an hour before anybody weighs a thing. '.repeat(8)}\n\nSee [[Moving day]].\n`);
      put('Notes/Untitled.md', '');
    },
  });
}, { timeout: 90000 });
after(() => w?.close());

/** What at the top of the page in front lies over something else there. */
const over = () => w.ev(`(() => {
  const s = document.querySelector('${FRONT}');
  const of = (sel) => [...s.querySelectorAll(sel)].filter((e) => e.checkVisibility() && e.getBoundingClientRect().width > 0).map((e) => ({ n: e.getAttribute('aria-label') || e.innerText || e.className, r: e.getBoundingClientRect() }));
  const tools = of('.d-sheet-tools button');
  const rest = of('.d-head button, .d-head a, .d-head span, .d-page-acts button');
  return tools.flatMap((t) => rest.filter((o) => o.r.left < t.r.right - 1 && t.r.left < o.r.right - 1 && o.r.top < t.r.bottom - 1 && t.r.top < o.r.bottom - 1).map((o) => o.n + ' under ' + t.n));
})()`);

test('nothing at the top of a page lies over anything else there, however many buttons it has', async () => {
  for (const width of [1000, 1280, 1919, 3440]) {
    await w.size(width, 1142);
    for (const name of ['Today', 'All notes', 'Moving day', 'Oven manual']) {
      await w.go(name, 600);
      assert.deepEqual(await over(), [], `${name} at ${width}`);
      if ((await desk()).push) {
        await w.press(`${FRONT} .d-push`);
        await wait(350);
        assert.deepEqual(await over(), [], `${name} pushed out at ${width}`);
        if ((await desk()).push) await w.press(`${FRONT} .d-push`);
      }
    }
  }
  // Pinned as well, in a notebook.
  await w.size(1919, 1142);
  await w.go('Moving day', 600);
  await w.press(`${FRONT} button[aria-label="More"]`);
  await w.press('.d-menu button', /^Sheet/);
  await w.press('.d-menu button', /^Pin/);
  await wait(400);
  assert.ok(await w.ev(`document.querySelectorAll('${FRONT} .d-sheet-tools button').length`) >= 3);
  assert.deepEqual(await over(), [], 'and with a pin among them');
  await w.press(`${FRONT} .d-sheet-tools button[aria-label^="Unpin"], ${FRONT} .d-sheet-tools button[title^="Unpin"]`);
});

test('every kind of page fills the window at a press, and goes back at a press', async () => {
  await w.size(1919, 1142);
  for (const name of ['Today', 'Tasks', 'Meetings', 'Projects', 'People', 'All notes', 'Oven manual']) {
    await w.go(name, 700);
    const was = await desk();
    assert.equal(was.push, 'Push the page out', `${name} can be pushed out`);
    await w.press(`${FRONT} .d-push`);
    await wait(450);
    const out = await desk();
    assert.equal(out.near.length, 0, `${name}: nothing beside it`);
    assert.ok(out.wide.length === 1 && out.desk - out.wide[0] < 160, `${name} has ${out.wide} of ${out.desk}`);
    assert.equal(out.push, 'Back to its usual width');
    await w.press(`${FRONT} .d-push`);
    await wait(450);
    assert.deepEqual(await desk(), was, `${name} is as it was`);
  }
});

test('the words of a note run the whole way across, and it stays so on the next page and by its key', async () => {
  await w.go('Oven manual', 700);
  const was = await words();
  assert.ok(was.left > 120 && was.right > 120, `a column of its own, ${was.left} and ${was.right}`);
  await w.key('Control+Shift+Backslash');
  await wait(500);
  const out = await words();
  assert.ok(out.left < 90 && out.right < 100, `${out.left} at the left and ${out.right} at the right`);
  await w.go('Tasks', 700);
  assert.equal((await desk()).near.length, 0, 'the next page is out as well');
  await w.key('Control+Shift+Backslash');
  await wait(450);
  assert.equal((await desk()).near.length, 1);
});

test('a note opened from a list is the only page open, with one notebook’s tabs over it', async () => {
  await w.go('All notes', 900);
  await w.press(`${FRONT} .lb-list button, ${FRONT} .lb-list .d-row`, /^Moving day/);
  await wait(700);
  const s = await desk();
  assert.deepEqual(s.open, ['Moving day']);
  assert.equal(s.strips.length, 1);
});

test('two are open when it is asked for, half each, under one notebook’s tabs, and pushing one out folds the other', async () => {
  await w.go('All notes', 900);
  await w.press(`${FRONT} .lb-list button, ${FRONT} .lb-list .d-row`, /^Opening hours/, { hold: 'Control' });
  await wait(700);
  const two = await desk();
  assert.deepEqual(two.open, ['All notes', 'Opening hours']);
  assert.ok(Math.abs(two.wide[0] - two.wide[1]) <= 2, `${two.wide}`);
  assert.equal(two.strips.length, 1, 'one row of tabs');
  assert.ok(two.strips[0] > two.wide[0] * 1.9, 'over both of them');
  await w.press(`${FRONT} .d-push`);
  await wait(500);
  assert.deepEqual((await desk()).open, ['Opening hours']);
});

test('an empty note says so in the look beside a list, and the list looks first at one with words in it', async () => {
  if ((await desk()).push === 'Back to its usual width') await w.press(`${FRONT} .d-push`);
  await w.go('All notes', 1200);
  const look = await w.ev(`(() => { const e = document.querySelector('.d-near .d-look'); return { words: e.innerText, tall: e.getBoundingClientRect().height, page: document.querySelector('${FRONT}').getBoundingClientRect().height }; })()`);
  assert.ok(look.words.length > 20 && !/^Untitled/.test(look.words), look.words);
  assert.ok(look.tall > look.page * 0.95, `as tall as the page: ${look.tall} of ${look.page}`);
});
