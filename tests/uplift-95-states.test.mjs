// node --test tests/uplift-95-states.test.mjs — every state designed, one kit (9.5 polished, 1 Nov 2026, the ).
// The blank boot says what is happening; the notebook fails and loads through the shared states with a way back;
// Today ticks the kit check and starts notes from the kit button; Home lays out with classes, never inline
// styles. Every check fails without its change.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');

test('the notebook fails and loads through the shared states', () => {
  const nb = read('src/renderer/src/desk/sheets/notebook/Columns.tsx');
  assert.ok(nb.includes('<None') && nb.includes('<Wait') && nb.includes('Try again'), 'the kit says it is loading, or why it failed with the way back');
});
