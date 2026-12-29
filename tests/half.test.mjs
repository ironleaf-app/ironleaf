// node --test tests/half.test.mjs — the half-finished pile: where a note was left, what it waits for, and what came since.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const H = await load('src/shared/half.ts');
const at = (text, more = {}) => H.stoppedAt({ path: 'a.md', title: 'a', text, ...more });
const TOP = '# Seating\n\nThe front room takes the long bench and six round tables along the wall.\n\n';

test('a sentence that stops half way is where somebody stopped', () => {
  const s = at(`${TOP}The lane side is narrower, so the tables there will be\n`);
  assert.deepEqual([s.line, s.how, s.words], [4, 'cut', 'The lane side is narrower, so the tables there will be']);
  assert.equal(at(`${TOP}We could seat more outside, but only if the\n\n## Chairs\n\nThe chairs are ash and stack in fours.\n`).line, 4, 'also in the middle of the note');
  assert.equal(at(`${TOP}- Long bench\n- Round tables\n- \n`).how, 'left', 'a list begun and left');
  assert.equal(at(`${TOP}The sign is oak and hangs from the beam. The electrician says the cable for the light can go\n`).how, 'cut', 'the sentence before it was ended, this one was not');
  assert.equal(at(`${TOP}The sign is oak and hangs from the beam. Ola has the drawings\n`), null, 'a few words without a stop are only that');
  assert.equal(at(`${TOP}Finish this when the bench is in.\n`).how, 'left');
});

test('a short note, a letter, a list and a whole note are not half finished', () => {
  for (const text of [
    '# Milk\n\nOat and full cream\n',
    `${TOP}The lane side is narrower, so the tables there are square.\n`,
    '# Note\n\nHi Ola,\n\nThe bench goes in on Monday and the lane is shut until nine that morning.\n\nThanks,\n\nSam\n',
    `${TOP}- Me: the list and whatever falls between\n`,
    `${TOP}Leave the chairs where they are\n`,
    `${TOP}The front is as ready as it will ever be\n`,
    `${TOP}Things to bring:\n\n- Tape\n- Chalk\n`,
    `${TOP}- Bench\n- Tables\n- Chairs from the store\n`,
    `${TOP}\`\`\`\nfor the\n\`\`\`\n`,
    `${TOP}| a | b the |\n| - | - |\n`,
    `${TOP}The setting itself is one line, once the box is in:\n\n\`\`\`\nseats = 4\n\`\`\`\n`,
    '# Weekly\n\n## News\n\nThe bench is in and the lane is open again.\n\n## Puzzle\n\nFind the six words about bread in it.\n\n## Answers\n\n<!-- drawn by the page -->\n',
    `${TOP}**Owner:** whoever we agree on with the\n`,
  ]) assert.equal(at(text), null, text);
});

test('a last part that is only a heading was left; one set out by a template was not', () => {
  const two = '# Fit-out\n\n## Bench\n\nThe bench comes in three parts and goes through the lane door.\n\n## Floor\n\nThe floor is laid after the ramp, oak or tile.\n\n## Costs\n';
  const s = at(two);
  assert.deepEqual([s.how, s.part, s.line], ['empty', 'Costs', 10]);
  assert.equal(at(two, { set: true }), null);
  assert.equal(at('# Fit-out\n\n## Bench\n\nThe bench comes in three parts and goes through the narrow lane door.\n\n## Costs\n'), null, 'one part filled is only a beginning');
});

test('what it waits for is what it says, a job that would find it out, an unanswered question, or a figure', () => {
  assert.equal(at(`${TOP}We are waiting for the oven measurements from Ola. Then the tables will be\n`).waits.words, 'the oven measurements from Ola');
  assert.equal(H.waitsWords(at(`${TOP}The rest can be set out once the council answers. So far it is\n`).waits), 'Seems to be waiting until the council answers');
  assert.equal(H.waitsWords(at(`${TOP}We need to know whether the ramp stays. The lane side will be\n`).waits), 'Seems to be waiting to know whether the ramp stays');
  assert.equal(at('# Links\n\nThe shed plans and the two lists are here for whoever takes it over next year.\n\n- https://example.com/plans.pdf\n'), null);
  assert.equal(H.lastSentence('The bench is in. We are ready for the'), 'We are ready for the');
  const job = at(`${TOP}- [ ] Ask Ola for the door width\n- [x] Get chalk\n\nThe widest table we can bring in is\n`).waits;
  assert.deepEqual([job.words, job.job.line], ['Ask Ola for the door width', 4]);
  assert.equal(at(`${TOP}Who holds the lane permit?\n\nWithout it the tables outside are\n`).waits.words, 'an answer to “Who holds the lane permit?”');
  assert.equal(at(`${TOP}With the two stools the whole budget is\n`).waits.words, 'a figure');
  assert.equal(at(`${TOP}The lane side is narrower, so the tables there will be\n`).waits, null, 'nothing says, so nothing is said');
});

test('what came since is a line with all of it in, not the asking again, and the same whichever note is read first', () => {
  const line = (words, day = '2026-12-20', path = `${day}.md`) => ({ path, title: path, line: 3, words, day });
  const waits = { words: 'the oven measurements from Ola' };
  const since = [line('Ola sent the oven measurements: 92 cm wide'), line('Ask Ola for the oven measurements', '2026-12-22'), line('Waiting for the oven measurements from Ola still', '2026-12-23'), line('Ola likes the oven', '2026-12-24')];
  assert.equal(H.cameSince(waits, since).words, 'Ola sent the oven measurements: 92 cm wide');
  assert.deepEqual(H.cameSince(waits, since.toReversed()), H.cameSince(waits, since));
  assert.equal(H.cameSince({ words: 'a figure' }, since), null);
  assert.equal(H.cameSince(null, since), null);
});
