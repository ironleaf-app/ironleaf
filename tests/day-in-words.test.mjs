// The day a task's own words give it, read only where they say it is the task's.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { dayInWords } = await load('src/shared/day-in-words.ts');
const ref = new Date(2026, 11, 28, 10, 0);
const iso = (words) => dayInWords(words, ref)?.iso ?? null;

test('said outright, whatever marks stand round it', () => {
  assert.deepEqual(dayInWords('**Mooring letter (`204418350076612`):** Deadline **12 Jan** — hand the buoy back before **20 Jan 2027** if nobody writes.', ref), { iso: '2027-01-12', said: 'Deadline 12 Jan' });
  assert.equal(iso('**Next week (due ~6 Jan 2027):** ring Dana (`0400 000 000`)'), '2027-01-06');
  assert.equal(iso('**Sat 9 Jan:** meet the boat at the steps'), '2027-01-09');
  assert.equal(iso('Post the forms by **22 Dec** and keep the others until **31 Dec**.'), '2026-12-22');
  assert.equal(iso('Learn the knots ahead of **Wed 13 Jan 2027 9:00 AM** crossing.'), '2027-01-13');
  assert.equal(iso('Buy the paint before **11 Dec** price rise.'), '2026-12-11');
});

test('the year nobody wrote is the nearest one, and the weekday has to fit', () => {
  assert.equal(iso('by 8 Jan'), '2027-01-08');
  assert.equal(iso('by 20 Nov'), '2026-11-20');
  assert.equal(iso('Thu 9 Jan: ring them'), null);
});

test('a day that is not the task’s own is left alone', () => {
  for (const words of [
    'Ask about the `£218.60` for paint (11 Dec) after the letter of 7 Dec',
    'Read Dana’s email (`5 Dec 4:20 PM`)',
    'Confirm the spare from **15 Mar 2027**.',
    'Listen to the tape of the **9 Dec** call',
    'Draft by Viktor, then the 3 Dec list',
    'Order the parts',
    'It was due 3 Dec and nobody asked',
    '',
  ]) assert.equal(iso(words), null, words);
});
