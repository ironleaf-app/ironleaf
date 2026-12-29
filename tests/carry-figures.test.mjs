// node --test tests/carry-figures.test.mjs — a figure that changed, carried through: the same named one elsewhere, and the
// sums worked out from it, each only where the old figures made the old total.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const F = await load('src/shared/carry/figures.ts');
const C = await load('src/shared/carry/index.ts');
const T = '2026-12-29';
const note = (path, text, more = {}) => ({ path, title: path.split('/').pop().replace('.md', ''), text, ...more });
const PRICES = '# Boat shed paint\n\n| What | Litres | Rate | Cost |\n| --- | --- | --- | --- |\n| Deck paint | 40 | $12 | $480 |\n| Primer | 10 | $9 | $90 |\n| Total | | | $570 |\n\nDeck paint is $12 a litre. The skip is $12 a day.\n';
const said = (c) => c.places.map((p) => [p.title, p.line, p.why, p.said, p.says]);
const move = (was, is, others = [], path = 'Projects/Shed/Paint.md') => { const [m, ...more] = F.figuresMovedIn(path, was, is, T); assert.equal(more.length, 0); return m ? F.carryFigure(m, [note(path, is, { near: true }), ...others], T) : null; };

test('a rate changed in a table brings the row’s sum and the total under it, and the same rate where it is said', () => {
  const c = move(PRICES, PRICES.replace('| 40 | $12 |', '| 40 | $14 |'));
  assert.deepEqual([c.moved.from, c.moved.to, c.moved.kind], ['$12', '$14', 'figure']);
  assert.deepEqual(said(c), [['Paint', 8, 'same', '$12', '$14'], ['Paint', 4, 'sum', '$480', '$560'], ['Paint', 6, 'sum', '$570', '$650']]);
  const put = C.putChanges(PRICES.replace('| 40 | $12 |', '| 40 | $14 |'), C.changesOf(c.places));
  assert.match(put.text, /\| Deck paint \| 40 \| \$14 \| \$560 \|[\s\S]*\| Total \| \| \| \$650 \|[\s\S]*Deck paint is \$14 a litre\. The skip is \$12 a day\./);
});

test('the same named figure in other notes is offered, a day’s record and a letter are only shown', () => {
  const was = '# Boat shed\n\nDeposit: $4,200\n\nTiles: 60 x $30 = $1,800\n';
  const c = move(was, was.replace('$4,200', '$4,500'), [
    note('Projects/Shed/Plan.md', 'The deposit is $4,200, due before we start.\n', { near: true }),
    note('Projects/Shed/Walk.md', 'Deposit: $4,200\n', { near: true, day: '2026-12-01' }),
    note('Projects/Shed/Letter.md', 'The deposit is $4,200.\n', { near: true, letter: true }),
    note('Projects/Shed/Old.md', 'The deposit was $4,200 before.\nPaid the deposit of $4,200 on 3 October.\n', { near: true }),
    note('Family/Car.md', 'Deposit: $4,200\n'),
  ]);
  assert.deepEqual(said(c), [['Plan', 0, 'same', '$4,200', '$4,500'], ['Letter', 0, 'record', '$4,200', '$4,500'], ['Old', 1, 'record', '$4,200', '$4,500'], ['Walk', 0, 'record', '$4,200', '$4,500']]);
  // A sum on one line follows a count as well as a rate.
  const t = move(was, was.replace('60 x', '65 x'));
  assert.deepEqual(said(t), [['Paint', 4, 'sum', '$1,800', '$1,950']]);
});

test('a sum that never added up, a line written again, a day, a task done and a figure with no name bring nothing', () => {
  assert.equal(move('# A\n\nTiles 60 x $30 = $1,750\n', '# A\n\nTiles 65 x $30 = $1,750\n')?.places.filter(C.isSure).length ?? 0, 0);
  for (const [a, b] of [['Rent: $500\n', 'New rent for the shop: $540\n'], ['Open on 5 Feb 2027\n', 'Open on 6 Feb 2027\n'], ['- [x] Paid the $500\n', '- [x] Paid the $540\n'], ['Read to page 40 of it\n', 'Read to page 60 of it\n'], ['Room 12 has the lamps\n', 'Room 14 has the lamps\n']]) assert.equal(move(a, b), null, b);
  // Each half of a rate is another thing: a day is not a week.
  const c = move('# S\n\nThe digger is $85 a day.\n', '# S\n\nThe digger is $95 a day.\n', [note('B.md', 'The digger is $85 a week.\n', { near: true }), note('D.md', 'The digger is $85 a day, or by the hour.\n', { near: true })]);
  assert.deepEqual(said(c).map((x) => [x[0], x[2]]), [['D', 'same']]);
});

test('a figure is written the way it was: its sign, its commas and its cents', () => {
  for (const [like, v, is] of [['$1,200', 980, '$980'], ['$980', 1200, '$1,200'], ['1200', 1350, '1350'], ['$12.50', 14, '$14.00'], ['$12', 14.5, '$14.50'], ['£4k', 4500, '£4.5k'], ['40', 65, '65']]) assert.equal(F.sayFigure(like, v), is, like);
});

test('ten thousand notes are looked through quickly', () => {
  const notes = Array.from({ length: 10000 }, (_, i) => note(`N/${i}.md`, `# Note ${i}\n${'Words about the week and the work. '.repeat(40)}\nThe ${i % 50 ? 'gate' : 'deck paint'} is $${i % 50 ? 10 + (i % 28) : 12} a litre.\n`, { near: i % 9 === 0 }));
  const [m] = F.figuresMovedIn('P.md', PRICES, PRICES.replace('| 40 | $12 |', '| 40 | $14 |'), T);
  const t = performance.now();
  assert.ok(F.carryFigure(m, notes, T).places.length > 0);
  assert.ok(performance.now() - t < 900, `${Math.round(performance.now() - t)} ms`);
});
