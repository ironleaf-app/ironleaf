// Words that lean on the day they were written: what counts, what day was meant, and what is left alone.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';
import { ROOM } from './room.mjs';

const { dayWordsIn } = await load('src/shared/day-words.ts');
const { leaningWords, sayMeant, writeDaysIn, lineKey } = await load('src/shared/written-on.ts');

const THU = '2026-11-19';
const meant = (line, written = THU) =>
  dayWordsIn(line).map((w) => {
    const m = w.meant(written);
    return m && [w.words, m.from === m.to ? m.from : `${m.from}/${m.to}`, ...(m.or ? [`or ${m.or.from}`] : [])].join(' = ');
  });

test('a word that leans says the day it meant', () => {
  const said = {
    "I'll ring her tomorrow": 'tomorrow = 2026-11-20',
    'Rang her yesterday': 'yesterday = 2026-11-18',
    'Drop it off this arvo': 'this arvo = 2026-11-19',
    'Quote by Friday please': 'by Friday = 2026-11-20',
    'We met on Friday and agreed it': 'on Friday = 2026-11-13',
    'Last week was slow': 'Last week = 2026-11-09/2026-11-15',
    'Next month is worse': 'Next month = 2026-12-01/2026-12-31',
    'Send it by the end of the month': 'by the end of the month = 2026-11-30',
    'Away this weekend': 'this weekend = 2026-11-21/2026-11-22',
    'Ka tūtaki tāua āpōpō': 'āpōpō = 2026-11-20',
    'I rang inanahi': 'inanahi = 2026-11-18',
  };
  for (const [line, want] of Object.entries(said)) assert.deepEqual(meant(line), [want], line);
  assert.match(meant('We open in three weeks')[0], /2026-12-10/);
});

test('two fair meanings: the likelier, and the other', () => {
  assert.deepEqual(meant('See Sam next Tuesday', '2026-11-16'), ['next Tuesday = 2026-11-24 = or 2026-11-17']);
});

test('what only looks like a day is left alone', () => {
  for (const line of [
    'The Day After Tomorrow is a film',
    'Every Friday we clean the grinder',
    'My Man Friday',
    'Black Friday stock',
    "Friday's pie recipe",
    'It may march on',
    'Wait a second, he sat down',
    'See `tomorrow` in the code',
    'She said “I will ring tomorrow”',
    '[[Tomorrow]] and [tomorrow](tomorrow.md)',
    'tomorrow (Fri 20 Nov)',
    'Friday 4 December',
    'https://example.com/tomorrow',
    '~~Ring her tomorrow~~',
  ])
    assert.deepEqual(meant(line), [], line);
});

const daily = (day) => ({ all: { from: day, to: day, how: 'daily' } });
test('a note says what its words meant, once the day has changed', () => {
  const text = "# Tomorrow\n\nI'll ring her tomorrow.\n\n> she said tomorrow\n\n```\ntomorrow\n```\n- 7 Dec 2026: proof due tomorrow\n";
  const words = leaningWords(text, daily(THU), '2026-12-10');
  assert.deepEqual(words.map((w) => sayMeant(w, '2026-12-10')), ['Tomorrow was Fri 20 Nov: this was written on Thu 19 Nov.', 'Tomorrow was Tue 8 Dec: this was written on Mon 7 Dec.']);
  assert.deepEqual(leaningWords("I'll ring her tomorrow.", daily('2026-12-10'), '2026-12-10'), [], 'nothing for a line written today');
  assert.deepEqual(leaningWords("I'll ring her tomorrow.", null, '2026-12-10'), [], 'nothing when the day isn’t known');
});

test('known only between two days, a word speaks when both give the same answer', () => {
  const between = { all: { from: '2026-11-17', to: '2026-11-19', how: 'seen' } };
  assert.equal(leaningWords('Call tomorrow', between, '2026-12-10').length, 0);
  assert.equal(sayMeant(leaningWords('Call by the end of the month', between, '2026-12-10')[0], '2026-12-10'), 'The end of the month was Mon 30 Nov: this was written between Tue 17 and Thu 19 Nov.');
});

test('writing the days in changes nothing else, and is quiet the second time', () => {
  const text = '---\r\ntitle: a\r\n---\r\n- [ ] Ring Ōtaki café tomorrow, then **next month** the rest 🌊\r\nDrinks next Tuesday\r\n';
  const at = daily('2026-11-16');
  const r = writeDaysIn(text, leaningWords(text, at, '2026-12-10'), '2026-12-10');
  assert.equal(r.text, '---\r\ntitle: a\r\n---\r\n- [ ] Ring Ōtaki café tomorrow (Tue 17 Nov), then **next month** (December 2026) the rest 🌊\r\nDrinks next Tuesday\r\n');
  assert.deepEqual([r.written, r.left], [2, 1]);
  assert.deepEqual(leaningWords(r.text, at, '2026-12-10').map((w) => w.words), ['next Tuesday']);
});

test('a line is the same line ticked, moved in or marked', () => {
  assert.equal(lineKey('- [ ] Ring **Sam** tomorrow ^abc'), lineKey('    * [x] Ring Sam  tomorrow'));
});

test('one line of 48,000 letters is read in a moment', () => {
  const lines = { days: 'on Friday tomorrow and ', spaces: 'on      ', count: 'in a ', quote: '"tomorrow ', star: '*day ', link: '[day](', code: '`day', under: '_day', tilde: '~~day ', curly: '‘day ', comma: ', and on friday' };
  for (const [name, bit] of Object.entries(lines)) {
    const line = bit.repeat(Math.ceil(48_000 / bit.length));
    const t = performance.now();
    leaningWords(line, daily(THU), '2026-12-10');
    assert.ok(performance.now() - t < 1500 * ROOM, `${name} took ${Math.round(performance.now() - t)} ms`);
  }
});

test('“Friday week” is the one after, and its “on” is not part of the day', () => {
  const [w] = dayWordsIn('The awning goes up on Friday week, weather allowing');
  assert.equal('The awning goes up on Friday week, weather allowing'.slice(w.day, w.to), 'Friday week');
  assert.equal(w.meant(THU).from, '2026-11-27');
});

test('two prices in a line hide nothing between them, and maths still does', () => {
  assert.deepEqual(meant('The bond is $200, back tomorrow, and the cart is $85 a day'), ['tomorrow = 2026-11-20']);
  assert.deepEqual(meant('Pay $50 today, then $50 by Friday'), ['today = 2026-11-19', 'by Friday = 2026-11-20']);
  assert.deepEqual(meant('So $t_{tomorrow} = today + 1$ holds'), []);
});

test('days of the week are how a week goes, unless the line says which week', () => {
  assert.deepEqual(meant('Roast on Monday, pack on Tuesday, deliver on Friday'), []);
  assert.deepEqual(meant('They come tomorrow, or else on Monday. We go back on Sunday, and need another by Friday'), [
    'tomorrow = 2026-11-20',
    'on Monday = 2026-11-23',
    'on Sunday = 2026-11-22',
    'by Friday = 2026-11-20',
  ]);
});
