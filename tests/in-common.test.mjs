// node --test tests/in-common.test.mjs — what notes of one kind have in common, for the figures at the top of their page.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { inCommon, standsAt } = await load('src/shared/in-common.ts');
const today = '2026-12-10';
const rows = (list) => list.map(([title, props]) => ({ path: `${title}.md`, title, folder: '', mtime: 0, tags: [], props }));

test('goals: how far each has come and where it should be, and the last days ahead', () => {
  const c = inCommon(rows([
    ['Cup twelve new lots', { status: 'On track', category: 'Learning', started: '2026-11-01', by: '2027-06-30', unit: 'lots', start_value: 0, target_value: 12, current: 5 }],
    ['Open on time', { status: 'On track', category: 'Career', started: '2026-10-20', by: '2027-02-12', unit: 'tasks', start_value: 0, target_value: 20, current: 12 }],
    ['Run forty mornings', { status: 'On track', category: 'Health', started: '2026-11-30', by: '2027-04-30', unit: 'runs', start_value: 0, target_value: 40, current: 9 }],
  ]), today);
  assert.deepEqual(c.far.map((f) => f.say), ['5 of 12 lots', '12 of 20 tasks', '9 of 40 runs']);
  assert.ok(c.far[1].part === 0.6 && c.far[1].due > 0.4 && c.far[1].due < 0.5, 'ahead of where it should be');
  assert.deepEqual(c.dates.of.map((d) => d.iso), ['2027-02-12', '2027-04-30', '2027-06-30']);
  assert.equal(c.stage, null, 'one status for all of them, and a category each, count nothing');
  assert.equal(c.alike, 'On track');
  assert.equal(c.measure, null, 'where it starts and where it is meant to get to are not measures');
});

test('bills: counted by how often they come, each amount by name, the most first', () => {
  const bill = (title, amount, cycle, due) => [title, { amount, cycle, due, status: 'Active', autopay: 'Yes', remind: 7 }];
  const c = inCommon(rows([bill('Rates', 480, 'Quarterly', '2027-02-01'), bill('Power', 312.5, 'Monthly', '2026-12-20'), bill('Gas', 145, 'Monthly', '2026-12-01'), bill('Internet', 95, 'Monthly', '2026-12-15')]), today);
  assert.deepEqual([c.stage.key, c.stage.of.map((s) => [s.label, s.n])], ['cycle', [['Monthly', 3], ['Quarterly', 1]]]);
  assert.deepEqual([c.measure.key, c.measure.each, c.measure.money, c.measure.total, c.measure.of.map((b) => b.label)], ['amount', true, true, 1032.5, ['Rates', 'Power', 'Gas', 'Internet']]);
  assert.deepEqual([[...c.late], [...c.soon]], [['Gas.md'], ['Internet.md', 'Power.md']]);
});

test('many notes: a number in round steps that hold every one of them, a mark out of five by itself', () => {
  const many = inCommon(rows(Array.from({ length: 20 }, (_, i) => [`Lot ${i}`, { price: 12 + i * 7, rating: (i % 5) + 1, year: 2020 + (i % 3) }])), today);
  assert.equal(many.measure.key, 'price');
  assert.equal(many.measure.of.reduce((n, b) => n + b.n, 0), 20);
  assert.ok(many.measure.of.length >= 4 && many.measure.of.length <= 9, `${many.measure.of.length} steps`);
  assert.deepEqual(many.measures, ['price', 'rating'], 'a year is a name, not a measure');
  const marks = inCommon(rows(Array.from({ length: 20 }, (_, i) => [`Lot ${i}`, { rating: (i % 5) + 1 }])), today, { measure: 'rating' });
  assert.deepEqual(marks.measure.of.map((b) => [b.label, b.n]), [['1', 4], ['2', 4], ['3', 4], ['4', 4], ['5', 4]]);
});

