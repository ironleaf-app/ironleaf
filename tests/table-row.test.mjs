// A line of a table has the same cells wherever it is read, and a link in one is a link.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { barsOf, rowCells, splitRow } = await load('src/shared/table-row.ts');
const { extractLinks, replaceWikilinks } = await load('src/shared/markdown.ts');

test('the bar of a link is the link’s, with or without a backslash', () => {
  for (const link of ['[[Winter blend|the blend]]', '[[Winter blend\\|the blend]]']) {
    const line = `| Order bags | for ${link} | Mia |`;
    assert.deepEqual(rowCells(line), ['Order bags', 'for [[Winter blend|the blend]]', 'Mia']);
    assert.deepEqual(splitRow(line)[1], 'for [[Winter blend\\|the blend]]', 'and has one when it is written back');
    assert.equal(barsOf(line).length, 4);
  }
});
test('rows as people write them', () => {
  assert.deepEqual(rowCells('| a \\| b |  | c'), ['a | b', '', 'c']);
  assert.deepEqual(rowCells('a | b'), ['a', 'b']);
  assert.deepEqual(rowCells('|---|:-:|'), ['---', ':-:']);
  assert.deepEqual(rowCells('| [[not closed | b |'), ['[[not closed', 'b']);
  assert.deepEqual([rowCells('|'), rowCells('||'), rowCells('')], [[''], [''], ['']]);
});
test('a link in a table goes to its note, and keeps its backslash when that note is renamed', () => {
  const text = '| For the [[Work/Winter blend#Costs\\|blend]] | [[Mia]] |';
  assert.deepEqual(extractLinks(text).map((l) => [l.target, l.heading, l.alias]), [['Work/Winter blend', 'Costs', 'blend'], ['Mia', undefined, undefined]]);
  assert.equal(replaceWikilinks(text, (l, raw) => (l.target === 'Mia' ? raw : `[[Summer blend#${l.heading}|${l.alias}]]`)), '| For the [[Summer blend#Costs\\|blend]] | [[Mia]] |');
});
