// node --test tests/ask-find.test.mjs — finding the words that answer a question (src/main/ai/find.ts), on made-up
// notes about a coffee roaster and the questions written about them (tests/fixtures/ask-questions.json). The
// on-device meaning model is left out here, so these numbers are the floor: with it the same questions do better.

import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { before, test } from 'node:test';
import { load } from './desk-load.mjs';

const NOTES = path.join(import.meta.dirname, 'fixtures/roastery');
const QUESTIONS = JSON.parse(readFileSync(path.join(import.meta.dirname, 'fixtures/ask-questions.json'), 'utf8'));
/** The day the questions are asked. */
const NOW = new Date(2026, 11, 10, 15, 0);
let F;
let index;

before(async () => {
  F = await load('src/main/ai/find.ts');
  const { VaultIndex } = await load('src/main/indexer.ts');
  index = new VaultIndex();
  for (const rel of readdirSync(NOTES, { recursive: true }).map((f) => String(f).replaceAll('\\', '/')).filter((f) => f.endsWith('.md')).sort()) {
    const text = readFileSync(path.join(NOTES, rel), 'utf8');
    // Notes with a day in their name were written on it; the rest over the autumn.
    const day = /(\d{4})-(\d{2})-(\d{2})/.exec(rel);
    const at = day ? new Date(+day[1], +day[2] - 1, +day[3], 17).getTime() : new Date(2026, 9, 1 + (rel.length % 28)).getTime();
    index.set(rel, text, at, statSync(path.join(NOTES, rel)).size, at);
  }
});

/** One question looked up: whether a right note came back, and whether the very line did. */
async function look(q) {
  const { passages, thin } = await F.findPassages({ index, question: q.ask, previous: q.previous, now: NOW });
  const note = q.notes.some((p) => passages.some((x) => x.path === p));
  const line = q.line ? passages.some((x) => x.text.includes(q.line)) : note;
  return { passages, thin, note, line, chars: passages.reduce((n, p) => n + p.text.length, 0) };
}

test('the note that answers a question is among those sent with it, and so is the line', async () => {
  const about = QUESTIONS.filter((q) => ['find', 'follow', 'when', 'change'].includes(q.kind));
  const missed = [];
  let notes = 0;
  let lines = 0;
  let most = 0;
  for (const q of about) {
    const r = await look(q);
    if (r.note) notes++;
    if (r.line) lines++;
    if (!r.line) missed.push(`${r.note ? 'line' : 'NOTE'}  ${q.kind}: ${q.ask}  →  ${q.notes[0]}\n        got: ${[...new Set(r.passages.map((p) => p.title))].join(' | ')}`);
    most = Math.max(most, r.chars);
  }
  if (process.env.SHOW) console.log(`${about.length} asked, note ${notes}, line ${lines}, most sent ${most} characters\n${missed.join('\n')}`);
  assert.ok(notes / about.length >= 0.93, `the right note for ${notes} of ${about.length}\n${missed.join('\n')}`);
  assert.ok(lines / about.length >= 0.88, `the right line for ${lines} of ${about.length}\n${missed.join('\n')}`);
  assert.ok(most <= 14_000);
});

test('a template is nobody’s note: left out, unless a template is what is asked about', async () => {
  index.set('Templates/Projects/Programme.md', '# Programme\n\n- [ ] Agree the tile samples, the scope and who sponsors it\n', NOW.getTime(), 60, NOW.getTime());
  index.setQuiet([], 'Templates');
  const at = async (question) => (await F.findPassages({ index, question, now: NOW })).passages.some((p) => p.path.startsWith('Templates/'));
  assert.equal(await at('What did we agree about the tile samples?'), false);
  assert.equal(await at('What is in the programme template?'), true);
  index.setQuiet([], '');
  index.delete('Templates/Projects/Programme.md');
});