test('stages stand in their own order, say what is good and bad, and find their notes again', () => {
  const list = rows([['A', { status: 'Exploring' }], ['B', { status: 'new' }], ['C', { status: 'New' }], ['D', { status: 'Done' }], ['E', {}]]);
  const c = inCommon(list, today, { orderOf: () => ['New', 'Exploring', 'Planned', 'Parked', 'Done'] });
  assert.deepEqual(c.stage.of.map((s) => [s.label, s.n, s.tone]), [['New', 2, undefined], ['Exploring', 1, undefined], ['Done', 1, 'ok'], ['Not said', 1, undefined]]);
  for (const s of c.stage.of) assert.equal(list.filter((r) => standsAt(r, c.stage.key, s.id)).length, s.n, s.label);
});

test('what the kind gives a choice of comes before what is only written, the most first where there is no order, tags last', () => {
  const lot = (title, origin, verdict, tags = []) => ({ path: `${title}.md`, title, folder: '', mtime: 0, tags, props: { origin, verdict } });
  const lots = [lot('A', 'brazil', 'Tried', ['milk']), lot('B', 'Kenya', 'Liked', ['filter', 'milk']), lot('C', 'Kenya', 'Liked', ['filter']), lot('D', 'Kenya', 'Tried', ['milk'])];
  const c = inCommon(lots, today, { orderOf: (key) => (key === 'verdict' ? ['Liked', 'Tried', 'Not for us'] : []) });
  assert.deepEqual(c.stages, ['verdict', 'origin', 'file.tags']);
  assert.deepEqual([c.stage.of.map((s) => s.label), c.also.of.map((s) => [s.label, s.n])], [['Liked', 'Tried'], [['Kenya', 3], ['Brazil', 1]]]);
  const tagged = (tagsOf) => inCommon(lots.map((r) => ({ ...r, tags: tagsOf(r) })), today).stages;
  assert.deepEqual(tagged((r) => (r.title === 'A' ? ['lot', 'milk'] : ['lot'])), ['origin', 'verdict'], 'a tag they all have, or that one has, counts nothing');
  const tags = inCommon(lots, today, { stage: 'file.tags' }).stage;
  assert.deepEqual(tags.of.map((s) => [s.label, s.n]), [['milk', 3], ['filter', 2]]);
  assert.deepEqual(lots.filter((r) => standsAt(r, tags.key, 'milk')).map((r) => r.title), ['A', 'B', 'D']);
});

test('papers run out; a day that has been is not late; what is finished is neither', () => {
  const papers = inCommon(rows([['Lease', { expires: '2029-11-12' }], ['Insurance', { expires: '2026-07-01' }], ['Licence', { expires: '2026-12-30' }]]), today);
  assert.deepEqual([papers.dates.runsOut, [...papers.late], [...papers.soon]], [true, ['Insurance.md'], ['Licence.md']]);
  const trips = inCommon(rows([['Expo', { starts: '2027-03-12' }], ['Beach', { starts: '2026-01-05' }], ['Farm', { starts: '2026-12-12' }]]), today);
  assert.deepEqual([trips.late.size, trips.dates.of.map((d) => d.title)], [0, ['Farm', 'Expo']]);
  const jobs = inCommon(rows([['One', { due: '2026-12-01', status: 'Done' }], ['Two', { due: '2026-12-02', status: 'Active' }], ['Three', { due: '2026-12-20', status: 'Active' }]]), today);
  assert.deepEqual([[...jobs.late], [...jobs.over]], [['Two.md'], ['One.md']]);
});

test('two notes, or facts that differ every time, have nothing in common', () => {
  const none = inCommon(rows([['A', { status: 'Active', amount: 4 }], ['B', { status: 'Done', amount: 5 }]]), today);
  assert.deepEqual([none.stage, none.measure, none.dates, none.far], [null, null, null, []]);
  assert.equal(inCommon(rows([['A', { kind: 'x' }], ['B', { kind: 'y' }], ['C', { kind: 'z' }]]), today).stage, null);
});
