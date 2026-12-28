// node --test tests/napkin.test.mjs : answers as you type (src/shared/napkin.ts): sums get one, prose never does.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { shared } from './sums-kit.mjs';
import { ROOM } from './room.mjs';

let S;
before(async () => (S = await shared('napkin', 'sums')));
const now = new Date(2026, 11, 10);
const NOTE = 'The van is $18,500<!-- van -->, the fit-out $4,200<!-- fit-out -->.';
const asks = () => {
  const b = new S.Book(new Map([['a.md', S.readSheet(NOTE, 'a.md')]]));
  const i = (n) => b.sheets.get('a.md').marks.findIndex((m) => m.name === n.toLowerCase());
  return { name: (n) => b.amount({ path: 'a.md', i: i(n) }), above: () => [{ v: 3, places: 0 }, { v: 4, places: 0 }] };
};
const ask = (s) => S.napkin(s, asks(), now);

test('a sum gets its answer', () => {
  for (const [s, a] of [['18500 + 4200 =', '22,700'], ['15% of 840 =', '126'], ['(3+4)*12 =', '84'], ['3 days after 24 Dec =', 'Sun 27 Dec'], ['It comes to 3 x 4 = ', '12'], ['- [ ] 3 + 4 =', '7'], ['- $5 * 3 =', '$15'], ['Lunch, 3 * $14.50 =', '$43.50'], ['1. 2 + 2 =', '4'], ['sum(1, 2, 3) =', '6'], ['12 kg / 4 =', '3 kg'], ['days until 24 Dec =', '14 days'], ['-5 + 3 =', '-2'], ['(so 2 + 2 =', '4']]) assert.equal(ask(s)?.text, a, s);
});
test('the note’s own numbers make an answer that keeps working', () => {
  const a = ask('So we need van + fit-out =');
  assert.equal(a.write, '$22,700<!-- = van + fit-out -->');
  assert.equal(a.from, 'So we need '.length);
  assert.equal(ask('sum above =').write, '7<!-- = sum above -->');
});
test('prose, code and half a sum get none', () => {
  for (const s of ['a = b', 'a =', 'well-being =', 'x == ', 'if (a >=', '3 =', '12 kg =', 'boat + 3 =', 'the 24 Dec =', 'page =', '=', ' =', '3 + =', '**3 + 4** =', 'van =', 'a != ', '2 + 3 = 5 =', '3 + 4', 'https://x.y/?q=', 'total - 5 + 3 =', '']) assert.equal(ask(s), null, s);
});
test('an endless line takes no time', () => {
  for (const s of ['1+'.repeat(24000) + '1 =', 'a '.repeat(24000) + '=', '('.repeat(47998) + ' =', '= '.repeat(24000)]) {
    const t = performance.now();
    ask(s);
    assert.ok(performance.now() - t < 200 * ROOM, s.slice(0, 10));
  }
});
