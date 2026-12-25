// node --test tests/task-days-72.test.mjs: where each task stands among the days (src/shared/task-days.ts): one part for
// every open task, the same in the numbers, the fortnight and the list; the day a move or a new line gives it; the day it
// was finished; and what waits on what. Made-up tasks only.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-taskdays-'));
let T;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const src = (p) => JSON.stringify(path.join(root, p));
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${src('src/shared/task-days.ts')};\nexport { taskInfos } from ${src('src/renderer/src/components/plan/plan.ts')};\nexport { planInfo } from ${src('src/renderer/src/desk/work/planInfo.ts')};\nexport { setTaskIds, scanTaskIds } from ${src('src/shared/task-deps.ts')};\n`);
  await build({ input: entry, platform: 'node', external: ['yaml', 'electron'], output: { file: path.join(work, 'td.mjs'), format: 'esm' }, logLevel: 'silent' });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml'));
  T = await import(pathToFileURL(path.join(work, 'td.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const TODAY = '2026-12-10';
/** A task as the page has it, its group read the way the page reads it. */
const task = (text, due = null, done = false) => {
  const [info] = T.taskInfos([{ words: text, due, done, people: [] }], null, TODAY);
  return { text, due, done, group: T.planInfo({ text, due, done }, info, TODAY).group };
};

test('every open task is in one part, and one place in the fortnight', () => {
  const at = (t) => [T.partOf(t, TODAY), T.columnOf(t, TODAY)];
  assert.deepEqual(at(task('Late', '2026-12-08')), ['late', 'late']);
  assert.deepEqual(at(task('Today', TODAY)), ['today', TODAY]);
  assert.deepEqual(at(task('Tomorrow', '2026-12-11')), ['week', '2026-12-11']);
  assert.deepEqual(at(task('The seventh day', '2026-12-17')), ['week', '2026-12-17']);
  assert.deepEqual(at(task('The eighth', '2026-12-18')), ['later', '2026-12-18']);
  assert.deepEqual(at(task('The last of the fortnight', '2026-12-23')), ['later', '2026-12-23']);
  assert.deepEqual(at(task('Past it', '2026-12-24')), ['later', 'far']);
  assert.deepEqual(at(task('No day')), ['none', 'none']);
  assert.deepEqual(at(task('Long ago', '2026-10-01')), ['stale', ''], 'what is a while back is listed, not drawn');
  assert.deepEqual(at(task('Ticked', TODAY, true)), ['done', '']);
  assert.deepEqual(at(task('Planned ⏳ 2026-12-10')), ['today', TODAY], 'planned for today with no day of its own');
  assert.deepEqual(at(task('Planned, due later ⏳ 2026-12-10', '2026-12-16')), ['today', TODAY], 'and with one');
});

test('one that can’t be started yet keeps a day still to come, and is never late or for today', () => {
  T.setTaskIds(T.scanTaskIds([{ path: 'A.md', content: '- [ ] First 🆔 one1\n' }]));
  assert.deepEqual([T.partOf(task('Waits ⛔ one1', '2026-12-12'), TODAY), T.columnOf(task('Waits ⛔ one1', '2026-12-12'), TODAY)], ['week', '2026-12-12']);
  assert.deepEqual([T.partOf(task('Waits ⛔ one1', '2026-12-07'), TODAY), T.columnOf(task('Waits ⛔ one1', '2026-12-07'), TODAY)], ['later', 'far']);
  assert.equal(T.partOf(task('Waits ⛔ one1', TODAY), TODAY), 'later');
  assert.equal(T.partOf(task('Some day #someday', '2026-12-12'), TODAY), 'later');
  T.setTaskIds(null);
});

test('narrowed to a number, a pile or a day, the list holds exactly what was counted', () => {
  const all = [task('a', '2026-12-08'), task('b', TODAY), task('c', '2026-12-11'), task('d', '2026-12-18'), task('e', '2026-12-30'), task('f'), task('g', '2026-10-01'), task('h', null, true)];
  const n = (at) => all.filter((t) => T.isAt(at, t, TODAY)).length;
  assert.equal(n(''), 7, 'nothing pressed: everything open');
  assert.equal(['late', 'today', 'week', 'later', 'none', 'stale'].reduce((sum, at) => sum + n(at), 0), 7, 'the parts add up to it');
  assert.deepEqual([n('done'), n('far'), n('2026-12-18'), n('2026-12-11'), n(TODAY)], [1, 1, 1, 1, 1]);
});

test('a day along: today first for what is late or has none, never back past today', () => {
  assert.equal(T.dayAlong('late', '2026-12-02', 1, TODAY), TODAY);
  assert.equal(T.dayAlong('none', null, -1, TODAY), TODAY);
  assert.equal(T.dayAlong(TODAY, TODAY, -1, TODAY), TODAY);
  assert.equal(T.dayAlong(TODAY, null, 1, TODAY), '2026-12-11', 'one planned for today moves on from today');
  assert.equal(T.dayAlong('2026-12-31', '2026-12-31', 1, TODAY), '2027-01-01');
  assert.equal(T.dayAlong('far', '2026-12-24', -1, TODAY), '2026-12-23');
});

test('the day a new task gets is a day of the part it is written under', () => {
  for (const today of [TODAY, '2026-12-11', '2026-12-13', '2026-12-14', '2026-12-31'])
    for (const at of ['today', 'week', 'later', 'far']) {
      const due = T.dayGiven(at, today);
      assert.ok(T.isAt(at, { done: false, due, text: 'x', group: due === today ? 'today' : due <= '2027-01-07' && at === 'week' ? 'week' : 'later' }, today), `${at} from ${today} gives ${due}`);
    }
  assert.equal(T.dayGiven('none', TODAY), null);
  assert.equal(T.dayGiven('2026-12-19', TODAY), '2026-12-19');
  assert.equal(T.dayGiven('late', TODAY), undefined, 'nothing new is late');
});

test('a task typed at the foot of a group is read as New task reads it', () => {
  assert.deepEqual(T.readTyped('  Ring Ana   on Friday ', TODAY), { words: 'Ring Ana', due: '2026-12-11' });
  assert.deepEqual(T.readTyped('Buy filters', TODAY), { words: 'Buy filters', due: null });
  assert.deepEqual(T.readTyped('Backflush both machines every Monday', TODAY), { words: 'Backflush both machines 🔁 every Monday', due: '2026-12-14' });
  assert.deepEqual(T.readTyped('Send the invoice — Sam Okafor by 24 Dec', TODAY), { words: 'Send the invoice — Sam Okafor', due: '2026-12-24' });
});

test('when a task was finished: its own mark, else the day its tick was seen, and twins take turns', () => {
  const done = (key, text) => ({ key, path: 'A.md', text, done: true });
  const seen = [{ iso: '2026-12-01', path: 'A.md', project: null, words: 'Water the plants' }, { iso: '2026-12-08', path: 'A.md', project: null, words: 'Water the plants' }, { iso: '2026-12-09', path: 'A.md', project: null, words: 'Ring Ana' }];
  const days = T.finishedDays([done('1', 'Water the plants'), done('2', 'Water the plants'), done('3', 'Ring Ana 📅 2026-12-11'), done('4', 'Pay the bill ✅ 2026-12-03'), done('5', 'Nobody knows'), { ...done('6', 'Ring Ana'), done: false }], seen);
  assert.deepEqual([...days], [['1', '2026-12-08'], ['2', '2026-12-01'], ['3', '2026-12-09'], ['4', '2026-12-03']]);
});

test('what is done stands the last first, and what was done before the past week stands apart', () => {
  const days = { receipts: '2026-11-30', grinder: '2026-12-08', roster: '2026-12-10', invoice: '2026-12-03', label: '2026-12-02' };
  assert.deepEqual(T.doneLately(Object.keys(days), (k) => days[k], TODAY), { lately: ['roster', 'grinder', 'invoice'], before: ['label', 'receipts'] });
});

test('what waits on a task is found by its ids, and what is ticked waits no more', () => {
  const by = T.waitersBy([{ text: 'Paint ⛔ wall1', done: false }, { text: 'Hang ⛔ wall1, menu1', done: false }, { text: 'Old ⛔ wall1', done: true }]);
  assert.deepEqual(T.waitersOf('Fill the wall 🆔 wall1', by).map((t) => t.text), ['Paint ⛔ wall1', 'Hang ⛔ wall1, menu1']);
  assert.deepEqual(T.waitersOf('Nothing', by), []);
});

test('one that waits for somebody is still whose it was', () => {
  const read = (text) => {
    const [info] = T.taskInfos([{ words: text, due: null, done: false, people: [] }], null, TODAY);
    return [T.planInfo({ text, due: null, done: false }, info, TODAY).owner, T.whoAndWait(info.owner).waitsFor];
  };
  assert.deepEqual(read('Confirm the coffee order — Mia Tran, Waiting on [[Leo Marsh]]'), ['Mia Tran', 'Leo Marsh']);
  assert.deepEqual(read('Confirm the coffee order — Mia Tran'), ['Mia Tran', '']);
  assert.deepEqual(read('Confirm the coffee order'), [undefined, '']);
  assert.deepEqual(T.whoAndWait('Sam Okafor, Waiting on [[Tom Bradley]] ⏫'), { who: 'Sam Okafor', waitsFor: '[[Tom Bradley]]' });
});
