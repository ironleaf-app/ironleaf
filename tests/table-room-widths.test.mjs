// A table whose widths a person chose, on a page too narrow for them: no word is ever broken over two lines (9.0).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './desk-load.mjs';

const { inCards, leastRoom, roomStep } = await load('src/shared/table-room.ts');
const { saidIn } = await load('src/shared/given-parts.ts');
const long = 'The contractor said the stairwell can’t be handed over until the replacement rail clears customs, which was meant to be the ninth.';

test('the room a table of set widths needs is what its longest word needs in its own column', () => {
  assert.equal(leastRoom(['Job', 'Cost'], [['Tap', '$1']], [50, 50]), Math.round((4 * 8 + 24) / 0.5));
  assert.ok(leastRoom(['Item', 'Photo'], [['Plantroom', 'photo']], [93, 7]) > 900, 'a column of seven parts in a hundred needs a wide page');
  assert.equal(leastRoom(['A', 'B'], [['x'.repeat(4000), '']], [50, 50]), Math.round(174 / 0.5), 'one endless word is let break');
  assert.equal(leastRoom([], [], []), 0);
});
test('its rows are things with facts only when there is much to say and the widths can’t hold it', () => {
  const head = ['Item', 'Who', 'Status', 'Waiting for', 'Comments'];
  const rows = [['Plantroom', 'Dana', 'Awaiting re-inspection', long, long]];
  assert.equal(inCards(head, rows), true, 'no widths chosen: as it always was');
  assert.equal(roomStep(head, rows), '2', 'on a page under 960');
  assert.ok(roomStep(head, rows, [20, 15, 25, 20, 20]) <= '1', 'widths that hold the words are kept on a page');
  assert.ok(roomStep(head, rows, [30, 5, 5, 30, 30]) >= '2', 'widths too thin for them are not');
  assert.equal(inCards(['Job', 'Cost'], [['Tap', '$1']]), false, 'a small table is never cards');
  assert.equal(inCards(['Date', 'Who', 'Time'], [['30 Nov', 'Dana', '30 min']]), false, 'nor is a short one of three columns');
  const week = [['Date', 'Session', 'Time', 'Notes'], [['2 Dec', 'Bodyweight set at home', '22 min', 'Full set, felt good, and the rest of it is in the note about it']]];
  assert.ok(inCards(...week) && roomStep(...week) <= '1', 'an ordinary table is cards only in a preview');
});
test('what a note says, for a search: no tags, no lines that only lay out the page, the same lines', () => {
  const text = ['The <span style="color:#b3261e">harbour</span> quote is <u>due</u>.', '<!-- table: widths 45 55 -->', '| Tiles<br>and grout | $5 |', '[TOC]', '<div style="page-break-after: always"></div>', '<mark class="nv-blue">Kept</mark>', '```html', '<span style="color:red">code</span>', '```', 'H<sub>2</sub>O'].join('\n');
  assert.deepEqual(saidIn(text).split('\n'), ['The harbour quote is due.', '', '| Tiles and grout | $5 |', '', '', 'Kept', '```html', '<span style="color:red">code</span>', '```', 'H2O']);
  const plain = 'Nothing to take off.\n\n- [ ] One';
  assert.equal(saidIn(plain), plain);
});
