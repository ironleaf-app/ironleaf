// Lines that have probably stopped being true: found when it is fair, and left alone when it isn't.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';
import { ROOM } from './room.mjs';

const { goneIn } = await load('src/shared/gone-by.ts');
const TODAY = '2026-12-10';
const gone = (text, more = {}) => goneIn({ path: 'Notes/Shop.md', title: 'Shop', text, props: {}, changed: '2026-11-20', made: '2026-11-10', links: 0, days: null, ...more }, TODAY);

test('something that was going to happen, and something said to hold until a day', () => {
  const plans = ['We open on 4 December', 'Painter booked for 2 Dec', 'Rent goes up on 1 Dec', "We're moving the servers over the weekend of 5 December", 'Send the proofs to Priya by 1 December', 'Ōtautahi whānau arrive on 4 December ✈️'];
  for (const l of plans) assert.deepEqual(gone(l).map((g) => g.kind), ['plan'], l);
  const until = ['The shop will be closed until 30 November.', 'Offer ends 30 Nov 2026', 'Valid until 1/12/2026', 'Café fermé — closed until 7 December 🎄', 'Kids are away until Sunday 6 December'];
  for (const l of until) assert.deepEqual(gone(l).map((g) => g.kind), ['until'], l);
  assert.equal(gone('We open on 4 December')[0].why, 'It was to happen on Fri 4 Dec, six days ago.');
});

test('a note full of old plans gives three lines and says how many more', () => {
  const g = gone(['1', '2', '3', '4', '5'].map((d) => `- The painter comes on ${d} December\n`).join(''));
  assert.deepEqual(g.map((x) => [x.day, x.more]), [['2026-12-05', undefined], ['2026-12-04', undefined], ['2026-12-03', 2]]);
});

test('left alone: what happened, what holds for good, what is still to come, and other people’s words', () => {
  for (const l of [
    'We opened on 4 December',
    '- on 4 December',
    "Ada's birthday is 18 April",
    'The lease starts on 1 July 2024',
    'Paid the deposit on 27 Nov',
    '| 9 Dec 2026 | Planning review | planned |',
    '- 7 Dec 2026: proof due tomorrow',
    'We open on 20 December',
    'Closed from 24 December until 4 January',
    'If the parts are here by 1 December we can start',
    'Will they open on 1 December?',
    '“We open on 4 December,” she said',
    '> We open on 4 December',
    '- [x] Send the proofs by 1 December',
    '- [ ] Ring the council 📅 2026-12-01',
    'The market moves to the wharf on 5 Dec, done 5 Dec',
    'From: Sam\nSent: Monday\n\nWe open on 4 December',
  ])
    assert.deepEqual(gone(l), [], l);
});

test('a note that is a record of a day, or over, promises nothing about now', () => {
  const l = 'We open on 4 December';
  for (const more of [{ path: 'Daily/2026-11-19.md' }, { path: 'Archive/Shop.md' }, { path: 'Private notes/Shop.md' }, { props: { type: 'meeting' } }, { props: { status: 'done' } }, { props: { url: 'https://example.com' } }, { aside: true }]) assert.deepEqual(gone(l, more), [], JSON.stringify(more));
});

test('a word that leaned on its day counts once the day is known', () => {
  const l = 'The awning goes up tomorrow.';
  assert.deepEqual(gone(l), []);
  const [g] = gone(l, { days: { all: { from: '2026-11-19', to: '2026-11-19', how: 'seen' } } });
  assert.equal(g.why, 'It was to happen on Fri 20 Nov, 20 days ago.');
  assert.equal(l.slice(g.at.day, g.at.to), 'tomorrow');
});

test('old and in use: a price or a code in a note much linked and long unchanged', () => {
  const old = { changed: '2025-06-01', made: '2024-01-01', links: 5 };
  assert.equal(gone('Hire is $85 a day', old)[0].kind, 'old');
  assert.match(gone('The code is 4417', old)[0].why, /has a code in it/);
  assert.deepEqual(gone('Hire is $85 a day', { ...old, links: 0 }), []);
  assert.deepEqual(gone('Hire is $85 a day', { ...old, changed: '2026-11-01' }), []);
});

test('due to be checked, whatever sort of note it is', () => {
  const props = { checked: '2026-09-10', 'check again': '2026-12-10' };
  assert.deepEqual(gone('Words', { props }).map((g) => [g.kind, g.line]), [['check', -1]]);
  assert.deepEqual(gone('Words', { props: { ...props, 'check again': '2026-12-11' } }), []);
});

test('one line of 48,000 letters is read in a moment', () => {
  for (const bit of ['on 4 December ', '4 ', 'until ', '1/2/', '$4 ', '0400 000 ', 'will be ', '4 Aaaa ', 'code ', '. 4 dec']) {
    const line = bit.repeat(Math.ceil(48_000 / bit.length));
    for (const text of [line, line.slice(0, 19_000)]) {
      const t = performance.now();
      gone(text, { changed: '2025-01-01', links: 9 });
      assert.ok(performance.now() - t < 1500 * ROOM, `${bit} took ${Math.round(performance.now() - t)} ms`);
    }
  }
});
