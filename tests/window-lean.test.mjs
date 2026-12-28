// node --test tests/window-lean.test.mjs — leaning back in the real window: Alt and the wheel fold a note to its key lines
// with the line under the pointer staying where it is, the keys and the scale move it, a mark opens just what rests there,
// a press on a line leans in, two go back to writing at it, and the short version put at the top is taken back by Undo.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { LEAN_NOTES, unmark } from './lean-notes.mjs';
import { openWindow, wait } from './window-kit.mjs';

let w;
const NAME = 'Bus loop report';
const REL = `${NAME}.md`;
before(async () => {
  const { text } = unmark(LEAN_NOTES.report);
  w = await openWindow({ notes: (dir) => writeFileSync(path.join(dir, REL), text.replaceAll('Why the bus loop runs late', NAME)) });
  await w.size(1440, 900);
  await w.go(NAME, 900);
  await w.until(`document.querySelector('${w.FRONT} .cm-content')?.innerText.includes('Summary')`, 'the note is on its sheet');
}, { timeout: 200000 });
after(() => w?.close());

const LEAN = `document.querySelector('.d-sheet[data-front] .x-lean')`;
/** What can be read on the page that folds, without the marks. */
const left = () => w.ev(`[...${LEAN}.querySelectorAll('.x-lean-body :is(.x-lean-bit, h2, h3, li, td)')].filter((e) => e.checkVisibility()).map((e) => { const c = e.cloneNode(true); c.querySelectorAll('.x-lean-mark, .is-rest').forEach((x) => x.remove()); return c.textContent.trim(); }).join('\\n')`);
const rested = () => w.until(`${LEAN} && !${LEAN}.querySelector('.is-held, .is-going, .x-lean-run')`, 'the page has come to rest');
const gone = () => w.until(`!${LEAN}`, 'every word is back');
/** Where a line stands in the window: on the note's page, or on the one that folds. */
const heightOf = (words, on) => w.ev(`(() => {
  const root = document.querySelector('.d-sheet[data-front] ${on}');
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const at = n.data.indexOf(${JSON.stringify(words)});
    if (at < 0) continue;
    const r = document.createRange(); r.setStart(n, at); r.setEnd(n, at + 4);
    const b = r.getBoundingClientRect();
    return b.height ? { x: b.x, y: b.y } : null;
  }
})()`);
const wheel = async (at, dy) => {
  await w.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Alt', code: 'AltLeft', windowsVirtualKeyCode: 18, modifiers: 1 });
  await w.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: at.x + 6, y: at.y + 6, deltaX: 0, deltaY: dy, modifiers: 1 });
  await wait(60);
  await w.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Alt', code: 'AltLeft', windowsVirtualKeyCode: 18 });
};
const KEY = 'Six of the nine lost minutes';

test('Alt and the wheel fold the page round the line under the pointer, and unfold it to where it was', { timeout: 60000 }, async () => {
  await w.ev(`document.querySelector('.d-sheet[data-front] .cm-scroller').scrollTop = 1500`);
  await wait(500);
  const at = await heightOf(KEY, '.cm-content');
  assert.ok(at, 'the line is on the page');
  for (let i = 0; i < 3; i++) await wheel(at, 120);
  await rested();
  const words = await left();
  assert.match(words, /Six of the nine lost minutes/, 'a key line stays');
  assert.doesNotMatch(words, /umbrella/, 'what matters less rests');
  const there = await heightOf(KEY, '.x-lean-body');
  assert.ok(Math.abs(there.y - at.y) < 2, `the line stays under the pointer: ${at.y} then ${there.y}`);
  for (let i = 0; i < 4; i++) await wheel(at, -120);
  await gone();
  const back = await heightOf(KEY, '.cm-content');
  assert.ok(Math.abs(back.y - at.y) < 3, `and is there again after: ${at.y} then ${back.y}`);
});

test('two keys go from stop to stop, a mark opens just what rests there, and Escape brings every word back', { timeout: 60000 }, async () => {
  await w.key('Alt+-');
  await rested();
  assert.match(await w.ev(`${LEAN}.querySelector('.x-lean-time').innerText`), /^\d+ (sec|min) of \d+/, 'how long what is left takes');
  const before = (await left()).length;
  await w.press('.d-sheet[data-front] .x-lean-mark', /^\+?\d|sentence/);
  await rested();
  assert.ok((await left()).length > before, 'more is there to read');
  assert.equal(await w.ev(`${LEAN}.querySelectorAll('.x-lean-mark[aria-expanded="true"]').length`), 1, 'in one place');
  for (let i = 0; i < 3; i++) await w.key('Alt+-');
  await rested();
  assert.equal((await left()).split('\n').filter(Boolean).length, 1, 'one line at the last stop');
  assert.ok(await w.ev(`(() => { const box = ${LEAN}.querySelector('.x-lean-scroll').getBoundingClientRect(); const line = [...${LEAN}.querySelectorAll('.x-lean-bit')].find((e) => e.checkVisibility()).getBoundingClientRect(); return line.top >= box.top && line.bottom < box.bottom; })()`), 'and it is there to be seen');
  await w.key('Alt+=');
  await rested();
  assert.match(await left(), /What we found/, 'headings at the one before');
  await w.key('Escape');
  await gone();
});

test('a line pressed twice is written on', { timeout: 60000 }, async () => {
  await w.go('Show just the key lines');
  await rested();
  const at = await heightOf('There is no evidence', '.x-lean-body');
  await w.point({ x: at.x + 20, y: at.y + 8 }, 'left', 2);
  await gone();
  await w.until(`document.activeElement?.closest('.cm-content')`, 'the caret is in the words');
  await wait(300);
  await w.type(' So it goes.');
  await w.saved(REL, /97% of the time\. So it goes\./, 'the words go after that line');
});

test('the short version goes to the top of the note, is replaced when made again, and Undo takes it back', { timeout: 60000 }, async () => {
  const before = w.file(REL);
  await w.go('Put the short version at the top');
  const made = await w.saved(REL, /> \[!summary\] In short, /, 'it is in the note');
  for (const line of made.split('\n').filter((l) => /^> [A-Z]/.test(l) && !l.includes('[!'))) for (const s of line.slice(2).split(/(?<=[.?!]) (?=[A-Z])/)) assert.ok(before.includes(s), `the person's own words: ${s}`);
  await w.go('Put the short version at the top');
  await wait(900);
  assert.equal(w.file(REL).split('In short, ').length, 2, 'there is only ever one');
  await w.key('Control+z');
  await w.saved(REL, (t) => !t.includes('In short, '), 'Undo takes it back');
  assert.equal(w.file(REL), before, 'and nothing else');
  assert.deepEqual(await w.errors(), []);
});

test('the headings you are under stand at the top once they have scrolled off, and go back to their place', { timeout: 60000 }, async () => {
  await w.ev(`(document.activeElement?.blur(), document.querySelector('.d-sheet[data-front] .cm-scroller').scrollTop = 1700)`);
  await w.until(`document.querySelector('.d-sheet[data-front] .x-lean-trail[data-on]')?.innerText.includes('What we found')`, 'the heading is at the top edge');
  await w.press('.d-sheet[data-front] .x-lean-trail button', /What we found/);
  await w.until(`!document.querySelector('.d-sheet[data-front] .x-lean-trail[data-on]')?.innerText.includes('What we found')`, 'it gives way to the heading itself');
  assert.deepEqual(await w.errors(), []);
});
