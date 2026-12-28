// node --test tests/carry.test.mjs — a day that moved, carried through: days read and said again in the way they were
// written, what counts as a move, and which other lines say the same thing.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const C = await load('src/shared/carry/index.ts');
const T = '2026-12-29';

test('a day is read however it is written, and another is said the same way', () => {
  const ways = [
    ['Open on Fri 5 Feb.', 'Fri 12 Feb'],
    ['Open on Friday 5 February 2027', 'Friday 12 February 2027'],
    ['Open on Friday, 5th of February', 'Friday, 12th of February'],
    ['Open February 5th, 2027 at the hall', 'February 12th, 2027'],
    ['Open 5/2/2027', '12/2/2027'],
    ['Open 05/02', '12/02'],
    ['- [ ] Open 📅 2027-02-05', '2027-02-12'],
    ['Open 5 Feb. at noon', '12 Feb'],
  ];
  for (const [line, says] of ways) {
    const [d, ...more] = C.daysSaid(line, T);
    assert.equal(more.length, 0, line);
    assert.equal(d?.iso, '2027-02-05', line);
    assert.equal(C.sayLike(d.words, '2027-02-12', T).replace(/\.$/, ''), says, line);
  }
  // The first, the second, the third.
  assert.equal(C.sayLike('5th February', '2027-03-01', T), '1st March');
  // Said without a year, a day a year off would be read as another.
  assert.equal(C.sayLike('5 Feb', '2028-02-04', T), '4 Feb 2028');
  assert.equal(C.sayLike('Tues 2 Feb', '2027-02-04', T), 'Thu 4 Feb');
});

test('what is not a whole day is left alone', () => {
  for (const line of ['We are away 5–9 Feb', 'From 5 to 9 Feb', 'By Friday', 'The 5th', 'Version 5.2.2027', 'See `2027-02-05.log`', 'https://example.com/2027-02-05/x', 'Room 5/2A', '⏳ 2027-02-05', 'Call 5/2/3/4']) assert.deepEqual(C.daysSaid(line, T).map((d) => d.words), [], line);
  // A weekday that is not that day's is somebody's slip, not a day to carry.
  assert.deepEqual(C.daysSaid('Thursday 5 February 2027', T), []);
});

test('the same words with another day is a move; one that repeats, or was rewritten, is not', () => {
  const was = '# Hall\n\n- [ ] Pour the slab 📅 2027-02-05\n- [ ] Pay the hire 📅 2027-02-01 🔁 every month\nUpdated: 5 Feb\nThe roof is on by 9 Feb.\nDoors 3 Feb, floor 4 Feb\n';
  const is = was.replace('2027-02-05', '2027-02-12').replace('2027-02-01', '2027-03-01').replace('Updated: 5 Feb', 'Updated: 6 Feb').replace('The roof is on by 9 Feb', 'The roof and gutters are on by 11 Feb').replace('3 Feb, floor 4 Feb', '4 Feb, floor 5 Feb');
  assert.deepEqual(C.movedIn('Hall.md', was, is, T).map((m) => [m.words, m.from, m.to]), [['Pour the slab', '2027-02-05', '2027-02-12']]);
  // The mark may be put back at the end of the line when it is changed.
  assert.equal(C.movedIn('Hall.md', '- [ ] Lay it 📅 2027-02-05 🆔 slab ⏫', '- [ ] Lay it 🆔 slab ⏫ 📅 2027-02-12', T).length, 1);
  // A row in a project's list of dates is about what it says, not its other cells.
  assert.deepEqual(C.movedIn('Hall.md', '| 5 Feb 2027 | Doors hung | planned |', '| 12 Feb 2027 | Doors hung | planned |', T).map((m) => m.words), ['Doors hung']);
  // Another line written above it, and a planned day added, change nothing.
  assert.deepEqual(C.movedIn('Hall.md', was, was.replace('- [ ] Pour', 'New words\n- [ ] Pour').replace('📅 2027-02-05', '⏳ 2027-01-04 📅 2027-02-05'), T), []);
});

test('a project’s own day is a move of the project', () => {
  const p = (due) => `---\ntype: project\nstatus: active\ndue: ${due}\n---\n# Harbour cafe\n\nWe open soon.\n`;
  const [m, ...more] = C.movedIn('Projects/Harbour cafe/Harbour cafe.md', p('2027-02-05'), p('2027-02-19'), T);
  assert.equal(more.length, 0);
  assert.deepEqual([m.kind, m.words, m.from, m.to], ['project', 'Harbour cafe', '2027-02-05', '2027-02-19']);
});

