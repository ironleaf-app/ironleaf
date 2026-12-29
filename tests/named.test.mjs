// node --test tests/named.test.mjs — whom some words name, and the short messages written from what the notes say.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { isFor, namedIn } = await load('src/shared/named.ts');
const L = await load('src/shared/letters.ts');
const KNOWN = ['Dana Reyes', 'Ola Finch', 'Ola Brandt', 'Mark Tully', 'Priya', 'Will Osei', 'Dana', 'Sam Okoro'];

test('people are found by whole name, by link, and by a first name only one of them has', () => {
  assert.deepEqual(namedIn('Send Dana the price, then ring Sam Okoro', KNOWN), ['Dana Reyes', 'Sam Okoro']);
  assert.deepEqual(namedIn('Ask [[People/Ola Finch|Ola]] for the keys', KNOWN), ['Ola Finch']);
  assert.deepEqual(namedIn('Ask Ola for the keys', KNOWN), [], 'there are two');
  assert.deepEqual(namedIn('Priya’s chair', KNOWN), ['Priya']);
  assert.deepEqual(namedIn('Send Dana Whitlock the price', KNOWN), [], 'somebody else');
});
test('a word that is a name too is not a name at the start of a sentence', () => {
  assert.deepEqual(namedIn('Mark the boards. Will it fit?', KNOWN), []);
  assert.deepEqual(namedIn('Ask Mark and Will about the boards', KNOWN), ['Mark Tully', 'Will Osei']);
  assert.deepEqual(namedIn('Marking out the boards for danaher', KNOWN), []);
  assert.deepEqual(namedIn('Send Sam the plan', KNOWN, 'Sam Okoro'), [], 'oneself is nobody to tell');
});
test('the message for a day that slipped says what is late, what moved and when it will be', () => {
  const clock = (m) => `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, '0')}`;
  const a = L.slippedLetter({ who: 'Dana Reyes', meeting: { name: 'Tile samples', from: 690, late: 15 }, jobs: [], clock });
  assert.equal(a.words, 'Hi Dana,\n\nI’m running about 15 minutes late, so “Tile samples” will start closer to 11:45 than 11:30. Sorry to keep you waiting.');
  const b = L.slippedLetter({ who: 'Ola Finch', jobs: [{ words: 'Send Ola the plan.', day: 'on Thursday' }, { words: 'Ring the roofer', day: 'on Thursday' }], clock });
  assert.equal(b.words, 'Hi Ola,\n\nToday got away from me, so “Send Ola the plan” and “Ring the roofer” will now be on Thursday. Tell me if that’s a problem and I’ll find another way.');
});

test('whom a thing is for, when its words say so', () => {
  const known = ['Dana Reyes', 'Ola Finch', 'Tom Bradley'];
  for (const [words, who] of [['Send Dana the drawings', 'Dana Reyes'], ['Quote for Ola', 'Ola Finch'], ['Book Tom’s flight', 'Tom Bradley'], ['Get the slates to Ola Finch', 'Ola Finch'], ['Send [[Dana Reyes|Dana]] the plan', 'Dana Reyes']]) assert.equal(isFor(words, known, null), who, words);
  for (const words of ['Read the note from Ola', 'Walk the site with Tom', 'Send the drawings', 'Send Dana Whitlock the plan']) assert.equal(isFor(words, known, null), null, words);
});

test('something that will be late, said days before with the day it will be', () => {
  const l = L.lateLetter({ who: 'Dana Reyes', words: 'Send Dana the counter drawings', due: 'on Thursday', lands: 'on Tue 5 Jan' });
  assert.equal(l.words, 'Hi Dana,\n\nI was going to send you the counter drawings by Thursday. With what’s ahead of it that won’t happen, and I’d rather say so now than on the day. I’ll have it done on Tue 5 Jan.\n\nIf Thursday has to hold, tell me and I’ll move something else.\n');
  assert.match(L.lateLetter({ who: 'Dana Reyes', words: 'Quote for Dana', due: 'tomorrow', lands: null }).words, /by tomorrow[\s\S]*as soon as I have a day for it/);
});
