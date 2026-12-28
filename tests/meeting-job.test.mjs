// node --test tests/meeting-job.test.mjs — what came of a meeting: every change rests on words really said, the email's
// lists are the note's own, one Keep makes all of it and one Undo takes all of it back.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-meeting-job-'));
let J, P;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/meeting-job.ts'))};\nexport * from ${JSON.stringify(path.join(root, 'src/shared/meeting-opening.ts'))};\nexport { parseProject, serializeProject, applyProjectEdit } from ${JSON.stringify(path.join(root, 'src/shared/project-file.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'mj.mjs'), format: 'esm' }, logLevel: 'silent' });
  J = await import(pathToFileURL(path.join(work, 'mj.mjs')).href);
  P = J;
});
after(() => rmSync(work, { recursive: true, force: true }));

const PATH = 'Projects/Harbour cafe/Harbour cafe.md';
const PAGE = `---
type: project
status: active
health: on track
progress: 62
due: 2027-02-12
---
# Harbour cafe

## What's next

- [ ] Choose the tiles — Mia Tran — due 2026-12-08
- [ ] Install the counter — Tom Bradley — by Thu 10 Dec
- [ ] Book the final inspection — Tom Bradley — due 2026-12-16

## Key dates

| When | What | Status |
|---|---|---|
| 14 Nov 2026 | Lease signed | done |
| 16 Jan 2027 | Fit-out finished | planned |
| 12 Feb 2027 | Opening day | planned |

## Risks

- **High** — Joinery runs late and pushes install week past Christmas
`;
const DATE = '2026-12-09';
const SAID = [
  'Right, the tiles are chosen, we went with the warm white in the end.',
  'The counter can’t go in tomorrow, so we’ve pushed it to Thursday the seventeenth.',
  'I will have the inspection booked by Friday.',
  'Honestly we’re about seventy per cent there I reckon.',
  'The electrician wants another two thousand dollars for the extra power points.',
  'Opening moves out a week, so that’s the nineteenth of February.',
  'I’m worried now, there’s no slack left before Christmas.',
];
const lines = () => SAID.map((text, i) => ({ text, at: i * 30, part: 0 }));
const facts = (over = {}) => {
  const project = P.parseProject(PAGE, PATH);
  const tasks = [
    { id: 'T1', path: PATH, line: 11, text: 'Choose the tiles — Mia Tran — due 2026-12-08', title: 'Choose the tiles', who: 'Mia Tran', due: '2026-12-08' },
    { id: 'T2', path: PATH, line: 12, text: 'Install the counter — Tom Bradley — by Thu 10 Dec', title: 'Install the counter', who: 'Tom Bradley', due: '2026-12-10' },
    { id: 'T3', path: PATH, line: 13, text: 'Book the final inspection — Tom Bradley — due 2026-12-16', title: 'Book the final inspection', who: 'Tom Bradley', due: '2026-12-16' },
  ];
  return { date: DATE, lines: lines(), tasks, dates: J.datesToAsk(project, DATE), project, given: [], shown: `${PAGE}\n${SAID.join('\n')}\n70 2000`, ...over };
};
const read = (reply, over) => J.readJobReply(reply, facts(over)).changes;

test('a task is finished only when somebody said so', () => {
  const done = (task, quote, over) => read({ tasks: [{ task, now: 'done', quote }] }, over);
  assert.deepEqual(done('T1', 'the tiles are chosen, we went with the warm white').map((c) => [c.kind, c.what, c.said.at]), [['done', 'Choose the tiles', 0]]);
  assert.deepEqual(done('T1', 'the tiles are all picked and paid for already'), [], 'words nobody said');
  assert.deepEqual(done('T3', 'I will have the inspection booked by Friday'), [], 'a promise is not done');
  assert.deepEqual(done('T9', 'the tiles are chosen, we went with the warm white'), [], 'a task that isn’t there');
  assert.deepEqual(done('T1', 'the tiles are chosen, we went with the warm white', { given: [{ what: 'Choose the tiles' }] }), [], 'handed out again at this meeting');
  const booked = 'I’ve booked the final inspection, it’s on the sixteenth.';
  const after = (what) => done('T3', booked, { lines: [{ text: booked, at: 0, part: 0 }], given: [{ what }] }).map((c) => c.what);
  assert.deepEqual(after('Ring the council before the final inspection'), ['Book the final inspection'], 'a new job about a finished one');
  assert.deepEqual(after('Book the final inspection again'), [], 'the same job, once more');
  assert.equal(J.saysDone('We still have to send the plans'), false);
  assert.equal(J.saysDone('Plans went out on Monday'), true);
  assert.equal(J.saysDone('The boards aren’t hung'), false);
  assert.equal(J.saysDone('That’s signed, I’ll send you a copy'), true, 'done, with something else to come');
  assert.equal(J.saysDone('I’ve booked the final inspection. The earliest is the fifth of February, not the thirtieth of January.'), true, 'the old day put beside the new one');
  assert.equal(J.saysDone('The inspection isn’t booked, not till the thirtieth'), false);
  assert.equal(J.saysDone('Not booked yet, not the sixteenth anyway'), false);
});

