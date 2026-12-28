// node --test tests/page-tree.test.mjs — pages under other pages: what a `parent:` names, what is above and under a note.
import assert from 'node:assert/strict';
import test from 'node:test';
import { load } from './desk-load.mjs';

const P = await load('src/shared/page-tree.ts');
const note = (path, parent, more = {}) => ({ path, title: path.split('/').pop().replace(/\.md$/, ''), props: { ...(parent === undefined ? {} : { parent }), ...more } });

test('a parent is read as a title, a link, a path or the first of a list', () => {
  assert.equal(P.parentNamed('Roadmap'), 'Roadmap');
  assert.equal(P.parentNamed('[[Work/Roadmap#Later|The plan]]'), 'Work/Roadmap');
  assert.equal(P.parentNamed('Work\\Roadmap.md'), 'Work/Roadmap');
  assert.equal(P.parentNamed(['', 'Roadmap', 'Other']), 'Roadmap');
  for (const nothing of [undefined, null, '', '  ', 7, []]) assert.equal(P.parentNamed(nothing), null);
});

test('the way up, topmost first; a circle and a note under itself stop', () => {
  const notes = [note('Coffee/Coffees.md'), note('Coffee/Winter blend.md', 'Coffees'), note('Coffee/Roast log.md', '[[Winter blend]]'), note('A.md', 'B'), note('B.md', 'A'), note('Me.md', 'Me')];
  assert.deepEqual(P.pagesAbove('Coffee/Roast log.md', notes).map((n) => n.title), ['Coffees', 'Winter blend']);
  assert.deepEqual(P.pagesAbove('A.md', notes).map((n) => n.title), ['B']);
  assert.deepEqual(P.pagesAbove('Me.md', notes), []);
  assert.deepEqual(P.pagesAbove('Coffee/Coffees.md', notes), []);
});

test('the same name in two folders: the one beside the page is meant', () => {
  const notes = [note('Old/Plan.md'), note('New/Plan.md'), note('New/Step.md', 'Plan'), note('Else/Step two.md', 'New/Plan')];
  assert.equal(P.pagesAbove('New/Step.md', notes)[0].path, 'New/Plan.md');
  assert.deepEqual(P.pagesUnder('New/Plan.md', notes).map((n) => n.path), ['New/Step.md', 'Else/Step two.md']);
  assert.deepEqual(P.pagesUnder('Old/Plan.md', notes), []);
});

test('pages keep the order they were given, then go by name; a locked note is never named', () => {
  const notes = [note('Book.md'), note('Ten.md', 'Book'), note('Nine 10.md', 'Book'), note('Nine 2.md', 'Book'), note('Last first.md', 'Book', { binder_order: 1 })];
  assert.deepEqual(P.pagesUnder('Book.md', notes).map((n) => n.title), ['Last first', 'Nine 2', 'Nine 10', 'Ten']);
});

test('the line that puts a page under another is its place, not a mention', () => {
  assert.equal(P.saysParent({ context: 'parent: Shop fit-out' }), true);
  assert.equal(P.saysParent({ context: 'parent: "[[Shop fit-out]]"', prop: 'Parent' }), true);
  assert.equal(P.saysParent({ context: '- Ask a parent: they know Shop fit-out' }), false);
  assert.equal(P.saysParent({ context: 'project: "[[Shop fit-out]]"', prop: 'project' }), false);
});
