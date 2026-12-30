// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/free-page.test.mjs — a page laid out freely is one plain note: its boxes read and written.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const F = await load('src/shared/free-page.ts');
const box = (left, top, width, text) => ({ left, top, width, text });
/** What is read, without where in the file it was. */
const plain = (boxes) => boxes.map(({ from: _from, ...b }) => b);

test('boxes come back exactly as they were written, whatever is in them', () => {
  const boxes = [box(72, 150, 640, '### What people see first\n\n- The bread\n- The oven'), box(838, 150, 300, '- [ ] Window ledge\n- [x] Front door'), box(74, 634, 330, ''), box(12, 900, 420, 'two empty lines after\n\n'), box(12, 1200, 420, '| A | B |\n| --- | --- |\n| 1 | 2 |')];
  const text = F.closeFree('---\npage: free\n---\n', boxes);
  assert.equal(F.openFree(text).head, '---\npage: free\n---\n');
  assert.deepEqual(plain(F.openFree(text).boxes), boxes);
  // And each says where in the file its words begin.
  for (const b of F.openFree(text).boxes) assert.equal(text.slice(b.from, b.from + b.text.length), b.text);
  assert.equal(F.closeFree(F.openFree(text).head, F.openFree(text).boxes), text);
  assert.deepEqual(F.openFree(text.replaceAll('\n', '\r\n')).boxes.map((b) => b.text), boxes.map((b) => b.text));
});

test('a mark among a box’s own words is only words, and code left open keeps to its box', () => {
  const [code, ...more] = F.readBoxes(F.writeBoxes([box(72, 150, 640, '```\n<!-- box 1 2 300 -->\n```\nafter')]));
  assert.equal(more.length, 0);
  assert.match(code.text, /^```\n<!-- {2}box 1 2 300 -->\n```\nafter$/);
  assert.equal(F.writeBoxes([code]), F.writeBoxes(F.readBoxes(F.writeBoxes([code]))));
  assert.deepEqual(plain(F.readBoxes(F.writeBoxes([box(72, 150, 640, '```\nstill typing'), box(72, 400, 640, 'Another')]))).map((b) => b.text), ['```\nstill typing', 'Another']);
});

test('properties with no line under them yet are given one', () => {
  assert.equal(F.closeFree('---\npage: free\n---', [box(72, 150, 640, 'x')]), '---\npage: free\n---\n<!-- box 72 150 640 -->\nx\n');
});

test('words with no mark are a box where a page starts, or under what is there', () => {
  assert.deepEqual(plain(F.readBoxes('Written in another app.\n')), [{ ...F.FIRST, text: 'Written in another app.' }]);
  assert.deepEqual(F.readBoxes('\n\n'), []);
  const [a, b] = F.readBoxes('Put at the top by another app\n\n<!-- box 72 150 300 -->\nThe box');
  assert.equal(a.text, 'The box');
  assert.equal(b.text, 'Put at the top by another app');
  assert.ok(b.top > a.top + 27);
});

test('a box is never off the page, too thin to read or further out than anyone would look', () => {
  assert.deepEqual(plain(F.readBoxes('<!-- box -40 -9 3 -->\nx'))[0], box(0, F.TOP, F.NARROWEST, 'x'));
  assert.ok(F.readBoxes('<!-- box 9999999 5 9999999 -->\nx')[0].left <= 20000);
});

test('boxes are read down the page, and those level with each other from left to right', () => {
  assert.deepEqual(F.inOrder([box(800, 160, 300, 'b'), box(72, 600, 300, 'c'), box(72, 150, 300, 'a')]).map((b) => b.text), ['a', 'b', 'c']);
});

test('a page made free and ordinary again says the same', () => {
  const body = '# Plans\n\nSome words.\n\n- [ ] One\n';
  assert.equal(F.inOneColumn(F.inOneBox(body)), body);
  assert.equal(F.inOneBox(''), '');
  assert.equal(F.inOneColumn(F.writeBoxes([box(800, 150, 300, 'Second'), box(72, 150, 300, 'First'), box(72, 400, 300, '')])), 'First\n\nSecond\n');
});

test('what works on a page from top to bottom is given a free page as lines, and the marks are never words', async () => {
  const [G, S, M] = [await load('src/shared/given-parts.ts'), await load('src/shared/send-note.ts'), await load('src/shared/mould/index.ts')];
  const words = '---\ncreated: 2026-12-30T09:15\npage: free\n---\n<!-- box 480 150 300 -->\n## Asked\n\nPriya about the sign.\n\n<!-- box 72 150 300 -->\n## The front\n\nGreen paint.\n';
  assert.equal(F.asLines(words), '---\ncreated: 2026-12-30T09:15\n---\n## The front\n\nGreen paint.\n\n## Asked\n\nPriya about the sign.\n');
  assert.equal(F.asLines('# Page\n\npage: free\n'), '# Page\n\npage: free\n');
  assert.doesNotMatch(G.saidIn(words), /box/, 'a search for “box” does not find every free page');
  assert.equal(S.readNote(words).left.hidden, 0, 'nothing hidden is held back from somebody it is sent to');
  // Arrange: opening one changes nothing; a part moved makes it an ordinary page, with every word kept.
  const draft = M.startDraft('Shop front.md', words);
  assert.deepEqual(M.jobOf(draft).files, []);
  const moved = M.take(draft, { op: 'move', id: 'asked', before: 'the-front' }, { today: '2026-12-30', taken: () => false, projects: 'Projects' });
  const job = M.jobOf(moved);
  assert.equal(job.unfree, true);
  assert.equal(job.files[0].was, words);
  assert.equal(job.files[0].text, '---\ncreated: 2026-12-30T09:15\n---\n## Asked\n\nPriya about the sign.\n\n## The front\n\nGreen paint.\n');
  assert.deepEqual(M.lostFrom(moved), []);
});

test('read or printed, a first box that begins with the page’s name does not say it twice', async () => {
  const { stripTitleHeading } = await load('src/shared/note-page.ts');
  const page = (words) => `---\npage: free\n---\n<!-- box 72 150 640 -->\n${words}\n\n<!-- box 800 150 300 -->\n# Street signs\n\nBeside it.\n`;
  const shown = stripTitleHeading(page('# Street signs\n\nTwo boards.'), 'Street signs', true);
  assert.deepEqual(F.openFree(shown).boxes.map((b) => b.text.trim()), ['Two boards.', '# Street signs\n\nBeside it.']);
  assert.equal(shown.split('\n').length, page('# Street signs\n\nTwo boards.').split('\n').length, 'every line where it was, so a tick finds its own');
  assert.equal(stripTitleHeading(page('Two boards.\n\n# Street signs'), 'Street signs', true), page('Two boards.\n\n# Street signs'));
});
