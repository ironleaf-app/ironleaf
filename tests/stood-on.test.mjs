// node --test tests/stood-on.test.mjs — where an AI's line came from: the lines of yours it was shown that say the same,
// found from the words themselves, and nothing when there are none.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { load } from './desk-load.mjs';

const S = await load('src/shared/stood.ts');
const { lineMark } = await load('src/shared/line-source.ts');
const { StoodOn, creditAi } = await load('src/main/parts/stood.ts');
const { VaultIndex } = await load('src/main/indexer.ts');
const work = mkdtempSync(path.join(tmpdir(), 'nv-stood-'));
after(() => rmSync(work, { recursive: true, force: true }));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const on = (line, ...lines) => S.standsOn(line, lines.map((words) => ({ words }))).map((x) => x.words);

test('a line stands on the ones that say it, the nearest first, and on another only when it brings something more', () => {
  const quote = '- Mia agreed to $4,850 for the kitchen, floor included';
  const start = 'Kitchen starts 2027-01-12, Tom has the keys';
  assert.deepEqual(on('The kitchen is agreed at $4,850 with the floor.', 'Ring the tiler about grout', quote, start), [quote]);
  assert.deepEqual(on('The kitchen costs $4,850 and starts on Tuesday 12 January.', start, quote, 'Kitchen paint is grey').toSorted(), [quote, start]);
});

test('sounding alike is not enough', () => {
  assert.deepEqual(on('The kitchen will need a permit from the council.', 'Kitchen paint is grey', 'The council meets on Mondays'), []);
  assert.deepEqual(on('Ask Tom for 12 chairs.', 'Paid 12 dollars for parking'), []);
  assert.deepEqual(on('Thanks', 'Thanks for everything'), []);
});

test('a day, a time and a sum are the same however they are written, and what is in none of the lines is named', () => {
  assert.deepEqual(S.unsaid('Mia comes on 12 January at 9am with $4,500', ['mia, due 2027-01-12 09:00, 4.5k']), []);
  assert.deepEqual(S.unsaid('Mia comes on 12 January at 9am with $4,500', ['Mia comes on 12 Jan']), ['9am', '$4,500']);
  assert.deepEqual(S.unsaid('It opens tomorrow, two of them', ['It opens on Friday, 2 of them']), []);
  assert.deepEqual(S.unsaid('Ring Priya Shah about it', ['Priya wants a call']), []);
  assert.deepEqual(S.unsaid('Ring Priya Shah about it', ['Ring about it']), ['Priya Shah']);
});

test('the lines of an answer: numbered, in bars, in JSON, and with the chat’s own marks taken out', () => {
  const has = (answer, line) => S.saidLines(answer).has(lineMark(line));
  assert.ok(has('Here:\n3: The tiler comes on Tuesday', '- [ ] The tiler comes on Tuesday'));
  assert.ok(has('12 | The tiler comes on Tuesday | because', 'The tiler comes on Tuesday.'));
  assert.ok(has('{"path":"a.md","text":"# Shed\\n\\nThe tiler comes on Tuesday"}', 'The tiler comes on Tuesday'));
  assert.ok(has('The tiler comes on Tuesday [n3].', 'The tiler comes on Tuesday.[^1]'));
  assert.ok(!has('Yes.', 'Yes.'), 'a word or two is anybody’s');
});

const NOTES = {
  'Notes/Quote.md': '# Quote\n\n- Mia agreed to $4,850 for the kitchen, floor included\n- Grout is grey\n',
  'Notes/Plan.md': '# Plan\n\nKitchen starts 2027-01-12, Tom has the keys\n',
  'Notes/Letter.md': '# Letter\n\nHi Mia,\n',
};
let n = 0;
function app(files = NOTES) {
  const index = new VaultIndex();
  const host = { index, dataDir: path.join(work, String(++n)), libraryKey: () => 'k', root: () => '/v', log: assert.fail };
  const stood = new StoodOn(host);
  index.changed = (rel, was, now) => stood.written(rel, was, now);
  const put = (rel, text) => index.set(rel, text, ++n, text.length);
  for (const [rel, text] of Object.entries(files)) put(rel, text);
  return { index, stood, put, host };
}
const given = Object.values(NOTES).slice(0, 2).join('\n');