test('a day moves only to a day that was said', () => {
  const moved = (item, day, quote) => read({ [item.startsWith('D') ? 'dates' : 'tasks']: [{ [item.startsWith('D') ? 'date' : 'task']: item, now: 'moved', day, quote }] });
  assert.deepEqual(moved('T2', '2026-12-17', 'we’ve pushed it to Thursday the seventeenth').map((c) => [c.kind, c.from, c.to]), [['day', '2026-12-10', '2026-12-17']]);
  assert.deepEqual(moved('T2', '2026-12-22', 'we’ve pushed it to Thursday the seventeenth'), [], 'another day than the one said');
  assert.deepEqual(moved('T2', '2026-12-10', 'we’ve pushed it to Thursday the seventeenth'), [], 'the day it had');
  assert.deepEqual(moved('T2', '2026-11-17', 'we’ve pushed it to Thursday the seventeenth'), [], 'a day already gone');
  const open = facts().dates.find((d) => d.what === 'Opening day');
  assert.deepEqual(moved(open.id, '2027-02-19', 'Opening moves out a week, so that’s the nineteenth of February').map((c) => [c.kind, c.what, c.to]), [['date', 'Opening day', '2027-02-19']]);
  assert.ok(J.saysDay('push the counter back a week', '2026-12-17', '2026-12-10', DATE), 'how far it moved');
  assert.ok(!J.saysDay('push the counter back a week', '2026-12-24', '2026-12-10', DATE));
});

test('how it stands, how far along and what could go wrong', () => {
  assert.deepEqual(read({ health: { to: 'At risk', why: 'No slack is left before Christmas.', quote: 'there’s no slack left before Christmas' } }).map((c) => [c.kind, c.from, c.to, c.why]), [['health', 'on track', 'at risk', 'No slack is left before Christmas.']]);
  assert.deepEqual(read({ health: { to: 'on track', why: 'Fine', quote: 'there’s no slack left before Christmas' } }), [], 'where it stands already');
  assert.deepEqual(read({ health: { to: 'at risk', why: 'It feels late', quote: '' } }), [], 'nothing said to show it');
  assert.deepEqual(read({ progress: { to: '70', quote: 'we’re about seventy per cent there I reckon' } }).map((c) => [c.kind, c.from, c.to]), [['progress', '62', '70']]);
  assert.deepEqual(read({ progress: { to: '75', quote: 'we’re about seventy per cent there I reckon' } }), [], 'a number nobody said');
  assert.deepEqual(J.partsSaid('about sixty-five percent, no, 70% done'), [65, 70]);
  assert.deepEqual(J.partsSaid('we are halfway'), [50]);
  const risk = (what, quote) => read({ risks: [{ what, level: 'high', quote }] });
  assert.deepEqual(risk('Extra power points cost another $2000', 'The electrician wants another two thousand dollars').map((c) => [c.kind, c.to]), [['risk', 'high']]);
  assert.deepEqual(risk('Joinery runs late and pushes install week past Christmas', 'there’s no slack left before Christmas'), [], 'written already');
});

test('the update keeps only figures that were shown, and no numbered voices', () => {
  const r = J.readJobReply({ update: 'The tiles are chosen. The build is 4500 over.' }, facts());
  assert.deepEqual(r.changes.map((c) => [c.kind, c.to]), [['update', 'The tiles are chosen.']]);
  assert.equal(J.soundSentences('It adds $1,800. It adds $1,900.', 'another eighteen hundred dollars'), 'It adds $1,800.', 'an amount said in words');
  const said = (t) => [...J.numbersSaid(t)];
  assert.deepEqual(said('another eighteen hundred dollars'), ['1800']);
  assert.deepEqual(said('two and a half thousand, or one hundred and fifty'), ['2500', '150']);
  assert.deepEqual(said('forty-two hundred and then twenty two of them'), ['4200', '22']);
  assert.deepEqual(said('3.5 thousand for two, four at most'), ['3500', '2', '4']);
  assert.deepEqual(said('and a half of it'), []);
  assert.equal(J.soundSentences('It is on the 22nd. It is on the 24th.', 'the twenty-second of December'), 'It is on the 22nd.');
  assert.equal(J.readJobReply('sorry', facts()), null);
  assert.deepEqual(J.readJobReply({}, facts()), { changes: [] });
  assert.deepEqual(J.readJobReply({ tasks: 'x', dates: [null], health: [], risks: {} }, facts()).changes, []);
  assert.equal(J.updateFrom('The counter costs $4.50 more. It goes in on Friday. Then the rest.'), 'The counter costs $4.50 more. It goes in on Friday.');
});

test('a task the project had already, given out again, takes the new day and is still one task', () => {
  const tasks = [
    { id: 'T1', path: 'P.md', line: 4, text: 'Chase the racking quote — Marguerite Lau — due 2026-12-04', title: 'Chase the racking quote', who: 'Marguerite Lau', due: '2026-12-04' },
    { id: 'T2', path: 'P.md', line: 5, text: 'Order the pallets', title: 'Order the pallets', who: '', due: null },
  ];
  const given = [{ what: 'Chase the racking quote', who: 'Marguerite Lau', due: '2026-12-18' }, { what: 'Order the pallets', who: 'Dev P.', due: '2026-12-20' }, { what: 'Send round the sheet', who: 'Lee' }];
  const [one, ...rest] = J.givenAgain(given, tasks, []);
  assert.deepEqual([one.kind, one.what, one.from, one.to, one.task.line, rest.length], ['day', 'Chase the racking quote', '2026-12-04', '2026-12-18', 4, 0], 'somebody else’s is not the same task');
  assert.deepEqual(J.newToIt(given, tasks).map((a) => a.what), ['Order the pallets', 'Send round the sheet']);
  assert.deepEqual(J.givenAgain(given, tasks, [{ id: 'c1', kind: 'done', on: true, what: 'x', to: 'done', task: { path: 'P.md', line: 4, text: '' } }]), [], 'said about already');
  assert.deepEqual(J.givenAgain([{ ...given[0], due: '2026-12-04' }], tasks, []), [], 'the same day');
  const all = J.mergeJobReplies([{ changes: [{ id: 'c1', kind: 'update', on: true, what: '', to: 'x' }] }], (had) => J.givenAgain(given, tasks, had));
  assert.deepEqual(all.changes.map((c) => [c.id, c.kind]), [['c1', 'day'], ['c2', 'update']]);
});

