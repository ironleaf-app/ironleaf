// node --test tests/inbox-kinds.test.mjs — what a caught thing is, where it came from and when (7.2). Made-up things.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const K = await load('src/shared/inbox-kinds.ts');
const I = await load('src/shared/inbox.ts');
const line = (text) => K.caughtAs(I.inboxLines(`## Captured\n\n${text}\n`)[0]);

test('a line: its words, its day, what it carries', () => {
  const words = line('- 4 Dec 2026 16:48 — The menu boards are back\n  One has a wrong price');
  assert.deepEqual([words.kind, words.name, words.more, words.day, words.time, words.from], ['words', 'The menu boards are back', 'One has a wrong price', '2026-12-04', '16:48', '']);
  const old = line('- 9:05 Ring the landlord');
  assert.deepEqual([old.name, old.day, old.time], ['Ring the landlord', undefined, '09:05'], 'a time alone does not say which day');
  const photo = line('- 8 Dec 2026 12:10 Which white?\n  ![[Attachments/Phone photo 2026-12-08 1210.jpg]]');
  assert.deepEqual([photo.kind, photo.from, photo.pictures.length], ['picture', 'From your phone', 1]);
  assert.equal(line('- 8 Dec 2026 12:10 Photo from your phone\n  ![[Phone photo 2026-12-08 1210.jpg]]').from, '', 'not said twice');
  const bare = line('- 8 Dec 2026 12:10\n  ![[tiles.png]]');
  assert.deepEqual([bare.name, bare.day, bare.time], ['A picture', '2026-12-08', '12:10'], 'a picture with nothing said');
  assert.equal(line('- 10 Dec 2026 08:12 What the blend needs\n  ![[Voice.webm]]').kind, 'voice');
});

test('a task: its day is a fact, not part of its words', () => {
  const t = line('- [ ] Ring the council about the tables — by 2026-12-14');
  assert.deepEqual([t.kind, t.name, t.due, t.day], ['task', 'Ring the council about the tables', '2026-12-14', undefined]);
});

test('a note or a file: an email from its sender, a page from its site, the rest by name', () => {
  const at = new Date(2026, 11, 9, 14, 24).getTime();
  const note = (words, props) => K.caughtAs({ id: 'Inbox/a.md', kind: 'note', path: 'Inbox/a.md', text: '', words, task: false, embeds: [], links: [] }, props, at);
  const mail = note('The awning — From Nell Carter', { type: 'email', email_from: 'Nell Carter <nell@example.com>' });
  assert.deepEqual([mail.kind, mail.name, mail.more, mail.from, mail.day, mail.time], ['email', 'The awning', '', 'From Nell Carter', '2026-12-09', '14:24']);
  const page = note('Pricing a hamper — Work back from the door', { source: 'https://www.example.com/a', clipped: '2026-12-05 20:41' });
  assert.deepEqual([page.kind, page.from, page.day, page.time], ['page', 'From example.com', '2026-12-05', '20:41']);
  assert.equal(note('A thought', {}).kind, 'note');
  const file = (path) => K.caughtAs({ id: path, kind: 'file', path, text: '', words: 'Price list', task: false, embeds: [path], links: [] }, {}, at);
  assert.deepEqual([file('Inbox/a.pdf').kind, file('Inbox/a.jpg').kind, file('Inbox/a.m4a').kind, file('Inbox/a.zip').kind], ['pdf', 'picture', 'voice', 'file']);
  assert.deepEqual(file('Inbox/a.pdf').files, [], 'a file does not carry itself');
});

test('what a note says, after its name and whom it is from', () => {
  const says = (text, name, from = '') => K.saysOf({ text }, { name, from });
  assert.equal(says('# The awning\n\nFrom Nell Carter\n\nHi, thanks for **Monday**.\n\n\n\nSee [[Harbour Street|the shop]].', 'The awning', 'From Nell Carter'), 'Hi, thanks for Monday.\n\nSee the shop.');
  assert.equal(says('Rent review falls in March. Ask early.', 'Rent review falls in March.'), 'Ask early.', 'a name taken from its first line is not said twice');
  assert.equal(says('# The awning\n\nFrom Nell Carter\n', 'The awning', 'From Nell Carter'), '');
  assert.equal(says('', 'Empty'), '');
  const mail = K.caughtAs({ id: 'Inbox/a.md', kind: 'note', path: 'Inbox/a.md', text: '# The awning\n\nFrom Nell Carter\n\nHi, thanks for Monday.', words: 'The awning — From Nell Carter', task: false, embeds: [], links: [] }, { type: 'email', email_from: 'Nell Carter <nell@example.com>' });
  assert.equal(mail.more, 'Hi, thanks for Monday.');
});

test('every kind is counted once', () => {
  const all = K.CAUGHT_GROUPS.flatMap((g) => g.of);
  assert.equal(new Set(all).size, all.length);
  assert.equal(all.length, 9);
});

