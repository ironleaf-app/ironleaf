// What a run of meetings comes to (src/shared/meeting-sums.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './desk-load.mjs';

const S = await load('src/shared/meeting-sums.ts');
const W = await load('src/shared/work-meetings.ts');
const at = (from, to) => ({ from: from * 60, to: to * 60 });
const T = '2026-12-10';

test('hours are counted by week, two at once only once, from the first week there was a meeting', () => {
  const of = [
    { day: '2026-11-24', at: at(9, 10) },
    { day: '2026-12-07', at: at(8, 9) },
    { day: T, at: at(11, 12) },
    { day: T, at: at(11.5, 13) },
    { day: T, at: null },
  ];
  assert.deepEqual(S.hoursByWeek(of, T), [{ week: '2026-11-23', n: 1 }, { week: '2026-11-30', n: 0 }, { week: '2026-12-07', n: 3 }]);
  assert.deepEqual(S.hoursByWeek([{ day: T, at: null }], T), []);
  assert.deepEqual(S.hoursByWeek([{ day: T, at: { from: 600, to: 640 } }], T).map((w) => w.n), [0.5]);
});
test('hours read as a person writes them', () => {
  assert.deepEqual([0, 0.5, 1, 4.5, 12].map(S.halfHours), ['0', '½', '1', '4½', '12']);
});
test('a week shows a working day, and more when something is outside it', () => {
  assert.deepEqual(S.hoursShown([]), at(8, 18));
  assert.deepEqual(S.hoursShown([at(7.5, 8), at(18, 19.25)]), at(7, 20));
});
test('what was agreed is done, open or late', () => {
  assert.deepEqual(S.howAgreed([{ done: true, due: '2026-12-01' }, { done: false, due: '2026-12-09' }, { done: false, due: T }, { done: false }], T), { done: 1, open: 2, late: 1 });
});

const m = (date, title, more = {}) => ({ path: `Meetings/${date} ${title}.md`, title: `${date} ${title}`, date, dated: true, series: '', people: [], ...more });
test('a meeting finds the ones around it by its series, or by its name', () => {
  const all = [m('2026-12-14', 'Roast check'), m('2026-11-30', 'Something else', { series: 'Roast check' }), m('2026-12-07', 'Roast check', { series: 'Roast check' }), m('2026-12-08', 'Tiles')];
  assert.deepEqual(S.inSeries(all[2], all).map((x) => x.date), ['2026-11-30', '2026-12-07', '2026-12-14']);
  assert.deepEqual(S.inSeries(all[3], all).map((x) => x.date), ['2026-12-08']);
});
test('the last time you met is its series first, else the last one with somebody from it', () => {
  const all = [m('2026-12-01', 'Tiles', { people: ['Tom Bradley'] }), m('2026-12-03', 'Lunch', { people: ['Sam Okafor'] }), m('2026-12-10', 'Tiles', { people: ['Sam Okafor'] }), m('2026-12-10', 'Paint', { people: ['tom bradley'] }), m('2026-12-10', 'Alone')];
  assert.equal(S.lastBefore(all[2], all).title, '2026-12-01 Tiles');
  assert.equal(S.lastBefore(all[3], all).title, '2026-12-01 Tiles');
  assert.equal(S.lastBefore(all[4], all), null);
});
test('a word found inside is shown with what is around it, cut between words', () => {
  assert.deepEqual(S.around('We walked the **counter** line twice', 'COUNTER'), { before: 'We walked the ', hit: 'counter', after: ' line twice' });
  const long = `${'one two three four '.repeat(8)}electrician ${'five six seven eight '.repeat(9)}`;
  const at = S.around(long, 'electrician', 20, 20);
  assert.deepEqual(at, { before: '… one two three four ', hit: 'electrician', after: ' five six seven …' });
  assert.equal(S.around('Nothing of it', 'tiles'), null);
});
test('who did the talking is counted over every recording, and a crowd is not named one by one', () => {
  const of = [{ name: 'Tom Bradley', seconds: 60 }, { name: 'Mia Tran', seconds: 20 }, { name: 'tom bradley', seconds: 20 }];
  assert.deepEqual(S.whoSpoke(of).map((x) => [x.name, x.seconds, x.part]), [['tom bradley', 80, 0.8], ['Mia Tran', 20, 0.2]]);
  assert.deepEqual(S.whoSpoke([]), []);
  const many = S.whoSpoke(['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((name, i) => ({ name, seconds: 70 - i * 10 })));
  assert.deepEqual(many.map((x) => x.name), ['A', 'B', 'C', 'D', 'The others']);
  assert.deepEqual(many.at(-1).who, ['E', 'F', 'G']);
  assert.ok(Math.abs(many.reduce((n, x) => n + x.part, 0) - 1) < 1e-9);
});
test('a long run is cut around the one looked at', () => {
  const of = Array.from({ length: 30 }, (_, i) => i);
  assert.deepEqual(S.runAround(of, 2, 4), [0, 1, 2, 3]);
  assert.deepEqual(S.runAround(of, 20, 4), [17, 18, 19, 20]);
  assert.deepEqual(S.runAround(of, 29, 4), [26, 27, 28, 29]);
  assert.deepEqual(S.runAround([1, 2], 1, 4), [1, 2]);
});
test('how loud a recording is, against its loudest', () => {
  assert.deepEqual(S.loudness([0, 0, 0.5, -0.5, 1, -1, 0, 0], 4), [0, 0.5, 1, 0]);
  assert.deepEqual(S.loudness([], 4), []);
  assert.deepEqual(S.loudness([0, 0], 2), [0, 0]);
  assert.equal(S.loudness([1, 1], 4).length, 4);
});
test('a task somebody has started is still one of those agreed, and not done yet', () => {
  const read = W.readMeeting({ path: 'Meetings/2026-12-09 Tiles.md', title: 'Tiles', props: { type: 'meeting', date: '2026-12-09' }, content: '# Tiles\n\n## Agenda\n\n- [/] Grout\n- [x] Colour\n\n## Actions\n\n- [ ] Ring the supplier\n- [/] Price the power points\n- [x] Book the room\n- [-] Hire a skip\n' });
  assert.deepEqual(read.actions.map((a) => [a.what, a.done]), [['Ring the supplier', false], ['Price the power points', false], ['Book the room', true], ['Hire a skip', true]]);
  assert.deepEqual(read.agenda.map((a) => [a.text, a.done]), [['Grout', false], ['Colour', true]]);
});
