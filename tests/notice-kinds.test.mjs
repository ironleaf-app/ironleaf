// The kinds of notices: what each goes under, and how many of each there are.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { countSorts, sortOf, toneOf } = await load('src/shared/notice-kinds.ts');
const host = (kind, urgency = 'updates') => ({ category: 'host', kind, urgency });

test('each notice goes under one plain name, with its own drawing', () => {
  assert.deepEqual(sortOf({ category: 'overdue-task', urgency: 'urgent' }), { id: 'late', name: 'Late', icon: 'warning' });
  assert.equal(sortOf({ category: 'overdue-task', kind: 'late-tasks', urgency: 'urgent' }).id, 'late');
  assert.deepEqual(['approval', 'automation-approval', 'question', 'plan'].map((k) => sortOf(host(k)).id), ['answer', 'answer', 'answer', 'answer']);
  assert.deepEqual(['tidy', 'names', 'check'].map((k) => sortOf(host(k)).id), ['tidy', 'tidy', 'tidy']);
  assert.equal(sortOf(host('something new')).name, 'Other');
  const all = [{ category: 'overdue-task' }, { category: 'due-today-task' }, { category: 'client-deadline' }, { category: 'comment-mention' }, { category: 'phone-writeup' }, { category: 'team-channel' }, { category: 'reminder' }, ...['failed', 'approval', 'tidy', 'done', 'odd'].map((k) => host(k))].map((n) => sortOf(n).icon);
  assert.equal(new Set(all).size, all.length, 'no two kinds are drawn the same');
});
test('a pack’s notices go by the pack’s name and drawing', () => {
  assert.deepEqual(sortOf(host('travel')), { id: 'travel', name: 'Trips', icon: 'plane' });
  assert.equal(sortOf(host('finance')).name, 'Money');
  assert.equal(sortOf({ category: 'reminder', kind: 'reminder', urgency: 'today' }).name, 'Reminders');
});
test('red is late or didn’t work, amber is soon or waits for an answer, green is done', () => {
  assert.equal(toneOf({ category: 'overdue-task', urgency: 'urgent' }), 'late');
  assert.equal(toneOf(host('failed', 'urgent')), 'late');
  assert.equal(toneOf(host('question', 'urgent')), 'soon');
  assert.equal(toneOf({ category: 'client-deadline', urgency: 'soon' }), 'soon');
  assert.equal(toneOf({ category: 'client-deadline', urgency: 'urgent' }), 'late');
  assert.equal(toneOf(host('done')), 'done');
  assert.equal(toneOf({ category: 'due-today-task', urgency: 'today' }), undefined);
});
test('they are counted in one order, what presses first; a kind with something late in it is red', () => {
  const client = (urgency) => ({ category: 'client-deadline', urgency });
  const counts = countSorts([host('tidy'), { ...host('finance'), urgency: 'today' }, client('soon'), host('meetings'), { category: 'due-today-task', urgency: 'today' }, client('urgent'), { category: 'overdue-task', urgency: 'urgent' }, client('soon')]);
  assert.deepEqual(counts.map((c) => [c.name, c.n, c.tone]), [['Late', 1, 'late'], ['For today', 1, undefined], ['Client dates', 3, 'late'], ['Meetings', 1, undefined], ['Money', 1, 'soon'], ['Tidying up', 1, undefined]]);
  assert.deepEqual([counts[2].late, counts[4].late], [1, 0], 'and how many of them are');
  assert.deepEqual(countSorts([]), []);
});
