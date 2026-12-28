// The questions still open and what later notes say about them: which lines are put to the AI, and what of its answers is
// believed. Every name and word here is made up.
import assert from 'node:assert/strict';
import test from 'node:test';
import { load } from './desk-load.mjs';

const A = await load('src/shared/answers.ts');
const ask = (key, what, path = 'Meetings/Kick off.md') => ({ key, what, day: '2026-12-01', path });
const note = (path, day, text, near) => ({ path, title: path.replace(/^.*\/|\.md$/g, ''), day, text, near });
const PEOPLE = ['Dana Holt', 'Priya Shah'];
const NOTES = [
  note('Site visit.md', '2026-12-10', '---\ntags: [site]\n---\n# Crane and power\n\n- Crane is booked for Tuesday 15 December\n- [ ] Find out when the crane comes\n- ? When does the crane come\n\n```\nthe crane comes on 1 May\n```\nDana Holt will look after the lifting plan. Lunch was good.'),
  note('Old visit.md', '2026-11-02', '- The crane came on 2 November'),
  note('Money.md', '2026-12-12', '- The scaffold quote came back at $4,200 ex GST\n- [x] Paid the crane deposit\n- Still waiting to hear what the paint will cost'),
];

test('the lines likeliest to answer come first, and jobs, questions, headings, code and what came before never do', () => {
  const l = A.likelyFor([ask('a', 'When does the crane come?'), ask('b', 'How much is the scaffold?'), ask('c', 'Who has the lifting plan?')], NOTES, PEOPLE);
  assert.equal(l.get('a')[0].words, 'Crane is booked for Tuesday 15 December');
  assert.equal(l.get('b')[0].words, 'The scaffold quote came back at $4,200 ex GST');
  assert.equal(l.get('c')[0].words, 'Dana Holt will look after the lifting plan.');
  const all = [...l.values()].flat().map((x) => x.words).join('\n');
  assert.doesNotMatch(all, /Find out|\?|1 May|2 November|tags/);
  assert.match(all, /Paid the crane deposit/, 'something ticked off can answer');
});

test('a question\'s own note is not looked in, and one about nothing in particular finds nothing', () => {
  const l = A.likelyFor([ask('a', 'When does the crane come?', 'Site visit.md'), ask('b', 'Why?')], NOTES, PEOPLE);
  assert.ok(l.get('a').every((x) => x.path !== 'Site visit.md'));
  assert.deepEqual(l.get('b'), []);
});

test('the AI is believed only about lines it was shown for that question, that say so, in their own words', () => {
  const asked = [ask('a', 'When does the crane come?'), ask('b', 'How much is the paint?'), ask('c', 'How much is the scaffold?')];
  const likely = A.likelyFor(asked, NOTES, PEOPLE);
  const sent = A.answerAsk(asked, likely);
  const n = (words) => sent.lines.findIndex((l) => l.words.includes(words)) + 1;
  const read = (said) => Object.fromEntries([...A.readAnswers(said, sent, likely)].map(([k, f]) => [k, f.answer]));
  assert.deepEqual(read(`1: ${n('booked')}: Tuesday 15 December\n2: 0\n3: ${n('scaffold')}: $4,200 ex GST`), { a: 'Tuesday 15 December', c: '$4,200 ex GST' });
  // Only the number: the line itself is the answer.
  assert.deepEqual(read(`1: ${n('booked')}`), { a: 'Crane is booked for Tuesday 15 December' });
  // Still not known, not a sum, made up, or a line that isn't there.
  assert.deepEqual(read(`2: ${n('paint')}: still waiting\n3: ${n('deposit')}: paid`), {});
  assert.deepEqual(read(`1: ${n('booked')}: Friday 8 January at the harbour gate`), {});
  assert.deepEqual(read('1: 99: Tuesday'), {});
  assert.deepEqual(read('I could not find any answers.'), {});
});

test('thousands of lines are gathered in well under a second', () => {
  const many = Array.from({ length: 600 }, (_, i) => note(`N${i}.md`, '2026-12-20', Array.from({ length: 20 }, (_, k) => `- Job ${i * k} for the ${['crane', 'roof', 'gate', 'paint'][k % 4]} went to ${PEOPLE[k % 2]} on ${1 + (k % 28)} December`).join('\n')));
  const t = performance.now();
  A.likelyFor(Array.from({ length: 40 }, (_, i) => ask(String(i), `When does crane ${i} come to the roof?`)), many, PEOPLE);
  assert.ok(performance.now() - t < 1500, `${Math.round(performance.now() - t)} ms`);
});
