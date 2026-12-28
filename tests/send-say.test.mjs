// What the note says while it is out, the words to go with the file, everyone's answers side by side, and the mark kinds
// as the note shows them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './desk-load.mjs';

const S = await load('src/shared/send-say.ts');
const { readNote } = await load('src/shared/send-note.ts');

const TODAY = '2026-12-10';
/** Nine in the morning wherever the test runs: the day it was sent is the day it was here. */
const SENT = new Date(2026, 11, 8, 9).toISOString();
const sent = (names, back = [], more = {}) => {
  const people = (names.length ? names : ['']).map((name, i) => ({ id: `p${i}`.padEnd(24, 'x'), name, file: `${name || 'All'}.html` }));
  return { v: 1, id: 'r'.repeat(24), note: 'Kitchen quote.md', title: 'Kitchen quote', sent: SENT, by: '2026-12-11', may: {}, gaps: {}, text: '', people, back: back.map(([name, answers]) => came(name, answers, people.find((p) => p.name === name)?.id ?? people[0].id)), ...more };
};
const came = (name, answers = {}, person = 'p') => ({ person, name, got: '', settled: [], answers: { id: '', to: '', name, at: '', gaps: {}, ticks: {}, words: {}, remarks: {}, ...answers } });

test('who has it is said in names, few of them, and told apart', () => {
  assert.deepEqual(S.sentSaid(sent(['Sam Whitlock']), TODAY), { sent: 'Sent to Sam on Tue 8 Dec, needed by Fri 11 Dec.', back: 'Not back yet.', late: false });
  const eight = ['Sam W', 'Priya N', 'Marcus B', 'Jo', 'Ana', 'Lu', 'Kit', 'Bo'];
  const r = sent(eight, [['Sam W'], ['Jo'], ['Bo']]);
  assert.equal(S.sentSaid(r, TODAY).sent, 'Sent to Sam, Priya and 6 others on Tue 8 Dec, needed by Fri 11 Dec.');
  assert.equal(S.sentSaid(r, TODAY).back, '3 are back.');
  assert.deepEqual(S.stillOut(r).map((p) => p.name), ['Priya N', 'Marcus B', 'Ana', 'Lu', 'Kit']);
  assert.equal(S.namesSaid(['Sam Whitlock', 'Sam Reid']), 'Sam Whitlock and Sam Reid', 'two Sams keep their last names');
  assert.equal(S.namesSaid(['Sam Whitlock', 'Priya Nair', 'Marcus Bell']), 'Sam, Priya and Marcus');
  assert.equal(S.sentSaid(sent([]), TODAY).sent, 'Sent to anyone with the file on Tue 8 Dec, needed by Fri 11 Dec.');
  assert.ok(S.isOut(sent([], [['Ana']])), 'one for anybody is out until waiting is called off');
});

test('a day gone by is said as late, and not once everyone is back', () => {
  const late = sent(['Sam', 'Jo'], [['Sam']], { by: '2026-12-09' });
  assert.deepEqual(S.sentSaid(late, TODAY), { sent: 'Sent to Sam and Jo on Tue 8 Dec, was needed by Wed 9 Dec.', back: 'Sam is back.', late: true });
  const done = sent(['Sam', 'Jo'], [['Sam'], ['Jo']], { by: '2026-12-09' });
  assert.equal(S.isOut(done), false);
  assert.deepEqual([S.sentSaid(done, TODAY).late, S.sentSaid(done, TODAY).back], [false, 'Both are back.']);
  assert.equal(S.isOut(sent(['Sam'], [], { stopped: '2026-12-10T09:00:00Z' })), false);
  assert.match(S.sentSaid(sent(['Sam'], [], { by: '2027-01-15' }), TODAY).sent, /Fri 15 Jan 2027/, 'another year says so');
});

test('a nudge goes to whoever is still out, and the e-mail says what to do', () => {
  assert.equal(S.nudgeFor(sent(['Sam Whitlock', 'Jo Ames'], [['Jo Ames']]), 'Rae Coulter', TODAY), 'Hi Sam, just a nudge about “Kitchen quote”: could you fill in the page I sent and send back the file it makes? It’s needed by Fri 11 Dec. Thank you, Rae');
  assert.match(S.nudgeFor(sent(['Sam', 'Jo'], [], { by: '2026-12-09' }), '', TODAY), /^Hello, just a nudge.*It was needed by Wed 9 Dec\. Thank you$/);
  const l = S.letterFor(sent(['Sam Whitlock']), 'Rae', TODAY, 'Sam Whitlock');
  assert.equal(l.subject, 'Kitchen quote: can you fill this in?');
  assert.match(l.body, /^Hi Sam,\n\n.*Save my answers.*by Fri 11 Dec\. .*\n\nThank you,\nRae$/s);
});

