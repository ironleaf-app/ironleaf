// node --test tests/packs-trips.test.mjs — a trip's packing list lives in the trip's own note: ticking, adding and
// taking out change that one line and leave everything else in the note as it was.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { build } from 'rolldown';

const { output } = await build({ input: path.join(import.meta.dirname, '../src/renderer/src/desk/sheets/packs/travel/packing.ts'), write: false, platform: 'node', output: { format: 'esm' }, logLevel: 'silent' });
const P = await import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString('base64')}`);

const NOTE = '---\ntype: trip\n---\n# Coffee expo\n\n## Checklist\n\n- Book the ferry\n- Print the [[Price list|prices]]\n- [ ] Charge the scales\n\n## Notes\n\n- Not part of the list\n';

test('the list is the lines under its heading, links read as words, and ticking strikes a plain line through', () => {
  const lines = P.packLines(NOTE);
  assert.deepEqual(lines.map((l) => [l.text, l.done]), [['Book the ferry', false], ['Print the prices', false], ['Charge the scales', false]]);
  const done = lines.reduce((t, l) => P.packTicked(t, l, true), NOTE);
  assert.ok(done.includes('- ~~Book the ferry~~\n- ~~Print the [[Price list|prices]]~~\n- [x] Charge the scales\n'));
  assert.equal(P.packLines(done).filter((l) => l.done).length, 3);
  assert.equal(P.packLines(done).reduce((t, l) => P.packTicked(t, l, false), done), NOTE, 'unticked, the note is as it was');
});

test('a line is added after the last, or under a heading of its own when there is none', () => {
  assert.ok(P.packAdded(NOTE, 'Rain coats').includes('- [ ] Charge the scales\n- [ ] Rain coats\n\n## Notes'));
  assert.equal(P.packAdded('# Trip\n', 'Rain coats'), '# Trip\n\n## Packing\n\n- Rain coats\n');
  assert.equal(P.packAdded('# Trip\n\n## Packing\n', 'Rain coats'), '# Trip\n\n## Packing\n\n- Rain coats\n');
});

test('when the note has moved on, the same words are changed wherever they are now, and never another line', () => {
  const [ferry] = P.packLines(NOTE);
  const moved = NOTE.replace('# Coffee expo\n', '# Coffee expo\n\nThree days away.\n');
  assert.equal(P.packWithout(moved, ferry), moved.replace('- Book the ferry\n', ''));
  assert.throws(() => P.packTicked(moved.replace('- Book the ferry\n', ''), ferry, true), /any more/);
});

test('a note written on Windows keeps its line ends', () => {
  const win = NOTE.replaceAll('\n', '\r\n');
  const [ferry] = P.packLines(win);
  assert.equal(P.packTicked(win, ferry, true), win.replace('Book the ferry', '~~Book the ferry~~'));
  assert.ok(P.packAdded(win, 'Rain coats').includes('scales\r\n- [ ] Rain coats\r\n\r\n## Notes'));
});
