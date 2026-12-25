// The notices: what has just come due by itself, and what has been late for longer said once.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { buildUnifiedNotifications } = await load('src/shared/notifications.ts');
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
