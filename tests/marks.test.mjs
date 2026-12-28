// node --test tests/marks.test.mjs — a highlight changed where it was made: its colour on its line, in a note and in a
// book (src/renderer/src/desk/sheets/highlights/repaint.ts), the heading it stands under (src/shared/highlights-index.ts),
// and the words round it as they are read beside the list (src/shared/note-side.ts). Made-up notes only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { repaint } = await load('src/renderer/src/desk/sheets/highlights/repaint.ts');
const H = await load('src/shared/highlights-index.ts');
const { passage } = await load('src/shared/note-side.ts');
const mark = (text, colour, kind = 'note') => ({ kind, text, colour });

test('only the mark that was pressed changes, and only its signs', () => {
  const line = '- Keep ==the grinder warm== and <mark class="nv-green">order [[Hana Okafor|Hana’s]] seals</mark>, `==not this==`';
  assert.equal(repaint(line, mark('the grinder warm', 'yellow'), 'pink'), '- Keep <mark class="nv-pink">the grinder warm</mark> and <mark class="nv-green">order [[Hana Okafor|Hana’s]] seals</mark>, `==not this==`');
  assert.equal(repaint(line, mark('order Hana’s seals', 'green'), 'yellow'), '- Keep ==the grinder warm== and ==order [[Hana Okafor|Hana’s]] seals==, `==not this==`');
  assert.equal(repaint(line, mark('order Hana’s seals', 'green'), null), '- Keep ==the grinder warm== and order [[Hana Okafor|Hana’s]] seals, `==not this==`');
  assert.equal(repaint(line, mark('the grinder warm', 'blue'), 'pink'), null, 'it was another colour');
  assert.equal(repaint('- Keep it cold', mark('the grinder warm', 'yellow'), 'pink'), null, 'it is gone');
  assert.equal(repaint('<mark class="nv-blue">a == b</mark>', mark('a == b', 'blue'), 'yellow'), '<mark class="nv-yellow">a == b</mark>');
});

test('a book’s line keeps its place and its own sign, and wears no mark while it is yellow', () => {
  const plain = '- Growth is a cost you choose. *(Location 1102)* ^bk-a00006';
  const green = '- <mark class="nv-green">Growth is a cost you choose.</mark> *(Location 1102)* ^bk-a00006';
  assert.equal(repaint(plain, mark('Growth is a cost you choose.', 'yellow', 'book'), 'green'), green);
  assert.equal(repaint(green, mark('Growth is a cost you choose.', 'green', 'book'), 'yellow'), plain);
  assert.equal(repaint(plain, mark('Something else', 'yellow', 'book'), 'green'), null);
  const [h] = H.noteLibrary({ path: 'b.md', title: 'b', text: `## Highlights\n\n${green}\n`, mtime: 1, props: { 'highlights-from': 'Kindle' } });
  assert.deepEqual([h.kind, h.colour, h.text, h.id], ['book', 'green', 'Growth is a cost you choose.', 'Location 1102'], 'what was written is read back the same');
});

test('a mark says which heading it stands under, and the note’s own name is not one', () => {
  const at = H.noteLibrary({ path: 'n.md', title: 'Counter', text: '# Counter\n\n==First thing==\n\n## The ==back== wall\n\nLeave ==ninety centimetres== clear.\n', mtime: 1 }).map((h) => [h.text, h.under]);
  assert.deepEqual(at, [['First thing', undefined], ['back', 'The back wall'], ['ninety centimetres', 'The back wall']]);
});

const NOTE = `---
type: note
---

# Winter blend

Opening words.

## The drawing

\`\`\`
one

two
\`\`\`

The ==marked words== are here.

- a
- b

## After

Later.`;
test('a line is read from its heading to the next one, and a drawing is whole or not there', () => {
  const line = NOTE.split('\n').findIndex((l) => l.includes('marked words'));
  assert.equal(passage(NOTE, line), '## The drawing\n\n```\none\n\ntwo\n```\n\nThe ==marked words== are here.\n\n- a\n- b');
  assert.equal(passage(NOTE, line, 4), 'The ==marked words== are here.\n\n- a\n- b', 'no room for all of the drawing');
  assert.equal(passage(NOTE, 6), '# Winter blend\n\nOpening words.');
  assert.equal(passage(NOTE, 5), '', 'nothing stands on an empty line');
});

test('a long table keeps its headings, and a long list starts at an item of its own', () => {
  const table = ['| Part | Price |', '| --- | --- |', ...Array.from({ length: 40 }, (_, i) => `| p${i} | ${i} |`)].join('\n');
  const cut = passage(table, 30, 10).split('\n');
  assert.deepEqual(cut.slice(0, 2), ['| Part | Price |', '| --- | --- |']);
  assert.ok(cut.includes('| p28 | 28 |') && cut.length === 12);
  const list = Array.from({ length: 30 }, (_, i) => (i % 3 ? `  - under ${i}` : `- item ${i}`)).join('\n');
  assert.match(passage(list, 20, 9), /^- item/);
});
