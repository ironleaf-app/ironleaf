// node --test tests/day-written.test.mjs — tasks noted as they are written down, and the review's own sums (7.2).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const W = await load('src/shared/day-written.ts');
const S = await load('src/shared/day-story.ts');
const R = await load('src/shared/review-weeks.ts');
const at = (d, h = 9) => new Date(2026, 11, d, h).getTime();
/** A journal kept while these notes change, one after the other. */
const kept = (...changes) => changes.reduce((j, [path, day, before, after]) => W.addWritten(j, { path, at: at(day), ...W.writtenBetween(before, after) }), {});
const words = (j) => Object.fromEntries(Object.entries(j).map(([d, x]) => [d.slice(8), x.written.map((t) => `${t.words} (${t.path})`)]));

test('a task is noted on the day it is written, whatever else changes', () => {
  assert.deepEqual(W.writtenBetween('- [ ] Milk\n', '- [ ] Milk\n- [ ] Ring Sam 📅 2026-12-14\n1. [/] Half done\nNot a task\n'), { came: ['Ring Sam', 'Half done'], went: [] });
  assert.deepEqual(W.writtenBetween('- [ ] Milk\n', '- [x] Milk ✅ 2026-12-10\n- [x] Pasted in done\n- [-] Dropped\n'), { came: [], went: [] }, 'a tick, and what comes in done or dropped, is not one written');
  assert.deepEqual(W.writtenBetween('- [ ] Same\n', '- [ ] Same\n- [ ] Same\n').came, ['Same'], 'the same words twice are two tasks');
  assert.deepEqual(W.writtenBetween('- [ ] Backflush 📅 2026-12-10\n', '- [ ] Backflush 📅 2026-12-17\n- [x] Backflush ✅ 2026-12-10\n').came, [], 'the next time of one that repeats is not a new one');
});

test('typed bit by bit, reworded or taken out again, it is one task or none', () => {
  const j = kept(['a.md', 10, '', '- [ ] Ri'], ['a.md', 10, '- [ ] Ri', '- [ ] Ring the baker'], ['a.md', 10, '- [ ] Ring the baker', '- [ ] Ring the baker\n- [ ] Oops'], ['a.md', 10, '- [ ] Ring the baker\n- [ ] Oops', '- [ ] Ring the baker']);
  assert.deepEqual(words(j), { 10: ['Ring the baker (a.md)'] });
  assert.deepEqual(words(kept(['a.md', 10, '- [ ] Old words', '- [ ] New words'])), { 10: [] }, 'an older task said better is not a new one');
});

test('moved to another note, today or later, it is not written twice', () => {
  const moved = kept(['Inbox.md', 9, '', '- [ ] Order beans'], ['p.md', 10, '', '- [ ] Order beans'], ['Inbox.md', 10, '- [ ] Order beans', '']);
  assert.deepEqual(words(moved), { '09': ['Order beans (Inbox.md)'], 10: [] });
  assert.deepEqual(words(kept(['Inbox.md', 10, '', '- [ ] Order beans'], ['p.md', 10, '', '- [ ] Order beans'], ['Inbox.md', 10, '- [ ] Order beans', ''])), { 10: ['Order beans (p.md)'] });
  assert.equal(W.writtenSince(moved), '2026-12-09');
  assert.equal(W.writtenSince({ '2026-12-01': { ticked: [], changed: [] } }), null, 'days from before it was noted say nothing');
});

test('the journal keeps it on disk, and a tick keeps what was written', () => {
  const j = kept(['a.md', 10, '', '- [ ] Ring the baker']);
  assert.deepEqual(S.readJournal(JSON.parse(JSON.stringify({ days: j }))), j);
  assert.equal(S.journalAdd(j, { path: 'a.md', at: at(10, 11), ticked: [] })['2026-12-10'].written.length, 1);
  assert.equal('written' in S.readJournal({ days: { '2026-12-01': { ticked: [], changed: [] } } })['2026-12-01'], false);
});

