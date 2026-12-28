import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './desk-load.mjs';

const A = await load('src/shared/ahead/index.ts');
const T = '2027-03-01'; // A Monday.
const day = (n) => new Date(Date.UTC(2027, 2, 1 + n)).toISOString().slice(0, 10);
const ways = { day: 240, works: [1, 2, 3, 4, 5] };
const rooms = (o = {}) => A.roomIn({ today: T, days: 28, ways, ...o });
const w = (key, min, due, o = {}) => ({ key, words: key, min, due: due === null ? null : day(due), ...o });
const on = (laid, key) => laid.days.filter((d) => d.of.some((b) => b.key === key)).map((d) => d.iso);

test('how long: what a line says, then what such work took, then what it usually takes', () => {
  assert.deepEqual(A.takes({ words: 'Ring the bank' }), { min: 15, from: 'usual' });
  assert.equal(A.takes({ words: 'Write the report' }).min, 75);
  assert.deepEqual(A.takes({ words: 'Ring the bank', length: 40 }), { min: 40, from: 'said' });
  const learned = A.learnTakes([{ words: 'Draft the offer', length: 60, spent: 90 }, { words: 'Write the plan', length: 60, spent: 95 }, { words: 'Prepare the talk', length: 30, spent: 45 }, { words: 'Ring Ana', spent: 10 }]);
  assert.equal(learned.sorts.make.min, 90);
  assert.equal(learned.sorts.talk, undefined, 'one phone call teaches nothing');
  // An hour said is an hour and a half in practice, and it says so.
  assert.deepEqual(A.takes({ words: 'Build the shelf', length: 60 }, learned), { min: 90, from: 'said', said: 60 });
  assert.deepEqual(A.takes({ words: 'Design the menu' }, learned), { min: 90, from: 'learned' });
  assert.equal(A.takes({ words: 'Design the menu', spent: 60 }, learned).min, 30, 'what is done of it comes off');
});

test('a usual day is read from what was finished, and never guessed from too little', () => {
  const few = A.usualDay([{ iso: day(-3), min: 30 }], T, day(-60));
  assert.equal(few.tasks, null);
  assert.deepEqual(few.works, [1, 2, 3, 4, 5]);
  // Two things a day, Monday to Thursday and most Saturdays, for eight weeks.
  const did = [];
  for (let n = 1; n <= 56; n++) if ([1, 2, 3, 4, 6].includes(new Date(Date.UTC(2027, 2, 1 - n)).getUTCDay())) did.push({ iso: day(-n), min: 60 }, { iso: day(-n), min: 45 });
  const usual = A.usualDay(did, T, day(-90));
  assert.deepEqual([usual.day, usual.tasks, usual.works], [105, 2, [1, 2, 3, 4, 6]]);
});

test('a day has the room its meetings leave, and none on a day off, a holiday or away', () => {
  const r = rooms({ booked: [{ iso: day(1), at: { from: 9 * 60, to: 17 * 60 } }], holiday: (iso) => (iso === day(3) ? 'Labour Day' : null), away: [{ from: day(7), to: day(9) }], now: 13 * 60 });
  assert.equal(r[0].min, 120, 'half of today is gone, and so is half its room');
  assert.ok(r[1].min < 80 && r[1].booked === 480);
  assert.equal(r[2].min, 240);
  assert.deepEqual([r[3].off, r[5].off, r[7].off, r[9].off, r[10].off], ['Labour Day', 'Day off', 'Away', 'Away', undefined]);
});

test('the last day to start counts everything else that must be done by then', () => {
  const laid = A.layOut([w('a', 240, 4), w('b', 240, 4), w('c', 240, 4)], rooms());
  assert.deepEqual(['a', 'b', 'c'].map((k) => laid.startBy.get(k)).sort(), [day(2), day(3), day(4)]);
  assert.deepEqual(laid.misses, []);
  assert.ok(laid.days.every((d) => d.used <= d.min));
});

test('a thing others wait on is needed before they are', () => {
  const laid = A.layOut([w('lay the floor', 240, 9, { after: ['order the timber'] }), w('order the timber', 30, null)], rooms());
  assert.equal(laid.holds.get('order the timber'), 1);
  assert.ok(laid.startBy.get('order the timber') < laid.startBy.get('lay the floor'));
  assert.ok(laid.lands.get('order the timber') <= laid.lands.get('lay the floor'));
  assert.deepEqual(laid.days.flatMap((d) => d.of).find((b) => b.key === 'order the timber').why, { is: 'holds', n: 1 });
  // Two that wait on each other are not waited on for ever.
  const loop = A.layOut([w('x', 30, 3, { after: ['y'] }), w('y', 30, 3, { after: ['x'] })], rooms());
  assert.deepEqual([...loop.over].sort(), ['x', 'y']);
});

test('what will not fit is said, with the day it lands', () => {
  const laid = A.layOut([w('a', 240, 0), w('b', 240, 0), w('c', 200, 1)], rooms());
  // Two days' work for one day: as few as can be are late for it, and it is one.
  assert.equal(laid.misses.length, 1);
  assert.ok(laid.misses.every((m) => m.lands > m.due && m.by > 0));
  assert.ok(laid.startBy.get('b') < T || laid.startBy.get('a') < T);
});

