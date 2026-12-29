// node --test tests/two-answers.test.mjs — one fact with two answers: found where two notes about one thing say it, never
// between different things, guesses, history or a series; and the other put right where it stands.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const T = await load('src/shared/two-answers.ts');
const n = (title, text, more = {}) => ({ path: `Party/${title}.md`, title, text, day: '2026-05-01', record: false, scope: 'Party/Party.md', ...more });
const find = (...notes) => T.twoAnswers(notes, new Map(notes.map((x) => [x.path, T.factsIn(x)])));
const said = (...notes) => {
  const got = find(...notes);
  assert.deepEqual(find(...notes.toReversed()), got, 'the same whichever is read first');
  return got.map((t) => [t.about.toLowerCase(), t.a[0].said, t.b[0].said]);
};

test('a count, a price, a time, a day and a name said two ways are each found', () => {
  assert.deepEqual(said(n('Plan', '# Plan\n\nWe are having 60 guests in the big room.'), n('Food call', '65 guests now, says Ola.', { day: '2026-05-20', record: true })), [['guests', '65', '60']]);
  assert.deepEqual(said(n('Plan', 'Deposit: $500'), n('Hall', '- **Deposit:** $650 (by card, and they keep it if we move the day)', { day: '2026-05-03' })), [['deposit', '$650', '$500']]);
  assert.deepEqual(said(n('Plan', 'The deposit is $500.'), n('Hall', '| Deposit | $650 |', { day: '2026-05-03' })), [['deposit', '$650', '$500']]);
  assert.deepEqual(said(n('Plan', 'The deposit is $1,250, they said.'), n('Hall', 'Deposit: $1,400', { day: '2026-05-03' })), [['deposit', '$1,400', '$1,250']]);
  assert.deepEqual(said(n('Plan', 'So the hall opens at 3 pm.'), n('Hall', 'The hall opens at 2:30 pm on the day.', { day: '2026-05-03' })), [['hall', '2:30 pm', '3 pm']]);
  assert.deepEqual(said(n('Plan', 'Party day: 12 June'), n('Hall', 'Party day: Sat 13 Jun 2026', { day: '2026-05-03' })), [['party day', 'Sat 13 Jun 2026', '12 June']]);
  assert.deepEqual(said(n('Plan', 'Caterer: Blue Door'), n('Hall', 'Caterer: Ola’s Kitchen', { day: '2026-05-03' })), [['caterer', 'Ola’s Kitchen', 'Blue Door']]);
});

test('the same value however it is written is one answer', () => {
  assert.deepEqual(said(n('Plan', 'Deposit: $1,500'), n('Hall', 'Deposit: $1.5k')), []);
  assert.deepEqual(said(n('Plan', 'The hall opens at 3 pm.'), n('Hall', 'The hall opens at 15:00.')), []);
  assert.deepEqual(said(n('Plan', 'Party day: 12 June'), n('Hall', 'Party day: 2026-06-12')), []);
  assert.deepEqual(said(n('Plan', 'Venue: The Mill'), n('Hall', 'Venue: the mill')), []);
});

test('different things, guesses, history, series and lengths of time are left alone', () => {
  for (const [a, b] of [
    ['60 guests', 'about 65 guests'], ['60 guests', 'It was 65 guests.'], ['60 guests', '65 guests or so?'], ['60 guests', '65 chairs'], ['12 days', '14 days'],
    ['Price: $400', 'Price: $500'], ['Status: 40%', 'Status: 60%'], ['Paid: $400', 'Paid: $500'], ['12 round tables', '30 round tables'], ['- [ ] Ask 60 guests', '65 guests'],
    ['> 60 guests', '65 guests'], ['It went from 60 to 65 guests', '60 guests'], ['Next: 12', 'Next: 14'], ['~~60 guests~~', '65 guests'], ['Room 12', 'Room 14'], ['Hours: 9 to 5', 'Hours: 10 to 4'],
  ]) assert.deepEqual(said(n('Plan', `Notes.\n\n${a}\n`), n('Hall', `Notes.\n\n${b}\n`)), [], `${a} / ${b}`);
  assert.deepEqual(said(n('Plan', '60 guests'), n('Hall', '65 guests', { scope: 'Wedding/Wedding.md' })), [], 'another project');
  assert.deepEqual(said(n('A', '60 guests'), n('B', '65 guests'), n('C', '70 guests')), [], 'it changes all the time');
  assert.deepEqual(said(n('Mon', '60 guests', { record: true }), n('Tue', '65 guests', { record: true, day: '2026-05-02' })), [], 'two days’ records');
  assert.deepEqual(said(n('Plan', '65 guests', { day: '2026-05-09' }), n('Mon', '60 guests', { record: true })), [], 'the plan was put right since');
  assert.deepEqual(said(n('Plan', 'Upstairs 60 guests.\nDownstairs 65 guests.'), n('Hall', '60 guests')), [], 'one note means two things');
});

test('the day a line came to say it decides, whatever day its note was last touched', () => {
  const plan = n('Plan', '60 guests', { day: '2026-05-30' }), call = n('Call', '65 guests now', { record: true, day: '2026-05-20' });
  const [t] = T.saidTwoWays([plan, call], new Map([plan, call].map((x) => [x.path, T.factsIn(x)])));
  assert.equal(T.fairly(t), null, 'said since');
  const day = (of) => of.map((s) => (s.record ? s : { ...s, day: '2026-05-01' }));
  const it = T.fairly({ ...t, a: day(t.a), b: day(t.b) });
  assert.deepEqual([it.a[0].said, it.b[0].said], ['65', '60']);
});

test('a price is held only against a note on the same thing', () => {
  assert.deepEqual(said(n('Oak door', 'Price: $400'), n('Oak door order', 'Price: $450', { day: '2026-05-04' })), [['price', '$450', '$400']]);
  assert.deepEqual(said(n('Oak door', 'Price: $400'), n('Pine door', 'Price: $450')), []);
});

test('saying which is right changes the other where it stands, and leaves a day’s record as it was', () => {
  const [t] = find(n('Plan', '# Plan\n\nWe are having 60 guests in the big room.'), n('Food call', '65 guests now.', { day: '2026-05-20', record: true }));
  assert.deepEqual(T.putRight(t, 'a'), [{ path: 'Party/Plan.md', line: 2, text: 'We are having 60 guests in the big room.', next: 'We are having 65 guests in the big room.' }]);
  assert.deepEqual(T.putRight(t, 'b'), []);
});
