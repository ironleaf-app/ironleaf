// What something else is told about writing in these notes: a connected assistant on arrival, and one in the folder.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { RULES_FILE, rulesFile, rulesSaid, WRITING_RULES } = await load('src/shared/writing-rules.ts');

test('the file for the folder and the words for a connection say the same rules', () => {
  assert.equal(RULES_FILE, 'AGENTS.md');
  for (const r of WRITING_RULES) assert.ok(rulesFile().includes(r) && rulesSaid().includes(r), r);
  assert.ok(rulesSaid().length < 1500, 'short enough to be read each time');
});
