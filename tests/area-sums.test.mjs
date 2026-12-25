// node --test tests/area-sums.test.mjs — the days an area has coming, for the line at the top of its page.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { comingDates, fitOnLine } = await load('src/shared/area-sums.ts');
const { readDay } = await load('src/shared/timeline.ts');
const today = readDay('2026-12-10', 0);

test('the last day of each project and the key dates near it, soonest first', () => {
  const said = comingDates([
    { path: 'A.md', name: 'Cafe', due: '2027-02-12', dates: [{ what: 'Tiles [[land|arrive]]', when: '2026-12-14', done: false }, { what: 'Lease signed', when: '2026-11-30', done: true }, { what: 'Party', when: '2027-06-01', done: false }] },
    { path: 'B.md', name: 'Prices', due: '2026-12-07' },
  ], today);
  assert.deepEqual(said.map((d) => [d.iso, d.name, d.is]), [['2026-12-07', 'Prices', 'late'], ['2026-12-14', 'Tiles arrive', 'next'], ['2027-02-12', 'Cafe', 'end']]);
});

test('a key date on the last day is said once, and a project with no day says nothing', () => {
  assert.deepEqual(comingDates([{ path: 'A.md', name: 'Launch', due: '2026-12-18', dates: [{ what: 'Launch day', when: '2026-12-18', done: false }] }, { path: 'B.md', name: 'Someday' }], today).map((d) => d.name), ['Launch']);
});

test('only what can be read is on the line, and what is late before anything else', () => {
  const day = (n, name, is) => ({ id: name, path: 'A.md', iso: `2026-12-${n}`, name, is });
  const all = [day('07', 'Wholesale prices for 2027', 'late'), day('11', 'Homepage signed off', 'next'), day('12', 'Third morning', 'next'), day('13', 'First production roast', 'next'), day('14', 'Joinery installed', 'next'), day('15', 'Barista training days', 'end'), { ...day('07', 'Bakery partnership', 'end'), iso: '2027-03-05' }];
  const wide = fitOnLine(all, today, 1100);
  assert.ok(wide.length >= 3 && wide.length < all.length, `${wide.length} of ${all.length}`);
  assert.deepEqual(wide.map((d) => d.iso), wide.map((d) => d.iso).toSorted(), 'soonest first');
  for (const name of ['Wholesale prices for 2027', 'Barista training days', 'Bakery partnership']) assert.ok(wide.some((d) => d.name === name), name);
  // Narrower, the far one goes: it would press the near ones together.
  const thin = fitOnLine(all, today, 500).map((d) => d.name);
  assert.ok(thin.includes('Wholesale prices for 2027') && !thin.includes('Bakery partnership'), thin.join(', '));
  assert.equal(fitOnLine([], today, 1100).length, 0);
});