test('the parts of a long meeting come back as one', () => {
  const said = { quote: 'x', at: 1, part: 0 };
  const c = (kind, over) => ({ id: 'c1', kind, on: true, what: '', to: '', said, ...over });
  const m = J.mergeJobReplies([
    { changes: [c('day', { task: { path: PATH, line: 1, text: '' }, what: 'A', to: '2026-12-17' }), c('update', { to: 'One.' })] },
    { changes: [c('done', { task: { path: PATH, line: 1, text: '' }, what: 'A', to: 'done' }), c('update', { to: 'Two.' })] },
    { changes: [c('day', { task: { path: PATH, line: 1, text: '' }, what: 'A', to: '2026-12-18' })] },
  ]);
  assert.deepEqual(m.changes.map((x) => [x.id, x.kind, x.to]), [['c1', 'done', 'done'], ['c2', 'update', 'Two.']]);
});

test('the project it is for, when the note doesn’t say', () => {
  const projects = [{ name: 'Open the Harbour Street cafe' }, { name: 'Winter blend launch' }, { name: 'Website' }];
  assert.equal(J.guessProject('Harbour Street planning', 'the cafe counter', projects)?.name, 'Open the Harbour Street cafe');
  assert.equal(J.guessProject('Monday catch-up', 'we should launch it soon, over winter maybe', projects), null, 'one stray word is not enough');
  assert.equal(J.guessProject('Catch-up', 'how is the winter blend launch going', projects)?.name, 'Winter blend launch');
  assert.equal(J.guessProject('Catch-up', '', []), null);
});

// What Claude Haiku 5.5 really answered for twelve made-up meetings (26 Dec 2026), and what became of it.
const spoken = (...text) => text.map((x, i) => ({ text: x, at: i * 10, part: 0 }));
const project = (health) => ({ name: 'Signs', health, risks: [], dates: [], next: [], updates: [] });
const open = (...titles) => titles.map((title, i) => ({ id: `T${i + 1}`, path: PATH, line: i, text: title, title, who: '', due: null }));
const asked = (reply, over) => J.readJobReply(reply, { date: DATE, lines: [], tasks: [], dates: [], project: project('on track'), given: [], shown: '', ...over });

test('an answer that quotes the written notes is held to what was said there', () => {
  const lines = spoken('Which Banksia. The school one’s gone, I sent it Friday night. The dentist I can’t do until I’ve been out and measured up.', 'Yeah it was. No, it’s good news. North aisle’s counted, cold room’s counted, both of them got finished on Tuesday night.', 'Fire report, nah, he’s nearly finished it, he reckons he’ll sign it Monday.');
  const tasks = open('Send the quote to Banksia Primary School', 'Count the north aisle', 'Get the fire report signed', 'Send the quote to Banksia Dental');
  const done = (task, quote) => asked({ tasks: [{ task, now: 'done', quote }] }, { lines, tasks }).changes;
  assert.deepEqual(done('T1', 'The school quote was sent on Friday night.').map((c) => c.said.quote), ['The school one’s gone, I sent it Friday night.']);
  assert.equal(done('T2', 'The north aisle and cold room were both counted and finished on Tuesday night').length, 1);
  assert.deepEqual(done('T3', 'The fire report is finished and signed'), [], 'put in kinder words than were said');
  assert.deepEqual(done('T4', 'The dentist quote was sent after being measured'), []);
});

test('the time it gave finds the line when its words are nobody’s', () => {
  const lines = spoken('The finance mob want forty-two and a half thousand up front, not thirty.', 'Since when?', 'Since they looked at our books.');
  const risk = (at) => asked({ risks: [{ what: 'The finance company wants more up front', level: 'high', at, quote: 'The finance company now wants $42,500 up front rather than $30,000, since it reviewed the books.' }] }, { lines }).changes.map((c) => c.said.at);
  assert.deepEqual(risk('0:00'), [0]);
  assert.deepEqual(risk('0:10'), [], 'that line is about something else');
  assert.deepEqual(risk(''), []);
  const taste = asked({ risks: [{ what: 'The timber will show every glass', level: 'low', quote: 'The finance mob want forty-two and a half thousand' }] }, { lines });
  assert.deepEqual(taste.changes, [], 'a small one isn’t worth a line');
});

test('“as well” is not “we’ll”, and last January is next January', () => {
  assert.equal(J.saysDone('The new labels are printed as well and most of them are up.'), true);
  assert.equal(J.saysDone('We’ll print the labels tonight.'), false);
  assert.equal(J.dayAhead('2026-01-22', '2026-12-10'), '2027-01-22');
  assert.equal(J.dayAhead('2026-12-08', '2026-12-10'), '2026-12-08', 'a day just gone stays gone');
  assert.equal(J.dayAhead('2027-02-05', '2026-12-10'), '2027-02-05');
});

test('a task called finished and taken back later is still open', () => {
  const lines = spoken('The tiles for the bathroom are in by the way, all of them, so that is that one off the list.', 'The floor is sanded, two coats, it is done.', 'Hang on, going back to the tiles, they are not all in, there is a whole box missing, so we can’t call that one done.', 'Is the floor not finished?');
  const tasks = open('Get the bathroom tiles in', 'Sand the floor and coat it');
  const { changes } = asked({ tasks: [{ task: 'T1', now: 'done', quote: 'The tiles for the bathroom are in by the way, all of them' }, { task: 'T2', now: 'done', quote: 'The floor is sanded, two coats, it is done.' }] }, { lines, tasks });
  assert.deepEqual(changes.map((c) => c.what), ['Sand the floor and coat it']);
});

