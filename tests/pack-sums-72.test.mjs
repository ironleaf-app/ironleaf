// The sums the packs' figures draw (src/shared/pack-sums.ts, health-sums.ts): what is left each week, a month against
// the last, a habit's squares, a goal's pace, a day against its aim. Nothing is guessed: what isn't known is left out.

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-packsums-'));
let P;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, ['pack-sums', 'health-sums', 'pack-dates'].map((f) => `export * from ${JSON.stringify(path.join(root, `src/shared/${f}.ts`))};`).join('\n') + `\nexport { emptyDb } from ${JSON.stringify(path.join(root, 'src/shared/health.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'sums.mjs'), format: 'esm' }, logLevel: 'silent' });
  P = await import(pathToFileURL(path.join(work, 'sums.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const TODAY = '2026-12-10'; // a Thursday

test('money: what is left each week, else in against out, else what goes out', () => {
  const weeks = [{ start: '2026-12-07', end: '2026-12-13', out: 200, in: 0, balance: 350.5 }, { start: '2026-12-14', end: '2026-12-20', out: 90, in: 780, balance: 1040.5 }];
  const left = P.weeksAhead({ weeks, tightest: { start: '2026-12-07' }, totalIn: 780 }, 400);
  assert.equal(left.kind, 'left');
  assert.deepEqual(left.weeks.map((w) => w.n), [-49.5, 640.5], 'a cost of $400 is off every week');
  assert.deepEqual(left.weeks.map((w) => w.tightest), [true, false]);
  const none = weeks.map((w) => ({ ...w, balance: null }));
  assert.deepEqual(P.weeksAhead({ weeks: none, tightest: null, totalIn: 780 }).weeks.map((w) => [w.n, w.down]), [[0, 200], [780, 90]]);
  assert.equal(P.weeksAhead({ weeks: none, tightest: null, totalIn: 0 }).kind, 'out');
});

test('money: a month by category beside the one before, and what a month usually comes to', () => {
  const months = [
    { month: '2026-10', total: 300, byCategory: { Food: 300 } },
    { month: '2026-11', total: 500, byCategory: { Food: 400, Rent: 100 } },
    { month: '2026-12', total: 120, byCategory: { Food: 80, Fuel: 40 } },
  ];
  assert.deepEqual(P.againstLast(months, '2026-12'), [{ name: 'Food', n: 80, last: 400 }, { name: 'Fuel', n: 40, last: 0 }, { name: 'Rent', n: 0, last: 100 }]);
  assert.deepEqual(P.againstLast(months, '2026-12', ['Rent']).map((x) => x.name), ['Food', 'Fuel']);
  assert.equal(P.usualMonth(months, '2026-12'), 400, 'the month not over yet is not counted');
  assert.equal(P.usualMonth(months.slice(1), '2026-12'), null, 'one month is not a habit');
  assert.equal(P.monthGone('2026-12', TODAY), 10 / 31);
  assert.deepEqual([P.monthGone('2026-11', TODAY), P.monthGone('2027-01', TODAY)], [1, 0]);
});

test('habits: a square a day, none missed before it was started, today still to come', () => {
  const days = P.daysKept(['2026-12-02', '2026-12-04'], TODAY, 17, '2026-12-01');
  assert.equal(days[0].iso, '2026-11-30', 'it starts with the week it was started');
  assert.deepEqual(days.slice(0, 5).map((d) => d.is), ['before', 'no', 'yes', 'no', 'yes']);
  assert.equal(days.at(-1).is, 'none', 'today is not missed until it is over');
  assert.equal(P.daysKept([], TODAY, 3, '2026-01-01').length, 18, 'never more weeks than asked for');
  assert.deepEqual(P.ticksByWeek([{ days: ['2026-12-01', '2026-12-08', '2026-12-09'] }], TODAY, 13), [{ week: '2026-11-30', n: 1 }, { week: '2026-12-07', n: 2 }]);
  assert.deepEqual(P.ticksByWeek([{ days: [] }], TODAY, 13), []);
});

const goal = (more) => ({ name: 'Run 100 km', path: 'Goals/Run.md', started: '2026-09-11', by: '2027-03-10', closed: false, progress: 0.4, progressFrom: 'value', startValue: 0, targetValue: 100, milestones: [], ...more });
test('goals: where it is beside an even pace, and the day that pace leads to', () => {
  assert.equal(P.aheadBy(goal({}), TODAY), -10, 'half the time gone, 40 of 100 done');
  assert.equal(P.aheadBy(goal({ progressFrom: 'habits' }), TODAY), null);
  const line = P.goalLine(goal({}), TODAY);
  assert.deepEqual(line.line, [{ iso: '2026-09-11', n: 0 }, { iso: TODAY, n: 40 }], 'a number is known at its start and today, and no day between');
  assert.equal(line.leads, '2027-04-24', '60 to go at 40 in 90 days');
  const steps = P.goalLine(goal({ progressFrom: 'milestones', progress: 0.5, milestones: [{ title: 'Shoes', done: true, doneOn: '2026-10-01' }, { title: 'Race', done: false }] }), TODAY);
  assert.deepEqual([steps.of, steps.finished.length], [2, 1]);
  assert.equal(P.goalLine(goal({ started: TODAY }), TODAY), null, 'started today: nothing to draw');
});

const db = () => ({ ...P.emptyDb(0), targets: { kcal: 2000, protein: 100, sessionsPerWeek: 3, sleep: 8 } });
test('health: a day against what you are after, and nothing written is not nought', () => {
  const d = { ...db(), meals: [{ id: 'm', day: TODAY, meal: 'lunch', what: 'Roll', kcal: 500, protein: 120, at: 0 }], entries: [{ id: 'e', day: TODAY, measure: 'sleep', n: 6, at: 0 }] };
  const by = Object.fromEntries(P.dayAims(d, TODAY).map((a) => [a.id, a]));
  assert.deepEqual([by.kcal.n, by.kcal.of, P.partOfAim(by.kcal)], [500, 2000, 0.25]);
  assert.equal(P.partOfAim(by.protein), 1, 'past the aim is there, not more');
  assert.equal(by.water.n, null);
  assert.equal(by.sleep.n, 6);
  const days = P.aimByDay(d, 'kcal', TODAY, 3);
  assert.deepEqual(days.map((x) => x.n), [null, null, 500]);
  assert.deepEqual(P.daysSum(days, 400), { days: 1, average: 500, reached: 1 });
});

test('health: a night by the day of the week, Monday first, once there are two of each', () => {
  const nights = Array.from({ length: 14 }, (_, i) => ({ day: P.daysAgo(TODAY, i), n: i === 0 ? 9 : 7 }));
  assert.equal(P.weekdayAt(TODAY), 3, 'a Thursday');
  assert.deepEqual(P.byWeekday(nights), [7, 7, 7, 8, 7, 7, 7]);
  assert.deepEqual(P.byWeekday(nights.slice(1)), [], 'one Thursday says nothing about Thursdays');
  assert.deepEqual(P.byWeekday(nights.map((d, i) => (i ? d : { ...d, n: null }))), [], 'a night not written down is not a night of nought');
});

test('health: yes, no and nothing said are three different squares', () => {
  const said = (day, yes) => ({ id: day, day, measure: 'stretch', yes, at: 0 });
  const days = P.answeredDays({ ...db(), entries: [said('2026-12-07', true), said('2026-12-08', false)] }, 'stretch', TODAY, 4);
  assert.deepEqual(days.map((d) => d.is), ['yes', 'no', 'none', 'none']);
});

test('health: sessions by the week, sets by muscle against the week before, and each lift’s best a day', () => {
  const squat = (day, weight, reps) => ({ id: day, day, title: 'Legs', kind: 'strength', minutes: 40, at: 0, exercises: [{ name: 'Goblet squat', sets: [{ weight: 5, reps: 20, kind: 'warm-up' }, { weight, reps }, { weight: weight - 2, reps }] }] });
  const d = { ...db(), sessions: [squat('2026-11-25', 20, 1), squat('2026-12-01', 22, 10), squat('2026-12-08', 24, 10)] };
  assert.deepEqual(P.sessionWeeks(d, TODAY, 12).map((w) => [w.week, w.n, w.minutes]), [['2026-11-23', 1, 40], ['2026-11-30', 1, 40], ['2026-12-07', 1, 40]], 'from the week of the first');
  const quads = P.musclesAgainstLast(d, TODAY).find((m) => m.muscle === 'quads');
  assert.deepEqual([quads.sets, quads.last], [2, 2]);
  const [lift] = P.lifts(d);
  assert.deepEqual(lift.days, [{ iso: '2026-11-25', n: 20 }, { iso: '2026-12-01', n: 29.3 }, { iso: '2026-12-08', n: 32 }]);
  assert.equal(lift.kg, true);
});

test('what is charged each period comes to a year; something paid once is no cost of a year', () => {
  assert.deepEqual([['Monthly', 520], ['Quarterly', 1150], ['Yearly', 1980], ['Fortnightly', 10], ['One-off', 900]].map(([period, n]) => P.aYear(n, period)), [6240, 4600, 1980, 260, 0]);
  assert.equal(P.aYear(null, 'Monthly'), 0);
});

test('a trip’s costs by kind: bookings and spending together, the most first, nothing for what is free', () => {
  const trip = { bookings: [{ kind: 'Ferry', cost: 96 }, { kind: 'Hotel', cost: 380 }, { kind: 'Activity', cost: 0 }, { kind: 'Ferry', cost: null }], expenses: [{ category: 'Transport', amount: 24.5 }, { category: 'Food', amount: 61 }] };
  assert.deepEqual(P.tripCosts([trip]), [{ kind: 'Accommodation', amount: 380 }, { kind: 'Transport', amount: 120.5 }, { kind: 'Food', amount: 61 }]);
  assert.deepEqual(P.tripCosts([]), []);
});

test('a machine day by day: the worst of each day, days nobody looked, and nothing before the first check', () => {
  const log = [
    { date: '2026-12-08', status: 'Up', note: 'Disk 81% used, memory 3.2 of 8 GB, 4 updates waiting' },
    { date: '2026-12-10', status: 'Down', note: 'No reply' },
    { date: '2026-12-10', status: 'Up', note: 'Disk 91% used' },
  ];
  assert.deepEqual(P.daysChecked(log, '2026-12-10', 4).map((d) => d.is), ['before', 'yes', 'none', 'bad']);
  assert.equal(P.daysChecked(log, '2026-12-10', 1)[0].say, 'Today: Down. No reply');
  assert.equal(P.daysChecked([{ date: '2026-12-10', status: 'Up', note: 'Disk 91% used' }], '2026-12-10', 1)[0].is, 'warn', 'nearly full is worth a look');
  assert.deepEqual(P.lastRead(log), { iso: '2026-12-10', disk: 91, memory: null, updates: null, security: null });
  assert.equal(P.lastRead([{ date: '2026-12-10', status: 'Down', note: 'No reply' }]), null);
  assert.deepEqual(P.diskOver(log), [{ iso: '2026-12-08', n: 81 }, { iso: '2026-12-10', n: 91 }]);
});

test('a website’s checks: how long it took, and the last of them as squares', () => {
  assert.deepEqual(['320 ms', '2.1 s', '1,250 ms', 'no reply', ''].map(P.answeredIn), [320, 2100, 1250, null, null]);
  const checks = [
    { date: '2026-12-10', status: 'Slow', response: '4 s', note: '' },
    { date: '2026-12-08', status: 'Up', response: '320 ms', note: '' },
    { date: '2026-12-09', status: 'Down', response: '', note: 'Timed out' },
    { date: null, status: 'Up', response: '', note: 'No day' },
  ];
  assert.deepEqual(P.siteChecks(checks, '2026-12-10').map((c) => c.is), ['yes', 'bad', 'warn']);
  assert.equal(P.siteChecks(checks, '2026-12-10', 1).length, 1);
  assert.match(P.siteChecks(checks, '2026-12-10')[1].say, /Down, Timed out$/);
});

test('what came in each week, this one said to be still going', () => {
  const weeks = P.cameIn(['2026-12-07', '2026-12-10', '2026-12-06', null, '2026-01-01'], '2026-12-10', 3);
  assert.deepEqual(weeks, [{ id: '2026-11-23', n: 0, part: false }, { id: '2026-11-30', n: 1, part: false }, { id: '2026-12-07', n: 2, part: true }]);
});

test('how far off a day is, as far as it matters', () => {
  assert.deepEqual([0, 1, -1, 12, -60, 61, -213, 400, 730, -1126, NaN].map(P.farOff), ['today', 'tomorrow', 'yesterday', 'in 12 days', '60 days ago', 'in 2 months', '7 months ago', 'in 13 months', 'in 2 years', '3 years ago', '']);
});

test('what keeping a home up has cost, year by year: a year with nothing in it still stands there', () => {
  const rows = [{ date: '2024-05-04', cost: 160 }, { date: '2026-03-14', cost: 95 }, { date: '2026-05-23', cost: 140 }, { date: '2026-06-01', cost: null }, { date: null, cost: 50 }];
  assert.deepEqual(P.paidByYear(rows, '2026-12-10'), [{ id: '2024', n: 160, part: false }, { id: '2025', n: 0, part: false }, { id: '2026', n: 235, part: true }]);
  assert.deepEqual(P.paidByYear([], '2026-12-10'), []);
});

test('cars: what they cost by kind this year and last, how far to the next service, and the kilometres by tax year', () => {
  const van = { odometer: 80640, serviceKm: 86000, serviceDue: '2027-01-20', fills: [{ date: '2026-11-28', cost: 94 }, { date: '2025-12-20', cost: 80 }, { date: '2025-11-01', cost: 60 }, { date: '2024-01-01', cost: 500 }], services: [{ date: '2026-07-20', odometer: 76000, what: 'Six-month service', cost: 420 }, { date: '2025-11-08', odometer: 69100, what: 'Tyres', cost: 880 }] };
  assert.deepEqual(P.carCosts([van], '2026-12-10'), [{ kind: 'Six-month service', n: 420, was: 0 }, { kind: 'Fuel', n: 174, was: 60 }], 'the tyres were the year before, so they are no cost of this one');
  assert.deepEqual(P.towardsService(van, '2026-12-10'), { part: 0.464, by: 'km', gone: 4640, all: 10000 });
  const days = P.towardsService({ ...van, serviceKm: null }, '2026-12-10');
  assert.equal(days.by, 'days');
  assert.equal(Math.round(days.part * 100), 78);
  assert.equal(P.towardsService({ ...van, services: [] }, '2026-12-10'), null, 'nothing is known of the last one');
  const trips = [{ date: '2026-07-01', km: 100, reason: 'Markets' }, { date: '2026-06-30', km: 40.5, reason: 'markets' }, { date: '2024-08-01', km: 10, reason: '' }, { date: null, km: 9, reason: 'Port' }];
  assert.deepEqual(P.kmByYear(trips, '2026-12-10'), [{ id: '2024-25', n: 10, trips: 1, part: false }, { id: '2025-26', n: 40.5, trips: 1, part: false }, { id: '2026-27', n: 100, trips: 1, part: true }]);
  assert.equal(P.taxYear('2027-06-30'), '2026-27');
  assert.deepEqual(P.kmByReason(trips), [{ reason: 'Markets', km: 140.5, trips: 2 }, { reason: 'Port', km: 9, trips: 1 }]);
});

test('lists: what its things were given, else where or for whom what is left is; nothing when every line is the same', () => {
  const thing = (x) => ({ state: 'open', rating: null, where: '', for: '', price: null, ...x });
  const read = [5, 4, 4, 2].map((rating) => thing({ state: 'done', rating }));
  assert.deepEqual(P.listCut(read), { by: 'rating', rows: [{ id: '5', n: 1, cost: 0 }, { id: '4', n: 2, cost: 0 }, { id: '3', n: 0, cost: 0 }, { id: '2', n: 1, cost: 0 }, { id: '1', n: 0, cost: 0 }] });
  const shop = [thing({ where: 'Grocer' }), thing({ where: 'grocer' }), thing({ where: 'Markets' }), thing({}), thing({ where: 'Hardware', state: 'done' })];
  assert.deepEqual(P.listCut(shop), { by: 'where', rows: [{ id: 'Grocer', n: 2, cost: 0 }, { id: 'Markets', n: 1, cost: 0 }, { id: '', n: 1, cost: 0 }] }, 'what is got is not still to get');
  const gifts = [thing({ for: 'Ada', price: 30 }), thing({ for: 'Nico', price: 45.5 })];
  assert.deepEqual(P.listCut(gifts), { by: 'for', rows: [{ id: 'Nico', n: 1, cost: 45.5 }, { id: 'Ada', n: 1, cost: 30 }] });
  assert.equal(P.listCut([thing({ where: 'Quay Street' }), thing({ where: 'Mount Brandt' })]), null, 'one at each place says nothing');
  assert.equal(P.listCut([thing({ rating: 4 }), thing({ rating: 4 }), thing({ rating: 4 })]), null);
});

test('publications: words to read, about how long they take, and what went out each month', () => {
  assert.equal(P.wordsToRead([{ kind: 'story', words: 300 }, { kind: 'weather', words: 40 }, { kind: 'crossword', words: 90 }, { kind: 'quote', words: 12 }]), 312, 'a table and a puzzle aren’t read through');
  assert.deepEqual([0, 30, 660, 1000].map(P.minutesToRead), [0, 1, 3, 5]);
  const out = [{ date: '2026-09-12', words: 400 }, { date: '2026-09-26', words: 350 }, { date: '2026-11-07', words: 500 }, { date: '2026-12-05', words: 420 }, { date: '2026-12-12', words: 90 }, { date: null, words: 70 }, { date: '2026-08-01', words: 0 }];
  assert.deepEqual(P.wordsByMonth(out, TODAY), [
    { id: '2026-09', words: 750, editions: 2, part: false },
    { id: '2026-10', words: 0, editions: 0, part: false },
    { id: '2026-11', words: 500, editions: 1, part: false },
    { id: '2026-12', words: 420, editions: 1, part: true },
  ], 'a day still to come, no day at all and nothing to read are left out; an empty month stands');
  assert.deepEqual(P.wordsByMonth([{ date: '2024-02-01', words: 800 }], TODAY), [], 'nothing in the last year is no months');
  assert.equal(P.wordsByMonth([{ date: '2025-01-01', words: 800 }, { date: '2026-12-01', words: 10 }], TODAY).length, 1);
});

test('days on a line: as many as can be named with none over another, those given first kept first', () => {
  const day = (iso, wide = 150) => ({ iso, wide });
  assert.equal(P.nameable([day('2026-12-20'), day('2027-01-20'), day('2027-02-20')], TODAY, 900), 3);
  const close = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19'].map((iso) => day(iso));
  assert.equal(P.nameable(close, TODAY, 900), 6);
  assert.equal(P.nameable([...close, day('2027-12-01')], TODAY, 900), 6, 'the far one goes, and the six have the whole line');
  assert.equal(P.nameable(close.map(() => day('2026-12-14')), TODAY, 900), 4, 'four rows, so four names over one day');
  assert.equal(P.nameable(close, TODAY, 220), 4, 'less room, fewer names');
  assert.equal(P.nameable([day('2026-12-20')], TODAY, 40), 1);
  assert.equal(P.nameable([], TODAY, 900), 0);
});
