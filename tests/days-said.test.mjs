// node --test tests/days-said.test.mjs — a day written 2027-01-06 in somebody's words is read as a day, and a file's name keeps it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { daysSaid } = await load('src/renderer/src/desk/words.ts');

test('a day in the middle of the words is said', () => {
  assert.equal(daysSaid('Mended 2099-01-06 05:00 UTC bell rope tangle'), 'Mended 6 Jan 2099 05:00 UTC bell rope tangle');
  assert.equal(daysSaid('Due (2099-12-31), or 2099-02-03.'), 'Due (31 Dec 2099), or 3 Feb 2099.');
});

test('a file, a folder, an address and a part number keep theirs', () => {
  for (const s of ['2099-01-06.md', 'logs/2099-01-06', 'https://bell.example/2099-01-06/rope', 'LAMP-2099-01-06', '2099-01-06-rope', '2099-13-45'])
    assert.equal(daysSaid(s), s);
});
