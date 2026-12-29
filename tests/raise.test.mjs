// node --test tests/raise.test.mjs — what there is to raise with one person: from their card, from one's own list wherever
// it is, and the questions left with them; never what is somebody else's to ask, and nothing twice.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const R = await load('src/shared/raise.ts');
const KNOWN = ['Ola Finch', 'Tom Bradley', 'Dana Reyes', 'Sam Rivers'];
const n = (title, text, more = {}) => ({ path: `${title}.md`, title, text, day: '2026-05-01', card: null, ...more });
const got = (...notes) => notes.flatMap((x) => R.raiseIn(x, KNOWN, 'Sam Rivers')).map((x) => [x.who, x.kind, x.words]);

test('what stands under To talk about on a card is for them, box or none, until it is ticked', () => {
  assert.deepEqual(got(n('Ola Finch', '# Ola Finch\n\n## To talk about\n\n- The skip on the lane\n- [ ] Whether the [[Barn roof|roof]] waits 📅 2026-05-04\n- [x] The old gate\n- ~~The hedge~~\n\n## Notes\n\n- Likes tea', { card: 'Ola Finch' })), [['Ola Finch', 'raise', 'The skip on the lane'], ['Ola Finch', 'raise', 'Whether the roof waits']]);
});

test('one’s own list says who is to be asked, wherever the name stands', () => {
  for (const [words, who] of [
    ['Ask Ola about the skip', 'Ola Finch'], ['Tell Tom the gate code changed', 'Tom Bradley'], ['Check with Ola Finch whether it is booked', 'Ola Finch'], ['Go over the budget with Dana', 'Dana Reyes'],
    ['Run the plan past Tom', 'Tom Bradley'], ['Ask [[Dana Reyes|Dana]] for the drawings', 'Dana Reyes'], ['Remind Tom to bring the ladder on Thursday', 'Tom Bradley'],
  ]) assert.equal(R.raisedWith(words.replace(/\[\[[^\]|]+\|([^\]]+)\]\]/, '$1'), KNOWN, 'Sam Rivers'), who, words);
  for (const words of ['Send Ola the drawings', 'Book Tom’s flight', 'Ring Ola', 'Call Tom back', 'See Dana on Friday', 'Ask about the skip', 'Order what Tom wants']) assert.equal(R.raisedWith(words, KNOWN, 'Sam Rivers'), null, words);
  assert.deepEqual(got(n('Site', '- [ ] Ask Ola about the skip 📅 2026-05-09\n- [ ] Ask Ola about the crane — Tom Bradley\n- [x] Ask Ola about tea\n- [ ] Ask Tom for the key #someday\n- [ ] Ask Tom for the invoice — Sam')), [['Ola Finch', 'ask', 'Ask Ola about the skip'], ['Tom Bradley', 'ask', 'Ask Tom for the invoice']]);
});

test('a question left with somebody is asked again until it is answered', () => {
  assert.deepEqual(got(n('Walk', '## Questions\n\n- ? Who holds the lane permit? — for Ola Finch\n- ? Is the crane booked? — for Tom Bradley → yes, Friday')).filter((x) => x[0] === 'Ola Finch'), [['Ola Finch', 'question', 'Who holds the lane permit?']]);
});

test('the most pressing first, each thing once, and nothing put away', () => {
  const all = [n('A', '- [ ] Ask Ola about tea\n- [ ] Ask Ola about the skip 📅 2026-05-09'), n('B', '- [ ] ask Ola about the skip!'), n('Ola Finch', '## To talk about\n- The lane 📅 2026-05-02', { card: 'Ola Finch' })].flatMap((x) => R.raiseIn(x, KNOWN, 'Sam Rivers'));
  const list = R.toRaise(all, ['Ola Finch']);
  assert.deepEqual(list.map((x) => x.words).filter((w) => /skip/i.test(w)).length, 1);
  assert.equal(R.toRaise(all, ['Ola Finch'], new Set([list[0].key])).length, list.length - 1 + (/skip/.test(list[0].words) ? 1 : 0));
  assert.deepEqual(R.toRaise(all, ['Tom Bradley']), []);
});

test('ticked as you talk: a plain line gets a box, and comes back as it was', () => {
  assert.equal(R.talkedLine('- The skip', true), '- [x] The skip');
  assert.equal(R.talkedLine('- [ ] The skip', true), '- [x] The skip');
  assert.equal(R.talkedLine('- [x] The skip', false), '- [ ] The skip');
});
