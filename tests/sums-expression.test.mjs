// node --test tests/sums-expression.test.mjs : sums read as a person writes them (src/shared/expression.ts), and every
// one that can't be worked out says why in words.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { shared } from './sums-kit.mjs';

let S;
before(async () => (S = await shared('expression', 'number-look')));
const now = new Date(2026, 11, 10);
const NAMES = { van: { v: 18500, money: '$', places: 0 }, 'fit-out': { v: 4200, money: '$', places: 0 }, 'cost per head': { v: 42.5, money: '$', places: 2 }, 'cost of goods': { v: 10, places: 0 }, gst: { v: 0.1, pct: true, places: 0 }, 'stage 2': { v: 7, places: 0 }, kōrero: { v: 3, places: 0 }, flour: { v: 500, unit: 'g', places: 0 } };
const asks = {
  name: (n) => {
    if (!Object.hasOwn(NAMES, n.toLowerCase())) throw new S.Trouble(`Nothing here is called “${n}”.`);
    return NAMES[n.toLowerCase()];
  },
  above: () => [{ v: 4200, money: '$', places: 0 }, { v: 1850, money: '$', places: 0 }],
};
const amount = (s) => S.work(S.readSum(s, { now }), asks);
const say = (s) => S.sayAmount(amount(s), now);
const wrong = (s) => {
  try {
    amount(s);
  } catch (e) {
    return e instanceof S.Trouble ? e.message : `CRASH ${e.stack}`;
  }
  return null;
};

test('names with spaces and hyphens, money carried through', () => {
  assert.equal(say('van + fit-out'), '$22,700');
  assert.equal(say('Van - fit-out'), '$14,300');
  assert.equal(say('cost per head * 40'), '$1,700');
  assert.equal(say('cost per head * 3'), '$127.50');
  assert.equal(say('cost of goods * 2'), '20');
  assert.equal(say('stage 2 + 1'), '8');
  assert.equal(say('kōrero * 2'), '6');
  assert.equal(say('van / 3'), '$6,166.67');
  assert.equal(say('van / fit-out'), '4.4');
});

test('percentages: of, on top, taken off, and a named one', () => {
  assert.equal(say('15% of 840'), '126');
  assert.equal(say('van + 10%'), '$20,350');
  assert.equal(say('van + gst'), '$20,350');
  assert.equal(say('van * gst'), '$1,850');
  assert.equal(say('10% + 5%'), '15%');
  assert.equal(say('van - 2.5%'), '$18,037.50');
});

test('the functions, comparisons and if', () => {
  assert.equal(say('sum(1, 2, 3)'), '6');
  assert.equal(say('average(van, fit-out)'), '$11,350');
  assert.equal(say('min(van, fit-out)'), '$4,200');
  assert.equal(say('max(3, 9, 4)'), '9');
  assert.equal(say('count(3, 9, 4)'), '3');
  assert.equal(say('round(van / 3, 0)'), '$6,167');
  assert.equal(say('round(van, -3)'), '$19,000');
  assert.equal(say('if(van > 20000, 1, 2)'), '2');
  assert.equal(say('if(van >= 18500, fit-out, 0)'), '$4,200');
  assert.equal(say('sum above'), '$6,050');
  assert.equal(say('average above'), '$3,025');
  assert.equal(say('2^3^2'), '512');
  assert.equal(say('-2^2'), '-4');
  assert.equal(say('10 % 3'), '1');
  assert.equal(say('(3+4)*12'), '84');
});

test('measures and days', () => {
  assert.equal(say('3 kg + 500 g'), '3.5 kg');
  assert.equal(say('flour * 4'), '2,000 g');
  assert.equal(say('2 days + 1 week'), '9 days');
  assert.equal(say('3 days after 24 Dec'), 'Sun 27 Dec');
  assert.equal(say('2 weeks before 24 Dec'), 'Thu 10 Dec');
  assert.equal(say('24 Dec - 10 Dec'), '14 days');
  assert.equal(say('days between 10 Dec and 24 Dec'), '14 days');
  assert.equal(say('days until 24 Dec'), '14 days');
  assert.equal(say('31 Jan 2027 + 1 month'), 'Sun 28 Feb 2027');
  assert.equal(say('$1.2m + $300k'), '$1,500,000');
});

test('what can’t be worked out says why, in words', () => {
  assert.match(wrong('van + boat'), /Nothing here is called “boat”/);
  assert.match(wrong('van / 0'), /divided by 0/);
  assert.match(wrong('$5 + £3'), /different money/);
  assert.match(wrong('3 kg + 2 days'), /can’t be added/);
  assert.match(wrong('(2 + 3'), /no \) to end it/);
  assert.match(wrong('2 + '), /isn’t finished/);
  assert.match(wrong('if(1, 2)'), /three things/);
  assert.match(wrong('24 Dec + 25 Dec'), /can’t be added/);
  assert.match(wrong('9^9^9'), /too big/);
  assert.equal(wrong('constructor'), 'Nothing here is called “constructor”.');
  for (const s of ['', ')', '((((', '1 2', '$', '[[', '[[Note]]', '[[Note]].', '\u0000', '=', '1..2', '<script>', 'sum(', '-'.repeat(299), '('.repeat(200), '1'.repeat(299), 'a'.repeat(299), '__proto__', 'x'.repeat(5000)]) assert.doesNotMatch(wrong(s) ?? '', /^CRASH/, s.slice(0, 20));
});

test('letters side by side, for a graph', () => {
  const at = (s, x) => S.quick(S.readSum(s, { letters: true }), (n) => ({ x, a: 2, b: 3 })[n]);
  assert.equal(at('2x + b', 5), 13);
  assert.equal(at('a*x^2 - 4', 3), 14);
  assert.equal(at('3(x+1)(x-1)', 2), 9);
  assert.equal(at('x²', 4), 16);
  assert.ok(Math.abs(at('sin(pi/2)', 0) - 1) < 1e-9);
  assert.equal(at('sqrt x', 9), 3);
  assert.ok(Number.isNaN(at('1/x', 0)));
});

test('a ```calc block has them too', async () => {
  const { runCalcBlock } = await shared('calc');
  assert.deepEqual(runCalcBlock('a = 3\nmax(a, 9)\n3 kg + 500 g\nif(a > 2, 10, 20)\n12 people\nover = a > 2').map((r) => r.result?.text ?? null), ['3', '9', '3.5 kg', '10', null, null]);
});
