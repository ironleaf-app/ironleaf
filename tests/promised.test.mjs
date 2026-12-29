// node --test tests/promised.test.mjs — what somebody said they would do: found in their own letters, minutes and days,
// never in what others said or only might be, and gone once it is on a list or was done.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const P = await load('src/shared/promised.ts');
const KNOWN = ['Dana Reyes', 'Ola Finch', 'Sam Okoro'];
const ME = { me: 'Sam Okoro', known: KNOWN };
const DAY = '2026-06-02'; // a Tuesday
const note = (text, more = {}) => ({ path: 'Letters/Roof.md', title: 'Roof', text, day: DAY, is: 'letter', people: [], ...more });
const letter = (body) => note(`# Roof\n\nHi Dana,\n\n${body}\n\nThanks,\nSam`);
const got = (n) => P.promisesIn(n, ME).map((p) => [p.words, p.by, p.to]);

test('a promise in a letter is a thing to do, for whom, and by when', () => {
  for (const [said, words, by] of [
    ['I’ll send you the drawings on Friday.', 'Send Dana the drawings', '2026-06-05'],
    ["Thanks for that. I'll get back to you about the slates tomorrow.", 'Get back to Dana about the slates', '2026-06-03'],
    ['I will drop your ladder back by the end of the week.', 'Drop Dana’s ladder back', '2026-06-05'],
    ['Let me check with the council and get back to you.', 'Check with the council and get back to Dana', null],
    ['I’m going to order the flashing today, so we can start on time.', 'Order the flashing', '2026-06-02'],
    ['I can bring the samples by Thursday.', 'Bring the samples', '2026-06-04'],
    ['Let me check with the neighbours about Saturday and get back to you.', 'Check with the neighbours about Saturday and get back to Dana', null],
    ['I’ll send it on Friday.', 'Send it (Roof)', '2026-06-05'],
    ['I’ll ask them about Saturday.', 'Ask them about Saturday', null],
    ['The gutters are fine; I’ll confirm the colour with Ola next week.', 'Confirm the colour with Ola', '2026-06-12'],
  ]) assert.deepEqual(got(letter(said)), [[words, by, 'Dana Reyes']], said);
});

test('what only looks like one is left alone', () => {
  for (const said of ['If it rains I’ll cancel the skip.', 'I’ll see you on Friday.', 'I’ll be there at nine.', 'I can help with the slates.', 'Will I send the drawings on Friday?', 'You said you’ll send the drawings on Friday.', 'Dana will send the drawings.', 'I guess I’ll have to live with it.', '“I’ll send it on Friday,” they said.', 'I’ll have lunch at twelve.', 'I’ll let it go.', 'We’ll send the drawings.', 'I would send it.', '- [ ] I’ll send the drawings'])
    assert.deepEqual(got(letter(said)), [], said);
  assert.deepEqual(got(letter('Fine by me.\n\nOn Mon, 1 Jun 2026 at 9:02, Dana Reyes wrote:\nI’ll send the drawings on Friday.')), [], 'what they wrote before');
  assert.deepEqual(got(letter('> I’ll send the drawings on Friday.')), [], 'a quote');
});

test('in minutes only your own lines count, and "you" is whoever spoke last', () => {
  const m = note(`# Site\n\nDana: I’ll send the quote on Friday.\nMe: I’ll send you the plan tomorrow.\nOla: Can somebody ring the crane?\nSam: I’ll ring the crane on Thursday.\n`, { is: 'meeting', people: ['Dana Reyes', 'Ola Finch'] });
  assert.deepEqual(got(m), [['Send Dana the plan', '2026-06-03', 'Dana Reyes'], ['Ring the crane', '2026-06-04', null]]);
  assert.deepEqual(got(note('# Site\n\nI’ll order the slates on Monday.', { is: 'meeting', people: ['Dana Reyes'] })), [['Order the slates', '2026-06-08', 'Dana Reyes']]);
  assert.deepEqual(got(note('# Site\n\nThree more trials, then I will call it. I will share it once Wednesday is in it.', { is: 'meeting' })), [], 'nobody was told, and nothing says what');
});

test('a transcript’s lines belong to whoever its lines say', () => {
  const t = note('# Site\n\n> **1:36** *Tom Bradley:* Good, then I can ring the supplier tonight.\n> **1:52** *Me:* I’ll ring the glazier tonight.\n', { is: 'meeting' });
  assert.deepEqual(got(t), [['Ring the glazier', DAY, null]]);
});

test('on a day’s page only what somebody was told counts', () => {
  const d = note('Told Ola I’d bring the long ladder on Saturday.\nI’ll have to think about the fence.\nI’ll paint the fence on Sunday.', { is: 'day' });
  assert.deepEqual(got(d), [['Bring the long ladder', '2026-06-06', 'Ola Finch']]);
});

test('gone once it is on a list, was done, was put away, or is long past; said twice is one', () => {
  const a = letter('I’ll send you the drawings on Friday.');
  const left = (more = {}, notes = [a]) => P.promisesLeft(notes.flatMap((n) => P.promisesIn(n, ME)), notes, { today: '2026-06-06', tasks: [], ...more }).map((p) => p.words);
  assert.deepEqual(left(), ['Send Dana the drawings']);
  assert.deepEqual(left({ tasks: ['Send the drawings to Dana'] }), []);
  assert.deepEqual(left({ tasks: ['Send the drawings'] }), []);
  assert.deepEqual(left({ tasks: ['Order the drawings frame', 'Send Ola the slates'] }), ['Send Dana the drawings']);
  assert.deepEqual(left({ gone: new Set([P.promisesIn(a, ME)[0].key]) }), []);
  assert.deepEqual(left({ today: '2026-09-01' }), []);
  const sent = { ...letter('Here are the drawings, as promised.'), path: 'Letters/Roof 2.md', day: '2026-06-05' };
  assert.deepEqual(left({}, [a, sent]), []);
  const again = { ...letter('Sorry, I’ll send you those drawings on Monday.'), path: 'Letters/Roof 3.md', day: '2026-06-05' };
  assert.deepEqual(left({}, [a, again]), ['Send Dana those drawings']);
});
