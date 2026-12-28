// "Priya to confirm the date" is Priya's, wherever tasks are counted. Made-up people.
import assert from 'node:assert/strict';
import test from 'node:test';
import { load } from './desk-load.mjs';

const { isOwnText, leadOwner } = await load('src/shared/today-count.ts');
const known = ['Priya Shah', 'Tom Bradley', 'Ada'];

test('a line that starts with somebody the vault knows and what they are to do is theirs', () => {
  for (const [words, who] of [['Priya to confirm the fibre date by 11 December', 'Priya Shah'], ['Tom Bradley will send the drawings', 'Tom Bradley'], ['[[Priya Shah]] to sign it', 'Priya Shah'], ['Ada needs to choose the paint', 'Ada']]) {
    assert.equal(leadOwner(words, known), who);
    assert.equal(isOwnText(words, null, new Date(), known), false, words);
  }
  assert.equal(isOwnText('Priya to confirm the fibre date', 'Priya Shah', new Date(), known), true, 'it is theirs when they are the one reading');
});

test('a first name two people share stays as it was written', () => {
  assert.equal(leadOwner('Priya to confirm', [...known, 'Priya Nair']), 'Priya');
  assert.equal(leadOwner('Priya to confirm', [...known, 'Priya']), 'Priya');
});

test('and nothing else is', () => {
  for (const words of ['Bus to town', 'Ask Priya to confirm the date', 'Priya’s birthday', 'Welcome to country speech', 'Talk to Tom', 'Dana to sign']) assert.equal(isOwnText(words, null, new Date(), known), true, words);
  assert.equal(isOwnText('Priya to confirm', null, new Date(), null), true, 'with nobody known, no name is read');
});
