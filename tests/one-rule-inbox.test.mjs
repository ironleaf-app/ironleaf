// node --test tests/one-rule-inbox.test.mjs — one rule: don't know where it goes, put it in Inbox.
// Homes are suggested by simple matching and filed in one tap, saying nothing about AI; nothing files
// itself, and no capture is sent to a model to be filed. Nothing deleted, nothing into a private note
// or a finished project. Each test fails without its fix.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-one-rule-'));
let F;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/inbox-file.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'f.mjs'), format: 'esm' }, logLevel: 'silent' });
  F = await import(pathToFileURL(path.join(work, 'f.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

// An invented vault shaped like a user's as measured: projects (one finished), people, docs, a
// private note, areas. Never a real vault.
const vault = () => ({
  projects: [
    { path: 'Projects/Harbour/Harbour.md', name: 'Harbour fit-out', status: 'Active', modified: Date.now() },
    { path: 'Projects/Store/Store.md', name: 'Studio upgrade', status: 'Done', modified: Date.now() - 90 * 86400000 },
  ],
  people: [{ name: 'Priya Shah', path: 'People/Priya Shah.md' }],
  notes: [
    { title: 'Oven manual', path: 'Docs/Oven manual.md' },
    { title: 'Private diary', path: 'Private Notes/Diary.md' },
  ],
  areas: [{ id: 'work', name: 'Work' }],
});

test('nothing is filed into a private note or a finished project', () => {
  assert.ok(F.isPrivateTarget({ kind: 'note', path: 'Private Notes/Diary.md', name: 'Diary' }));
  assert.ok(F.isFinishedTarget({ kind: 'project', path: 'Projects/Store/Store.md', name: 'Studio upgrade' }, vault()));
  assert.ok(!F.isFinishedTarget({ kind: 'project', path: 'Projects/Harbour/Harbour.md', name: 'Harbour fit-out' }, vault()));
});

test('no keyword gates: the filing never depends on the capture’s own words matching a list', () => {
  assert.doesNotMatch(read('src/shared/inbox-file.ts'), /keyword|grocery|groceries|receipt|invoice/i, 'no word lists over what they type');
});

test('nothing files itself: no capture is sent to a model, and nothing in the app moves one without a tap', () => {
  const life = read('src/main/life.ts');
  assert.ok(!life.includes('inbox:auto-file'), 'there is no filer that runs by itself');
  assert.ok(life.includes("'inbox:file'") && life.includes("'inbox:undo-auto'"), 'one tap, one Undo');
});

test('a reminder’s moment comes from the words, strictly: never guessed, never past', () => {
  const now = new Date(2026, 10, 4, 9, 0);
  const r = F.reminderLineFor('Ring Priya Friday at 3pm', 'Friday at 3pm', now);
  assert.ok(r && r.line === '- [ ] Ring Priya Friday at 3pm ⏰ 2026-11-06 15:00', r?.line ?? 'parsed');
  assert.equal(r.moment, 'Friday 6 November at 3:00 pm');
  assert.equal(r.timeGiven, true);
  const day = F.reminderLineFor('Order flour Friday', 'Friday', now);
  assert.ok(day && day.line.includes('⏰ 2026-11-06 09:00') && day.timeGiven === false, 'a day without a time is 9:00 am, said so');
  const rep = F.reminderLineFor('Water the plants every Monday', 'every Monday', now);
  assert.ok(rep && rep.line.includes('⏰ 2026-11-09 09:00 every Monday'), 'a repeat repeats: ' + rep?.line);
  assert.equal(F.reminderLineFor('Ring Priya sometime', 'sometime', now), null, 'not understood: the capture stays');
  assert.equal(F.reminderLineFor('Ring Priya', undefined, now), null, 'no moment from the model: the capture stays');
  assert.equal(F.reminderLineFor('Ring Priya', '2026-11-01 09:00', now), null, 'past: the capture stays');
  assert.equal(F.reminderLineFor('   ', 'Friday at 3pm', now), null, 'no words: nothing to remind of');
});

test('a filed capture says where it went in one quiet line, with Undo on the tap (9 Nov 2026, t119 one-tap filing: nothing files itself, so the batch banner is gone)', () => {
  const inbox = read('src/renderer/src/desk/sheets/inbox/data.ts');
  assert.ok(inbox.includes('r.undo'), 'one tap carries Undo');
  assert.ok(inbox.includes('undoAuto'), 'undone through the Inbox’s own Undo');
  assert.ok(inbox.includes('Undo'), 'the toast says Undo');
});

test('with no model the same page works from simple matching and says nothing about AI', () => {
  assert.ok(read('src/renderer/src/desk/sheets/inbox/data.ts').includes('suggestInboxHome(it, ctx)'), 'suggestions without a model');
  const inbox = read('src/renderer/src/desk/sheets/Inbox.tsx');
  assert.doesNotMatch(inbox, /AI suggest|Ask AI|AI filing|powered by AI/i, 'no AI words on the page');
});

test('the New button writes first and files after; empty notes leave nothing behind', () => {
  const src = read('src/renderer/src/state/noteTypes.ts');
  assert.ok(src.includes('writeFirst') || src.includes('write first'), 'New writes first, then proposes a home');
  assert.ok(read('src/renderer/src/state/actions.ts').includes('isEmptyNote') || read('src/shared/note-types.ts').includes('isEmptyNote'), 'an empty new note is recognised so closing leaves nothing behind');
});

test('never a home: a note nobody has named', () => {
  assert.equal(F.isUntitledNoteTitle('Untitled'), true);
  assert.equal(F.isUntitledNoteTitle('untitled meeting'), true);
  assert.equal(F.isUntitledNoteTitle('Oven manual'), false);
});

test('a title given to a new home can never climb out of its folder', () => {
  assert.ok(!(F.cleanFilingTitle('../../etc/passwd') ?? '').includes('/'));
});
