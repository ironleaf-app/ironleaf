// A to-do in anything that leaves the app: a printed or designed page, formatted text, a web page. It reads as a person
// would write it, with none of the marks its line carries, and it stays where it was written.
//   node --test tests/task-said.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './desk-load.mjs';

const { saidTask } = await load('src/shared/task-said.ts');
const { brandContent } = await load('src/shared/brand-document.ts');
const { shareHtml } = await load('src/shared/share.ts');

const now = new Date(2026, 11, 10, 9, 0);
const said = (line) => {
  const t = saidTask(line, now);
  return t && `${t.box} ${t.words}${t.rest}`;
};

test('a to-do is its box, its words and what else is true of it', () => {
  assert.equal(said('- [ ] Order the bags'), '☐ Order the bags');
  assert.equal(said('- [x] Ring the roaster'), '☑ Ring the roaster');
  assert.equal(said('- [ ] Ring the roaster 📅 2026-12-18'), '☐ Ring the roaster, Fri 18 Dec');
  assert.equal(said('- [ ] Ring the roaster ⏰ 2026-12-18 09:00'), '☐ Ring the roaster, Fri 18 Dec, 9 am');
  assert.equal(said('1. [/] Paint the wall 📅 2027-01-04 14:30'), '☐ Paint the wall, under way, Mon 4 Jan 2027, 2:30 pm');
  assert.equal(said('- [ ] Pay the lease ⏰ 2026-12-31 09:00 🔁 every month'), '☐ Pay the lease, Thu 31 Dec, 9 am, every month');
  assert.equal(said('- [x] Pay the lease ⏰ 2026-12-31 09:00 🔁 every month'), '☑ Pay the lease, Thu 31 Dec, 9 am', 'one that is done repeats no more');
  assert.equal(said('- [-] Repaint the sign'), '☐ ~~Repaint the sign~~', 'one let go of is struck out, never ticked');
  assert.equal(said('- [ ] Ask what she thinks? 📅 2026-12-18'), '☐ Ask what she thinks? Fri 18 Dec', 'no comma after a question');
  assert.equal(said('- A plain point'), null);
  assert.equal(said('Words'), null);
});

const MARKS = /[⏰📅🔁⏳🛫🔺⏫🔼🔽⏬🆔⛔]|\d{4}-\d{2}-\d{2}|\[[ xX/>-]\]/u;
const LIST = '## Before we open\n\n- [ ] Order the bags\n- [/] Ring the roaster ⏰ 2026-12-18 09:00\n- [x] Pay the lease 📅 2026-12-01 ⏫\n- A plain point\n';

test('a list on a printed or designed page keeps its order, and shows no marks', () => {
  const { blocks } = brandContent({ title: 'Opening', text: LIST, path: 'Notes/Opening.md', kit: null, url: () => '', now });
  const html = blocks.join('\n');
  assert.doesNotMatch(html, MARKS);
  assert.doesNotMatch(html, /<table/, 'nobody is named, so nothing is moved to a table');
  assert.deepEqual([...html.matchAll(/<li[^>]*>([^<]*)/g)].map((m) => m[1].trim()), ['☐ Order the bags', '☐ Ring the roaster', '☑ Pay the lease', 'A plain point']);
  assert.match(html, /<span class="when">, under way, Fri 18 Dec, 9 am<\/span>/);
});

test('a meeting still has its table of who does what by when', () => {
  const { blocks } = brandContent({ title: 'Weekly', text: '## Actions\n\n- [ ] Order the bags\n', path: 'Meetings/Weekly.md', kit: null, url: () => '', now });
  assert.match(blocks.join('\n'), /<table class="blk actions">/);
});

test('formatted text shows no marks either', () => {
  const html = shareHtml('Opening', LIST, { url: () => '', resolve: (t) => t });
  assert.doesNotMatch(html, MARKS);
  assert.match(html, /<li>☐ Ring the roaster, under way, Fri 18 Dec( 2026)?, 9 am<\/li>/, 'with its year once that has gone');
});