test('the email never says a job is finished when the app says it isn’t', () => {
  const tasks = ['Get the bathroom tiles in'];
  assert.equal(J.notFinished('The bathroom tiles and floor are finished, and the health inspection has moved to 22 January. We open with forty seats.', tasks), 'The health inspection has moved to 22 January. We open with forty seats.');
  assert.equal(J.notFinished('The bathroom tiles and floor sanding are done. Progress is about 60 per cent.', tasks), 'Progress is about 60 per cent.');
  for (const right of ['The bathroom tiles are not all in, and a box is missing.', 'The floor is finished.', 'The chair order goes in this afternoon.']) assert.equal(J.notFinished(right, tasks), right);
  const lines = spoken('The tiles for the bathroom are in, all of them, that is done.', 'The floor is sanded, two coats, it is done.', 'Going back to the tiles, they are not all in, there is a box missing.');
  const { changes } = asked({ tasks: [{ task: 'T1', now: 'done', at: '0:00', quote: 'The tiles for the bathroom are in, all of them' }], update: 'The bathroom tiles are done. The floor is sanded.' }, { lines, tasks: open('Get the bathroom tiles in') });
  assert.deepEqual(changes.map((c) => [c.kind, c.to]), [['update', 'The floor is sanded.']]);
  assert.equal(J.notFinished('We have finished the floor, and the tile delivery is Friday.', ['Confirm the tile delivery']), 'We have finished the floor, and the tile delivery is Friday.', 'two things, one of them finished');
});

test('a quote keeps every sentence it copied, and a sum done right on said figures stands', () => {
  const lines = spoken('Knocked that over yesterday. They wanted a deposit, I put it on the card, it’s ours for the day.');
  assert.equal(J.whereSaid('Knocked that over yesterday. They wanted a deposit, I put it on the card, it’s ours for the day.', lines).quote, lines[0].text);
  const shown = 'They want forty-two and a half thousand up front, not thirty thousand.';
  assert.equal(J.soundSentences('They want $42,500, not $30,000, a shortfall of $12,500.', shown), 'They want $42,500, not $30,000, a shortfall of $12,500.');
  assert.equal(J.soundSentences('They want $42,500, not $30,000, a shortfall of $13,500.', shown), '');
  assert.equal(J.soundSentences('The shortfall is $12,500.', shown), '', 'with nothing beside it to work it out from');
});

test('booked for the sixteenth is booked, and the app’s own next Friday goes first', () => {
  const lines = spoken('And the electrician’s booked for the lights, he’s coming on the sixteenth.', 'I’ve still got to chase the racking quote, will do it by next Friday.', 'Book the crane? Not yet, they’re all booked out till the eighteenth.');
  const tasks = open('Book the electrician for the lights', 'Chase the racking quote', 'Book the crane');
  const move = (task, day, quote, given = []) => asked({ tasks: [{ task, now: 'moved', day, quote }] }, { lines, tasks, given }).changes.map((c) => [c.kind, c.to]);
  assert.deepEqual(move('T1', '2026-12-16', 'the electrician’s booked for the lights, he’s coming on the sixteenth'), [['done', 'done']]);
  const off = [...lines, { text: 'Oh, the electrician. He rang back, he can’t come, so that one isn’t booked any more.', at: 40, part: 0 }];
  assert.deepEqual(asked({ tasks: [{ task: 'T1', now: 'moved', day: '2026-12-16', quote: 'the electrician’s booked for the lights, he’s coming on the sixteenth' }] }, { lines: off, tasks }).changes.filter((c) => c.kind === 'done'), [], 'booked, and then not');
  assert.deepEqual(move('T2', '2026-12-11', 'will do it by next Friday', [{ what: 'Chase the racking quote', due: '2026-12-18' }]), [['day', '2026-12-18']]);
  assert.deepEqual(move('T3', '2026-12-18', 'Not yet, they’re all booked out till the eighteenth.'), [['day', '2026-12-18']]);
});

test('the Friday after is a week on, and a bare weekday is a near one', () => {
  const press = 'He can’t do this Friday, he’ll be here the Friday after.';
  assert.equal(J.weekdayAfter(press, '2026-12-11', DATE), '2026-12-18');
  assert.equal(J.weekdayAfter('They can’t come Monday. Earliest they can do is the Monday after.', null, DATE), '2026-12-21', 'from the coming Monday when it had no day');
  assert.equal(J.weekdayAfter('Okay the Saturday after that then, the second of January.', '2026-12-19', DATE), null, 'the date was said');
  assert.equal(J.weekdayAfter('I’ll ring him Friday after we talk.', '2026-12-11', DATE), null);
  assert.equal(J.saysDay('He’ll be here Friday.', '2026-12-25', '2026-12-11', DATE), false);
  assert.equal(J.saysDay('He’ll be here Friday.', '2026-12-18', '2026-12-11', DATE), true);
  assert.equal(J.saysDay('Friday the twenty-fifth.', '2026-12-25', '2026-12-11', DATE), true);
  assert.equal(J.saysDay('It’s not going to make Monday, sorry, I need until the end of the month.', '2026-12-31', '2026-12-14', DATE), true);
  const [t] = open('Service the press');
  const { changes } = asked({ tasks: [{ task: 'T1', now: 'moved', day: '2026-12-25', quote: press }] }, { lines: spoken(press), tasks: [{ ...t, due: '2026-12-11' }] });
  assert.deepEqual(changes.map((c) => c.to), ['2026-12-18']);
});

test('left where it is isn’t finished', () => {
  for (const words of ['The about page is fine where it is.', 'Leave the about page as it is.', 'The brochure is dropped, we are not doing it.', 'No rush on those.']) assert.equal(J.saysDone(words), false, words);
  for (const words of ['The about page is done, leave it where it is.', 'It’s ours for the day.', 'Programs are printed, they’re in my boot.', 'The tiles are in, as it turns out.', 'The school one’s gone, I sent it Friday night.']) assert.equal(J.saysDone(words), true, words);
});

