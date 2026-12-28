// node --test tests/window-section.test.mjs — a part of a project’s page with more than one table in it, in the real window
// (28 Dec 2026: the second table was never shown, and words written above a table came out under it). Everything is
// there in the order it was written, and a change lands in the table it was made in.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow } from './window-kit.mjs';

const FILE = 'Projects/Boat shed/Boat shed.md';
const body = `---
type: project
status: active
---

# Boat shed

## Next steps

- [ ] Oil the hinges

## What is in it

Counted in May, for $40 a shelf & $$5 a hook.

| Shelf | How many |
| --- | --- |
| Ropes | 12 |

The rest is on the floor.

| Floor | Good to know |
| --- | --- |
| Anchor | Needs paint |

Nothing has moved since.
`;

let w;
before(async () => {
  w = await openWindow({ notes: (dir) => (mkdirSync(path.join(dir, 'Projects/Boat shed'), { recursive: true }), writeFileSync(path.join(dir, FILE), body)) });
  await w.size(1440, 1400);
}, { timeout: 200000 });
after(() => w?.close());

const at = (words) => `(document.querySelector('${w.FRONT}')?.innerText ?? '').indexOf(${JSON.stringify(words)})`;

test('every table and every line of a part is shown, in the order it was written', { timeout: 60000 }, async () => {
  await w.go('Boat shed', 900);
  await w.until(`${at('Anchor')} > 0`, 'the second table is there');
  const order = await w.ev(`[${['Counted in May', 'Ropes', 'The rest is on the floor', 'Anchor', 'Nothing has moved'].map(at).join(',')}]`);
  assert.ok(order.every((n, i) => n > 0 && (!i || n > order[i - 1])), `in order: ${order.join(', ')}`);
  assert.equal(w.file(FILE), body, 'looking changes nothing');
});

test('a cell changed in the second table changes there and nowhere else', { timeout: 60000 }, async () => {
  await w.press(`${w.FRONT} .pj-cell`, /^Needs paint$/);
  await w.until(`document.activeElement?.matches('${w.FRONT} td input, ${w.FRONT} td textarea')`, 'it can be written in');
  await w.send('Input.insertText', { text: ', and a new rope' });
  await w.key('Enter');
  await w.saved(FILE, (t) => t.replace(/^updated: .*\n/m, '') === body.replace('Needs paint', 'Needs paint, and a new rope'), 'only that cell, and the day it was changed, are different');
});
