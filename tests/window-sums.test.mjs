// node --test tests/window-sums.test.mjs — working numbers in the real window: one is pulled and everything standing on it
// follows, in this note and in one that isn't open, and one Undo puts it all back; Escape leaves no trace; an answer is
// pulled to work backwards; and a page being read writes nothing until it is asked to. Each read back from the plain file.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow, wait } from './window-kit.mjs';

const PLAN = 'Notes/Cart plan.md';
const COSTS = 'Notes/Cart costs.md';
const WORDS = '# Cart plan\r\n\r\nThe cart is $18,500<!-- cart --> and the fit-out **$4,200**<!-- fit-out 2000..8000 -->, so $22,700<!-- need = cart + fit-out --> in all.\r\n';
const ASKS = '# Cart costs\n\nHalf now: $11,350<!-- = [[Cart plan]].need / 2 -->\n';

let w;
before(async () => {
  w = await openWindow({
    notes: (dir) => {
      mkdirSync(path.join(dir, 'Notes'), { recursive: true });
      writeFileSync(path.join(dir, PLAN), WORDS);
      writeFileSync(path.join(dir, COSTS), ASKS);
    },
  });
  await w.size(1440, 900);
}, { timeout: 200000 });
after(() => w?.close());

const at = (words) => w.spot(`${w.FRONT} .x-sums-n[role]`, words);
const mouse = (type, x, y, buttons = 1) => w.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
async function pull(words, by, { hold = false } = {}) {
  const p = await at(words);
  await mouse('mouseMoved', p.x, p.y, 0);
  await mouse('mousePressed', p.x, p.y);
  for (let d = 5; d <= by + 5; d += 5) await mouse('mouseMoved', p.x + d, p.y);
  await wait(80);
  if (!hold) await mouse('mouseReleased', p.x + by + 5, p.y, 0);
}
const shown = () => w.front('.x-sums-n', 'textContent');

test('opening the note changes nothing, and its notes are out of sight', { timeout: 60000 }, async () => {
  await w.go('Cart plan', 700);
  await w.until(`document.querySelectorAll('${w.FRONT} .x-sums-n[role]').length === 3`, 'three numbers work');
  assert.ok(!(await w.front('.cm-content')).join('').includes('<!--'));
  assert.equal(w.file(PLAN), WORDS);
});

test('a pull reaches the answer and the closed note; one Undo puts both back', { timeout: 60000 }, async () => {
  await pull(/^\$18,500$/, 40, { hold: true });
  assert.deepEqual(await shown(), ['$19,500', '$4,200', '$23,700']);
  assert.equal(w.file(PLAN), WORDS, 'nothing is written while it is held');
  await w.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 10, y: 10, button: 'left', buttons: 0, clickCount: 1 });
  await w.saved(PLAN, (t) => t.includes('$19,500<!-- cart -->') && t.includes('$23,700<!-- need = cart + fit-out -->'), 'the note has the new numbers');
  assert.ok(w.file(PLAN).includes('\r\n'), 'its line endings are as they were');
  await w.saved(COSTS, (t) => t.includes('$11,850<!--'), 'so has the note that asks it');
  await w.until(`/Also changed in Cart costs/.test(document.body.innerText)`, 'it says where else');
  await w.key('Control+z');
  await w.saved(PLAN, (t) => t === WORDS, 'the note is as it was');
  await w.saved(COSTS, (t) => t === ASKS, 'and so is the other');
});

test('Escape in the middle of a pull leaves no trace', { timeout: 60000 }, async () => {
  await pull(/^\$4,200$/, 40, { hold: true });
  assert.notEqual((await shown())[1], '$4,200');
  await w.key('Escape');
  await w.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 10, y: 10, button: 'left', buttons: 0, clickCount: 1 });
  await wait(300);
  assert.deepEqual(await shown(), ['$18,500', '$4,200', '$22,700']);
  assert.equal(w.file(PLAN), WORDS);
});