test('an AI’s line put into a note is known, with the lines it stands on, and they are found again after they move', async () => {
  const { stood, put, host } = app();
  stood.answered({ rules: 'Write plainly.', given: [given, 'Tell Mia where we are'], said: 'The kitchen is agreed at $4,850 with the floor.\nWork begins on 12 January and Tom has the keys.\nWe use a green flooring adhesive that dries overnight.' });
  put('Notes/Letter.md', `${NOTES['Notes/Letter.md']}\nThe kitchen is agreed at $4,850 with the floor.\n\nWork begins on 12 January and Tom has the keys.\n\nWe use a green flooring adhesive that dries overnight.\n\nMy own line about the kitchen floor, $4,850.\n`);
  await wait(60);
  const of = (words) => stood.of('Notes/Letter.md', [words]);
  assert.deepEqual((await of('The kitchen is agreed at $4,850 with the floor.')).on, [{ path: 'Notes/Quote.md', title: 'Quote', line: 2, words: '- Mia agreed to $4,850 for the kitchen, floor included' }]);
  assert.equal((await of('Work begins on 12 January and Tom has the keys.')).on[0].path, 'Notes/Plan.md');
  assert.deepEqual(await of('We use a green flooring adhesive that dries overnight.'), { of: 0, on: [], changed: [] }, 'it stands on nothing');
  assert.equal((await stood.in('Notes/Letter.md')).size, 3, 'your own line is not the AI’s');
  put('Notes/Quote.md', `# Quote\n\nNew at the top.\n\n${NOTES['Notes/Quote.md'].slice(9)}`);
  assert.equal((await of('The kitchen is agreed at $4,850 with the floor.')).on[0].line, 4);
  put('Notes/Quote.md', '# Quote\n\nMia agreed to nothing yet.\n');
  assert.deepEqual((await of('The kitchen is agreed at $4,850 with the floor.')).changed, [{ path: 'Notes/Quote.md', title: 'Quote' }]);
  await stood.renamed('Notes/Letter.md', 'Notes/To Mia.md');
  assert.equal((await stood.in('Notes/To Mia.md')).size, 3);
  // Marks only: none of the words are kept.
  assert.doesNotMatch(readFileSync(path.join(host.dataDir, 'story', 'k', 'stood.json'), 'utf8'), /kitchen|4,850|adhesive/i);
});

test('made from words it took the place of, or from what was asked: said as that', async () => {
  const { stood, put } = app({ 'Notes/A.md': '# A\n\nThe committee has resolved to defer the painting of the boat shed until 12 March owing to rain.\n' });
  stood.answered({ rules: '', given: ['Make it plainer: The committee has resolved to defer the painting of the boat shed until 12 March owing to rain.'], said: 'The boat shed gets painted after 12 March, because of rain.' });
  put('Notes/A.md', '# A\n\nThe boat shed gets painted after 12 March, because of rain.\n');
  stood.answered({ rules: '', given: ['Write a line saying the hall is booked for 40 people on Friday'], said: 'The hall is booked on Friday for 40 people.' });
  put('Notes/B.md', '# B\n\nThe hall is booked on Friday for 40 people.\n');
  await wait(60);
  assert.equal((await stood.of('Notes/A.md', ['The boat shed gets painted after 12 March, because of rain.'])).own, true);
  assert.equal((await stood.of('Notes/B.md', ['The hall is booked on Friday for 40 people.'])).given, true);
});

