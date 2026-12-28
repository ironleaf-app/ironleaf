// node --test tests/journal-31.test.mjs — the journal (3.1 wave B, #20; src/shared/journal.ts): a prompt a day, the
// words a day note holds, the streak and the heatmap's weeks. Made-up days; a fixed today (Wednesday 9 Dec 2026).
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-journal-'));
let J;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/journal.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'j.mjs'), format: 'esm' }, logLevel: 'silent' });
  J = await import(pathToFileURL(path.join(work, 'j.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));
const TODAY = '2026-12-09';

test('one prompt a day, in turn, and "another" moves on', () => {
  const p = ['A?', 'B?', 'C?'];
  assert.equal(J.promptFor(TODAY, p), J.promptFor(TODAY, p));
  assert.notEqual(J.promptFor(TODAY, p), J.promptFor('2026-12-10', p));
  assert.notEqual(J.promptFor(TODAY, p), J.promptFor(TODAY, p, 1));
});

test('written words leave out properties, headings, empty boxes and bare labels', () => {
  const note = '---\ntags: daily\n---\n# 2026-12-09\n## Morning\n- [ ]\nMood::\nWalked to the [[Bakery|bakery]] early.\n- [x] Rang Sam back';
  assert.equal(J.writtenWords(note), 8);
});

test('the streak counts back from today, or from yesterday while today is open', () => {
  const w = { '2026-12-08': 30, '2026-12-07': 20, '2026-12-06': 3, '2026-12-05': 50 };
  let s = J.journalStats(w, TODAY, 10);
  assert.deepEqual([s.streak, s.longest, s.days, s.totalWords, s.todayWritten], [2, 2, 3, 100, false]);
  s = J.journalStats({ ...w, [TODAY]: 12 }, TODAY, 10);
  assert.deepEqual([s.streak, s.todayWritten], [3, true]);
});

test('the heatmap: 53 weeks of seven, Monday first, nothing after today; shades by words', () => {
  const weeks = J.heatWeeks(TODAY);
  assert.equal(weeks.length, 53);
  assert.ok(weeks.every((c) => c.length === 7));
  const last = weeks[52];
  assert.equal(last[0], '2026-12-07');
  assert.equal(last[2], TODAY);
  assert.equal(last[3], null);
  assert.deepEqual([0, 5, 10, 60, 100].map((n) => J.heatLevel(n, 10, 100)), [0, 1, 2, 3, 4]);
});

test('the prompt goes into the day note once, as a heading with room under it', () => {
  const a = J.withPrompt('# 2026-12-09\n', 'What went well?');
  assert.equal(a.text, '# 2026-12-09\n\n## What went well?\n\n');
  assert.equal(J.withPrompt(a.text, 'What went well?').text, a.text);
  assert.deepEqual(J.cleanJournal({ prompts: ['  One  ', ''], addToDaily: true, minWords: 'x' }), { prompts: ['One'], addToDaily: true, minWords: 10 });
});

test('a template’s set lines, repeated across day notes, are not counted as writing', () => {
  const tpl = '## Focus\n- Type the day’s focus here, or make it a task\n';
  const notes = [tpl, tpl + 'Walked the dog by the river.', tpl, tpl + 'Rain all day.'];
  const boiler = J.boilerplate(notes);
  assert.equal(J.writtenWords(notes[0], boiler), 0);
  assert.equal(J.writtenWords(notes[1], boiler), 6);
});