test('an answer typed over asks which number gives way, and says what can’t', { timeout: 60000 }, async () => {
  await w.point(await at(/^\$22,700$/), 'left', 2);
  await w.until(`document.activeElement?.classList.contains('x-sums-type')`, 'the number can be typed');
  await w.type('30000');
  await w.key('Enter');
  await w.until(`document.querySelectorAll('.x-sums-way').length === 2`, 'both numbers it stands on are offered');
  const ways = await w.ev(`[...document.querySelectorAll('.x-sums-way')].map((b) => [b.getAttribute('aria-disabled'), b.innerText.replace(/\\s+/g, ' ')])`);
  assert.match(ways[0][1], /cart.*\$25,800/);
  assert.equal(ways[1][0], 'true', 'the fit-out only goes to 8,000');
  await w.press('.x-sums-way', /cart/);
  await w.saved(PLAN, (t) => t.includes('$25,800<!-- cart -->') && t.includes('$30,000<!-- need'), 'the way taken is written');
  await w.key('Control+z');
  await w.saved(PLAN, (t) => t === WORDS, 'and undone');
});

test('a sum typed says its answer, and a number is made to work from the line with its name guessed', { timeout: 60000 }, async () => {
  await w.go('Cart costs', 700);
  await w.atEnd();
  await w.key('Enter');
  await w.type('Signs 180 + 45 =');
  await w.until(`document.querySelector('${w.FRONT} .x-sums-ghost')?.textContent.includes('225')`, 'the answer is offered');
  await w.key('Tab');
  await w.type('. Paint is $320');
  await w.go('Make this number work', 500);
  await w.until(`document.activeElement?.closest('.x-sums-form') && document.activeElement.value === 'paint'`, 'the name is guessed, and ready to type over');
  await w.key('Enter');
  await w.saved(COSTS, (t) => t.includes('Signs 180 + 45 = 225. Paint is $320<!-- paint -->'), 'both are in the file');
  await w.until(`[...document.querySelectorAll('${w.FRONT} .x-sums-n[role]')].some((n) => n.textContent === '$320')`, 'and it works');
  await w.go('Cart plan', 700);
});

test('/graph and /sum put in what they are called', { timeout: 60000 }, async () => {
  await w.go('Cart costs', 700);
  await w.atEnd();
  await w.key('Enter');
  await w.key('Enter');
  await w.type('/sum');
  await w.until(`document.querySelector('.cm-tooltip-autocomplete [aria-selected]')?.textContent.startsWith('Sum')`, 'the sum is first');
  await wait(150); // the list takes no key in its first moment, so that typing on isn't mistaken for choosing
  await w.key('Enter');
  await w.until(`document.activeElement?.closest('.x-sums-form')`, 'and asks what to work out');
  await w.key('Escape');
  await w.until(`!document.querySelector('.x-sums-form')`, 'Escape puts it away');
  await w.type('/graph');
  await w.until(`document.querySelector('.cm-tooltip-autocomplete [aria-selected]')?.textContent.startsWith('Graph')`, 'the graph is first');
  await wait(150);
  await w.key('Enter');
  await w.saved(COSTS, (t) => t.includes('```graph\ny = a*x^2 - 4'), 'the graph is in the file');
  await w.go('Cart plan', 700);
});

test('a page being read writes nothing until it is asked to', { timeout: 60000 }, async () => {
  await w.key('Control+e');
  await w.until(`document.querySelectorAll('${w.FRONT} .reading-body .x-sums-n[role]').length === 3`, 'they work on the page being read');
  await pull(/^\$18,500$/, 40);
  await w.until(`/Nothing is written until you keep it/.test(document.querySelector('${w.FRONT} .x-sums-strip')?.innerText ?? '')`, 'it says it is only being tried');
  await wait(300);
  assert.equal(w.file(PLAN), WORDS);
  await w.press(`${w.FRONT} .x-sums-strip button`, /Keep this/);
  await w.saved(PLAN, (t) => t.includes('$19,500<!-- cart -->') && t.includes('$23,700<!-- need'), 'now it is');
  assert.deepEqual(await w.errors(), []);
});