test('what it was shown and only said over again is yours, and another library’s answers are not this one’s', async () => {
  const { stood, put, host } = app();
  stood.answered({ rules: '', given: [given], said: 'Mia agreed to $4,850 for the kitchen, floor included' });
  put('Notes/Letter.md', 'Mia agreed to $4,850 for the kitchen, floor included\n');
  stood.answered({ rules: '', given: [given], said: 'Everything about the kitchen is agreed at $4,850.' });
  host.root = () => '/other';
  put('Notes/Other.md', 'Everything about the kitchen is agreed at $4,850.\n');
  await wait(60);
  assert.equal((await stood.in('Notes/Letter.md')).size, 0);
  assert.equal((await stood.in('Notes/Other.md')).size, 0);
});

test('with nothing kept, lines that say the same are looked for; a footnote is followed first', async () => {
  const { stood, put } = app();
  const far = await stood.of('Notes/Letter.md', ['The kitchen is agreed at $4,850 with the floor.']);
  assert.equal(far.found, true);
  assert.equal(far.on[0].path, 'Notes/Quote.md');
  const line = 'All of the kitchen has a price now.[^2]';
  put('Notes/Kept.md', `# Kept\n\n${line}\n\n[^2]: [[Notes/Quote|Quote]]: “Mia agreed to $4,850 for the kitchen”\n`);
  assert.deepEqual((await stood.of('Notes/Kept.md', [line])).on.map((o) => [o.path, o.line]), [['Notes/Quote.md', 2]]);
});

test('in a line’s story its words are the AI’s, though it was you who put them in', () => {
  const s = { since: 1, by: 'you', first: 'Mine about the shed roof', changes: [{ at: 2, by: 'you', was: 'Mine about the shed roof', kind: 'words' }, { at: 3, by: 'you', was: 'The AI said the shed roof leaks', kind: 'words' }] };
  const [told] = creditAi([s], ['Mine again about the roof'], new Map([[lineMark('The AI said the shed roof leaks'), {}]]));
  assert.deepEqual([told.by, ...told.changes.map((c) => c.by)], ['you', 'assistant', 'you']);
  // With no copy from before it, a line has no writer; the AI's own is still known.
  const old = { since: 9, before: true, first: 'The shed roof leaks by the door', changes: [] };
  const [its, not] = creditAi([old, { ...old, first: 'Somebody else said this one here' }], ['The shed roof leaks by the door', 'Somebody else said this one here'], new Map([[lineMark(old.first), { at: 4 }]]));
  assert.deepEqual([its.by, its.before, its.since, not.before], ['assistant', false, 4, true]);
});

test('in an answer, a paragraph nothing it was given says is told apart', () => {
  const notes = ['Mia agreed to $4,850 for the kitchen, floor included'];
  assert.deepEqual(S.fromNoNote('The kitchen is agreed at $4,850.[^1]\n\nKitchens like this usually take six weeks to fit, so allow for that.', notes), [lineMark('Kitchens like this usually take six weeks to fit, so allow for that.')]);
  assert.deepEqual(S.fromNoNote('Here is what I found:\n\n- Mia agreed on $4,850 for the kitchen and the floor\n\nWould you like me to tell Tom about all of this today?', notes), []);
  assert.deepEqual(S.fromNoNote('Here is who you need to chase from the whole of the waiting list today.\n\n- Mia agreed on $4,850 for the kitchen and the floor', notes), [], 'it leads in to a list, whatever it ends with');
  assert.deepEqual(S.fromNoNote('Mia agreed on $4,850 for the kitchen.\n\nYour notes don’t give a price for the oven or for having it fitted.', notes), [], 'what isn’t there');
  assert.equal(S.fromNoNote('Proof the dough in the fridge for twelve hours or so.\n\nBake it in a very hot oven with some steam until the crust sounds hollow.', notes), 'all');
  assert.deepEqual(S.fromNoNote('Done.', notes), []);
});
test('a line answered as "7| yes: the words" is known by its words', () => {
  assert.deepEqual([...S.saidLines('7| yes: The total is $4,850 with the floor in it').values()].at(-1), 'The total is $4,850 with the floor in it');
});
