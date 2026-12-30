// node --test tests/desk-press.test.mjs — a double click is one press: its second one isn't for what the first one put
// under the pointer (src/renderer/src/desk/press.ts). window-desk does it for real, on a list that moves.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { onePress, strays } = await load('src/renderer/src/desk/press.ts');
const press = (on, said, when, x = 100, y = 100) => ({ on, said, when, x, y });
const one = press({}, 'a|Harbour Street cafe', 1000);

test('the second press of a double click is not for another row, a menu or a confirm that came up there', () => {
  assert.equal(strays(one, press({}, 'b|Bakery partnership', 1200)), true);
  assert.equal(strays(one, press({}, '|Delete it for good', 1450, 104, 97)), true);
});

test('a press on the same thing is a press, however quick', () => {
  assert.equal(strays(one, press(one.on, one.said, 1100)), false);
  // The same button drawn again: a month turned twice.
  assert.equal(strays(press({}, '|Next month', 1000), press({}, '|Next month', 1150)), false);
});

test('two rows with the same button are two things', () => {
  assert.equal(strays(press({}, 'a|Put back', 1000), press({}, 'b|Put back', 1200)), true);
});

test('nor for the bare paper that is there now: that would bring its page in front of the one just opened', () => {
  assert.equal(strays(one, press(null, '', 1200)), true);
});

test('a press later on, somewhere else, or after one on nothing is its own', () => {
  assert.equal(strays(one, press({}, 'b|Bakery partnership', 1520)), false);
  assert.equal(strays(one, press({}, 'b|Bakery partnership', 1200, 100, 130)), false);
  assert.equal(strays(press(null, '', 1000), press({}, 'b|Bakery partnership', 1200)), false);
  assert.equal(strays(null, one), false);
});

test('a right click in between ends it: what is pressed in the menu it opened is meant', () => {
  const heard = {};
  globalThis.window = { addEventListener: (type, does) => (heard[type] = does) };
  globalThis.Element = class {
    constructor(words) { this.textContent = words; }
    closest(what) { return what.startsWith('button') ? this : null; }
    getAttribute() { return null; }
  };
  try {
    onePress();
    const down = (words, button, timeStamp, clientY = 100) => {
      let kept = false;
      heard.pointerdown({ type: 'pointerdown', button, target: new Element(words), clientX: 100, clientY, timeStamp, preventDefault() {}, stopImmediatePropagation: () => (kept = true) });
      return kept;
    };
    down('Make it an ordinary page', 0, 1000);
    assert.equal(down('Make it a free page', 0, 1200), true, 'on its own, the second of two');
    down('Moving day', 2, 1300, 40);
    assert.equal(down('Make it a free page', 0, 1400), false);
  } finally {
    delete globalThis.window;
    delete globalThis.Element;
  }
});