const moved = { path: 'Projects/Cafe/Cafe.md', words: 'Slate floor laid', from: '2027-02-05', to: '2027-02-12', kind: 'line', line: '- [ ] Slate floor laid 📅 2027-02-12 🆔 slate' };
const note = (path, text, more = {}) => ({ path, title: path.split('/').pop().replace('.md', ''), text, ...more });

test('the lines that say the same thing are found, the rest are shown as maybe or not at all', () => {
  const { places } = C.carryOf(moved, [
    note('Projects/Cafe/Cafe.md', `${moved.line}\n- [ ] Clean up 📅 2027-02-05\n- [x] Slate floor laid out on paper 5 Feb\n`),
    note('Projects/Cafe/Letter.md', 'The slate floor is laid on Friday 5 February, then the counter goes in.\n', { near: true }),
    note('Meetings/2026-12-01 Site.md', 'Slate floor laid by 5 Feb, said the builder.\n- [ ] Tell them the slate floor is laid 5 Feb\n', { day: '2026-12-01' }),
    note('Family/Birthday.md', 'Party on 5 Feb. Floor cushions.\n'),
    note('Other/Shed.md', 'The timber floor is laid on 5 Feb.\n'),
  ], T);
  assert.deepEqual(places.map((p) => [p.title, p.why, p.says]), [
    ['2026-12-01 Site', 'same', '12 Feb'],
    ['Letter', 'same', 'Friday 12 February'],
    ['Cafe', 'maybe', '2027-02-12'],
    ['Shed', 'maybe', '12 Feb'],
    ['2026-12-01 Site', 'record', '12 Feb'],
  ]);
});

test('one word that is the whole of it is enough when both say it is finished', () => {
  const fit = { path: 'P/Cafe.md', words: 'Fit-out finished', from: '2027-02-05', to: '2027-02-12', kind: 'line' };
  const { places } = C.carryOf(fit, [note('Rota.md', 'Tom starts the day after the fit-out is finished (5/2).\n- [ ] Tell Tom the fit-out is finished 📅 2027-02-05\n- [ ] Buy the aprons 📅 2027-02-05\nThe fit of the aprons is out by 5 Feb\n')], T);
  assert.deepEqual(places.map((p) => [p.why, p.line, p.says]), [['same', 0, '12/2'], ['same', 1, '2027-02-12']]);
});

test('what waits on it moves too, and what waits on that, off the weekend; one with days to spare stays', () => {
  const { places } = C.carryOf(moved, [note('Projects/Cafe/Cafe.md', `${moved.line}\n- [ ] Bring in the counter ⛔ slate 🆔 counter 📅 2027-02-09\n- [ ] Fit the sink ⛔ counter 📅 2027-02-12\n- [ ] Open ⛔ slate 📅 2027-03-19\n- [ ] Seal it ⛔ slate 📅 2027-02-05\n`)], T);
  assert.deepEqual(places.map((p) => [p.why, /\] (.*?) ⛔/.exec(p.text)[1], p.day]), [
    ['after', 'Seal it', '2027-02-12'],
    ['after', 'Bring in the counter', '2027-02-16'],
    ['after', 'Fit the sink', '2027-02-19'],
  ]);
});

test('the lines are changed where they still say it, moved or not, and it goes back to the letter', () => {
  const text = 'One\r\nSlate floor 5 Feb, then again 5 Feb\r\nThree\r\n';
  const { places } = C.carryOf(moved, [note('A.md', text, { near: true })], T);
  const changes = C.changesOf(places);
  assert.equal(changes.length, 1);
  const since = `New first line\r\n${text}`;
  const put = C.putChanges(since, changes);
  assert.equal(put.text, 'New first line\r\nOne\r\nSlate floor 12 Feb, then again 12 Feb\r\nThree\r\n');
  const back = C.putChanges(put.text, put.did.map((c) => ({ ...c, text: c.next, next: c.text })));
  assert.equal(back.text, since);
  assert.equal(C.putChanges('Nothing of it\n', changes).did.length, 0);
});

test('ten thousand notes are looked through quickly', () => {
  const notes = Array.from({ length: 10000 }, (_, i) => note(`N/${i}.md`, `# Note ${i}\n${'Words about the week and the work. '.repeat(40)}\nThe ${i % 50 ? 'gate' : 'slate floor'} is laid on ${1 + (i % 28)} Feb.\n`));
  const t = performance.now();
  const { places } = C.carryOf(moved, notes, T);
  assert.ok(places.length > 0);
  assert.ok(performance.now() - t < 900, `${Math.round(performance.now() - t)} ms`);
});