test('a new day said a line later is found, for the thing the words name', () => {
  const lines = spoken('So there’s no way in the world the roof goes on before Christmas, mate.', 'Right. So when?', 'Fifteenth of January. I’ve pencilled the crew in for that, and I’d hold to it.');
  const [t] = open('Put up the scaffold');
  const roof = { id: 'D1', index: 0, what: 'New roof on', iso: '2026-12-23', when: '23 Dec 2026' };
  const read = (reply) => asked(reply, { lines, tasks: [{ ...t, due: '2026-12-14' }], dates: [roof] }).changes.map((c) => [c.kind, c.to, c.said.at]);
  assert.deepEqual(read({ dates: [{ date: 'D1', now: 'moved', day: '2027-01-15', at: '0:00', quote: 'there’s no way in the world the roof goes on before Christmas' }] }), [['date', '2027-01-15', 20]]);
  assert.deepEqual(read({ tasks: [{ task: 'T1', now: 'moved', day: '2027-01-15', at: '0:20', quote: 'I’ve pencilled the crew in for that, and I’d hold to it.' }] }), [], 'the crew’s day isn’t the scaffold’s');
  assert.deepEqual(read({ dates: [{ date: 'D1', now: 'moved', day: '2027-01-22', at: '0:00', quote: 'there’s no way in the world the roof goes on before Christmas' }] }), [], 'a day nobody said');
});

test('one line moves the thing it was about, and a day keeps its month', () => {
  const lines = spoken('The scaffold mob can’t come Monday.', 'There’s no way in the world the roof goes on before Christmas, mate.', 'So when?', 'Fifteenth of January. I’ve pencilled the crew in for that.', 'The boards and the sign both go up on the nineteenth.', 'Privacy page I haven’t started, I’ll get to it in the new year.', 'No, launch is still the first of March.');
  const roof = { id: 'D1', index: 0, what: 'New roof on', iso: '2026-12-23', when: '23 Dec 2026' };
  const tasks = open('Put up the scaffold', 'Hang the boards', 'Put up the sign', 'Write the privacy page').map((t) => ({ ...t, due: '2026-12-14' }));
  const read = (reply) => asked(reply, { lines, tasks, dates: [roof] }).changes.map((c) => [c.what, c.to]);
  const day = { now: 'moved', day: '2027-01-15', at: '0:30', quote: 'Fifteenth of January. I’ve pencilled the crew in for that.' };
  assert.deepEqual(read({ tasks: [{ task: 'T1', ...day }], dates: [{ date: 'D1', ...day }] }), [['New roof on', '2027-01-15']]);
  const both = { now: 'moved', day: '2026-12-19', at: '0:40', quote: 'The boards and the sign both go up on the nineteenth.' };
  assert.deepEqual(read({ tasks: [{ task: 'T2', ...both }, { task: 'T3', ...both }] }), [['Hang the boards', '2026-12-19'], ['Put up the sign', '2026-12-19']]);
  assert.deepEqual(read({ tasks: [{ task: 'T4', now: 'moved', day: '2027-01-01', at: '0:50', quote: 'Privacy page I haven’t started, I’ll get to it in the new year.' }] }), []);
  assert.equal(J.saysDay('launch is still the first of March', '2027-01-01', null, DATE), false);
  assert.equal(J.saysDay('launch is still the first of March', '2027-03-01', null, DATE), true);
});

test('two thirds is 67, however it was worked out', () => {
  const lines = spoken('Two thirds? About two thirds.');
  const far = (to) => asked({ progress: { to, quote: 'Two thirds? About two thirds.' } }, { lines }).changes.map((c) => c.to);
  assert.deepEqual([far('66'), far('66.7'), far(67), far('70')], [['67'], ['67'], ['67'], []]);
});

test('working on it today is no earlier day', () => {
  const [t] = open('Fix the calendar sync');
  const again = (had, due) => J.givenAgain([{ what: 'Fix the calendar sync', due }], [{ ...t, due: had }], [], DATE).map((c) => c.to);
  assert.deepEqual(again('2026-12-14', DATE), []);
  assert.deepEqual(again('2026-12-04', DATE), [DATE], 'a late one is wanted today');
  assert.deepEqual(again('2026-12-20', '2026-12-14'), ['2026-12-14'], 'asked for sooner');
});

test('a standing quoted from the wrong line is held to where somebody said it', () => {
  const lines = spoken('Two of the tenors are crook. That leaves me with one.', 'Will they be right by the twentieth?', 'One might. I’ll be honest, I’m really worried we’re not going to be ready.');
  const health = (to, over = lines) => asked({ health: { to, why: '', at: '0:00', quote: 'Two of the tenors are crook. That leaves me with one.' } }, { lines: over, project: project(to === 'on track' ? 'at risk' : 'on track') }).changes.map((c) => c.said.quote);
  assert.deepEqual(health('at risk'), ['I’ll be honest, I’m really worried we’re not going to be ready.']);
  assert.deepEqual(health('on track'), [], 'nobody said it is going well');
  assert.deepEqual(health('at risk', lines.slice(0, 2)), [], 'nobody said how it is going');
  assert.deepEqual(health('at risk', [...lines.slice(0, 2), { text: 'I’m not worried, we’re not behind.', at: 30, part: 0 }]), []);
});

test('a task given out in all but its little words is the one the project has', () => {
  const tasks = [{ title: 'Get the fixtures list from the league', who: '' }, { title: 'Send June the October totals', who: '' }];
  assert.deepEqual(J.newToIt([{ what: 'Get the fixtures list off the league' }, { what: 'Send June the November totals' }, { what: 'Get the fixtures list printed' }], tasks).map((a) => a.what), ['Send June the November totals', 'Get the fixtures list printed']);
});

