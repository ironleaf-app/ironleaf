// node --test tests/popout-voice-31.test.mjs — pop-out windows and voice notes (3.1 wave C, 9 Dec 2026;
// src/shared/popout.ts, src/shared/voice-note.ts): the kept list of pop-outs read back with anything odd or private
// dropped and one window per page, the window's address read back; voice-note marks written, linked to the kept
// recording once (never twice, never inside other links), read back with their line's words, and the lines that
// still want a mark. Made-up notes only.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-popvoice-'));
let P;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/popout.ts'))};\nexport * from ${JSON.stringify(path.join(root, 'src/shared/voice-note.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'pv.mjs'), format: 'esm' }, logLevel: 'silent' });
  P = await import(pathToFileURL(path.join(work, 'pv.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('the kept pop-outs come back clean: odd, private and doubled places dropped', () => {
  const kept = P.cleanPopouts({
    windows: [
      { place: { type: 'note', path: 'Projects/Garden.md' }, bounds: { x: 10, y: 20, width: 900, height: 1000 } },
      { place: { type: 'note', path: 'Projects/Garden.md' } },
      { place: { type: 'today' }, bounds: { x: 0, y: 0, width: 50, height: 50 } },
      { place: { type: 'settings' } },
      { place: { type: 'note', path: 'Private notes/Diary.md' } },
      { place: { type: 'Bad Type!' } },
      { place: { type: 'note', path: 'a\0b.md' } },
      'nonsense',
    ],
  });
  assert.deepEqual(kept, [
    { place: { type: 'note', path: 'Projects/Garden.md' }, bounds: { x: 10, y: 20, width: 900, height: 1000 } },
    { place: { type: 'today' } },
  ]);
  assert.deepEqual(P.cleanPopouts(null), []);
  assert.deepEqual(P.cleanPopouts({ windows: 'x' }), []);
  const many = { windows: Array.from({ length: 30 }, (_, i) => ({ place: { type: 'note', path: `N${i}.md` } })) };
  assert.equal(P.cleanPopouts(many).length, P.MAX_POPOUTS);
});

test('a pop-out window reads its page from its address', () => {
  const place = { type: 'note', path: 'Work/Plan & notes #2.md' };
  const search = `?popout=${encodeURIComponent(P.popoutQuery(place))}`;
  assert.deepEqual(P.readPopoutQuery(search), place);
  assert.equal(P.readPopoutQuery(''), null);
  assert.equal(P.readPopoutQuery('?popout=%7Bbroken'), null);
  assert.equal(P.readPopoutQuery(`?popout=${encodeURIComponent(JSON.stringify({ type: 'private', path: 'x' }))}`), null);
});

test('voice-note marks: written, read back with their words, linked to the recording once', () => {
  assert.equal(P.markWords(0), '[00:00]');
  assert.equal(P.markWords(135.9), '[02:15]');
  assert.equal(P.markWords(3723), '[1:02:03]');
  assert.equal(P.secondsOf('02:15'), 135);
  assert.equal(P.secondsOf('1:02:03'), 3723);
  assert.equal(P.secondsOf('2:75'), null);
  const text = ['# Walk', '[00:04] Start at the gate', '- [01:10] Turn left at the creek', '[x](y) and [Docs](z)', 'See [[Old.weba#00:05|00:05]] and [02:00](http://e)', '[1:02:03] Home'].join('\n');
  const rel = 'Attachments/Voice note 9 Dec 2026 10.41pm.weba';
  const linked = P.linkMarks(text, rel);
  assert.match(linked, /^\[\[Attachments\/Voice note 9 Dec 2026 10\.41pm\.weba#00:04\|00:04\]\] Start at the gate$/m);
  assert.match(linked, /^- \[\[.*#01:10\|01:10\]\] Turn left at the creek$/m);
  assert.match(linked, /\[\[Old\.weba#00:05\|00:05\]\] and \[02:00\]\(http:\/\/e\)/, 'other links stay as they were');
  assert.equal(P.linkMarks(linked, rel), linked, 'linking twice changes nothing');
  assert.deepEqual(
    P.readMarks(linked, rel).map((m) => [m.seconds, m.words, m.line]),
    [
      [4, 'Start at the gate', 1],
      [70, 'Turn left at the creek', 2],
      [3723, 'Home', 5],
    ],
  );
  assert.deepEqual(P.readMarks(text).map((m) => m.seconds), [4, 70, 3723]);
  // Two marks on one line: each has the words after it, links read by their names.
  assert.deepEqual(
    P.readMarks(P.linkMarks('[00:10] Turn left [00:19] stopped for [[Water]]', rel), rel).map((m) => [m.seconds, m.words]),
    [
      [10, 'Turn left'],
      [19, 'stopped for Water'],
    ],
  );
});

test('lines that want a mark, the recording’s name and the property read back', () => {
  for (const l of ['', '  ', '- ', '* [ ] ', '1. ']) assert.equal(P.wantsMark(l), true, JSON.stringify(l));
  for (const l of ['words', '- [00:01] x', '# Head']) assert.equal(P.wantsMark(l), false, l);
  assert.equal(P.voiceName(new Date(2026, 11, 9, 22, 41)), 'Voice note 9 Dec 2026 10.41pm');
  assert.equal(P.voiceName(new Date(2026, 0, 3, 0, 5)), 'Voice note 3 Jan 2026 12.05am');
  assert.equal(P.voiceRel('[[Attachments/a.weba]]'), 'Attachments/a.weba');
  assert.equal(P.voiceRel(['![[b.m4a|x]]']), 'b.m4a');
  assert.equal(P.voiceRel(''), null);
  assert.equal(P.voiceRel(3), null);
});
