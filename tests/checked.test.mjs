// A note marked as right: what is written in it, and that it reads back the same.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { checkedOf, markChecked, markWrong, unmark, sameAgain, sayChecked, wordsMark } = await load('src/shared/checked.ts');
const { readProps } = await load('src/shared/frontmatter.ts');
const TODAY = '2026-12-10';

test('checked: plain details in the note, and nothing else touched', () => {
  const text = '---\ntags: [shop]\n---\n# Hire\n\n$85 a day\n';
  const marked = markChecked(text, TODAY, { months: 3 }, 'Ada Wren');
  assert.equal(marked, '---\ntags: [shop]\nchecked: 2026-12-10\nchecked by: Ada Wren\ncheck again: 2027-03-10\n---\n# Hire\n\n$85 a day\n');
  const c = checkedOf(readProps(marked));
  assert.deepEqual(c, { on: TODAY, by: 'Ada Wren', again: '2027-03-10' });
  assert.equal(sayChecked(c, TODAY, 'Ada Wren'), 'Checked by you on Thu 10 Dec, good until Wed 10 Mar 2027');
  assert.equal(sayChecked(c, TODAY, null), 'Checked by Ada Wren on Thu 10 Dec, good until Wed 10 Mar 2027');
  assert.equal(unmark(marked), text);
  assert.equal(wordsMark(marked), wordsMark(text), 'the mark itself changes no words');
  assert.notEqual(wordsMark(text.replace('85', '95')), wordsMark(text));
});

test('a note without details, with CRLF, gets them and gives them back', () => {
  const text = 'Kia ora\r\nTe wā 🌊\r\n';
  const marked = markChecked(text, TODAY, 'always');
  assert.equal(marked, '---\r\nchecked: 2026-12-10\r\n---\r\n\r\nKia ora\r\nTe wā 🌊\r\n');
  assert.equal(unmark(marked), text);
});

test('as long again, and out of date until it is put right', () => {
  assert.deepEqual(sameAgain({ on: '2026-09-10', again: TODAY }, TODAY), { months: 3 });
  assert.deepEqual(sameAgain({ on: '2026-12-01', again: '2026-12-08' }, TODAY), { until: '2026-12-17' });
  const wrong = markWrong(markChecked('A\n', '2026-09-10', { months: 3 }), TODAY);
  assert.equal(checkedOf(readProps(wrong)).wrong, TODAY);
  assert.equal(checkedOf(readProps(markChecked(wrong, TODAY, { months: 1 }))).wrong, undefined);
});

test('odd details are only words', () => {
  assert.equal(checkedOf({ checked: true }), null);
  assert.equal(checkedOf({ checked: 'yes', 'check again': 'soon' }), null);
  assert.deepEqual(checkedOf({ checked: '2026-12-10', 'checked by': ['x'], 'check again': { a: 1 } }), { on: TODAY });
});