test('one messy thing is not the whole project in trouble', () => {
  const health = (was, to, quote) => asked({ health: { to, why: '', quote } }, { lines: spoken(quote), project: project(was) }).changes.length;
  assert.equal(health('on track', 'at risk', 'The subscriber list is a dog’s breakfast. Half of them have moved.'), 0);
  assert.equal(health('on track', 'at risk', 'budget is 18k not 15k!!'), 0);
  for (const words of ['That leaves no slack at all before Christmas, that worries me a bit.', 'The one that worries me is the septic, it won’t pass for more than forty people.', 'We are running late on the whole thing.']) assert.equal(health('on track', 'at risk', words), 1, words);
  assert.equal(health('off track', 'on track', 'We’re back on track, yeah.'), 1);
});

test('the log and the email never name a task by its number, or a standing the project isn’t given', () => {
  const tasks = [{ id: 'T1', title: 'Get a trade-in price' }, { id: 'T2', title: 'Send the school quote' }];
  assert.equal(J.withoutNumbers('The school quote was sent on Friday night, so T2 is done. The dentist waits.', tasks), 'The school quote was sent on Friday night. The dentist waits.');
  assert.equal(J.withoutNumbers('The trade-in came back at $11,200, which completes T1.', tasks), 'The trade-in came back at $11,200.');
  assert.equal(J.withoutNumbers('Still open: T2 (T1).', tasks), 'Still open: “Send the school quote”.');
  assert.equal(J.inStep('The deposit went up to $42,500, so the project is now off track.', 'at risk'), 'The deposit went up to $42,500.');
  assert.equal(J.inStep('The form is in. We are off track. The opening moves a week.', 'on track'), 'The form is in. The opening moves a week.');
  assert.equal(J.inStep('The portal slips two weeks, so the project is off track until the courier fixes its end.', 'off track'), 'The portal slips two weeks, so the project is off track until the courier fixes its end.');
});

test('kept changes land on the page as it reads now', () => {
  const p = P.parseProject(PAGE, PATH);
  const changes = J.readJobReply({
    tasks: [{ task: 'T1', now: 'done', quote: 'the tiles are chosen, we went with the warm white' }, { task: 'T2', now: 'moved', day: '2026-12-17', quote: 'we’ve pushed it to Thursday the seventeenth' }, { task: 'T3', now: 'open' }],
    dates: [{ date: facts().dates.find((d) => d.what === 'Opening day').id, now: 'moved', day: '2027-02-19', quote: 'Opening moves out a week, so that’s the nineteenth of February' }],
    health: { to: 'at risk', why: 'No slack.', quote: 'there’s no slack left before Christmas' },
    progress: { to: '70', quote: 'we’re about seventy per cent there I reckon' },
    risks: [{ what: 'Power points cost more', level: 'medium', quote: 'The electrician wants another two thousand dollars' }],
    update: 'Tiles are chosen.',
  }, facts()).changes;
  assert.equal(changes.length, 7);
  const { edits, elsewhere, gone } = J.jobEdits(changes, p, { path: PATH, from: '[[Harbour planning]]', date: DATE, now: new Date(2026, 11, 9, 12) });
  assert.deepEqual([elsewhere, gone], [[], []]);
  for (const e of edits) P.applyProjectEdit(p, e, '9 Dec 2026');
  const out = P.serializeProject(p, PAGE);
  assert.match(out, /- \[x\] Choose the tiles — Mia Tran/);
  assert.match(out, /Install the counter — Tom Bradley · by Thu 17 Dec/);
  assert.match(out, /19 Feb 2027 \| Opening day/);
  assert.match(out, /^due: "?2027-02-19"?$/m, 'opening day is the day it is due: both move');
  assert.match(out, /^health: at risk$/m);
  assert.match(out, /^progress: 70$/m);
  assert.match(out, /Power points cost more/);
  assert.match(out, /Tiles are chosen\. \*From:\* \[\[Harbour planning\]\]/);
  // Left out, or gone since.
  const off = changes.map((c) => ({ ...c, on: c.kind === 'done' }));
  const now = P.parseProject(PAGE.replace('- [ ] Choose the tiles', '- [x] Choose the tiles'), PATH);
  const again = J.jobEdits(off, now, { path: PATH, from: 'x', date: DATE, now: new Date(2026, 11, 9, 12) });
  assert.deepEqual([again.edits, again.gone.map((c) => c.what)], [[], ['Choose the tiles']]);
});

test('the email says what the note says, by person', () => {
  const rec = {
    title: '2026-12-09 Harbour planning', date: DATE, dated: true, people: ['Alex Rivera', 'Tom Bradley', 'Mia Tran'],
    decisions: [{ text: 'warm white tiles for the back wall' }],
    actions: [{ what: 'Confirm the tile delivery', who: 'Tom Bradley', due: '2026-12-11', done: false }, { what: 'Send the floor plan', who: 'Alex', done: false, whenWords: 'Next week' }, { what: 'Book a room', done: true }, { what: 'Price the power points', done: false }],
    questions: [{ what: 'Who pays for the power points?', owner: 'Mia Tran', answered: false }, { what: 'Old one?', answered: true }],
  };
  const l = J.letterFor({ rec, opening: 'The tiles are settled and the counter goes in on the 17th.', me: 'Alex Rivera', today: DATE });
  assert.equal(l.subject, 'Harbour planning: what we agreed');
  assert.deepEqual(l.to, ['Tom Bradley', 'Mia Tran']);
  assert.equal(l.text, `Hi Tom and Mia,

The tiles are settled and the counter goes in on the 17th.

What we decided
- Warm white tiles for the back wall

Who is doing what

Tom
- Confirm the tile delivery, by Friday 11 December

Me
- Send the floor plan, next week

Needs a name
- Price the power points

Still open
- Who pays for the power points? (Mia)

If I have any of this wrong, tell me and I will fix it.

Alex`);
  assert.match(J.letterFor({ rec, opening: '', me: null, today: '2026-12-10' }).text, /Thanks for your time on Wednesday 9 December\. Here is where Harbour planning landed\./);
  const two = J.letterFor({ rec: { ...rec, people: ['Tom Bradley', 'Tom Hall'] }, opening: 'x', me: null, today: DATE });
  assert.match(two.text, /^Hi Tom Bradley and Tom Hall,/, 'two Toms keep their full names');
  assert.match(J.letterFor({ rec: { ...rec, people: [] }, opening: 'x', me: null, today: DATE }).text, /^Hi,/);
  const days = (what, whenWords) => J.letterFor({ rec: { ...rec, actions: [{ what, whenWords, done: false }] }, opening: 'x', me: null, today: DATE }).text;
  assert.match(days('Put up the notice', 'Wednesday the sixteenth or so'), /- Put up the notice, by Wednesday the sixteenth or so/, 'a day keeps its capital');
  assert.match(days('Pass on thanks', 'Lunch'), /- Pass on thanks, by lunch/);
  assert.match(days('Ring the bank', 'This afternoon'), /- Ring the bank, this afternoon/);
  assert.match(days('Pick up the prawns on Christmas Eve', 'Christmas Eve'), /- Pick up the prawns on Christmas Eve\n/, 'the day is said once');
});

