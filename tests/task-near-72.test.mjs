// node --test tests/task-near-72.test.mjs: what is read beside a task (src/shared/task-near.ts): the lines round it in its
// note, and a part written under it. Made-up tasks only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { roundTask, withPart } = await load('src/shared/task-near.ts');
const note = `# Winter blend

Some words about it.

## What's next

Mia wants this settled before the roast.

- [x] Cup the samples ✅ 2026-11-18
- [ ] Approve the bag label 🔺 🆔 label1 📅 2026-12-08
  The printer needs it by noon.
  - [ ] Ask Priya for the proof
- [ ] Taste the third trial — Mia Tran 📅 2026-12-10

## Risks

- Late bags
`;

test('the lines round a task: its heading, what is written near it, its details, never its parts or its marks', () => {
  const r = roundTask(note, 9);
  assert.equal(r.under, "What's next");
  assert.deepEqual(r.lines, ['Mia wants this settled before the roast.', '', '- [x] Cup the samples', '- [ ] **Approve the bag label**', '  The printer needs it by noon.', '- [ ] Taste the third trial']);
});

test('a list of nothing but tasks says nothing about this one', () => {
  assert.deepEqual(roundTask('## Next\n- [ ] One\n- [ ] Two\n- [ ] Three', 2), { under: 'Next', lines: [] });
  assert.deepEqual(roundTask('Not a task', 0), { under: '', lines: [] });
});

test('a part goes under its task, after the parts it has', () => {
  assert.equal(withPart('- [ ] One\n- [ ] Two', 0, '  Ring  Ana '), '- [ ] One\n  - [ ] Ring Ana\n- [ ] Two');
  assert.equal(withPart('- [ ] One\n    - [x] First\n      with a word\n- [ ] Two', 0, 'Second'), '- [ ] One\n    - [x] First\n      with a word\n    - [ ] Second\n- [ ] Two');
  assert.equal(withPart('\t- [ ] One', 0, 'In'), '\t- [ ] One\n\t\t- [ ] In');
  assert.equal(withPart('1. [ ] One\r\n2. [ ] Two', 0, 'In'), '1. [ ] One\r\n   - [ ] In\r\n2. [ ] Two');
  assert.equal(withPart('- [ ] One', 0, '   '), null);
  assert.equal(withPart('One', 0, 'In'), null);
});
