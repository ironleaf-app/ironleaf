// node --test tests/note-shelf.test.mjs — what a list of notes is made of (src/shared/note-shelf.ts): how many stand in
// each folder, kind, tag and project, that a number is always what pressing it shows, the groups by when, what a note is
// joined to, and the picture and length a card shows. Made-up notes only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const S = await load('src/shared/note-shelf.ts');
const now = new Date(2026, 11, 10, 9, 41); // Thu 10 Dec 2026
const at = (month, day, h = 9) => new Date(2026, month - 1, day, h).getTime();
const note = (path, more = {}) => ({ path, title: path.split('/').pop().replace(/\.md$/, ''), snippet: '', kind: 'note', typeId: null, mtime: at(12, 1), ...more });

const rows = [
  note('Cafe/Fitout.md', { tags: ['cafe', 'Build'], mtime: at(12, 10, 8), project: { path: 'Projects/Harbour.md', name: 'Harbour' } }),
  note('Cafe/Menu.md', { tags: ['cafe'], mtime: at(12, 8) }),
  note('Cafe/Old/Lease.md', { mtime: at(9, 2) }),
  note('Roast/Log.md', { tags: ['Cafe'], typeId: 'doc', kind: 'doc', mtime: at(12, 3) }),
  note('Daily/2026-12-07.md', { kind: 'daily', mtime: at(12, 10) }),
  note('Loose.md', { mtime: at(11, 20) }),
];

test('each shelf says how many stand where, the biggest first; a tag is one tag however it is written', () => {
  assert.deepEqual(S.shelfSums(rows, 'folder'), [{ id: 'Cafe', n: 3 }, { id: 'Daily', n: 1 }, { id: 'Roast', n: 1 }]);
  assert.deepEqual(S.shelfSums(rows, 'tag'), [{ id: 'cafe', n: 3 }, { id: 'build', n: 1 }]);
  assert.deepEqual(S.shelfSums(rows, 'kind'), [{ id: 'note', n: 4 }, { id: 'daily', n: 1 }, { id: 'doc', n: 1 }]);
  assert.deepEqual(S.shelfSums(rows, 'project'), [{ id: 'Projects/Harbour.md', n: 1 }]);
  assert.deepEqual(S.shelfSums(rows.slice(0, 3), 'folder', S.NO_PICKS, 'Cafe'), [{ id: 'Old', n: 1 }], 'in a folder, the ones just inside it');
});

test('a number on a shelf is what pressing it shows', () => {
  const picks = { ...S.NO_PICKS, folder: ['Cafe'] };
  for (const shelf of ['kind', 'tag', 'project'])
    for (const { id, n } of S.shelfSums(rows, shelf, picks)) assert.equal(rows.filter((r) => S.fitsPicks(r, { ...picks, [shelf]: [id] })).length, n, `${shelf} ${id}`);
  // The shelf that is pressed keeps its own numbers, so a second one can be put on beside the first.
  assert.equal(S.shelfSums(rows, 'folder', picks).find((x) => x.id === 'Roast').n, 1);
  assert.equal(rows.filter((r) => S.fitsPicks(r, { ...picks, folder: ['Cafe', 'Roast'] })).length, 4);
  assert.deepEqual(S.shelfSums(rows, 'tag', { ...S.NO_PICKS, tag: ['gone'] }).at(-1), { id: 'gone', n: 0 }, 'what is chosen stays in sight');
});

test('by when: today, this week, last week, then months; a day’s note goes by its own day', () => {
  const sets = S.groupNotes(rows, 'when', { now });
  assert.deepEqual(sets.map((s) => [s.label, s.rows.map((r) => r.title)]), [
    ['Today', ['Fitout']],
    ['This week', ['Menu', '2026-12-07']],
    ['Last week', ['Log']],
    ['November', ['Loose']],
    ['September', ['Lease']],
  ]);
  assert.deepEqual(S.groupNotes([note('A.md', { mtime: new Date(2024, 3, 1).getTime() })], 'when', { now })[0].label, '2024');
  assert.equal(rows.filter((r) => S.changedThisWeek(r, now)).length, 3);
});

test('by folder the biggest first and the loose ones last; what is kept at the top leads', () => {
  const sets = S.groupNotes(rows, 'folder', { now, pinned: ['Roast/Log.md'] });
  assert.deepEqual(sets.map((s) => [s.id, s.rows.length]), [['kept', 1], ['Cafe', 3], ['Daily', 1], ['', 1]]);
  assert.deepEqual(S.groupNotes(rows, 'name', { now })[0].rows.map((r) => r.title), ['2026-12-07', 'Fitout', 'Lease', 'Log', 'Loose', 'Menu']);
});

test('what a note is joined to counts both ways, once for each note, and never itself', () => {
  const link = (path, ...to) => ({ path, links: to.map((target) => ({ target })), propLinks: [] });
  const all = [link('A.md', 'B', 'B', 'A', 'Gone'), link('B.md'), { ...link('C.md'), propLinks: [{ target: 'A' }] }, link('D.md')];
  const joined = S.joins(all, (t) => (all.some((n) => n.path === `${t}.md`) ? `${t}.md` : null));
  assert.deepEqual([...joined], [['A.md', { out: 1, back: 1 }], ['B.md', { out: 0, back: 1 }], ['C.md', { out: 1, back: 0 }]]);
});

test('a card’s picture is the first one that is a file here; a note’s length is words and minutes', () => {
  assert.equal(S.firstPicture('Words\n![[Photos/Front door.jpg|300]]\n![[Two.png]]'), 'Photos/Front door.jpg');
  assert.equal(S.firstPicture('![away](https://example.com/a.png) then ![here](<Plans/Bar%20top.png>)'), 'Plans/Bar top.png');
  assert.equal(S.firstPicture('![[Plan.pdf]] and [[Two.png]]'), null);
  assert.deepEqual(S.lengthOf('One two three.'), { words: 3, minutes: 1 });
  assert.equal(S.lengthOf('word '.repeat(690)).minutes, 3);
});

test('a folder of one kind of thing says which, and a mixed one or one of plain notes does not', () => {
  const goal = (n) => note(`Goals/${n}.md`, { typeId: 'goal', record: true });
  assert.equal(S.mostlyOf([goal(1), goal(2), goal(3)]), 'goal');
  assert.equal(S.mostlyOf([goal(1), goal(2), goal(3), goal(4), note('Goals/About.md')]), 'goal', 'one page about them does not change that');
  assert.equal(S.mostlyOf([goal(1), goal(2), note('Goals/About.md')]), null);
  assert.equal(S.mostlyOf([note('A.md'), note('B.md')]), null);
  assert.equal(S.mostlyOf([goal(1)]), null);
});
