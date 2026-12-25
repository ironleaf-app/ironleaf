// The notices: what has just come due by itself, and what has been late for longer said once.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { asOfToday, buildUnifiedNotifications } = await load('src/shared/notifications.ts');
const { countSorts } = await load('src/shared/notice-kinds.ts');
const { mergeNotices } = await load('src/shared/notices.ts');
const task = (n, due) => ({ key: `k${n}`, path: 'Notes/Shop.md', title: 'Shop', line: n, words: `Job ${n}`, due, done: false });
const build = (tasks, extra = {}) => buildUnifiedNotifications({ todayIso: '2026-12-25', now: Date.parse('2026-12-25T09:00:00'), tasks, ...extra });

test('a task a few days late has a notice of its own; those late for longer share one, already read', () => {
  const view = build([task(1, '2026-12-25'), task(2, '2026-12-23'), task(3, '2026-12-10'), task(4, '2026-12-05'), task(5, '2026-12-28')]);
  assert.deepEqual(view.items.map((i) => i.title), ['Job 2', '2 tasks have been late for a while', 'Job 1']);
  assert.equal(view.unread, 2, 'what has been late for weeks is not news');
  assert.match(view.items[1].body, /20 days/);
  assert.equal(view.items[1].kind, 'late-tasks');
});
test('put away, the shared line comes back only when another task joins it', () => {
  const old = [task(3, '2026-12-10'), task(4, '2026-12-05')];
  const dismissedIds = new Set(build(old).items.map((i) => i.id));
  assert.equal(build(old, { dismissedIds }).items.length, 0);
  assert.equal(build([...old, task(6, '2026-12-20')], { dismissedIds }).items.length, 1);
});
test('a reminder that has said itself isn’t a task for today as well; the day after, it is late', () => {
  const said = { id: 'r1', at: 1, kind: 'reminder', title: 'Job 3', body: '9:00 am', sessionId: '', read: false, note: 'Notes/Shop.md', line: 3, reminder: 'k' };
  const of = (due, existingNotices) => build([{ ...task(3, due), reminder: true }, task(4, '2026-12-25')], { existingNotices }).items.map((i) => `${i.category} ${i.title}`);
  assert.deepEqual(of('2026-12-25', []).sort(), ['due-today-task Job 3', 'due-today-task Job 4']);
  assert.deepEqual(of('2026-12-25', [said]).sort(), ['due-today-task Job 4', 'reminder Job 3']);
  assert.deepEqual(of('2026-12-24', [said]).sort(), ['due-today-task Job 4', 'overdue-task Job 3', 'reminder Job 3']);
});

const said = (id, kind, title, extra) => ({ id, at: 1000 + Number(id), kind, title, body: '', sessionId: '', read: false, note: `Me/${id}.md`, line: 0, ...extra });
test('what a pack says reads as of today, however long ago it was said', () => {
  const as = (title, day, today = '2026-12-25') => Object.values(asOfToday(title, day, today)).join(' | ');
  assert.equal(as('Ada passport expires in 66 days', '2027-02-14'), 'Ada passport expires | In 51 days');
  assert.equal(as('Prep for Weekly catch-up, tomorrow at 9:30 am', '2026-12-25'), 'Prep for Weekly catch-up | Today at 9:30 am');
  assert.equal(as('Ute: rego due in 12 days (Mon 28 Dec)', '2026-12-28'), 'Ute: rego due | In 3 days');
  assert.equal(as('Clean the gutters is late', '2026-12-12'), 'Clean the gutters | 13 days late');
  assert.equal(as('First aid certificate has expired', '2026-11-20'), 'First aid certificate has expired | 35 days ago');
  assert.equal(as('Give notice on Northwind’s contract by Fri 1 Jan', '2027-01-01'), 'Give notice on Northwind’s contract by Fri 1 Jan | In 7 days');
});
test('the day a notice is about, and that something is down, come through to the list', () => {
  const [a, b] = mergeNotices([said('2', 'house', 'Gutters', { day: '2026-12-20' }), said('1', 'business', 'Shop is down', { wrong: true, day: 'soon' })], null).items;
  assert.deepEqual([a.day, a.wrong, b.day, b.wrong], ['2026-12-20', undefined, undefined, true]);
});
test('today’s own tasks come before what the packs say, and what is far off is coming up, nearest first', () => {
  const view = build([task(1, '2026-12-25'), task(2, '2026-12-24')], {
    existingNotices: [
      said('1', 'documents', 'Passport expires in 51 days', { day: '2027-02-14' }),
      said('2', 'house', 'Clean the gutters is late', { day: '2026-12-20' }),
      said('3', 'finance', 'Rates is due in 5 days', { day: '2026-12-30' }),
      said('4', 'house', 'Smoke alarms is due today', { day: '2026-12-25' }),
      said('5', 'finance', 'Freight went up'),
      said('6', 'business', 'saltbush.example is down', { wrong: true }),
      said('7', 'question', 'Which one?'),
    ],
  });
  assert.deepEqual(view.groups.map((g) => [g.label, ...g.items.map((n) => n.title)]), [
    ['Needs attention', 'Which one?', 'saltbush.example is down', 'Job 2', 'Clean the gutters'],
    ['Today', 'Job 1', 'Smoke alarms is due'],
    ['Coming up', 'Rates is due', 'Passport expires'],
    ['Worth knowing', 'Freight went up'],
  ]);
  const tone = Object.fromEntries(countSorts(view.items).map((s) => [s.id, s.tone]));
  assert.deepEqual([tone.house, tone.documents, tone.business], ['late', undefined, 'late'], 'a passport for February is not amber');
});