// What Claude Haiku 5.5 wrote for real meetings' emails (26 Dec 2026), when it was given the talk: "the beta runs for a
// fortnight" (it starts a fortnight later), "the Monday after the 21st" (it was the 21st), "Greta and Tane caught up".
const change = (kind, over) => ({ id: 'c1', kind, on: true, what: '', to: '', ...over });
const came = (over = {}, changes = [change('done', { what: 'Take the asbestos away', to: 'done' }), change('date', { what: 'New roof on', from: '2026-12-23', to: '2027-01-15' }), change('day', { what: 'Put up the scaffold', to: '2026-12-21', on: true })]) =>
  J.openingFacts({ rec: { title: 'Shed roof', date: '2026-12-10', dated: true, people: ['Hana Whitcombe', 'Joel Marsh'], decisions: [], actions: [{ what: 'Tarp the shed', who: 'Joel Marsh', done: false }], questions: [], summary: 'The scaffold comes the Monday after the 21st.', ...over }, changes, project: { name: 'Shed roof' }, me: 'Hana Whitcombe', today: '2026-12-11' });
const opens = (opening, f = came()) => J.readOpening({ opening }, f);

test('the email’s opening is asked for from what was settled, with its days worked out', () => {
  const { words } = came();
  assert.equal(words, 'Goes to: one person\nThe meeting was called: “Shed roof”, held on Thursday\nThe project: Shed roof\nFinished:\n- Take the asbestos away\nNew days:\n- New roof on: now Friday 15 January\n- Put up the scaffold: Monday 21 December');
  assert.doesNotMatch(came({}, [change('done', { what: 'Take the asbestos away', to: 'done', on: false }), change('risk', { what: 'Rain gets in', to: 'high' })]).words, /asbestos/, 'left out by the person');
  assert.match(came({ title: 'Coffee with Joel' }).words, /called: “Coffee”/, 'to Joel, it was coffee');
  assert.match(came({}, []).words, /Still to do:\n- Tarp the shed\nWhat it was about: The scaffold/, 'with nothing settled, what there is');
});

test('a day agreed to in the next breath is still said by whoever said it', () => {
  const lines = spoken('And the photos, are we right for those?', 'The photographer’s got a clash on Tuesday, she’s asked for the Thursday.', 'This coming Thursday, the seventeenth?', 'Yep.', 'Fine by me. Prices we’ll do in January.');
  const tasks = [{ ...open('Take the photos')[0], due: '2026-12-15' }, { ...open('Take the photos', 'Set the prices')[1], due: '2027-01-20' }];
  const moved = (task, day, all = lines) => asked({ tasks: [{ task, now: 'moved', day, at: '0:40', quote: 'Fine by me.' }] }, { lines: all, tasks, date: '2026-12-10' }).changes.map((c) => [c.what, c.to, c.said.quote]);
  assert.deepEqual(moved('T1', '2026-12-17'), [['Take the photos', '2026-12-17', 'The photographer’s got a clash on Tuesday, she’s asked for the Thursday.']]);
  assert.equal(moved('T1', '2026-12-17', [{ text: 'I will.', at: 0, part: 0 }, ...lines.slice(1)]).length, 1, 'the photographer is about the photos');
  assert.deepEqual(moved('T1', '2026-12-18'), [], 'not a day anybody said');
  assert.deepEqual(moved('T2', '2026-12-17'), [], 'nor one said about something else');
});

// Haiku 5.5's own answers, 26 Dec 2026: two days crossed over, a day left out, and a line it said nobody had spoken.
test('two moves mixed up are put right by the words, and by nothing less', () => {
  const lines = spoken('Asbestos is all gone.', 'The scaffold mob can’t come Monday. Earliest they can do is the Monday after.', 'That’s the twenty-first.', 'Yeah. So there’s no way the roof goes on before Christmas.', 'Right. So when?', 'Fifteenth of January. I’ve pencilled the crew in for that.');
  const over = { lines, date: '2026-12-11', tasks: [{ ...open('Put up the scaffold')[0], due: '2026-12-14' }], dates: [{ id: 'D1', index: 0, what: 'New roof on', iso: '2026-12-23', when: '' }] };
  const came = (reply, o = over) => asked(reply, o).changes.map((c) => [c.what, c.to]);
  const [scaffold, roof] = ['The scaffold mob can’t come Monday. Earliest they can do is the Monday after.', 'Fifteenth of January. I’ve pencilled the crew in for that.'];
  const right = [['New roof on', '2027-01-15'], ['Put up the scaffold', '2026-12-21']];
  assert.deepEqual(came({ tasks: [{ task: 'T1', at: '0:50', quote: roof, now: 'moved', day: '2027-01-15' }], dates: [{ date: 'D1', at: '0:10', quote: scaffold, now: 'moved', day: '2027-01-15' }] }).sort(), right);
  assert.deepEqual(came({ tasks: [{ task: 'T1', at: '0:10', quote: scaffold, now: 'moved', day: '2026-12-21' }], dates: [{ date: 'D1', at: '0:50', quote: roof, now: 'moved', day: '2027-01-15' }] }).sort(), right);
  const fence = { lines: spoken('And the inspection?', 'No point having him out on the twenty-second with no gate. I’ve asked for the thirteenth of January.'), date: '2026-12-10', tasks: [{ ...open('Fit the gate')[0], due: '2026-12-18' }], dates: [{ id: 'D1', index: 0, what: 'Fence inspection', iso: '2026-12-22', when: '' }] };
  const asked13 = { date: 'D1', at: '0:10', quote: fence.lines[1].text, now: 'moved' };
  assert.deepEqual(came({ dates: [{ ...asked13, day: '2027-01-13' }] }, fence), [['Fence inspection', '2027-01-13']], 'a gate in the words moves no gate');
  assert.deepEqual(came({ dates: [asked13] }, fence), [['Fence inspection', '2027-01-13']], 'the day is in the words, when it gave none');
});

