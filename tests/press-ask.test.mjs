import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './desk-load.mjs';

const P = await load('src/shared/press/index.ts');
const B = await load('src/shared/brand-document.ts');
const F = await load('src/shared/facts-said.ts');
const story = (text, title = 'Note') => P.storyOf(B.brandContent({ title, text, path: `${title}.md`, kit: null, resolve: (x) => x, url: () => '' }));
const LUMP = `we need a new roof before winter. three people came out to look at it and all of them want twenty percent up front

09:12 first call, no connection
09:15 the second shop had the same
09:44 found the certificate had expired

tom has 6 tables and we need 11. mia wants music. we still need to decide who does the food

- ring rosa about the soup
- licence form
`;
const read = (o, s = story(LUMP), was = { kind: 'report', style: 'annual' }, choose = false, asked = '') => P.readSuggestion(JSON.stringify(o), s, was, choose, asked);

test('lines written one under another stay lines, and times down the side make a table', () => {
  const s = story(LUMP);
  const kinds = s.parts[0].blocks.map((b) => (b.k === 'figure' ? 'table' : b.k));
  assert.deepEqual(kinds, ['table', 'text', 'list']);
  const broken = 'A paragraph that an editor broke at its edge, so that every one of its lines is long\nbut the last of them, which is short, is one run of words and is set as one.';
  assert.equal(P.storyOf(B.brandContent({ title: 'x', text: `${broken}\n\n${broken}`, path: 'x.md', kit: null, resolve: (x) => x, url: () => '' })).parts[0].blocks.length, 1);
});

test('the short version is taken however it comes', () => {
  assert.deepEqual(read({ short: 'Three people came out. All want twenty percent up front.' }).recipe.short, ['Three people came out.', 'All want twenty percent up front.']);
  assert.deepEqual(read({ short: ['Three people came out.'] }).recipe.short, ['Three people came out.']);
});

test('the kind and the look somebody chose stay theirs unless they ask', () => {
  const a = { kind: 'brief', style: 'technical', title: 'A new roof before winter' };
  assert.equal(read(a).recipe.style, 'annual');
  assert.equal(read(a).recipe.kind, 'report');
  assert.equal(read(a, story(LUMP), { kind: 'report', style: 'annual' }, true).recipe.style, 'technical');
  assert.equal(read(a, story(LUMP), { kind: 'report', style: 'annual', title: 'Roof' }, false, 'Make it a brief').recipe.kind, 'brief');
});

test('a note with no headings is given some, in clean words, with nothing lost', () => {
  const s = story(LUMP);
  assert.equal(P.lumped(s), true);
  const got = read({ sections: [{ title: 'What we need', take: [2], as: 'bullets', points: ['Tom has 6 tables and we need 11.'] }, { title: 'To do', take: [5, 6], as: 'steps', points: ['Ring Rosa about the soup.', 'Fill in the licence form.'] }] }, s);
  const cut = P.sectioned(s, got.recipe.sections);
  assert.deepEqual(cut.parts.map((p) => p.title), ['What we need', 'To do', 'Also in the note']);
  const plan = P.planOf(s, P.kindOf('report'), P.cleanRecipe(got.recipe));
  const said = JSON.stringify(plan.parts.find((p) => p.title === 'What we need').blocks);
  assert.match(said, /Tom has 6 tables and we need 11\./);
  const own = P.planOf(s, P.kindOf('report'), { ...got.recipe, sections: got.recipe.sections.map((x) => ({ ...x, own: true })) });
  assert.match(JSON.stringify(own.parts.find((p) => p.title === 'What we need').blocks), /tom has 6 tables and we need 11\./);
  // The same pieces are found on a note somebody has written in since.
  const later = P.sectioned(story(`A new line at the top of it, written later on. ${LUMP}`), got.recipe.sections);
  assert.ok(later.parts.some((p) => p.title === 'What we need'));
});

test('what the note leaves open is not settled for it', () => {
  assert.equal(F.settles('Hire Ana now, and decide the rest by Friday', 'We need to decide by Friday. Mia wants Petra.'), true);
  assert.equal(F.settles('Ana Reyes: recommended, reference checked', 'We need to decide by Friday.'), true);
  assert.equal(F.settles('Choose between Petra and Joel by Friday', 'We need to decide by Friday.'), false);
  assert.equal(F.settles('Hire Ana now', 'We hire Ana now. Start her Monday.'), false);
  assert.equal(read({ title: 'Choose Rosa for the food' }), null);
});

test('metres are not millions, and a day inside a span is the note’s own', () => {
  const s = story('The ramp works from 0.8 to 2.1. We are away 14 to 22 Feb 2027, by car, and the walk on the second day is flat.\n\nIt takes two days.\n\nAsk about the cat.');
  assert.ok(read({ dek: 'The ramp can be used from 0.8 m to 2.1 m.' }, s));
  assert.ok(read({ dek: 'On 16 Feb the walk is flat.' }, s));
  assert.equal(read({ dek: 'On 25 Feb the walk is flat.' }, s), null);
});

test('sales, costs and what is left stand side by side, never on top of each other', () => {
  const kind = (t) => story(`## Numbers\n\n${t}`).parts.at(-1).blocks.find((b) => b.k === 'figure').spec.kind;
  assert.notEqual(kind('| Month | Sales | Costs | Profit |\n|---|---|---|---|\n| July | 81,200 | 66,900 | 14,300 |\n| August | 84,750 | 72,100 | 12,650 |\n| September | 91,400 | 80,300 | 11,100 |'), 'stacked');
  assert.equal(kind('| Month | Phone | Email | Counter |\n|---|---|---|---|\n| July | 81 | 66 | 14 |\n| August | 84 | 72 | 12 |\n| September | 91 | 80 | 11 |'), 'stacked');
  const nets = story('## Networks\n\n| Name | VLAN |\n|---|---|\n| Scanning | 20 |\n| Office | 30 |\n| Print | 40 |').parts.at(-1).blocks[0];
  assert.equal(nets.k, 'table', 'a VLAN is a name, not a size');
});
