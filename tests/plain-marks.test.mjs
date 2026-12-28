// Needless marks come out of a note, and not one word with them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { plainMarks } = await load('src/shared/plain-marks.ts');
const said = (t) => plainMarks(t).text;

test('a line keeps the words it opens with in bold, and the rest are plain', () => {
  assert.equal(said('- **Lamp Saver:** **`£2,417.60` left** (`£83.25` on its way); **paid** on **3 Jan**.'), '- **Lamp Saver:** £2,417.60 left (£83.25 on its way); paid on 3 Jan.');
  assert.equal(said('Ring **Dana** and **Tom** before `09:30`.'), 'Ring Dana and Tom before 09:30.');
  assert.equal(said('- [ ] **Fog horn** — ask `Dana` · by 2026-12-29'), '- [ ] **Fog horn** — ask Dana · by 2026-12-29');
});

test('one phrase in bold is somebody’s own stress and stays', () => {
  for (const t of ['Do **not** paint the rail.', '**Everything here is late.**', 'It was *very* wet, and _cold_.']) assert.equal(said(t), t);
});

test('what is code, or a number to copy, keeps its marks', () => {
  for (const t of ['Run `npm run build` first.', 'The part is `QHTM000518`.', 'It is in `C:\\Tide\\desk.txt`.', 'Set `retries = 3`.', 'All of `docs/**` and `src/**` and **both**.']) assert.equal(said(t), t);
});

test('a table and a heading are plain; blocks, properties and comments are left alone', () => {
  assert.equal(said('| **Name** | Cost |\n| --- | --- |\n| **Lamp** | `£22.00` |'), '| Name | Cost |\n| --- | --- |\n| Lamp | £22.00 |');
  assert.equal(said('## **Costs** on `3 Jan`'), '## Costs on 3 Jan');
  for (const t of ['---\nnote: "**a** and **b** `3 Jan`"\n---\nWords.', '```\n**a** **b** `3 Jan`\n```', '<!-- **a** **b** -->\nWords.', '<!--\n**a** **b**\n-->']) assert.equal(said(t), t);
});

test('it says how many it set plain', () => {
  assert.equal(plainMarks('- **A:** **b** and `3 Jan`, **c** `npm run x`').n, 3);
  assert.equal(plainMarks('Plain **once** and done.').n, 0);
});

test('not a letter changes', () => {
  const t = '- **A (`3 Jan`):** **b** `Dana` [**c**](https://x.example/d) and **e**\n> **f** is **g**\n1. **h** **i**';
  const bare = (x) => x.replace(/[*`]/g, '');
  assert.equal(bare(said(t)), bare(t));
  assert.equal(said(said(t)), said(t), 'a second time changes nothing');
});
