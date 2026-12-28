// node --test tests/window-paper.test.mjs — a long, wide table on paper: every row is on a page, all of it above the foot,
// under the names of its columns. Until 10.0 four rows of thirteen could be missing from the paper and from a saved PDF:
// the heading that comes again on each page was never counted, and the columns were laid out afresh from whichever rows a
// page held.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow } from './window-kit.mjs';

const SAID = 'The contractor said the south-east stairwell can’t be handed over until the replacement balustrade clears customs, which was meant to be the ninth but is now probably the week after.';
const WHO = ['Dana Whitcombe-Okonkwo / Viktor Halloran-Reyes', 'Unassigned', 'Unassigned'];
const cells = (i) => [`Level ${i + 1} plantroom and adjoining corridor`, WHO[i % 3], i % 2 ? 'Complete' : 'Awaiting re-inspection', '$98,761.00', 'See the row above', i % 4 ? 'Fine.' : SAID, 'photo', 'waiting'];
const ROWS = Array.from({ length: 24 }, (_, i) => cells(i));
const line = (all) => '| ' + all.join(' | ') + ' |';
const TABLE = [
  line(['Item / Location', 'Responsible Party', 'Status', 'Estimated Cost', 'Dependencies', 'Comments from the last walk-through', 'Photo', 'Signed']),
  line(Array(8).fill('---')),
  ...ROWS.map(line),
].join('\n');
const note = (paper, mark) => ['---', 'paper: ' + paper, '---', 'Before it.', '', mark + TABLE, '', 'After it.', ''].join('\n');
const NOTES = {
  'Set widths': note('A4, sideways, narrow margins', '<!-- table: widths 14 14 12 9 14 22 7 8 -->\n'),
  'Its own widths': note('A4, sideways, narrow margins', ''),
  Upright: note('A4', ''),
};

/** What stands on each page: its rows with how far each runs past the foot, and whether the columns are named. */
const PAGES = `[...document.querySelectorAll('.d-sheet[data-front] .paper-body')].map((b) => ({
  rows: [...b.querySelectorAll('tbody tr')].map((r) => ({ said: r.cells[0].textContent.trim(), over: Math.round(r.getBoundingClientRect().bottom - b.getBoundingClientRect().bottom) })),
  named: !b.querySelector('tbody tr') || !!b.querySelector('thead'),
}))`;

let w;
before(async () => {
  w = await openWindow({
    notes: (dir) => {
      mkdirSync(path.join(dir, 'Paper'), { recursive: true });
      for (const [name, text] of Object.entries(NOTES)) writeFileSync(path.join(dir, 'Paper', name + '.md'), text);
    },
  });
  await w.size(1680, 1000);
}, { timeout: 200000 });
after(() => w?.close());

for (const name of Object.keys(NOTES)) {
  test(`${name.toLowerCase()}: every row is on the paper, whole`, { timeout: 60000 }, async () => {
    await w.go(name, 900);
    await w.key('Control+e');
    await w.until(`document.querySelectorAll('.d-sheet[data-front] .paper-body').length > 1`, 'the pages are drawn');
    const seen = await w.ev(PAGES);
    const rows = seen.flatMap((p) => p.rows);
    assert.deepEqual(rows.map((r) => r.said), ROWS.map((r) => r[0]), 'all of them, in order, each once');
    assert.deepEqual(rows.filter((r) => r.over > 1), [], 'none runs past the foot of its page');
    assert.ok(seen.every((p) => p.named), 'each page says the names of the columns again');
    assert.deepEqual(await w.errors(), []);
  });
}
