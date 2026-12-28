// A day as hours (src/shared/day-hours.ts): what is on at once, what is free between, where the names stand, and the
// time someone writes at the end of a task.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const H = await load('src/shared/day-hours.ts');
const h = (n, m = 0) => n * 60 + m;
const span = (from, to) => ({ from, to });

test('two at once stand side by side, and one alone has the whole height', () => {
  const placed = H.sideBySide([span(h(14), h(15)), span(h(9), h(10)), span(h(9, 30), h(11)), span(h(10), h(10, 30))]);
  assert.deepEqual(placed.map((s) => [s.from, s.row, s.deep]), [[h(9), 0, 2], [h(9, 30), 1, 2], [h(10), 0, 2], [h(14), 0, 1]]);
  assert.deepEqual(H.sideBySide([]), []);
});

test('two that start well apart lie like cards, and two that start close together stand side by side', () => {
  const placed = (...of) => H.across(H.sideBySide(of));
  const across = (...of) => placed(...of).map((x) => [x.left, x.wide].map((n) => Math.round(n * 100)));
  assert.deepEqual(across(span(h(11), h(12)), span(h(11, 30), h(12, 15))), [[0, 100], [33, 67]], 'the later one lies over its lower half');
  assert.deepEqual(across(span(h(11), h(12)), span(h(11, 15), h(12))), [[0, 50], [50, 50]]);
  assert.deepEqual(across(span(h(9), h(12)), span(h(9), h(10)), span(h(10, 30), h(11))), [[0, 50], [50, 50], [50, 50]], 'one close pair keeps all of them side by side');
  assert.deepEqual(across(span(h(9), h(10)), span(h(10), h(11))), [[0, 100], [0, 100]], 'one after the other each has the whole of it');
  assert.deepEqual(placed(span(h(11), h(12)), span(h(11, 30), h(12, 15))).map((x) => x.clear), [30, 45], 'half an hour shows before the next lies over it');
  assert.deepEqual(placed(span(h(11), h(12)), span(h(11, 15), h(12))).map((x) => x.clear), [60, 45]);
});

test('what is free is what is left between, long enough to use', () => {
  assert.deepEqual(H.freeTimes([span(h(11), h(12)), span(h(14, 30), h(15, 30))], h(9, 45), h(18)), [span(h(9, 45), h(11)), span(h(12), h(14, 30)), span(h(15, 30), h(18))]);
  assert.deepEqual(H.freeTimes([span(h(9), h(10)), span(h(10, 15), h(18))], h(9), h(18)), [], 'a quarter of an hour is not');
  assert.deepEqual(H.freeTimes([span(h(7), h(12)), span(h(9), h(10))], h(8), h(13)), [span(h(12), h(13))], 'one inside another ends nothing early');
  assert.deepEqual(H.freeTimes([span(h(19), h(20))], h(8), h(18)), [span(h(8), h(18))], 'one after the end cuts nothing off');
  assert.deepEqual(H.freeTimes([], h(19), h(18)), [], 'the day is over');
});

test('the hours a day’s meetings take count two at once as one', () => {
  assert.equal(H.minutesTaken([span(h(9), h(10)), span(h(9, 30), h(11)), span(h(14), h(15))]), 180);
  assert.equal(H.minutesTaken([]), 0);
});

test('names stand under their places, none over another, and no line drops through a name', () => {
  const clear = (of, width) => {
    const placed = H.namesUnder(of, width);
    placed.forEach((a, i) => placed.forEach((b, j) => {
      if (i === j) return;
      if (a.row === b.row) assert.ok(a.left + of[i].wide < b.left || b.left + of[j].wide < a.left, `${i} and ${j} touch`);
      // What drops to a lower row passes beside every name above it.
      if (a.row > b.row) assert.ok(of[i].at <= b.left || of[i].at >= b.left + of[j].wide, `the line of ${i} runs through ${j}`);
    }));
    return placed;
  };
  const run = clear([{ at: 200, wide: 180 }, { at: 250, wide: 160 }, { at: 300, wide: 150 }, { at: 560, wide: 40 }], 600);
  assert.deepEqual(run.map((p) => p.row), [2, 1, 0, 0], 'the first of a run hangs lowest');
  assert.deepEqual(clear([{ at: 0, wide: 200 }, { at: 210, wide: 100 }, { at: 400, wide: 150 }], 600).map((p) => p.row), [1, 0, 0], 'the ones with room share the first row');
  clear([{ at: 198, wide: 210 }, { at: 296, wide: 210 }, { at: 370, wide: 160 }, { at: 469, wide: 123 }], 592);
  assert.equal(H.namesUnder([{ at: 560, wide: 120 }], 600)[0].left, 480, 'one near the end stays on the page');
});

test('a length and a time are written the way they are read', () => {
  assert.deepEqual([45, 60, 135].map(H.howLong), ['45 min', '1 h', '2 h 15']);
  assert.equal(H.timeText(h(9, 5)), '09:05');
});

test('an event is only the part of it that falls on the day', () => {
  assert.deepEqual(H.onDay('2026-12-10T09:00:00', '2026-12-10T10:30:00', '2026-12-10'), span(h(9), h(10, 30)));
  assert.deepEqual(H.onDay('2026-12-09T22:00:00', '2026-12-10T06:00:00', '2026-12-10'), span(0, h(6)));
  assert.deepEqual(H.onDay('2026-12-10T22:00:00', '2026-12-11T06:00:00', '2026-12-10'), span(h(22), h(24)));
  assert.equal(H.onDay('2026-12-09T22:00:00', '2026-12-10T00:00:00', '2026-12-10'), null, 'it ended at midnight');
  assert.equal(H.onDay('2026-12-12T09:00:00', '2026-12-12T10:00:00', '2026-12-10'), null);
});

test('a time at the end of the words is the task’s time, and any other number stays in them', () => {
  const read = (s) => { const t = H.timeWritten(s); return [t.words, t.at]; };
  assert.deepEqual(read('Ring Tom at 3 pm'), ['Ring Tom', h(15)]);
  assert.deepEqual(read('Ring Tom 9:30am'), ['Ring Tom', h(9, 30)]);
  assert.deepEqual(read('Open the shop at 07:15'), ['Open the shop', h(7, 15)]);
  assert.deepEqual(read('Order 40 cups'), ['Order 40 cups', null]);
  assert.deepEqual(read('Pay invoice 12'), ['Pay invoice 12', null]);
  assert.deepEqual(read('3 pm'), ['3 pm', null], 'a time alone is no task');
});

test('the last days each have their sum, and none is drawn from before anything was written down', () => {
  const days = [{ iso: '2026-12-10' }, { iso: '2026-12-10' }, { iso: '2026-12-08' }, { iso: '2026-11-01' }];
  assert.deepEqual(H.byDay(days, '2026-12-10', 4), [{ iso: '2026-12-07', n: 0 }, { iso: '2026-12-08', n: 1 }, { iso: '2026-12-09', n: 0 }, { iso: '2026-12-10', n: 2 }]);
  assert.deepEqual(H.byDay(days, '2026-12-10', 7, '2026-12-08').map((d) => d.iso), ['2026-12-08', '2026-12-09', '2026-12-10']);
});
