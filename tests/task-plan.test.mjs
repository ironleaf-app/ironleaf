// node --test tests/task-plan.test.mjs — planning marks on a task line (3.1, 9 Dec 2026; src/shared/task-plan.ts):
// repeats in the community task format’s words and the next one written when ticked, start and planned days, Someday, rough
// lengths, time spent, Quick add's plain-words repeat and the day's load. Made-up tasks; a fixed today (Wednesday
// 9 December 2026).
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-task-plan-'));
let P;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/task-plan.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'p.mjs'), format: 'esm' }, logLevel: 'silent' });
  P = await import(pathToFileURL(path.join(work, 'p.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const TODAY = '2026-12-09'; // a Wednesday

test('repeat words are read the Tasks plugin way', () => {
  assert.deepEqual(P.readTaskRepeat('Water plants 🔁 every week 📅 2026-12-09').rule, { unit: 'week', every: 1 });
  assert.equal(P.readTaskRepeat('Stand-up 🔁 every weekday').rule.unit, 'weekday');
  assert.deepEqual(P.readTaskRepeat('Bins 🔁 every 2 days').rule, { unit: 'day', every: 2 });
  const rent = P.readTaskRepeat('Pay rent 🔁 every month on the 1st 📅 2026-12-01');
  assert.equal(rent.monthDay, 1);
  assert.equal(rent.rule.unit, 'month');
  assert.equal(P.readTaskRepeat('Haircut 🔁 every 3 weeks when done').whenDone, true);
  assert.deepEqual(P.readTaskRepeat('Gym 🔁 every week on Monday, Thursday').rule, { unit: 'week', every: 1, days: [1, 4] });
  assert.equal(P.readTaskRepeat('Nothing here'), null);
  assert.equal(P.readTaskRepeat('Odd 🔁 every blue moon'), null);
  assert.equal(P.repeatBadge(P.readTaskRepeat('x 🔁 every week')), 'Weekly');
  assert.equal(P.repeatBadge(P.readTaskRepeat('x 🔁 every weekday')), 'Weekdays');
  assert.equal(P.repeatBadge(P.readTaskRepeat('x 🔁 every 2 days')), 'Every 2 days');
  assert.equal(P.repeatBadge(P.readTaskRepeat('x 🔁 every month on the last')), 'Monthly');
});

test('the next day a repeat comes round', () => {
  const r = (w) => P.readTaskRepeat(`x 🔁 ${w}`);
  assert.equal(P.nextRepeatDay(r('every week'), TODAY), '2026-12-16');
  assert.equal(P.nextRepeatDay(r('every 2 days'), TODAY), '2026-12-11');
  assert.equal(P.nextRepeatDay(r('every weekday'), '2026-12-11'), '2026-12-14'); // Friday → Monday
  assert.equal(P.nextRepeatDay(r('every month on the 1st'), TODAY), '2027-01-01');
  assert.equal(P.nextRepeatDay(r('every month on the last'), '2027-01-31'), '2027-02-28');
  assert.equal(P.nextRepeatDay(r('every month'), '2027-01-31'), '2027-02-28');
  assert.equal(P.nextRepeatDay(r('every year'), TODAY), '2027-12-09');
  assert.equal(P.nextRepeatDay(r('every Monday'), TODAY), '2026-12-14');
});

test('ticking a repeating task writes the next one above, days moved on together', () => {
  const line = '- [ ] Water plants 🔁 every week 🛫 2026-12-07 ⏳ 2026-12-08 📅 2026-12-09 [spent:: 20m] ^water';
  const out = P.rollRepeatingTask(line, TODAY);
  assert.equal(out.next, '- [ ] Water plants 🔁 every week 🛫 2026-12-14 ⏳ 2026-12-15 📅 2026-12-16');
  assert.equal(out.done, '- [x] Water plants 🔁 every week 🛫 2026-12-07 ⏳ 2026-12-08 📅 2026-12-09 [spent:: 20m] ✅ 2026-12-09 ^water');
  // Late: counted from its own day, as the Tasks plugin does.
  assert.match(P.rollRepeatingTask('- [ ] Report 🔁 every week 📅 2026-12-01', TODAY).next, /📅 2026-12-08$/);
  // When done: from today.
  assert.match(P.rollRepeatingTask('- [ ] Haircut 🔁 every 3 weeks when done 📅 2026-11-01', TODAY).next, /📅 2026-12-30$/);
  // No day at all: the next one gets a due day.
  assert.equal(P.rollRepeatingTask('- [ ] Stretch 🔁 every day', TODAY).next, '- [ ] Stretch 🔁 every day 📅 2026-12-10');
  // Not repeating, or already done: nothing.
  assert.equal(P.rollRepeatingTask('- [ ] Plain 📅 2026-12-09', TODAY), null);
  assert.equal(P.rollRepeatingTask('- [x] Gone 🔁 every week', TODAY), null);
});

test('a tick in a note and its undo', () => {
  const lines = ['# Home', '- [ ] Bins out 🔁 every week 📅 2026-12-09', 'after'];
  const t = P.tickRepeatingIn(lines, 1, TODAY);
  assert.deepEqual(t.lines, ['# Home', '- [ ] Bins out 🔁 every week 📅 2026-12-16', '- [x] Bins out 🔁 every week 📅 2026-12-09 ✅ 2026-12-09', 'after']);
  assert.equal(t.n, 2);
  assert.equal(t.nextDay, '2026-12-16');
  const u = P.untickRepeatingIn(t.lines, 2);
  assert.deepEqual(u.lines, lines);
  assert.equal(u.n, 1);
  assert.equal(P.untickRepeatingIn(lines, 1), null);
});

test('start, planned and Someday keep a task off Today until its day', () => {
  assert.equal(P.heldBack('Book flights 🛫 2026-12-12', TODAY), true);
  assert.equal(P.heldBack('Book flights 🛫 2026-12-09', TODAY), false);
  assert.equal(P.heldBack('Book flights ⏳ 2026-12-10', TODAY), true);
  assert.equal(P.heldBack('Learn Italian #someday', TODAY), true);
  assert.equal(P.heldBack('Learn Italian #somedaymaybe', TODAY), false);
  assert.equal(P.plannedBy('Draft plan ⏳ 2026-12-09', TODAY), true);
  assert.equal(P.plannedBy('Draft plan ⏳ 2026-12-08', TODAY), true);
  assert.equal(P.plannedBy('Draft plan ⏳ 2026-12-10', TODAY), false);
  const p = P.readTaskPlan('Ship it 🛫 2026-12-01 ⏳ 2026-12-09 ⏱ 1h30m [spent:: 25m] #someday');
  assert.deepEqual(p, { repeat: null, start: '2026-12-01', scheduled: '2026-12-09', someday: true, length: 90, spent: 25 });
});

test('planned day, start day and Someday written on a line', () => {
  assert.equal(P.setScheduled('- [ ] Draft #someday ^b1', TODAY), '- [ ] Draft ⏳ 2026-12-09 ^b1');
  assert.equal(P.setScheduled('- [ ] Draft ⏳ 2026-12-01', TODAY), '- [ ] Draft ⏳ 2026-12-09');
  assert.equal(P.setScheduled('- [ ] Draft ⏳ 2026-12-01', null), '- [ ] Draft');
  assert.equal(P.setStart('- [ ] Draft', '2026-12-20'), '- [ ] Draft 🛫 2026-12-20');
  assert.equal(P.setSomeday('- [ ] Draft ⏳ 2026-12-01', true), '- [ ] Draft #someday');
  assert.equal(P.setSomeday('- [ ] Draft #someday', false), '- [ ] Draft');
  assert.equal(P.setScheduled('not a task', TODAY), 'not a task');
});

test('lengths and time spent', () => {
  assert.equal(P.readMinutes('45m'), 45);
  assert.equal(P.readMinutes('1h'), 60);
  assert.equal(P.readMinutes('1h30m'), 90);
  assert.equal(P.readMinutes('2 hours'), 120);
  assert.equal(P.readMinutes('soon'), null);
  assert.equal(P.minutesText(90), '1h30m');
  assert.equal(P.minutesWords(90), '1 hr 30 min');
  assert.equal(P.setLength('- [ ] Write 📅 2026-12-09', 45), '- [ ] Write 📅 2026-12-09 ⏱ 45m');
  assert.equal(P.setLength('- [ ] Write ⏱ 45m', 60), '- [ ] Write ⏱ 1h');
  assert.equal(P.setLength('- [ ] Write ⏱ 45m', null), '- [ ] Write');
  assert.equal(P.addSpent('- [ ] Write ^x', 25), '- [ ] Write [spent:: 25m] ^x');
  assert.equal(P.addSpent('- [ ] Write [spent:: 50m]', 25), '- [ ] Write [spent:: 1h15m]');
});

test('Quick add reads a repeat said in plain words', () => {
  assert.equal(P.repeatFromWords('Water the plants every Monday').text, 'Water the plants 🔁 every Monday');
  assert.equal(P.repeatFromWords('Pay rent every month on the 1st').text, 'Pay rent 🔁 every month on the 1st');
  assert.equal(P.repeatFromWords('Stand-up each weekday').text, 'Stand-up 🔁 every weekday');
  assert.equal(P.repeatFromWords('Review weekly').text, 'Review 🔁 every week');
  assert.equal(P.repeatFromWords('Check every room').repeat, null);
  assert.equal(P.repeatFromWords('Check every room').text, 'Check every room');
});

test('the day’s load and too full', () => {
  const l = P.dayLoad(['A ⏱ 2h', 'B ⏱ 3h', 'C'], 5);
  assert.deepEqual(l, { minutes: 330, unsized: 1, tooFull: true, over: 30 });
  assert.equal(P.dayLoad(['A ⏱ 1h'], 6).tooFull, false);
});

test('Quick capture writes a plain-words repeat as its mark, never as the due day', async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'cap.ts');
  writeFileSync(entry, `export { planCapture } from ${JSON.stringify(path.join(root, 'src/shared/capture.ts'))};\n`);
  await build({ input: entry, platform: 'node', external: ['yaml'], output: { file: path.join(work, 'cap.mjs'), format: 'esm' }, logLevel: 'silent' });
  const { planCapture } = await import(pathToFileURL(path.join(work, 'cap.mjs')).href);
  const base = { kind: 'task', pictures: 0, files: 0, now: new Date(2026, 11, 9, 10), noProject: 'inbox', inboxPath: 'Inbox.md', dailyPath: 'D.md', attachmentsFor: () => '' };
  const p = planCapture({ ...base, text: 'Water the plants every Monday' });
  assert.equal(p.what, 'Water the plants 🔁 every Monday');
  assert.equal(p.due, null);
  const q = planCapture({ ...base, text: 'Send the report by Friday every week' });
  assert.equal(q.what, 'Send the report 🔁 every week');
  assert.equal(q.due.iso, '2026-12-11');
});