test('thirty late things are spread over days with room, the ones others wait on first', () => {
  const late = Array.from({ length: 30 }, (_, i) => w(`late ${i}`, 45, -20 + (i % 15), i === 7 ? {} : {}));
  const laid = A.layOut([...late, w('next', 30, null, { after: ['late 7'] })], rooms());
  assert.equal(laid.over.length, 0);
  assert.ok(laid.days.every((d) => d.used <= d.min));
  assert.equal(on(laid, 'late 7')[0], T);
  assert.ok(new Set(late.map((l) => on(laid, l.key)[0])).size > 4);
});

test('a day somebody chose stands, a long job is split, and far work keeps out of the way', () => {
  const laid = A.layOut([w('mine', 60, 9, { planned: day(5) }), w('long', 600, 9), w('far', 30, 24), w('at two', 30, 2, { fixed: true })], rooms());
  assert.deepEqual(on(laid, 'mine'), [day(5)], 'a Saturday, because they said so');
  const parts = laid.days.flatMap((d) => d.of).filter((b) => b.key === 'long');
  assert.ok(parts.length > 1 && parts[0].part[1] === parts.length && parts.reduce((t, b) => t + b.min, 0) === 600);
  assert.ok(on(laid, 'far')[0] > day(14));
  assert.deepEqual(on(laid, 'at two'), [day(2)]);
});

test('now: one thing that fits before the next meeting, and another when asked', () => {
  const work = [w('ring', 15, 0), w('write', 120, -1, { pressing: 3 }), w('read', 30, 0)];
  const laid = A.layOut(work, rooms({ now: 9 * 60 }));
  const by = new Map(work.map((x) => [x.key, x]));
  const at = (o) => A.whatNow({ laid, work: by, minute: 9 * 60, booked: [], ...o });
  const first = at({}).one.key;
  assert.ok(first);
  const soon = at({ booked: [{ from: 9 * 60 + 25, to: 600 }] });
  assert.deepEqual([soon.one.key, soon.until], ['ring', 25]);
  assert.notEqual(at({ not: new Set([first]) }).one.key, first);
  assert.equal(at({ not: new Set(['ring', 'write', 'read']) }).one, null);
});

test('five thousand tasks are laid out in no time to notice', () => {
  const many = Array.from({ length: 5000 }, (_, i) => w(`t${i}`, 15 + (i % 5) * 15, (i % 90) - 30, i % 7 ? {} : { after: [`t${i - 1}`] }));
  const at = performance.now();
  A.layOut(many, rooms({}));
  assert.ok(performance.now() - at < 900, `${Math.round(performance.now() - at)} ms`);
});

test('one that will be late whatever is done does not take the rest down with it', () => {
  const laid = A.layOut([w('slipway', 1440, 5), w('ring', 15, -9), w('order', 15, -3)], rooms());
  assert.equal(laid.misses[0].key, 'slipway');
  assert.deepEqual([laid.lands.get('ring'), laid.lands.get('order')], [T, T]);
});

test('turned down, a long job leaves what the days after hold, but not what can’t be done yet', () => {
  const work = [w('long', 230, 1), w('next', 30, 3), w('waits', 30, 3, { after: ['next'] }), w('friday', 30, 4, { planned: day(4) })];
  const laid = A.layOut(work, rooms());
  const by = new Map(work.map((x) => [x.key, x]));
  const at = A.whatNow({ laid, work: by, minute: 9 * 60, booked: [], not: new Set(['long']) });
  assert.equal(at.one.key, 'next');
  assert.deepEqual(at.then, []);
});

test('too much for the days there are lets down as few as it can, and the small ones are still done', () => {
  const rooms = A.roomIn({ today: '2027-02-01', days: 12, ways: { day: 60, works: [1, 2, 3, 4, 5] }, now: 480 });
  const work = [
    { key: 'ring', words: 'Ring the plumber', min: 30, due: '2027-02-01' },
    { key: 'order', words: 'Order the blinds', min: 30, due: '2027-02-03' },
    { key: 'sand', words: 'Sand the floor', min: 150, due: '2027-02-03' },
    { key: 'paint', words: 'Paint the front room', min: 240, due: '2027-02-05', after: ['sand'] },
    { key: 'gate', words: 'Fix the gate', min: 60, due: '2027-02-08' },
  ];
  const laid = A.layOut(work, rooms);
  assert.deepEqual(laid.misses.map((m) => m.key).sort(), ['paint', 'sand']);
  assert.equal(laid.lands.get('ring'), '2027-02-01');
  // And no half hour of a full week is left lying about while something is waiting that can't be on time.
  assert.ok(laid.days.filter((d) => !d.off).slice(0, 5).every((d) => d.min - d.used < 30), JSON.stringify(laid.days.slice(0, 5).map((d) => [d.iso, d.min, d.used])));
});
