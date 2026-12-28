import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './desk-load.mjs';

const M = await load('src/shared/mould/index.ts');
const F = await load('src/shared/facts-said.ts');
const on = { today: '2026-12-29', taken: () => false, projects: 'Projects' };
const LUMP = `the winter night. it should be at the warehouse because the shop only fits 40

need: tables (tom has 6, need 11), heaters. licence!!! that takes 10 business days. it opens at 6.30 p.m. on 12 june

money - last year cost us 3,150. this year charge 35 not 30

- ring rosa about soup
  - she did 14 a head
- licence form
- [x] ask tom about heaters
`;
const draft = (t = LUMP) => M.startDraft('Notes/Winter.md', t);
const say = (o, d = draft(), asked = '') => M.readSteps(JSON.stringify(o), d, on, asked);

test('every sentence, point and table has a number, and nothing is without one', () => {
  const bits = M.bitsOf(draft().page);
  assert.deepEqual(bits.map((b) => b.n), bits.map((_, i) => i + 1));
  assert.equal(bits[0].lines[0], 'the winter night.');
  assert.ok(bits.some((b) => b.lines[0] === 'licence!!!'), 'a sentence ends without a capital after it');
  assert.ok(bits.some((b) => /6\.30 p\.m\. on 12 june$/.test(b.lines[0])), 'a time is not the end of one');
  assert.deepEqual(bits.find((b) => b.kind === 'item').lines, ['- ring rosa about soup', '  - she did 14 a head'], 'a point keeps what is under it');
  const words = (t) => t.match(/[\p{L}\p{N}]+/gu).sort().join(' ');
  assert.equal(words(bits.flatMap((b) => b.lines).join('\n')), words(LUMP));
});

test('a lump of words is put under headings by number, and not one is lost', () => {
  const told = say({ say: 'Sorted.', steps: [{ op: 'sort', into: [{ title: 'What it costs', take: [8, 7] }, { title: 'To do', take: [9, 10, 11], as: 'tasks' }] }] });
  const text = M.draftText(told.draft);
  assert.match(text, /## What it costs\n\nmoney - last year cost us 3,150\. this year charge 35 not 30\n/, 'two sentences of one line stay in their order');
  assert.match(text, /## To do\n\n- \[ \] ring rosa about soup\n {2}- she did 14 a head\n- \[ \] licence form\n- \[x\] ask tom about heaters\n/);
  assert.ok(text.indexOf('the winter night.') < text.indexOf('## What it costs'), 'what nobody took stays at the top');
  assert.deepEqual(M.lostFrom(told.draft), []);
  assert.equal(told.say, 'Sorted.');
});

test('the same words are found again on a page somebody has written in since', () => {
  const step = say({ say: '', steps: [{ op: 'sort', into: [{ title: 'Money', take: [7, 8] }] }] }).steps[0];
  const later = M.take(draft(`A line of my own. And another.\n\n${LUMP}`), step, on);
  assert.match(M.draftText(later), /## Money\n\nmoney - last year cost us 3,150\. this year charge 35 not 30/);
  assert.match(M.draftText(later), /A line of my own\. And another\./);
});

test('a heading left with nothing goes; a name nothing else says stays over its words', () => {
  const people = '# Hiring\n\n## Ana Reyes\n\nSix years.\n\n## Costs\n\nWages are 80k.\n';
  const told = say({ steps: [{ op: 'sort', into: [{ title: 'Who came in', take: [1] }, { title: 'What it costs', take: [2] }] }] }, draft(people));
  const text = M.draftText(told.draft);
  assert.match(text, /## Who came in\n\n### Ana Reyes\n\nSix years\./);
  assert.doesNotMatch(text, /## Costs/);
});

test('a bold line that names what was sorted goes with it, or becomes its heading', () => {
  const told = say({ steps: [{ op: 'sort', into: [{ title: 'Impact', take: [4] }, { title: 'Times', take: [2] }] }] }, draft('**What happened**\n09:12 first call\n**Impact**\n54 minutes no cards\n'));
  assert.equal(M.draftText(told.draft).trim(), '## Impact\n\n54 minutes no cards\n\n## Times\n\n**What happened**\n09:12 first call');
});

test('new words can take the place of old ones, which go to the bin as they were', () => {
  const told = say({ steps: [{ op: 'new', title: 'Costs', text: '| Year | Cost |\n| --- | --- |\n| Last | 3,150 |', before: 'first', instead: [7] }, { op: 'new', title: 'Still to do', text: '- [ ] Ring Rosa about the soup [9]', before: 'first' }] });
  const text = M.draftText(told.draft);
  assert.doesNotMatch(text, /last year cost us/);
  assert.match(text, /this year charge 35/);
  assert.ok(text.indexOf('## Costs') < text.indexOf('## Still to do'), 'two put first stand in the order they were given');
  assert.doesNotMatch(text, /\[9\]/, 'the numbers it was given are not words of the page');
  assert.match(M.jobOf(told.draft).bin[0].text, /money - last year cost us 3,150\./);
  assert.deepEqual(M.lostFrom(told.draft), []);
});

test('a day, a month or a name the page does not hold is not written', () => {
  const page = 'Tills down, Saturday 5 December. tom looked and the dns was not answering. Due 2027-02-03.';
  assert.deepEqual(F.strangers('On a Tuesday morning the tills went down.', page), ['Tuesday']);
  assert.deepEqual(F.strangers('It was fixed in March by Tom.', page), ['March']);
  assert.deepEqual(F.strangers('It was fixed by Marcus.', page), ['Marcus']);
  assert.deepEqual(F.strangers('- [ ] Send Tom the list. It may take a day, on Wednesday 3 February.', page), []);
  const told = say({ say: 'Written up.', steps: [{ op: 'new', title: 'Summary', text: 'It is on a Friday.', before: null }] });
  assert.equal(told.steps.length, 0);
  assert.match(told.why[0], /Friday/);
  assert.equal(told.say, 'What it wanted to do couldn’t be done on this page, so nothing was changed.');
});

test('told why, it is asked once more, and the better answer is taken', async () => {
  const asked = [];
  const answers = ['{"say":"Done.","steps":[{"op":"heads","id":"top"}]}', '{"say":"Sorted.","steps":[{"op":"sort","into":[{"title":"Money","take":[7,8]}]}]}'];
  const got = await M.askSteps(async (more) => (asked.push(more), { text: answers[asked.length - 1] }), draft(), on, 'Fix the headings');
  assert.equal(asked.length, 2);
  assert.match(asked[1], /no lines in bold/);
  assert.equal(got.told.say, 'Sorted.');
  const once = await M.askSteps(async () => ({ text: answers[1] }), draft(), on, '');
  assert.equal(once.told.steps.length, 1);
  assert.equal(await M.askSteps(async () => ({ text: 'no idea' }), draft(), on, ''), null);
});
