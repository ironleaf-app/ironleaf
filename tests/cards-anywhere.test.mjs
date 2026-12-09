// node --test tests/cards-anywhere.test.mjs — 3.1 review features (9 Dec 2026): flashcards in any note ("Question ::
// Answer" lines beside the notebook's Q:/A: cards, never inside code, never Dataview's "key:: value"), Resurface's
// highlights and the day's pick, the Board's box marks written back into a task line, and the wiring on Today and Tasks.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-cards-'));
const read = (p) => readFileSync(path.join(root, p), 'utf8');
let M;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, ['src/shared/flashcards.ts', 'src/shared/resurface.ts'].map((f) => `export * from ${JSON.stringify(path.join(root, f))};`).join('\n') + `\nexport { setTaskMark, boardStatus, parseTaskLine } from ${JSON.stringify(path.join(root, 'src/shared/tasks.ts'))};\n`);
  await build({ input: entry, platform: 'node', external: ['yaml', /^node:/], output: { file: path.join(work, 'c.mjs'), format: 'esm' }, logLevel: 'silent' });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  try {
    symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml'), 'junction');
  } catch {}
  M = await import(pathToFileURL(path.join(work, 'c.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('a "Question :: Answer" line is a card in any note; Dataview fields, tables, tasks and headings are not', () => {
  assert.deepEqual(M.inlineCard('What is the capital of Peru :: Lima'), { q: 'What is the capital of Peru', a: 'Lima' });
  assert.deepEqual(M.inlineCard('- Boiling point of water at sea level :: 100 °C'), { q: 'Boiling point of water at sea level', a: '100 °C' });
  assert.deepEqual(M.inlineCard('> 2. Who wrote it :: Someone made up'), { q: 'Who wrote it', a: 'Someone made up' });
  assert.equal(M.inlineCard('status:: done'), null, 'Dataview inline field');
  assert.equal(M.inlineCard('| a :: b | c |'), null, 'a table row');
  assert.equal(M.inlineCard('## Heading :: thing'), null);
  assert.equal(M.inlineCard('- [ ] Check this :: later'), null, 'a task line');
  assert.equal(M.inlineCard('x :: y'), null, 'too short to be a question');
  assert.equal(M.inlineCard('a b :: c :: d'), null, 'two separators: not a card');
  assert.equal(M.inlineCard('   trait set ("Catch a Mutation" :: "Catch a Shiny").'), null, 'wrapped prose cut through a bracket');
  assert.equal(M.inlineCard('line names `path :: first error line`; the fix'), null, 'inside code');
  assert.equal(M.inlineCard('    indented code :: not a card'), null);
  assert.deepEqual(M.inlineCard('  - Nested question here :: Nested answer'), { q: 'Nested question here', a: 'Nested answer' });
});

test('cards anywhere: inline and Q/A cards together, nothing in code, ids from the question', () => {
  const note = ['---', 'tags: [study]', '---', '# Study notes', '', 'Capital of Peru :: Lima', '', '```', 'Not a card :: inside code', '```', '', 'Q: Longest river?', 'A: The Nile', '', 'Plain words with no card.', 'status:: open'].join('\n');
  const cards = M.parseCards(note);
  assert.deepEqual(cards.map((c) => [c.q, c.a]), [['Capital of Peru', 'Lima'], ['Longest river?', 'The Nile']]);
  assert.equal(cards[0].id, M.cardId('capital of  peru'));
  assert.equal(M.hasCards(note), true);
  assert.equal(M.hasCards('# Nothing here\n\nkey:: value'), false);
  assert.equal(M.dueCards(note, '2026-12-09').length, 2, 'new cards are due');
});

test('highlights: ==marked== words of a useful length, outside code; the day’s pick is steady and rested', () => {
  const text = 'Some ==very short== and ==a sentence worth keeping for later== words.\n`==in code is not one at all==`\n```\n==fenced is not a highlight either==\n```\n==a sentence worth keeping for later== again';
  assert.deepEqual(M.noteHighlights(text), ['a sentence worth keeping for later']);
  const now = Date.UTC(2026, 11, 9);
  const old = now - 30 * 86_400_000;
  const all = [
    { text: 'One old highlight from a note', path: 'A.md', title: 'A', mtime: old },
    { text: 'Another from the same note A', path: 'A.md', title: 'A', mtime: old },
    { text: 'A highlight from note B here', path: 'B.md', title: 'B', mtime: old },
    { text: 'A highlight from note C here', path: 'C.md', title: 'C', mtime: old },
    { text: 'A highlight from note D here', path: 'D.md', title: 'D', mtime: old },
    { text: 'Fresh this week, not yet back', path: 'E.md', title: 'E', mtime: now - 86_400_000 },
  ];
  const pick = M.pickResurface(all, '2026-12-09', now);
  assert.equal(pick.length, 3);
  assert.equal(new Set(pick.map((h) => h.path)).size, 3, 'one per note');
  assert.ok(!pick.some((h) => h.path === 'E.md'), 'nothing touched this week');
  assert.deepEqual(M.pickResurface(all, '2026-12-09', now), pick, 'the same all day');
  assert.equal(M.pickResurface([], '2026-12-09', now).length, 0);
  assert.equal(M.agoWords(old, now), '4 weeks ago');
});

test('the Board writes the box: to do, doing, done, and nothing else on the line moves', () => {
  const line = '  - [ ] Send the quote to June 📅 2026-12-12 #work';
  assert.equal(M.setTaskMark(line, '/'), '  - [/] Send the quote to June 📅 2026-12-12 #work');
  assert.equal(M.setTaskMark(M.setTaskMark(line, '/'), ' '), line);
  assert.equal(M.setTaskMark(line, 'x'), '  - [x] Send the quote to June 📅 2026-12-12 #work');
  assert.equal(M.setTaskMark('Not a task', '/'), 'Not a task');
  const doing = M.parseTaskLine('- [/] Halfway there');
  assert.equal(M.boardStatus(doing), 'doing');
  assert.equal(M.boardStatus(M.parseTaskLine('- [ ] Not started')), 'todo');
  assert.equal(M.boardStatus(M.parseTaskLine('- [x] Finished')), 'done');
});

test('wiring: Today shows the handful and Resurface; Tasks has a List or Board switch; cards in any note can be graded', () => {
  const cards = read('src/renderer/src/views/today/CardsDue.tsx');
  assert.ok(cards.includes("path: '*today'") && cards.includes('Review now'), 'Review now opens today’s handful');
  const today = read('src/renderer/src/views/TodayView.tsx');
  assert.ok(today.includes('<Resurface />'), 'Resurface on Today');
  const nb = read('src/main/notebook.ts');
  assert.ok(nb.includes("'notebook:resurface'") && nb.includes("raw === '*today'"), 'the handful and Resurface are served');
  assert.ok(nb.includes('.neuralvault/review.json'), 'an ordinary note’s schedule is kept beside the notes, never written into it');
  const tasks = read('src/renderer/src/views/TasksView.tsx');
  assert.ok(tasks.includes('<TaskBoard') && tasks.includes('aria-label="List or board"'), 'Tasks switches between List and Board');
  const board = read('src/renderer/src/views/tasks/TaskBoard.tsx');
  assert.ok(board.includes('tasks.mark') && board.includes('tasks.setDue') && board.includes('onDrop'), 'a drop writes the line');
  assert.ok(board.includes('Move to'), 'every move also has a menu, for the keyboard');
  assert.ok(read('src/main/app.ts').includes("handle('tasks:mark'"), 'the mark is handled');
});
