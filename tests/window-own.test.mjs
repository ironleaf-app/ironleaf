// node --test tests/window-own.test.mjs — a page that is your own, in the real window: it goes quiet while you write and
// comes back, wears its project's paper, holds what is written in its margins, and lies where you left it. And who gets it.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow, wait } from './window-kit.mjs';

const FRONT = '.d-sheet[data-front]';
const HOME = 'Projects/Boat/Boat.md';
const PAINT = `# Paint\n\nTwo coats on the hull.\n\n- Sand it back\n- Prime it\n- Then the blue\n\n${'A line about the weather and what it does to varnish.\n\n'.repeat(50)}`;
let w;
before(async () => {
  w = await openWindow({
    notes: (dir) => {
      mkdirSync(path.join(dir, 'Projects/Boat'), { recursive: true });
      writeFileSync(path.join(dir, HOME), '---\ntype: project\nstatus: active\nlook: harbour\n---\n# Boat\n\nReady by spring.\n\n## What’s next\n- [ ] Buy the brushes\n');
      writeFileSync(path.join(dir, 'Projects/Boat/Paint.md'), PAINT);
      writeFileSync(path.join(dir, 'Diary.md'), '# Diary\n\nRain.\n');
    },
  });
  await w.size(1400, 900);
}, { timeout: 200000 });
after(() => w?.close());
const read = (rel) => readFileSync(path.join(w.h.vaultDir, rel), 'utf8');

test('a project’s pages wear its paper, and no other page does', async () => {
  await w.go('Paint', 900);
  await w.until(`document.querySelector('${FRONT}[data-paper=harbour]')`, 'the project’s paper');
  const [own, desk] = await w.ev(`[getComputedStyle(document.querySelector('${FRONT}')).backgroundColor, getComputedStyle(document.body).getPropertyValue('--sheet')]`);
  await w.go('Diary', 900);
  await w.until(`document.querySelector('${FRONT}:not([data-paper])')`, 'a plain page');
  assert.notEqual(await w.ev(`getComputedStyle(document.querySelector('${FRONT}')).backgroundColor`), own, `the desk’s own sheet is ${desk}`);
});

test('the page goes quiet while words are typed, and comes back by itself', async () => {
  await w.go('Diary', 900);
  await w.ev(`(() => { const v = document.querySelector('${FRONT} .cm-content'); v.focus(); getSelection().selectAllChildren(v.lastElementChild); getSelection().collapseToEnd(); })()`);
  await w.type(' And then the sun came out over the yard, late, and stayed until dark.', 12);
  await w.until(`document.querySelector('[data-front]').dataset.hush === 'on'`, 'quiet');
  await w.until(`!document.querySelector('[data-hush]')`, 'everything back', 7000);
  assert.match(await w.ev(`document.querySelector('${FRONT}').innerText`), /stayed until dark/);
});

test('a margin is written beside a line, kept out of the note, and the line stays whole', async () => {
  await w.go('Paint', 900);
  await w.press(`${FRONT} .cm-line`, /Prime it/);
  await w.key('Control+Alt+n');
  await w.until(`document.querySelector('.h-beside-one textarea') === document.activeElement`, 'somewhere to write');
  await w.type('Grey, not white');
  await w.key('Control+Enter');
  await w.until(`/Grey, not white/.test(document.querySelector('.h-beside-one p')?.textContent)`, 'the margin');
  assert.equal(read('Projects/Boat/Paint.md'), PAINT, 'the note itself is untouched');
  assert.deepEqual(await w.ev(`(() => { const l = [...document.querySelectorAll('${FRONT} .cm-line')].find((x) => /Prime it/.test(x.textContent)); const other = [...document.querySelectorAll('${FRONT} .cm-line')].find((x) => /Sand it/.test(x.textContent)); return [l.clientHeight === other.clientHeight, !!l.querySelector('.cm-nv-margin')]; })()`), [true, true], 'as tall as the line above, with its mark');
  const inside = await w.ev(`(() => { const s = document.querySelector('${FRONT}').getBoundingClientRect(); return [...document.querySelectorAll('.h-beside-one')].every((e) => e.getBoundingClientRect().right <= s.right); })()`);
  assert.equal(inside, true, 'on the page, not past it');
  // At every width there is one answer to whether the page has room, and it is come to at once.
  for (const wide of [1000, 1180, 1290, 1340, 1370, 1420, 1500, 1900]) {
    await w.size(wide, 900);
    await wait(350);
    assert.match(await w.ev(`document.querySelector('${FRONT} [data-margins]')?.dataset.margins ?? 'none'`), /^(room|marks)$/, `${wide} wide`);
  }
  await w.size(1400, 900);
  assert.deepEqual(await w.errors(), []);
  await w.go('Margins', 900);
  await w.until(`/Grey, not white/.test(document.querySelector('${FRONT} .h-margins, ${FRONT} .d-page')?.innerText)`, 'all margins');
});

test('come back to a project, its pages can be laid out as they were', async () => {
  await w.ev(`window.nv.desks.keep(${JSON.stringify(HOME)}, { at: new Date(Date.now() - 4 * 864e5).toISOString(), front: 'b', sheets: [{ id: 'a', type: 'note', title: 'Boat', path: ${JSON.stringify(HOME)} }, { id: 'b', type: 'note', title: 'Paint', path: 'Projects/Boat/Paint.md', top: 600 }] })`);
  await w.ev('location.reload()');
  await w.until(`document.querySelector('${FRONT}')`, 'the window again', 30000);
  await w.ev(`[...document.querySelectorAll('button[aria-label*="Paint away"], button[aria-label*="Boat away"]')].forEach((b) => b.click())`);
  await wait(1200);
  await w.go('Boat', 900);
  await w.until(`/Your desk here/.test(document.querySelector('${FRONT} .h-desk')?.innerText)`, 'the offer');
  assert.match(await w.ev(`document.querySelector('.h-desk p').innerText`), /as you left it on \w+ \d+ \w+: Paint\./);
  await w.press('.h-desk button', /Lay it out/);
  await w.until(`/^Paint/.test(document.querySelector('${FRONT} .cm-content')?.innerText.trim()) || document.querySelector('${FRONT} .cm-scroller')?.scrollTop > 300`, 'the page it was on, where it was');
  await w.until(`document.querySelector('${FRONT} .cm-scroller')?.scrollTop > 300`, 'as far down as it was');
  assert.equal(await w.ev(`document.querySelectorAll('.h-desk').length`), 0);
});

test('somebody is given a part, and the page says what they have and that it isn’t sealed', async () => {
  await w.go('A will for your notes', 900);
  await w.press(`${FRONT} button`, /Add somebody/);
  await w.until(`document.querySelector('dialog[open] input.d-box') === document.activeElement`, 'their name');
  await w.type('Rosa');
  await w.press('dialog[open] label', /^\s*Everything/);
  await w.until(`/notes? .*as things stand/.test(document.querySelector('dialog[open] [role=status]')?.innerText)`, 'how much that is');
  await w.press('dialog[open] button', /^\s*Keep/);
  await w.until(`/Rosa[\\s\\S]*Everything[\\s\\S]*Not sealed yet/.test(document.querySelector('${FRONT} .h-will')?.innerText)`, 'Rosa');
  assert.deepEqual(await w.lint(), []);
  assert.deepEqual(await w.errors(), []);
});