test('weeks that end on the day of the review', () => {
  const days = ['2026-12-10', '2026-12-04', '2026-12-03', '2026-11-20', '2026-12-11'].map((iso) => ({ iso }));
  assert.deepEqual(R.weeksTo(days, '2026-12-10', 3), [{ week: '2026-11-26', n: 1 }, { week: '2026-12-03', n: 1 }, { week: '2026-12-10', n: 2 }]);
  assert.deepEqual(R.weeksTo(days, '2026-12-10', 3, '2026-11-27').map((w) => w.week), ['2026-12-03', '2026-12-10']);
  assert.deepEqual(R.weeksTo(days, '2026-12-10', 3, '2026-11-28').map((w) => w.week), ['2026-12-10'], 'a week known in part is not drawn as a whole one');
  assert.deepEqual([R.inWeekTo('2026-12-04', '2026-12-10'), R.inWeekTo('2026-12-03', '2026-12-10')], [true, false]);
  const ahead = R.daysToSetUp('2026-12-10');
  assert.deepEqual([ahead[0], ahead.at(-1), ahead.length], ['2026-12-10', '2026-12-20', 11], 'to the Sunday of next week');
});

test('finished against added, only for the weeks both are known', () => {
  const on = (...isos) => isos.map((iso) => ({ iso }));
  const done = R.weeksTo(on('2026-12-10', '2026-12-09', '2026-12-02'), '2026-12-10', 3);
  const added = on('2026-12-08', '2026-12-01');
  assert.deepEqual(R.doneAgainstAdded(done, added, '2026-12-10', '2026-11-27').map((p) => [p.done, p.came]), [[1, 1], [2, 1]], 'from the first week something happened');
  const longer = R.weeksTo(on('2026-12-10', '2026-12-09', '2026-12-02', '2026-11-25'), '2026-12-10', 3);
  assert.deepEqual(R.doneAgainstAdded(longer, added, '2026-12-10', '2026-11-27').map((p) => [p.done, p.came]), [[1, null], [1, 1], [2, 1]], 'what came in before it was noted is not said to be none');
  assert.deepEqual(R.doneAgainstAdded(R.weeksTo([], '2026-12-10', 3), [], '2026-12-10', '2026-11-01'), [], 'no weeks of nothing');
  assert.deepEqual(R.doneAgainstAdded(done, added, '2026-12-10', '2026-12-07'), [], 'nothing until a whole week was noted');
  assert.deepEqual(R.doneAgainstAdded(done, [], '2026-12-10', null), []);
  assert.deepEqual(R.doneAgainstAdded(done.slice(2), added, '2026-12-10', '2026-11-27'), [], 'one week says nothing about the way it goes');
});

test('drafted again, the review keeps what the person ticked, changed and added', () => {
  const x = (id, kind, more = {}) => ({ id, kind, words: kind, value: 'v', accept: false, by: 'review', ...more });
  const draft = (proposals) => ({ from: '', to: '', title: '', projects: [{ path: 'p.md', name: 'P', changed: [], slipped: [], chase: [], quiet: false, since: 'week', proposals }] });
  const mine = { changed: { [R.changeKey('p.md', { kind: 'move', step: 'Seals' })]: { accept: true, value: '18 Dec' } }, added: { 'p.md': [x('n', 'next', { accept: true }), x('h', 'health', { by: 'assistant' })] } };
  const got = R.withMine(draft([x('0-p-health-0', 'health'), x('0-p-move-1', 'move', { step: 'Seals' }), x('0-p-move-2', 'move', { step: 'Filters' })]), mine).projects[0].proposals;
  assert.deepEqual(got.map((p) => [p.kind, p.accept, p.value]), [['health', false, 'v'], ['move', true, '18 Dec'], ['move', false, 'v'], ['next', true, 'v']]);
  assert.equal(R.withMine(draft([x('4-p-move-0', 'move', { step: 'Seals' })]), mine).projects[0].proposals[0].accept, true, 'known by what it changes, not by its place');
});

test('a new note brings its tasks to the day; a lot of them at once are an import', async () => {
  const { DayStoryService } = await load('src/main/day-story.ts');
  const now = at(10);
  const service = () => new DayStoryService({ index: {}, root: () => '/nowhere', now: () => now });
  const wait = () => new Promise((go) => setTimeout(go, 1600));
  const one = service();
  one.noteMade('Daily/2026-12-10.md', '# Thursday\n- [ ] Ring the baker\n', now - 1000);
  one.noteMade('Old.md', '- [ ] From long ago\n', at(1));
  const many = service();
  for (let i = 0; i < 9; i++) many.noteMade(`In/${i}.md`, `- [ ] Task ${i}\n`, now);
  await wait();
  assert.deepEqual(words(one.journalNow()), { 10: ['Ring the baker (Daily/2026-12-10.md)'] });
  assert.deepEqual(many.journalNow(), {});
});
