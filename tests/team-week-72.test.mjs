// node --test tests/team-week-72.test.mjs: a team's week as its page draws it (src/shared/team-week.ts): who has how
// much, the notes that changed, and a task handed from one to another. Made-up people only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { changedNotes, givenLine, partOfLoad, teamLoad } = await load('src/shared/team-week.ts');
const { taskAssignee, teamDaySummary } = await load('src/shared/biz-team-helpers.ts');

const id = (c) => `${c.repeat(8)}-1111-4111-8111-111111111111`;
const [kim, mia, sam] = [['a', 'Kim Doyle', true], ['b', 'Mia Tran', false], ['c', 'Sam Okafor', false]].map(([c, name, me]) => ({
  accountId: id(c), name, email: `${name.split(' ')[0].toLowerCase()}@saltbush.example`, me, role: 'member',
}));
const team = [kim, mia, sam];
const owner = (m) => `<!-- team-owner:${m.accountId} -->`;
/** Whose a line is read as, the way the team's page reads it. */
const whoseIs = (line) => taskAssignee({ text: line.replace(/^- \[ \] /, '') }, team)?.name ?? 'nobody';

const task = (key, assignee, due, more = {}) => ({ task: { key, due, words: key }, assignee, late: false, dueThisWeek: false, spaceId: 's', spaceName: 'Cafe floor', ...more });

test('a task is late, this week’s, or later, and one with no day is later', () => {
  assert.equal(partOfLoad({ late: true, dueThisWeek: false }), 'late');
  assert.equal(partOfLoad({ late: false, dueThisWeek: true }), 'week');
  assert.equal(partOfLoad({ late: false, dueThisWeek: false }), 'later');
});

test('everybody has a line, in the team’s order, and what nobody has stands last', () => {
  const loads = teamLoad([
    task('roster', sam, '2026-12-08', { late: true }),
    task('cups', sam, '2026-12-11', { dueThisWeek: true }),
    task('playlist', null, null),
    task('soup', kim, '2026-12-30'),
  ], team);
  assert.deepEqual(loads.map((l) => l.member?.name ?? 'nobody'), ['Kim Doyle', 'Mia Tran', 'Sam Okafor', 'nobody']);
  assert.deepEqual(loads.map((l) => l.count), [{ late: 0, week: 0, later: 1 }, { late: 0, week: 0, later: 0 }, { late: 1, week: 1, later: 0 }, { late: 0, week: 0, later: 1 }]);
  assert.deepEqual(loads[2].tasks.map((t) => t.task.key), ['roster', 'cups'], 'in the order they came');
  assert.equal(loads[3].id, '');
  assert.equal(teamLoad([task('soup', kim, null)], team).length, 3, 'no line for nobody when there is nothing to take');
});

test('a note that changed often is shown once, with everybody who changed it', () => {
  const entry = (path, who, at, more = {}) => ({ key: `${path}${at}`, path, title: path, who, at, spaceName: 'Cafe floor', deleted: false, unread: false, ...more });
  const days = [
    { heading: 'Today', items: [entry('Cafe floor/Opening week.md', 'Sam Okafor', 900), entry('Cafe floor/opening week.md', 'Mia Tran', 800), entry('Cafe floor/Roast plan.md', '', 700)] },
    { heading: 'Yesterday', items: [entry('Cafe floor/Opening week.md', 'Sam Okafor', 300), entry('Cafe floor/Old roster.md', 'Sam Okafor', 100, { deleted: true })] },
  ];
  const all = changedNotes(days);
  assert.deepEqual(all.map((c) => [c.title, c.at, c.who, c.times]), [
    ['Cafe floor/Opening week.md', 900, ['Sam Okafor', 'Mia Tran'], 3],
    ['Cafe floor/Roast plan.md', 700, [], 1],
    ['Cafe floor/Old roster.md', 100, ['Sam Okafor'], 1],
  ]);
  assert.deepEqual(changedNotes(days, 500).map((c) => [c.title, c.times]), [['Cafe floor/Opening week.md', 2], ['Cafe floor/Roast plan.md', 1]], 'nothing from before the time asked for');
});

test('a task handed over is the new person’s, whichever way it was first written', () => {
  const written = [
    '- [ ] Order the cups — Sam Okafor 📅 2026-12-11',
    `- [ ] Order the cups @Sam Okafor 📅 2026-12-11 ${owner(sam)}`,
    `- [ ] Order the cups — Sam Okafor ${owner(sam)} 📅 2026-12-11`,
    '- [ ] Order the cups 📅 2026-12-11',
  ];
  for (const line of written) {
    const given = givenLine(line, 'Mia Tran', team);
    assert.equal(whoseIs(given), 'Mia Tran', given);
    assert.doesNotMatch(given, /Sam Okafor|cccccccc/, 'nothing is left of whoever had it');
    assert.match(given, /^- \[ \] Order the cups /);
    assert.match(given, /📅 2026-12-11/, 'it keeps its day');
    assert.equal(whoseIs(givenLine(given, '', team)), 'nobody', 'and can be given back to nobody');
    assert.equal(whoseIs(givenLine(given, 'Sam Okafor', team)), 'Sam Okafor');
  }
});

test('a task keeps its time, its tag and how pressing it is', () => {
  const given = givenLine('- [ ] Order the cups #floor ⏫ 📅 2026-12-11 14:30', 'Mia Tran', team);
  assert.match(given, /#floor/);
  assert.match(given, /⏫/);
  assert.match(given, /📅 2026-12-11 14:30/);
});

test('given to a teammate, it still says whom it waits on', () => {
  const given = givenLine('- [ ] Confirm the order — Sam Okafor, waiting on [[Leo Marsh]] 📅 2026-12-18', 'Mia Tran', team);
  assert.match(given, /— Mia Tran, waiting on \[\[Leo Marsh\]\] <!-- team-owner:/);
  assert.match(given, /📅 2026-12-18/);
  assert.equal(whoseIs(given), 'Mia Tran');
  assert.doesNotMatch(givenLine(given, 'Sam Okafor', team), /Mia Tran/, 'and goes on from there');
  assert.match(givenLine(given, 'Sam Okafor', team), /Sam Okafor, waiting on \[\[Leo Marsh\]\]/);
});

test('outside a shared space a name is only a name', () => {
  assert.equal(givenLine('- [ ] Order the cups 📅 2026-12-11', 'Mia Tran'), '- [ ] Order the cups — Mia Tran 📅 2026-12-11');
  assert.equal(givenLine('- [ ] Confirm the order — Mia Tran, Waiting on [[Leo Marsh]] ⏫ — due 2026-12-18', 'Priya Shah'), '- [ ] Confirm the order — Priya Shah, waiting on [[Leo Marsh]] ⏫ — due 2026-12-18', 'whom it waits for stays');
});

test('the sentence leaves out what the figures already say', () => {
  const openTasks = [task('a', sam, '2026-12-08', { late: true }), task('b', sam, '2026-12-11', { dueThisWeek: true }), task('c', mia, null)];
  const about = { openTasks, changedThisWeek: 2, spaceCount: 1, members: team };
  assert.equal(teamDaySummary({ ...about, numbers: false }), 'Sam Okafor has the most on.');
  assert.match(teamDaySummary(about), /late/, 'and says it all where there are no figures');
  assert.equal(teamDaySummary({ ...about, openTasks: openTasks.slice(1), numbers: false }), '', 'nothing to say when two have as much as each other');
});
