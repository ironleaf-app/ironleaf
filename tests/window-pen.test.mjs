// node --test tests/window-pen.test.mjs — the pen in the real window: a wobbly ring held still closes round its word and stays round it while
// lines are typed above, when the note is read, and after Undo and Redo; ruled paper has its lines under the words.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { ring, wobbly } from './ink-kit.mjs';
import { openWindow, wait } from './window-kit.mjs';

const NOTE = '---\npaper lines: ruled\npaper colour: cream\n---\n\nEight of us, one o’clock, and the lamb goes in by half past nine.\n\n- Two loaves and the good butter\n- Lemons for the tart\n\nGrandad needs the side gate.\n';
let w;
before(async () => {
  w = await openWindow({
    notes: (dir) => {
      mkdirSync(path.join(dir, 'Drawn'), { recursive: true });
      writeFileSync(path.join(dir, 'Drawn', 'Sunday lunch.md'), NOTE);
    },
  });
  await w.size(1440, 900);
  // The ink's own file, held here: what is written to the disk is tests/ink-carried.test.mjs.
  await w.ev(`(() => { const was = window.nv; window.__ink = {}; window.nv = new Proxy(was, { get: (o, k) => k === 'pen' ? { read: async (n) => window.__ink[n] ?? null, write: async (n, t) => { if (t === null) delete window.__ink[n]; else window.__ink[n] = t; } } : was[k] }); })()`);
  await w.go('Sunday lunch');
}, { timeout: 200000 });
after(() => w?.close());

const FRONT = '.d-sheet[data-front]';
const wordAt = (words) => w.until(`(() => {
  const walk = document.createTreeWalker(document.querySelector('${FRONT} .n-page'), NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const i = n.nodeValue.indexOf(${JSON.stringify(words)});
    if (i < 0 || !n.parentElement.closest('.cm-line, .reading-body')) continue;
    const r = document.createRange();
    r.setStart(n, i); r.setEnd(n, i + ${words.length});
    const b = r.getBoundingClientRect();
    return b.width ? { x: b.left, y: b.top, right: b.right, bottom: b.bottom } : null;
  }
  return null;
})()`, `"${words}" is on the page`);
const inkAt = () => w.ev(`[...document.querySelectorAll('${FRONT} .x-pen-over path')].map((p) => { const b = p.getBoundingClientRect(); return { x: b.left, y: b.top, right: b.right, bottom: b.bottom }; })`);
const mouse = (type, [x, y]) => w.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
const draw = async (points, hold = 0) => {
  await mouse('mousePressed', points[0]);
  for (const p of points.slice(1)) await mouse('mouseMoved', p);
  if (hold) await wait(hold);
  await mouse('mouseReleased', points.at(-1));
};
const roundIt = async (words) => {
  const [word, all] = [await wordAt(words), await inkAt()];
  assert.equal(all.length, 1, 'one ring');
  const [r] = all;
  assert.ok(r.x < word.x + 1 && r.right > word.right - 1 && r.x > word.x - 16 && r.right < word.right + 16, `as wide as "${words}": ${JSON.stringify([r, word])}`);
  assert.ok(Math.abs((r.y + r.bottom) / 2 - (word.y + word.bottom) / 2) < 4, `round "${words}", not above or below it: ${JSON.stringify([r, word])}`);
};

test('a wobbly ring, held still, closes round its word', { timeout: 60000 }, async () => {
  await w.key('Control+Shift+p');
  await w.until(`document.querySelector('${FRONT} .x-pen-hand') && document.querySelector('${FRONT} .x-pen-bar')`, 'the pen is out');
  const b = await wordAt('half past nine');
  await draw(ring((b.x + b.right) / 2, (b.y + b.bottom) / 2, (b.right - b.x) / 2 + 9, 17, 5), 900);
  await w.until(`document.querySelectorAll('${FRONT} .x-pen-over path').length === 1`, 'it is on the page');
  await roundIt('half past nine');
  await w.until(`/"mark":"ring"/.test(window.__ink['Drawn/Sunday lunch.md'] ?? '')`, 'and in its file');
  assert.deepEqual(await w.errors(), []);
});

test('Undo and Redo with the pen out are the pen’s own', { timeout: 30000 }, async () => {
  const b = await wordAt('Lemons for the tart');
  await draw(wobbly([[b.right + 60, b.y + 4], [b.right + 80, b.y + 16], [b.right + 110, b.y - 2]], 3));
  await w.until(`document.querySelectorAll('${FRONT} .x-pen-over path').length === 2`, 'a second stroke');
  await w.key('Control+z');
  await w.until(`document.querySelectorAll('${FRONT} .x-pen-over path').length === 1`, 'Undo takes it back');
  await w.key('Control+Shift+z');
  await w.until(`document.querySelectorAll('${FRONT} .x-pen-over path').length === 2`, 'Redo draws it again');
  await w.key('Control+z');
  assert.equal(w.file('Drawn/Sunday lunch.md'), NOTE, 'the words were never touched');
});

test('put away, the page is for writing again, and the ring goes with its word', { timeout: 40000 }, async () => {
  await w.key('Escape');
  await w.until(`!document.querySelector('${FRONT} .x-pen-hand') && !document.querySelector('${FRONT} .x-pen-bar')`, 'the pen is away');
  const b = await wordAt('Eight of us');
  await w.point({ x: b.x + 1, y: (b.y + b.bottom) / 2 });
  await w.key('Home');
  await w.type('Ring the butcher first.\nAnd the baker.\n');
  await w.until(`document.querySelector('${FRONT} .cm-content').innerText.includes('the baker.')`, 'the words went in');
  await wait(200);
  await roundIt('half past nine');
  await w.key('Control+e');
  await w.until(`document.querySelector('${FRONT} .reading .x-pen-over path')`, 'it is there to read');
  await roundIt('half past nine');
  assert.deepEqual(await w.errors(), []);
});

test('the words of ruled paper stand on its lines, written and read', { timeout: 30000 }, async () => {
  const off = () => w.ev(`(() => {
    const layer = document.querySelector('${FRONT} .x-pen-rules');
    const top = layer.firstElementChild.getBoundingClientRect().top;
    const rules = layer.querySelector('path:not(.x-pen-ground)').getAttribute('d').match(/M\\S+ (\\S+)H/g).map((m) => top + Number(/ (\\S+)H/.exec(m)[1]));
    // An empty box with no height stands on the line the letters stand on.
    return [...document.querySelectorAll('${FRONT} :is(.cm-content > .cm-line, .reading-body p, .reading-body li)')].filter((l) => l.innerText.trim()).map((l) => {
      const foot = l.ownerDocument.createElement('i');
      foot.style.cssText = 'display:inline-block;width:0;height:0';
      l.append(foot);
      const y = foot.getBoundingClientRect().bottom;
      foot.remove();
      return Math.min(...rules.map((r) => Math.abs(r - y)));
    });
  })()`);
  const read = await off();
  assert.ok(read.length >= 4 && read.every((n) => n <= 1.6), `read: ${read}`);
  await w.key('Control+e');
  await w.until(`document.querySelector('${FRONT} .cm-content') && document.querySelector('${FRONT} .cm-scroller > .x-pen-rules path:not(.x-pen-ground)')`, 'back to writing');
  await wait(400);
  const written = await off();
  assert.ok(written.length >= 4 && written.every((n) => n <= 1.6), `written: ${written}`);
  assert.deepEqual(await w.errors(), []);
});
