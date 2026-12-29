// node --test tests/mend.test.mjs — a day that slipped, laid out again: as little moved as can be, nothing on top of
// anything, nothing lost, and who should be told.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const M = await load('src/shared/mend.ts');
const at = (h, m = 0) => h * 60 + m;
const job = (key, from, min, more = {}) => ({ key, words: key, at: from, min, need: 1, people: [], ...more });
const meet = (name, from, to, more = {}) => ({ name, from, to, people: [], ...more });
const DAYS = [{ iso: '2026-06-02', left: 60 }, { iso: '2026-06-03', left: 240 }];
const mend = (o) => M.mendDay({ minute: at(10), jobs: [], meets: [], days: DAYS, ...o });

test('a day going as it was meant to is left alone', () => {
  assert.equal(mend({}), null);
  assert.equal(mend({ jobs: [job('Order paint', at(11), 30)], meets: [meet('Stand-up', at(9), at(9, 30))] }), null);
  assert.equal(mend({ jobs: [job('Order paint', at(9, 45), 30)] }), null, 'its time has begun, and is not over');
  assert.equal(mend({ jobs: [job('Order paint', at(9), 30)], working: 'Order paint' }), null, 'it is being done now');
});

test('a job whose time went by gets the next free time, and the others stay', () => {
  const m = mend({ jobs: [job('Order paint', at(9), 30), job('Ring the roofer', at(10, 30), 30)], meets: [meet('Site walk', at(11), at(12))] });
  assert.deepEqual(m.slipped, ['Order paint']);
  assert.deepEqual(m.stays, ['Ring the roofer']);
  assert.deepEqual(m.moves, [{ key: 'Order paint', from: at(10), to: at(10, 30) }]);
  assert.deepEqual([m.later, m.tell, m.over], [[], [], null]);
});

test('a meeting that ran over pushes what it runs into, and says who is kept waiting', () => {
  const m = mend({
    minute: at(11, 10),
    meets: [meet('Site walk', at(10), at(11, 45), { meant: at(11) }), meet('Tile samples', at(11, 30), at(12), { people: ['Dana Reyes', 'Ola Finch'] })],
    jobs: [job('Order paint', at(11), 30), job('Write the list', at(15), 30)],
  });
  assert.deepEqual(m.over, { name: 'Site walk', by: 45 });
  assert.deepEqual(m.moves, [{ key: 'Order paint', from: at(12, 5), to: at(12, 35) }]);
  assert.deepEqual(m.stays, ['Write the list']);
  assert.deepEqual(m.tell.map((t) => [t.who, t.meeting]), [['Dana Reyes', { name: 'Tile samples', from: at(11, 30), late: 15 }], ['Ola Finch', { name: 'Tile samples', from: at(11, 30), late: 15 }]]);
});

test('with no room left, the less needed gives its place, and goes to the next day with room', () => {
  const m = mend({ minute: at(16), jobs: [job('Send Dana the price', at(14), 60, { need: 3, people: ['Dana Reyes'] }), job('Sort the shelf', at(16), 120, { need: 0, people: ['Ola Finch'] })] });
  assert.deepEqual(m.moves, [{ key: 'Send Dana the price', from: at(16), to: at(17) }]);
  assert.deepEqual(m.later, [{ key: 'Sort the shelf', day: '2026-06-03' }], 'the first day with room for all of it');
  assert.deepEqual(m.tell, [{ who: 'Ola Finch', jobs: ['Sort the shelf'] }]);
  const full = mend({ minute: at(16), jobs: [job('Sort the shelf', at(14), 60, { need: 0 }), job('Send the price', at(16), 120, { need: 3 })] });
  assert.deepEqual([full.moves, full.later.map((l) => l.key), full.stays], [[], ['Sort the shelf'], ['Send the price']]);
});

test('after the day is over everything left goes to days that have room, each room spent once', () => {
  const m = mend({ minute: at(19), jobs: [job('a', at(9), 45), job('b', at(10), 45), job('c', at(11), 45)] });
  assert.deepEqual(m.moves, []);
  assert.deepEqual(m.later.map((l) => l.day), ['2026-06-02', '2026-06-03', '2026-06-03']);
});

test('five hundred odd days: nothing lost or doubled, nothing on top of anything, nothing before now or after six', () => {
  let s = 7;
  const r = (n) => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) >>> 0), Math.floor((s / 2 ** 32) * n));
  for (let k = 0; k < 500; k++) {
    const minute = at(8) + r(620);
    const meets = Array.from({ length: r(5) }, (_, i) => { const from = at(8) + r(110) * 5; const to = from + 15 + r(6) * 15; return meet(`m${i}`, from, to + (r(4) ? 0 : 30), { meant: to, people: ['Dana Reyes'] }); });
    const jobs = Array.from({ length: r(9) }, (_, i) => job(`j${i}`, at(8) + r(115) * 5, 10 + r(12) * 10, { need: r(4), people: r(2) ? ['Ola Finch'] : [] }));
    const m = mend({ minute, jobs, meets });
    if (!m) continue;
    const all = [...m.moves.map((x) => x.key), ...m.later.map((x) => x.key), ...m.stays].sort();
    assert.deepEqual(all, jobs.map((j) => j.key).sort(), `day ${k}: every job once`);
    for (const x of m.moves) {
      assert.ok(x.from >= minute && x.to <= at(18), `day ${k}: ${x.from} to ${x.to} at ${minute}`);
      for (const o of [...m.moves.filter((y) => y !== x), ...jobs.filter((j) => m.stays.includes(j.key)).map((j) => ({ from: j.at, to: j.at + j.min })), ...meets]) assert.ok(x.to <= o.from || x.from >= o.to, `day ${k}: ${JSON.stringify(x)} on ${JSON.stringify(o)}`);
    }
  }
});
