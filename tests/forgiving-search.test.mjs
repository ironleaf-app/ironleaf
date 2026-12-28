// Search that forgives a slip of the finger, and commands found by saying what they do (9.0).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { Ranker } = await load('src/shared/ranking.ts');
const { nearName, findPlain } = await load('src/shared/plain-words.ts');
const { readLine } = await load('src/renderer/src/desk/line/intent.ts');
const { fuzzyFilter } = await load('src/renderer/src/lib/fuzzy.ts');

const ranker = () => {
  const r = new Ranker();
  const note = (path, content) => ({ path, title: path, content, tags: [], props: {}, headings: [], mtime: 0 });
  r.sync(1, [note('Roaster service', 'The roaster needs new bearings. Email the supplier.'), note('Winter blend', 'Colombia and Sidamo, roaster at 204'), note('Boasters', 'boaster')], () => []);
  return r;
};

test('a word with a slip in it is the word the notes have', () => {
  const r = ranker();
  for (const typed of ['rosater', 'roasetr', 'roster', 'roasterr', 'raoster']) assert.equal(r.near(typed), 'roaster', typed);
  assert.equal(r.near('suplier'), 'supplier');
  assert.equal(r.near('colombai'), 'colombia');
});
test('a word the notes have, a start of one, a short one or a stranger is left alone', () => {
  const r = ranker();
  for (const typed of ['roaster', 'roast', 'new', 'teh', 'kangaroo', '2048', 'q3']) assert.equal(r.near(typed), null, typed);
});
test('a name is found with a slip in it, and never by half of its words', () => {
  assert.ok(nearName('wintr blend', 'Winter blend tasting') > 0.5);
  assert.ok(nearName('harbor street', 'Open the Harbour Street cafe') > 0.5);
  assert.equal(nearName('winter tyres', 'Winter blend tasting'), 0);
  assert.deepEqual(fuzzyFilter(['Winter blend', 'Roast log', 'Tide times'], 'rosat log', (x) => x), ['Roast log']);
});

test('what belongs to the note comes first in its own toolbar, and half fits are left out', () => {
  const things = [{ name: 'Make everything bigger', keywords: 'zoom in larger' }, { name: 'Make the words bigger', keywords: 'size font larger', editor: true }, { name: 'Bigrams', keywords: '' }];
  assert.equal(findPlain('make it bigger', things, 8, (t) => !!t.editor)[0].name, 'Make the words bigger');
  assert.ok(!findPlain('make it bigger', things).some((t) => t.name === 'Bigrams'));
});

const now = new Date(2026, 11, 24, 9, 0);
const note = (title) => ({ path: `${title}.md`, title, folder: '', at: 0, aliases: [] });
const commands = [
  { id: 'bigger-words', name: 'Bigger words', words: 'size font larger' },
  { id: 'align-center', name: 'Centre', words: 'middle align text' },
  { id: 'text-colour', name: 'Text colour', words: 'colour words red' },
  { id: 'table', name: 'Table', words: 'insert rows columns' },
  { id: 'new-canvas', name: 'New canvas' },
];
const ctx = { notes: [note('Northside wholesale'), note('Roast log'), note('Winter blend tasting')], places: [{ id: 'tasks', name: 'Tasks' }, { id: 'meetings', name: 'Meetings' }], commands, tags: [], recent: [], now, canEdit: true, canAsk: true };
const first = (t) => readLine(t, ctx)[0];
test('a command is found by saying what it does', () => {
  assert.equal(first('make text bigger').command, 'bigger-words');
  assert.equal(first('change the colour of the words').command, 'text-colour');
  assert.equal(readLine('how do I centre this?', ctx)[1].command, 'align-center', 'asking still asks first');
  assert.equal(first('Buy milk tomorrow').kind, 'task');
  assert.equal(readLine('ring the plumber about the table', ctx)[0].kind, 'task');
});
test('a slip still opens the note or the page, and a name nobody has starts one', () => {
  assert.equal(first('rosat log').path, 'Roast log.md');
  assert.equal(first('northsied').path, 'Northside wholesale.md');
  assert.deepEqual([first('meetigns').kind, first('meetigns').place], ['go', 'meetings']);
  assert.notEqual(first('Garden plans').kind, 'open');
});
