// What is done to a line once its day is known: only that line changes, and it reads as its writer wrote it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { itHappened, onAnotherDay, asTask, dayLike } = await load('src/shared/day-acts.ts');
const { goneIn } = await load('src/shared/gone-by.ts');
const { leaningWords } = await load('src/shared/written-on.ts');
const TODAY = '2026-12-10';
const on = (day) => ({ all: { from: day, to: day, how: 'seen' } });
const gone = (text) => goneIn({ path: 'Notes/a.md', title: 'a', text, props: {}, changed: '2026-11-20', links: 0, days: on('2026-11-19') }, TODAY);
const done = (text) => itHappened(text, gone(text)[0], TODAY);
const moved = (text, to = '2026-12-14') => onAnotherDay(text, gone(text)[0], to, TODAY);

test('it happened: said at the end of its own sentence, and not listed again', () => {
  const said = {
    'We open on 4 December.': 'We open on 4 December, done.',
    'The awning goes up tomorrow. It is green.': 'The awning goes up tomorrow, done Fri 20 Nov. It is green.',
    'Closed until 30 November\r\nBye\r\n': 'Closed until 30 November, ended\r\nBye\r\n',
    '- [ ] Send the proofs tomorrow': '- [x] Send the proofs tomorrow',
    'Painter booked for 2 Dec ^p1': 'Painter booked for 2 Dec, done ^p1',
  };
  for (const [from, to] of Object.entries(said)) {
    assert.equal(done(from), to);
    assert.deepEqual(gone(to), [], to);
  }
});

test('still to come: another day in the words the first was written in', () => {
  const said = {
    'We open on 4 December.': 'We open on 14 December.',
    'Sam is coming on Thursday 3 December to look': 'Sam is coming on Monday 14 December to look',
    'Rent goes up on 1 Dec': 'Rent goes up on 14 Dec',
    'The awning goes up tomorrow.': 'The awning goes up on Mon 14 Dec.',
    'The price holds until the end of November': 'The price holds until 14 December',
    'Send the proofs by Friday': 'Send the proofs by Mon 14 Dec',
  };
  for (const [from, to] of Object.entries(said)) {
    assert.equal(moved(from), to);
    assert.deepEqual(gone(to), [], to);
  }
  assert.equal(moved('We open on 4 December.', '2027-01-08'), 'We open on 8 January 2027.');
  assert.equal(dayLike('4/12/2026', '2026-12-14', TODAY), '14/12/2026');
  assert.equal(dayLike('Dec 4', '2026-12-14', TODAY), 'Dec 14');
});

test('a line that moved is still found; one that is gone changes nothing', () => {
  const [g] = gone('We open on 4 December');
  assert.equal(itHappened('New top\nWe open on 4 December', g, TODAY), 'New top\nWe open on 4 December, done');
  assert.equal(itHappened('We opened', g, TODAY), null);
});

test('a line with a day ahead becomes a task, or a task is put under its paragraph', () => {
  const make = (text, n = 0) => asTask(text, leaningWords(text, on('2026-12-09'), TODAY)[n], '📅 2026-12-31');
  assert.equal(make('- Ring the insurer by the end of the month'), '- [ ] Ring the insurer 📅 2026-12-31');
  assert.equal(make('Ring the insurer by the end of the month.'), '- [ ] Ring the insurer 📅 2026-12-31');
  assert.equal(make('- [ ] Ring the insurer by the end of the month'), '- [ ] Ring the insurer by the end of the month 📅 2026-12-31');
  assert.equal(make('It rained. Ring the insurer by the end of the month. Then rest.\n\nBye'), 'It rained. Ring the insurer by the end of the month. Then rest.\n\n- [ ] Ring the insurer 📅 2026-12-31\n\nBye');
});