test('a day put off in so many words is not passed over', () => {
  const tasks = [{ ...open('Service the press')[0], due: '2026-12-11' }];
  const passed = (line) => asked({ tasks: [{ task: 'T1', at: '', quote: '', now: 'open' }] }, { lines: spoken(line, 'Same time?'), date: '2026-12-09', tasks }).changes.map((c) => [c.what, c.to]);
  assert.deepEqual(passed('The press bloke rang, he can’t do this Friday, he’ll be here the Friday after.'), [['Service the press', '2026-12-18']]);
  assert.deepEqual(passed('The bottle bloke rang, he can’t do this Friday, he’ll be here the Friday after.'), []);
  assert.deepEqual(passed('Can the press bloke not do the Friday after?'), []);
});

test('a day, a job or a name the opening gets wrong is left out of it', () => {
  const good = 'Thanks for your time on Thursday. The asbestos is gone, and the new roof goes on Friday 15 January.';
  assert.equal(opens(good), good);
  assert.equal(opens('Hi Joel, thanks for coming. The scaffold can’t start until the Monday after the 21st.'), 'Thanks for coming.');
  assert.equal(opens('Thanks for coming. The scaffold goes up on Monday 21 December. The roof goes on Thursday 15 January. The beta runs for a fortnight.'), 'Thanks for coming. The scaffold goes up on Monday 21 December.');
  assert.equal(opens('Thanks for today. The asbestos is gone.'), 'Thanks for your time on Thursday. The asbestos is gone.', 'it wasn’t today');
  assert.equal(opens('Hana and Joel caught up about the roof. The asbestos is gone.'), 'Thanks for your time on Thursday. The asbestos is gone.');
  assert.equal(opens('Thanks for coming. The project is on track. The shed has been tarped.'), 'Thanks for coming.', 'nobody said so, and it’s still to do');
  const printers = came({}, [change('done', { what: 'get the 4 label printers in and actually TESTED this time (not like at the old place, see the email from the vendor)', to: 'done' })]);
  assert.match(printers.words, /- get the 4 label printers in and actually TESTED this time$/m);
  assert.equal(opens('Thanks for coming. The lease is signed back to the landlord, and the four label printers are in and will be tested this time.', printers), 'Thanks for coming. The lease is signed back to the landlord.');
  const offer = came({ actions: [{ what: 'Accept the trade-in offer', who: '', done: false }], decisions: [{ text: 'The trade-in offer of $11,200 is to be accepted, with a brother helping.' }] });
  assert.equal(opens('Thanks for coming. The trade-in offer has been accepted.', offer), 'Thanks for coming.');
  assert.equal(opens('Thanks for coming. The trade-in offer of $11,200 is to be accepted. Your brother is helping.', offer), 'Thanks for coming. The trade-in offer of $11,200 is to be accepted.');
  const signs = came({ title: 'Signs Monday', date: '2026-12-07' });
  assert.equal(opens('Thanks for your time on Monday. The signs are due Monday.', { ...signs, words: signs.words.replace(/\n- Put up[^\n]*/, '') }), 'Thanks for your time on Monday.');
  assert.equal(J.readOpening(null, came()), '');
  assert.equal(opens(''), '');
});

test('something left out of the Keep is left out of the email', () => {
  const words = 'Thanks for coming. The asbestos has been taken away. The new roof goes on Friday 15 January. We are at risk.';
  assert.equal(J.openingWithout(words, []), words);
  assert.equal(J.openingWithout(words, [change('done', { what: 'Take the asbestos away' })]), 'Thanks for coming. The new roof goes on Friday 15 January. We are at risk.');
  assert.equal(J.openingWithout(words, [change('health', { to: 'at risk' })]), 'Thanks for coming. The asbestos has been taken away. The new roof goes on Friday 15 January.');
});

test('words that plainly name another thing move that one', () => {
  const said = 'The signwriter is a week behind, so the menu boards go up on Saturday the nineteenth now.';
  const task = (id, title, due) => ({ id, path: PATH, line: 20 + Number(id.slice(1)), text: `${title} — due ${due}`, title, who: null, due });
  const tasks = [task('T1', 'Confirm the coffee order', '2026-12-14'), task('T2', 'Hang the menu boards', '2026-12-12')];
  const lines = [{ text: 'Are the boards still going up this Saturday?', at: 0, part: 0 }, { text: said, at: 9, part: 0 }];
  const moved = read({ tasks: [{ task: 'T1', now: 'moved', day: '2026-12-19', quote: said }] }, { tasks, lines, dates: [] });
  assert.deepEqual(moved.map((c) => [c.kind, c.what, c.to]), [['day', 'Hang the menu boards', '2026-12-19']]);
});
