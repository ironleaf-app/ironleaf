// The list to look over after a meeting (src/shared/meeting-check.ts): the names, days and amounts in its notes beside
// the words that were said, the doubtful ones first, and one put right everywhere but in what was said.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { build } from 'rolldown';

const root = path.join(import.meta.dirname, '..');
const work = mkdtempSync(path.join(tmpdir(), 'meeting-check-'));
let M;
before(async () => {
  writeFileSync(path.join(work, 'e.ts'), `export * from ${JSON.stringify(path.join(root, 'src/shared/meeting-check.ts'))};\nexport { findUncertain } from ${JSON.stringify(path.join(root, 'src/shared/meeting-words.ts'))};\n`);
  await build({ input: path.join(work, 'e.ts'), platform: 'node', output: { file: path.join(work, 'm.mjs'), format: 'esm', codeSplitting: false }, logLevel: 'silent' });
  M = await import(pathToFileURL(path.join(work, 'm.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const SAID = [
  [6, 'The back wall is painted, two coats, it went on yesterday.'],
  [47, 'The council can only do the final inspection on the twenty-second of December now, not the sixteenth.'],
  [78, 'The electrician wants another eighteen hundred dollars for the two extra power points.'],
  [101, 'I’ll ask the landlord on Monday.'],
  [120, 'The finance mob want forty-two and a half thousand up front, not thirty.'],
  [135, 'We sold fifteen tables. No, fifty chairs and fifteen tables.'],
  [150, 'Overall I reckon we are about seventy per cent there.'],
  [160, 'I’ll tell June tomorrow so it goes in the budget.'],
].map(([at, text]) => ({ at, text, part: 0 }));
const FACTS = { date: '2026-12-10', there: ['Sam Okafor', 'June Park'], people: ['Sam Okafor', 'June Park', 'Tom Bradley'], me: null };
const note = (...lines) => `---\ntype: meeting\ndate: 2026-12-10\n---\n# Site walk\n\n${lines.join('\n')}\n\n## Transcript\n\n> [!quote]- Transcript\n${SAID.map((s) => `> **0:${String(s.at).padStart(2, '0')}** ${s.text}`).join('\n')}\n`;
const look = (...lines) => M.checksIn(note(...lines), SAID, FACTS);

test('a figure or a day is found however it was said, with the moment to hear', () => {
  const all = look('The inspection moves to 22 December.', '- [ ] Pay the electrician $1,800 for the power points — [[June Park]] · by 14 Dec 2026', 'Finance wants $42,500 up front, not $30,000.', 'The fit-out is 70% done.');
  assert.deepEqual(all.filter((c) => c.doubt).map((c) => [c.value, c.doubt]), []);
  const by = Object.fromEntries(all.map((c) => [c.value, c]));
  assert.equal(by['$1,800'].said.at, 78);
  assert.equal(by['22 December'].said.at, 47);
  assert.equal(by['22 December'].iso, '2026-12-22');
  assert.match(by['14 Dec 2026'].aside, /“Monday”/);
  assert.equal(by['$42,500'].said.at, 120);
  assert.equal(by['$30,000'].said.at, 120);
  assert.equal(by['70%'].said.at, 150);
  assert.ok(all.every((c) => !/[—·]/.test(c.line)), 'the line reads as words');
});

test('what nobody said, and what may have been misheard, comes first and says why', () => {
  const all = look('The electrician wants $18,000.', 'Fifteen tables went, and 50 chairs.', 'The opening is on 3 March.', '[[Tom Bradley]] will ring the council.', 'June Park asked for 22 December.');
  assert.deepEqual(all.slice(0, 4).map((c) => c.value).sort(), ['$18,000', '3 March', '50', 'Tom Bradley'].sort());
  const why = Object.fromEntries(all.map((c) => [c.value, c.doubt]));
  assert.match(why['$18,000'], /^Nobody says this figure/);
  assert.match(why['50'], /15 is said as well, and fifteen and fifty sound alike/);
  assert.match(why['3 March'], /^Nobody says this day/);
  assert.match(why['Tom Bradley'], /^Nobody says this name/);
  assert.equal(all.some((c) => c.value === 'June Park'), false, 'somebody who was there is no question');
  assert.match(look('The clinic opens on Friday 22 December.')[0].doubt, /22nd is a Tuesday/);
});

test('a clock, a year, a voice’s number, the note’s own name and its own day are not amounts or days to check', () => {
  assert.deepEqual(look('Started at 10:30, and the bus is at 9 am.', 'The 2026 season, Speaker 3 and Phase 2.', 'Met on 10 December.').map((c) => c.value), []);
  assert.deepEqual(M.checksIn(note('Signs Monday is on track.'), SAID, { ...FACTS, title: 'Signs Monday' }), []);
  assert.deepEqual(M.checksIn('# Typed\n\nPay $400.', [], FACTS), [], 'with nothing recorded there is nothing to hold it to');
});

test('one put right is right everywhere the notes say it, in the way each place writes it, and what was said stays', () => {
  const text = note('The inspection moves to 22 December.', '- [ ] Be there — Sam · by 22 Dec 2026', 'It was $1,800, and $1,800.50 is another thing.', '> [!note] Key points\n> The cost is $1,800.');
  const day = M.checksIn(text, SAID, FACTS).find((c) => c.kind === 'day');
  assert.deepEqual(day.forms.toSorted(), ['22 Dec 2026', '22 December']);
  const moved = M.putRight(text, day, '2026-12-23');
  assert.equal(moved.count, 2);
  assert.ok(moved.text.includes('moves to 23 December.') && moved.text.includes('by 23 Dec 2026'));
  const paid = M.putRight(text, { kind: 'amount', forms: ['$1,800'] }, '$1,850');
  assert.equal(paid.count, 2);
  assert.ok(paid.text.includes('$1,850, and $1,800.50') && paid.text.includes('> The cost is $1,850.'));
  assert.equal(paid.text.slice(paid.text.indexOf('## Transcript')), text.slice(text.indexOf('## Transcript')));
  assert.deepEqual(['Friday', 'the 4th', 'Friday 4 December', '2026-12-04', '4 Dec 2026'].map((v) => M.dayLike(v, '2026-12-14')), ['Monday', 'the 14th', 'Monday 14 December', '2026-12-14', '14 Dec 2026']);
});

test('“I’m” and “I’d” are not a name spelt two ways', () => {
  assert.deepEqual(M.findUncertain([{ at: 0, text: 'I’m on it, and I’d say Friday. I’m sure, I’ll ring.' }], []), []);
});
