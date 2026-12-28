// What usually happens, told from what has: work that comes round, and the steps a project is missing. All made up.
import assert from 'node:assert/strict';
import test from 'node:test';
import { load } from './desk-load.mjs';

const U = await load('src/shared/usual.ts');
const day = (n) => { const d = new Date(2026, 11, 29 + n, 12); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const NOW = day(0);
const did = (words, ...ns) => ns.map((n) => ({ words, iso: day(n), path: 'Inbox.md' }));

test('done four times in step and written down nowhere: it comes round, however it was put', () => {
  const done = [...did('Clean the grinder', -84, -42), ...did('cleaned grinder 17 Nov', -63), ...did('Clean grinder again', -21)];
  const [r, ...more] = U.comesRound(done, [], NOW);
  assert.equal(more.length, 0);
  assert.equal(r.next, NOW);
  assert.equal(r.last, day(-21));
  assert.equal(Math.round(r.gap), 21);
});

test('nothing is said of what is written down already, isn’t in step, stopped long ago, is far off, or is one word', () => {
  const step = did('Clean the grinder', -84, -63, -42, -21);
  assert.deepEqual(U.comesRound(step, ['Clean the big grinder on Friday'], NOW), []);
  assert.deepEqual(U.comesRound(did('Ring the bank', -90, -70, -64, -3), [], NOW), []);
  assert.deepEqual(U.comesRound(did('Clean the grinder', -200, -180, -160, -140), [], NOW), []);
  assert.deepEqual(U.comesRound(did('Clean the grinder', -65, -44, -23, -2), [], NOW), []);
  assert.deepEqual(U.comesRound(did('Lunch', -21, -14, -7), [], NOW), []);
  assert.deepEqual(U.comesRound(did('Clean the grinder', -42, -21), [], NOW), []);
});

const p = (name, ...steps) => ({ path: `Projects/${name}.md`, name, steps: steps.map((words, i) => ({ words, done: day(-100 + i * 5) })) });
const PAST = [
  p('Pier kiosk', 'Sign the lease', 'Order the coffee machine', 'Book the health inspection', 'Paint the front', 'Print the menus'),
  p('Station kiosk', 'Order coffee machine', 'Sign lease', 'Book health inspection', 'Fix the awning', 'Menus printed'),
  p('School talk', 'Write the slides', 'Book the hall', 'Ring the principal'),
];

test('a step every finished one like it had, and this one doesn’t say, is missing; what one of them had is not', () => {
  const { found, like } = U.missing({ name: 'Harbour kiosk', steps: ['Sign the lease', 'Order the coffee machine'], said: '' }, PAST);
  assert.deepEqual(like.map((l) => l.name), ['Pier kiosk', 'Station kiosk']);
  assert.deepEqual(found.map((f) => f.words).sort(), ['Book health inspection', 'Menus printed']);
  const inspection = found.find((f) => /inspection/.test(f.words));
  assert.equal(inspection.in.length, 2);
  assert.equal(inspection.before, 10);
  assert.equal(U.wantedBy(inspection, day(40), NOW), day(30));
  assert.equal(U.wantedBy(inspection, day(5), NOW), null, 'a day gone by is not offered');
  // Said anywhere in the project, it isn't missing.
  assert.deepEqual(U.missing({ name: 'Harbour kiosk', steps: ['Sign the lease', 'Order the coffee machine'], said: 'The health inspection is booked. Menus are being printed.' }, PAST).found, []);
  assert.deepEqual(U.missing({ name: 'Garden', steps: ['Buy seeds'], said: '' }, PAST).found, []);
});

test('the AI is held to steps of two finished projects, about that job, that this one doesn’t have', () => {
  const mine = { name: 'Harbour kiosk', steps: ['Sign the lease'] };
  const { ask, steps } = U.usualAsk(mine, PAST);
  const n = (name, words) => steps.findIndex((s) => s.p.name === name && s.p.steps[s.at].words === words) + 1;
  assert.match(ask, new RegExp(`\\[${n('Pier kiosk', 'Print the menus')}\\] Print the menus`));
  const [a, b, c] = [n('Pier kiosk', 'Book the health inspection'), n('Station kiosk', 'Book health inspection'), n('Pier kiosk', 'Print the menus')];
  const read = (said) => U.readUsual(said, steps, mine).map((u) => u.words);
  assert.deepEqual(read(`Both had an inspection.\n[${a}] [${b}]: said while thinking about the inspection\n\nANSWER\n[${a}] [${b}]: Book the health inspection. It has none.`), ['Book the health inspection']);
  assert.deepEqual(read(`ANSWER\n${a}, ${b}: Book the health inspection`), ['Book the health inspection']);
  assert.deepEqual(read(`ANSWER\n[${a}]: Book the health inspection`), [], 'one project is not usual');
  assert.deepEqual(read(`ANSWER\n[${a}] [${c}]: Book the health inspection`), [], 'two steps of one project');
  assert.deepEqual(read(`ANSWER\n[${a}] [${b}]: Hire a marching band`), [], 'about something else');
  assert.deepEqual(read(`ANSWER\n[${a}] [${b}]: Sign the lease`), [], 'it has that');
  assert.deepEqual(read('ANSWER\nBook the health inspection'), [], 'no proof');
  assert.deepEqual(read('ANSWER\nnone'), []);
});

test('one job put two ways is one job; two jobs that share a word are not', () => {
  const k = (s) => U.rootsOf(s).toSorted().join(' ');
  assert.ok(U.sameJob(k('Book the piano (upright) tuner for the winter concert before rehearsals'), k('get the piano tuner in for winter concert, hall booked')));
  assert.ok(!U.sameJob(k('Order the coffee machine'), k('Order the signage')));
  assert.ok(!U.sameJob(k('Test the wifi'), k('Test the smoke alarms')));
});

test('a year of ticks and two dozen finished projects are read in a moment', () => {
  const done = Array.from({ length: 6000 }, (_, i) => ({ words: `Task ${i % 900} about the ${['pier', 'kiosk', 'roof', 'lamp'][i % 4]} number ${String.fromCharCode(97 + (i % 26))}x`, iso: day(-(i % 365)), path: 'x.md' }));
  const past = Array.from({ length: 24 }, (_, k) => p(`Kiosk ${k}`, ...Array.from({ length: 60 }, (_, i) => `Step ${i} for the ${['pier', 'kiosk', 'roof', 'lamp', 'gate'][i % 5]} ${['paint', 'order', 'book', 'send'][(i + k) % 4]} ${String.fromCharCode(97 + (i % 26))}q`)));
  const t = performance.now();
  U.comesRound(done, [], NOW);
  U.missing({ name: 'Kiosk now', steps: past[0].steps.slice(0, 30).map((s) => s.words), said: '' }, past);
  assert.ok(performance.now() - t < 1500, `${Math.round(performance.now() - t)} ms`);
});

test('a missing step is said as the project finished last said it, whichever file was read first', () => {
  const mine = { name: 'Harbour kiosk', steps: ['Sign the lease', 'Order the coffee machine'], said: '' };
  const later = { ...PAST[1], steps: PAST[1].steps.map((s, i) => ({ ...s, done: day(-40 + i) })) };
  const of = [PAST[0], later, PAST[2]];
  const one = U.missing(mine, of);
  assert.ok(one.found.some((f) => f.words === 'Menus printed'));
  assert.deepEqual(U.missing(mine, of.toReversed()), one);
  assert.equal(U.usualAsk(mine, of.toReversed()).ask, U.usualAsk(mine, of).ask);
});
