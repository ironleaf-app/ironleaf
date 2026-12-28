// node --test tests/away.test.mjs — Going away: what falls in it, what there is room for before, who could have the rest.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { planAway, handNote, spanWords } = await load('src/shared/away/index.ts');
const { layOut, roomIn } = await load('src/shared/ahead/index.ts');
const T = '2027-02-01'; // a Monday
const day = (n) => new Date(Date.UTC(2027, 1, 1 + n)).toISOString().slice(0, 10);
const weekend = (iso) => [0, 6].includes(new Date(`${iso}T12:00:00Z`).getUTCDay());
const rooms = roomIn({ today: T, days: 42, ways: { day: 120, works: [1, 2, 3, 4, 5] } });
const plan = (tasks, from = day(7), to = day(14)) => {
  const work = tasks.filter((t) => !t.who).map((t) => ({ key: t.key, words: t.words, min: t.min ?? 60, due: t.due, after: t.after }));
  const laid = layOut(work, rooms);
  return planAway({ from, to, tasks: tasks.map((t) => ({ title: 'Jobs', project: null, projectName: null, who: '', ...t })), work, rooms, startBy: laid.startBy, holds: laid.holds, off: weekend });
};

test('what is due while they are gone is done before when there is room, and the first day back is a day worked', () => {
  const p = plan([{ key: 'a', words: 'Order tins', due: day(8) }, { key: 'b', words: 'Later', due: day(30) }, { key: 'c', words: 'Before', due: day(2) }], day(7), day(18));
  assert.deepEqual(p.mine.map((i) => [i.key, i.fate, i.why]), [['a', 'before', 'due']]);
  assert.ok(p.mine[0].before < day(7));
  assert.equal(p.back, day(21), 'Friday is the last day gone, so back on Monday');
  assert.equal(p.days, 12);
});

test('nothing that has its own day before is pushed past it to make room', () => {
  const full = Array.from({ length: 10 }, (_, i) => ({ key: `f${i}`, words: `Full ${i}`, due: day(4), min: 60 }));
  const p = plan([...full, { key: 'a', words: 'Order tins', due: day(8), min: 90, project: 'P.md', projectName: 'P' }]);
  assert.equal(p.mine[0].before, null);
  assert.equal(p.mine[0].fate, 'after');
  assert.equal(p.mine[0].after, day(15));
});

test('one that holds others up goes to whoever is on the same project with the least on', () => {
  const full = Array.from({ length: 10 }, (_, i) => ({ key: `f${i}`, words: `Full ${i}`, due: day(4), min: 60 }));
  const on = { project: 'P.md', projectName: 'P' };
  const p = plan([...full, { key: 'a', words: 'Sign it', due: day(8), min: 90, ...on }, { key: 'b', words: 'Then this', due: day(25), after: ['a'], ...on }, { key: 'k1', who: 'Kai', words: 'x', due: day(9), ...on }, { key: 'k2', who: 'Kai', words: 'y', due: null, ...on }, { key: 'd', who: 'Dana', words: 'z', due: day(20), ...on }]);
  assert.equal(p.mine[0].fate, 'give');
  assert.deepEqual(p.mine[0].to, ['Dana', 'Kai']);
  assert.deepEqual(p.theirs, ['k1']);
});

test('one with a time and nobody to go is left, and said so in the note', () => {
  const tasks = [{ key: 'a', words: 'Meet the inspector', due: day(8), time: '10:00', title: 'Jobs', project: null, projectName: null, who: '' }, { key: 'k', words: 'Send the drawings', due: day(9), who: 'Kai', title: 'Hut', project: 'P.md', projectName: 'Hill hut' }];
  const p = plan(tasks);
  assert.equal(p.mine[0].fate, 'leave');
  const n = handNote({ from: day(7), to: day(14), what: 'Two weeks in Perth', plan: p, tasks: new Map(tasks.map((t) => [t.key, t])), fate: (i) => ({ is: i.fate }), dates: [{ iso: day(10), name: 'Doors open', project: 'Hill hut' }], meetings: [] });
  assert.equal(n.title, 'Away 8 to 15 February');
  assert.match(n.text, /^---\ntype: away\nfrom: 2027-02-08\nto: 2027-02-15\n---\n\n# Away 8 to 15 February\n\nTwo weeks in Perth\. Back on Tuesday 16 February\.\n/);
  assert.match(n.text, /## Coming in while I am gone\n\n- Send the drawings, from Kai on Wednesday 10 February \(\[\[Hill hut\]\]\)/);
  assert.match(n.text, /## Nobody has these yet\n\n- Meet the inspector, on Tuesday 9 February \(\[\[Jobs\]\]\)/);
  assert.doesNotMatch(n.text, /- \[/);
  assert.equal(spanWords('2026-12-28', '2027-01-04'), '28 December to 4 January');
});
