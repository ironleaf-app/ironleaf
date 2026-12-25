// node --test tests/step-marks.test.mjs — the marks a tick box carries never show where a line is said by its words
// (25 Dec 2026: "Mia Tran ⛔ label1" stood as a person's name, "Taste it ⏫" as a date's), and none is lost from the file.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { unmarked } = await load('src/shared/step-marks.ts');
const { plainText } = await load('src/shared/plain-text.ts');
const { readAction } = await load('src/shared/meetings.ts');
const { parseProject, serializeProject, applyProjectEdit } = await load('src/shared/project-file.ts');

test('a line by its words alone', () => {
  for (const [line, words] of [
    ['Agree the price list 🔺 🆔 price1', 'Agree the price list'],
    ['Noor Haddad ⛔ label1, huila1', 'Noor Haddad'],
    ['Clean the grinder 🔁 every week 📅 2026-12-10', 'Clean the grinder'],
    ['Clean the grinder 🔁 every week — Tom', 'Clean the grinder — Tom'],
    ['Ring the plumber 📅 2026-12-10 ⏰ 2026-12-10 15:00 🔺', 'Ring the plumber'],
    ['Order the cups ➕ 2026-12-01 🛫 2026-12-02 ⏳ 2026-12-03', 'Order the cups'],
    ['Taste the ✅ sheet for 2026', 'Taste the ✅ sheet for 2026'],
    ['Nothing  to take out', 'Nothing  to take out'],
  ]) assert.equal(unmarked(line), words);
  assert.equal(plainText('- [ ] **Taste** the [[Huila]] ⏫ 📅 2026-12-10'), 'Taste the Huila');
});

const FILE = `---
type: project
---
# Prices

## What's next

- [ ] Update the price sheet — Noor Haddad ⛔ price1 · by 12 Dec
- [ ] Tell the customers — Mia Tran · by 14 Dec 🔺
- [ ] Clean the grinder — Tom 🔁 every week · by 10 Dec
`;

test('who has a step and when it is due are read without its marks', () => {
  const p = parseProject(FILE, 'Prices');
  assert.deepEqual(p.next.map((n) => [n.who, n.when]), [['Noor Haddad', '12 Dec'], ['Mia Tran', '14 Dec'], ['Tom', '10 Dec']]);
});

test('the marks stay on the line: untouched, ticked, or given to somebody else', () => {
  const written = (item) => {
    const p = parseProject(FILE, 'Prices');
    if (item) applyProjectEdit(p, { kind: 'change', list: 'next', ...item });
    return serializeProject(p, FILE);
  };
  assert.equal(written(), FILE);
  assert.match(written({ index: 0, item: { done: true } }), /- \[x\] Update the price sheet — Noor Haddad ⛔ price1 · by 12 Dec\n/);
  assert.match(written({ index: 2, item: { who: 'Ann' } }), /- \[ \] Clean the grinder — Ann · by 10 Dec 🔁 every week\n/);
});

test('what was agreed in a meeting: who has it and its day, with the marks the Tasks page writes', () => {
  const read = (line) => readAction(line, { date: new Date(2026, 11, 10), people: ['Mia Tran'] });
  for (const line of ['Send the quote — Mia Tran 📅 2026-12-14', 'Send the quote 📅 2026-12-14 10:30 — Mia Tran', 'Send the quote — Mia Tran 📅 2026-12-14 ⏳ 2026-12-11 🔺', 'Send the quote — Mia Tran · by 14 Dec 🔼'])
    assert.deepEqual([read(line).what, read(line).who, read(line).due], ['Send the quote', 'Mia Tran', '2026-12-14'], line);
  assert.equal(read('Send the quote ✅ 2026-12-09').due, undefined, 'the day it was done is not the day it is due');
});
