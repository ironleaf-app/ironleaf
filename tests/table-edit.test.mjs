// A Markdown table worked on by hand (src/shared/table-edit.ts, 9.0): read, changed and written back.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
const { build } = await import(pathToFileURL(path.resolve('node_modules/rolldown/dist/index.mjs')).href);
const out = await build({ input: 'src/shared/table-edit.ts', write: false, output: { format: 'esm' } });
const T = await import('data:text/javascript;base64,' + Buffer.from(out.output[0].code).toString('base64'));

const PLAIN = ['| Item | Qty | Cost |', '| --- | :---: | ---: |', '| Beans | 4 | $1,200.50 |', '| Cups | 12 | $80 |', '| Milk |  | $9.75 |'].join('\n');
const g = () => T.readGrid(PLAIN);

test('a table reads and writes back the same', () => {
  const a = g();
  assert.deepEqual(a.align, ['', 'center', 'right']);
  assert.deepEqual(a.rows[1], ['Beans', '4', '$1,200.50']);
  assert.deepEqual(T.readGrid(T.writeGrid(a)), a);
  assert.equal(T.writeGrid(T.readGrid(T.writeGrid(a))), T.writeGrid(a));
  assert.equal(T.readGrid('| a |\n| b |'), null, 'two lines with bars are not a table');
});
test('the hidden line above keeps widths and totals, and an id under it stays', () => {
  const src = '<!-- table: widths 50 20 30; total 3 -->\n' + PLAIN + '\n| **Total** |  | **$1,290.25** |\n ^costs';
  const a = T.readGrid(src);
  assert.deepEqual([a.widths, a.totals, a.id], [[50, 20, 30], { 2: 'total' }, '^costs']);
  assert.deepEqual(T.readGrid(T.writeGrid(a)), a);
  assert.ok(T.writeGrid(a).startsWith('<!-- table: widths 50 20 30; total 3 -->\n| Item'));
});
test('each cell is found where it stands in the file, however it was written', () => {
  for (const src of [PLAIN, '<!-- table: total 3 -->\n' + PLAIN, 'Item | Qty\n--- | ---\nBeans | 4\nCups | 12', '|a|b|\n|-|-|\n|c||', '| [[Cups\\|cup]] | `x` |\n| --- | --- |\n| a \\| b | [[Mugs|mug]] |']) {
    const a = T.readGrid(src);
    a.rows.forEach((r, row) => r.forEach((cell, col) => {
      const at = T.cellPlace(src, row, col);
      assert.ok(at, `${row},${col} in ${JSON.stringify(src)}`);
      assert.equal(src.slice(at.from, at.to).replace('[[Mugs|mug]]', '[[Mugs\\|mug]]'), cell);
      const next = src.slice(0, at.from) + 'new' + src.slice(at.to);
      assert.equal(T.readGrid(next).rows[row][col], 'new', `${row},${col} takes new words`);
    }));
  }
  assert.equal(T.cellPlace('| a | b |\n| --- | --- |\n| c |', 1, 1), null, 'a cell the row never had');
});
test('breaks and bars in a cell go in and out unharmed', () => {
  for (const words of ['a | b', 'one\ntwo', '[[Cups|cup]]', 'plain', 'a \\ b']) assert.equal(T.cellWords(T.wordsCell(words)), words);
  assert.equal(T.wordsCell('\n a \n\n'), 'a');
});
test('totals: amounts add up as they were written', () => {
  const a = T.setTotal(g(), 2, 'total');
  assert.deepEqual(a.rows.at(-1), ['**Total**', '', '**$1,290.25**']);
  assert.equal(T.totalOf(a, 1, 'average'), '8');
  assert.equal(T.totalOf(a, 1, 'count'), '2');
  const b = T.setCells(a, () => '$100', { row: 2, col: 2 }, { row: 2, col: 2 });
  assert.equal(b.rows.at(-1)[2], '**$1,310.25**', 'a changed cell changes its total');
  assert.deepEqual(T.setTotal(b, 2, null).rows.length, 4, 'the last total takes its row with it');
  const c = T.addRow(a, 99);
  assert.equal(c.rows.at(-1)[0], '**Total**', 'a new row goes above the totals');
  assert.equal(T.amountOf('about 5'), null);
  assert.deepEqual(['12%', '(40)', '3.5 h', 'A$15', '-$2.50', '.5'].map((x) => T.amountOf(x)?.n), [12, -40, 3.5, 15, -2.5, 0.5]);
});
test('sorting: amounts by size, days by date, words by letter, empty last, totals stay', () => {
  const a = T.setTotal(g(), 2, 'total');
  assert.deepEqual(T.sortRows(a, 2).rows.map((r) => r[0]), ['Item', 'Milk', 'Cups', 'Beans', '**Total**']);
  assert.deepEqual(T.sortRows(a, 1, true).rows.map((r) => r[0]), ['Item', 'Cups', 'Beans', 'Milk', '**Total**']);
  const days = T.gridOf([['Day'], ['13 Mar 2027'], ['2026-12-01'], ['Fri 1 Jan 2027'], ['']]);
  assert.deepEqual(T.sortRows(days, 0).rows.slice(1).flat(), ['2026-12-01', 'Fri 1 Jan 2027', '13 Mar 2027', '']);
  const words = T.gridOf([['Name'], ['site 10'], ['Site 9'], ['**alpha**']]);
  assert.deepEqual(T.sortRows(words, 0).rows.slice(1).flat(), ['**alpha**', 'Site 9', 'site 10']);
  const ticks = T.gridOf([['Done', 'What'], ['[x]', 'a'], ['[ ]', 'b']]);
  assert.deepEqual(T.sortRows(ticks, 0).rows.slice(1).map((r) => r[1]), ['b', 'a']);
});
test('rows and columns move, and what belongs to a column goes with it', () => {
  const a = { ...T.setTotal(g(), 2, 'total'), widths: [50, 20, 30] };
  const b = T.moveColumn(a, 2, 0);
  assert.deepEqual([b.rows[0], b.align, b.widths, b.totals], [['Cost', 'Item', 'Qty'], ['right', '', 'center'], [30, 50, 20], { 0: 'total' }]);
  const c = T.addColumn(a, 0);
  assert.deepEqual([c.totals, c.widths.length, c.rows[1].length], [{ 3: 'total' }, 4, 4]);
  assert.ok(Math.abs(c.widths.reduce((x, y) => x + y) - 100) < 0.5);
  const d = T.dropColumn(a, 2);
  assert.deepEqual([d.totals, d.rows.length], [{}, 4], 'a total goes with its column');
  assert.deepEqual(T.moveRow(a, 1, 3).rows.map((r) => r[0]), ['Item', 'Cups', 'Milk', 'Beans', '**Total**']);
  assert.deepEqual(T.moveRow(a, 1, 99).rows.at(-1)[0], '**Total**');
  assert.equal(T.moveRow(a, 0, 2), a, 'the heading stays');
  assert.equal(T.dropRows(a, 1, 99).rows.length, 2, 'heading and totals');
});
test('a cell has a colour, and a tick-box, beside its words', () => {
  const red = T.shadeCell('**Beans** and cups', '#f2ccd0');
  assert.equal(red, '<span style="background:#f2ccd0">**Beans** and cups</span>');
  assert.deepEqual(T.cellParts(red), { tick: null, shade: '#f2ccd0', words: '**Beans** and cups' });
  assert.equal(T.shadeCell(red, undefined), '**Beans** and cups');
  assert.deepEqual(T.cellParts(T.shadeCell('', '#f2ccd0')), { tick: null, shade: '#f2ccd0', words: '' });
  const t = T.shadeCell('[ ] Ring them', '#cfe3bd');
  assert.deepEqual(T.cellParts(t), { tick: false, shade: '#cfe3bd', words: 'Ring them' });
  assert.deepEqual(T.cellParts(T.tickCell(t)).tick, true);
  assert.deepEqual([T.tickBox('Ring'), T.tickBox('[x] Ring'), T.tickBox('[ ]')], ['[ ] Ring', 'Ring', '']);
});
test('cells from a spreadsheet', () => {
  const cells = T.tabbedCells('Item\tCost\r\nBeans\t$4\r\n"Two\nlines"\t"a ""b"""\r\n');
  assert.deepEqual(cells, [['Item', 'Cost'], ['Beans', '$4'], ['Two<br>lines', 'a "b"']]);
  assert.equal(T.tabbedCells('no tabs here'), null);
  const a = T.gridOf([['Item', 'Cost'], ['Beans', '$4'], ['Cups', '$12']]);
  assert.deepEqual(a.align, ['', 'right']);
  const b = T.putCells(g(), { row: 3, col: 2 }, [['1', '2'], ['3', '4']]);
  assert.deepEqual([b.rows.length, b.align.length, b.rows[4][3]], [5, 4, '4'], 'the table grows to hold them');
  assert.equal(T.cellsTabbed(g(), { row: 0, col: 0 }, { row: 1, col: 1 }), 'Item\tQty\nBeans\t4');
});
