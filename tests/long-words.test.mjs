// node --test tests/long-words.test.mjs — what is too long for its place ends at the end of a sentence, never where a
// line happens to be full, and a folder says one number wherever it is counted.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { passage } = await load('src/shared/words.ts');
const { readTree } = await load('src/renderer/src/desk/tree.ts');
const { rowSaid } = await load('src/shared/line-said.ts');
const { fieldLabel } = await load('src/shared/record-views.ts');

test('a long passage ends with a whole sentence', () => {
  const lamp = 'The lamp room comes first, with the money that is left (the call says "26K"; Dana put it right on 12 Nov, 2:26 pm). The heater (about 31K) waits for the board to meet in the new year.';
  assert.equal(passage(lamp, 150), 'The lamp room comes first, with the money that is left (the call says "26K"; Dana put it right on 12 Nov, 2:26 pm).');
  assert.equal(passage(lamp, 400), lamp);
  assert.equal(passage('Rang Dr. Osei about the results. '.repeat(3) + 'She will write to us before Friday about the second one.', 100), 'Rang Dr. Osei about the results. Rang Dr. Osei about the results. Rang Dr. Osei about the results.');
});

test('one long sentence ends at one of its own thoughts, and never in the middle of a word', () => {
  const said = passage('Order the brackets and the cable for the outer stations, then ring the harbour office about the tide table and the boat they promised us for the second week', 90);
  assert.equal(said, 'Order the brackets and the cable for the outer stations');
  assert.match(passage('word '.repeat(80).trim(), 100), /word$/);
});

test('a folder counts every note in it, the ones a pack keeps out of the list too', () => {
  const at = (rel) => ({ rel, kind: 'note', mtime: 0 });
  const tree = readTree([at('Work/One.md'), at('Work/Docs/Two.md'), at('Work/Docs/Three.md')], ['Work', 'Work/Docs'], { all: false });
  assert.equal(tree.folders[0].notes, 3);
  assert.equal(tree.folders[0].folders[0].notes, 2);
});

test('short forms in the name of a field are written as people write them', () => {
  assert.equal(fieldLabel('gst_owed'), 'GST owed');
  assert.equal(fieldLabel('made_from'), 'Made from');
});

test('a note named in a table is said by its own cell, never by a whole row of commas', () => {
  const row = (last) => `| 2027-03-13 | 10:00 | Activity | Tasting in the long hall | 12:00 | Showgrounds | $0 | Yes | ${last} |`;
  assert.equal(rowSaid(row('Pour the [[Notes/Winter blend|winter one]] first'), 'Winter blend'), 'Pour the winter one first');
  assert.equal(rowSaid(row('Pour the [[Winter blend\\|winter one]] first'), 'Winter blend'), 'Pour the winter one first');
  assert.equal(rowSaid(row('[[Winter blend]]'), 'Winter blend'), 'Tasting in the long hall');
  assert.equal(rowSaid('| [[Winter blend]] | 60% | 10 |', 'Winter blend'), '');
  assert.equal(rowSaid('Pour the [[Winter blend]] first', 'Winter blend'), null);
});
