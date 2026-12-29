// node --test tests/margins.test.mjs — what is written beside a line: kept apart from the note's words and from its
// comments, in the order of its lines, and gathered by page.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const [M, C] = await Promise.all(['src/shared/margins.ts', 'src/shared/comments.ts'].map((f) => load(f)));
const thread = (id, quote, start, words, day, margin = true) => ({ id, anchor: { quote, prefix: '', suffix: '', start }, resolved: false, ...(margin ? { margin: true } : {}), messages: [{ id: `m${id}`, author: 'Me', text: words, at: `2026-11-${day}T01:00:00.000Z` }] });

test('a margin stays a margin when its file is read again, and a comment never becomes one', () => {
  const back = C.readComments({ version: 1, threads: [thread('a', 'One', 0, 'Beside it', '02'), thread('b', 'Two', 5, 'A comment', '03', false), { ...thread('c', 'Three', 9, 'Odd', '03'), margin: 'yes' }] });
  assert.deepEqual(back.threads.map((t) => [t.id, M.isMargin(t)]), [['a', true], ['b', false], ['c', false]]);
});
test('they come in the order of their lines, and the page written beside last comes first', () => {
  const one = M.marginsIn('A.md', [thread('z', 'Later', 40, 'second', '01'), thread('y', 'Early', 3, 'first', '02'), thread('x', 'Said', 1, 'not one', '09', false), thread('w', 'Bare', 2, '   ', '09')]);
  assert.deepEqual(one.map((m) => m.words), ['first', 'second']);
  const pages = M.byPage([...one, ...M.marginsIn('B.md', [thread('q', 'Line', 0, 'newest', '05')])], (p) => p.replace('.md', ''));
  assert.deepEqual(pages.map((p) => p.title), ['B', 'A']);
  assert.equal(M.marginNote(pages, (p) => `[[${p.title}]]`, (s) => s), '## [[B]]\n\n- newest\n  - Beside: Line\n\n## [[A]]\n\n- first\n  - Beside: Early\n- second\n  - Beside: Later');
});