test('oldest first, by the day each was caught', () => {
  const of = (id, kind, day, time) => [{ id, kind }, { day, time }];
  const all = [of('a', 'line', '2026-12-04', '16:48'), of('b', 'line'), of('c', 'line', '2026-12-09', '08:12'), of('d', 'line', undefined, '09:05'), of('n', 'note', '2026-12-05', '20:41'), of('f', 'file', '2026-12-09', '07:00')];
  const as = Object.fromEntries(all.map(([i, c]) => [i.id, c]));
  assert.deepEqual(K.inOrder(all.map(([i]) => i), as).map((i) => i.id), ['a', 'b', 'n', 'f', 'c', 'd'], 'what says no day stays with the line above it');
});

test('a line said better: only its words change', () => {
  const note = '# Inbox\n\n## Captured\n\n- 4 Dec 2026 16:48 — Menu bords for [[Harbour Street]]\n  ![[a.jpg]]\n- [ ] Ring council — by 2026-12-14\n- 8 Dec 2026 12:10\n  ![[tiles.png]]\n- 9 Dec 2026 10:00 Buy milk — 09:30\n\n## Done\n\n- Old\n';
  const [words, task, bare, tail] = I.inboxLines(note);
  assert.equal(K.wordsOfLine(words), 'Menu bords for [[Harbour Street]]', 'links stay as they are written');
  assert.equal(K.wordsOfLine(task), 'Ring council');
  assert.equal(K.wordsOfLine(bare), '');
  assert.equal(K.reworded(note, words, 'Menu boards for [[Harbour Street]]'), note.replace('bords', 'boards'));
  assert.equal(K.reworded(note, task, 'Ring the council'), note.replace('Ring council', 'Ring the council'), 'its day stays');
  assert.match(K.reworded(note, bare, 'Two tiles'), /- 8 Dec 2026 12:10 Two tiles\n {2}!\[\[tiles/);
  assert.match(K.reworded(note, tail, 'Buy oat milk'), /- 9 Dec 2026 10:00 Buy oat milk — 09:30/, 'a time at its end stays');
  assert.equal(K.reworded(note, words, '  '), null, 'never emptied');
  assert.equal(K.reworded('# Inbox\n', words, 'x'), null, 'gone');
});

test('why a note is thought of: its whole name, or only the words that were said', () => {
  const ctx = { projects: [], people: [], areas: [], notes: [{ title: 'Cold brew method', path: 'Notes/Cold brew method.md' }, { title: '2026-10-26 Roast check', path: 'Meetings/2026-10-26 Roast check.md' }], resolve: () => null };
  const why = (words) => I.suggestFiling({ words, text: words, links: [], task: false }, ctx).map((s) => [s.target.name, s.why]);
  assert.deepEqual(why('Write up the cold brew method'), [['Cold brew method', 'Names Cold brew method']]);
  assert.deepEqual(why('Is the cold brew ready for Saturday?'), [['Cold brew method', 'Says “cold brew”']]);
  assert.deepEqual(why('The drawer sticks when it is cold'), [], 'one ordinary word of a longer name points nowhere');
  assert.deepEqual(why('Ring them by 2026-12-14'), [], 'a year is not the start of a name');
});

test('a place needs evidence: the more of a name is said, the sooner it is offered', () => {
  const notes = ['Box trailer', 'Packaging', 'Harbour Packaging quote', 'A second key for the store', 'Photo library', '2026-12'].map((title) => ({ title, path: `Notes/${title}.md` }));
  const names = (words) => I.suggestFiling({ words, text: words, links: [], task: false }, { projects: [], people: [], areas: [], notes, resolve: () => null }).map((s) => s.target.name);
  assert.deepEqual(names('Harbour Packaging price list 2027'), ['Harbour Packaging quote', 'Packaging']);
  assert.deepEqual(names('Take out the box, the card and the ribbon'), []);
  assert.deepEqual(names('Look for a second-hand bench for the van'), []);
  assert.deepEqual(names('Photo from your phone'), []);
  assert.deepEqual(names('Ring the council by 2026-12-14'), [], 'a day in it is not the note of its month');
  assert.deepEqual(I.sharedTitleWords('Small jobs for the second week', 'Small batch, second roast'), [], 'everyday words tell nothing');
  for (const w of ['somebody', 'worth', 'second', 'friday', '2027']) assert.equal(I.saysWhat(w), false, w);
  assert.equal(I.saysWhat('hamper'), true);
});

test('someone on several projects points at their page, not at one of them', () => {
  const project = (name, people) => ({ path: `Projects/${name}.md`, name, people, tags: [], modified: 0 });
  const names = (projects) => I.suggestFiling({ words: 'Mia Tran wants twelve cups by ten', text: '', links: [], task: false }, { projects, people: [{ name: 'Mia Tran', path: 'People/Mia Tran.md', names: [] }], areas: [], notes: [], resolve: () => null }).map((s) => s.target.name);
  assert.deepEqual(names([project('Barista training days', ['Mia Tran']), project('Winter blend launch', ['Mia Tran']), project('Bakery partnership', ['Mia Tran'])]), ['Mia Tran']);
  assert.deepEqual(names([project('Barista training days', ['Mia Tran']), project('Winter blend launch', ['Leo Marsh'])]), ['Barista training days', 'Mia Tran'], 'on one only, it is that one');
});