const LUNCH = 'Coming: [ number: how many ]\nYou will bring [ salad / bread / drinks ]\nYour mobile [ your number ]\n\n- [ ] Can stay to clean up';
const ids = (n) => n.gaps.map((g) => g.id);

test('side by side: a row a person, numbers added up, choices and ticks counted', () => {
  const note = readNote(LUNCH);
  const [many, bring, phone] = ids(note);
  const back = [
    came('Ana', { gaps: { [many]: '4', [bring]: 'salad', [phone]: '0400 111 222' }, ticks: { t4: true } }),
    came('Lu', { gaps: { [many]: '2', [bring]: 'bread', [phone]: '0400 333 444' }, ticks: { t4: false } }),
    came('Kit', { gaps: { [many]: '1', [bring]: 'salad' } }),
  ];
  assert.equal(S.shapeFor(note), 'people');
  const side = S.sideBySide(note, back, 'people');
  assert.deepEqual(side.rows, [
    ['Who', 'Coming', 'You will bring', 'Your mobile', 'Can stay to clean up'],
    ['Ana', '4', 'salad', '0400 111 222', 'Yes'],
    ['Lu', '2', 'bread', '0400 333 444', 'No'],
    ['Kit', '1', 'salad', '', 'No'],
    ['In all', '7', 'salad 2, bread 1', '', '1 of 3'],
  ]);
  const turned = S.sideBySide(note, back, 'questions');
  assert.deepEqual(turned.rows[0], ['Question', 'Ana', 'Lu', 'Kit', 'In all']);
  assert.deepEqual(turned.rows[1], ['Coming', '4', '2', '1', '7']);
  assert.equal(S.sideBySide(note, back.slice(0, 1), 'people').rows.length, 2, 'one person has nothing to add up');
});

test('prices are compared, then added up as money, and a phone number never is', () => {
  const note = readNote('| Job | Cost |\n| --- | --- |\n| Tap |  |\n\nMobile [ mobile ]');
  const [cost, mobile] = ids(note);
  const side = S.sideBySide(note, [came('A', { gaps: { [cost]: '$1,240.50', [mobile]: '0400111222' } }), came('B', { gaps: { [cost]: '$90', [mobile]: '0400333444' } })], 'people');
  assert.deepEqual(side.rows.at(-1), ['In all', '$90 to $1,240.50, together $1,330.50', '']);
});

test('the table written in a note is only words', () => {
  const table = S.sideTable({ rows: [['Who', 'Say'], ['Bad | [[Diary]] `x`', '<img src=x onerror=1> ![[Secret]] $=1+1$\nand | more'], ['In all', '3']], sums: 'row' });
  const lines = table.split('\n');
  assert.equal(lines.length, 4, 'a row a person, whatever was typed');
  for (const l of lines.slice(2)) assert.equal(l.replace(/\\\|/g, '').split('|').length, 4, l);
  assert.doesNotMatch(table, /(?<!\\)\[\[|(?<!\\)<img|(?<!\\)`/);
  assert.match(lines[3], /\*\*In all\*\* +\| \*\*3\*\*/);
});

test('answers to something else become a note that does nothing', () => {
  const a = came('Sam', { gaps: { g1: '=TODAY() [[Diary]]', g9: 'extra' }, ticks: { t4: true }, words: { l2: '# Big\n- [ ] do it' }, remarks: { l3: '%%x%% ok' } }).answers;
  const note = S.strangerNote('A [[title]]', 'Sam', a, { ask: [{ id: 'g1', label: 'Price <b>' }], ticks: [{ id: 't4', label: 'Water off' }] });
  assert.match(note, /didn’t send/);
  assert.match(note, /Water off:\*\* ticked/);
  assert.doesNotMatch(note, /(?<!\\)\[\[|(?<!\\)<b>|(?<!\\)%%|^- \[ \]|^# Big/m);
});
