// node --test tests/final-31.test.mjs — 3.1 final pass (10 Dec 2026): the small fixes from the last look across every
// page. A landed page heading shows its ring only when a key brought the person there; quiet pack sections line their
// title up with their line; an empty Inbox stands in the rooms' empty card.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');

test('a heading landed without a key press shows no ring; one reached by keyboard keeps it', () => {
  const landing = read('src/renderer/src/lib/pageLanding.ts');
  assert.match(landing, /addEventListener\('keydown', \(\) => void \(keyboardLast = true\), true\)/);
  assert.match(landing, /addEventListener\('pointerdown', \(\) => void \(keyboardLast = false\), true\)/);
  assert.match(landing, /if \(keyboardLast \|\| target\.matches\(CONTROLS\)\) return;/, 'controls always keep their ring');
  assert.match(landing, /markQuiet\(target\);\s+target\.focus\(/);
  // 3.1.2 (10 Dec 2026): the mark goes when focus really moves; a window switch (the heading keeps focus) keeps it.
  assert.match(landing, /if \(doc\.activeElement === target && !doc\.hasFocus\(\)\) target\.addEventListener\('blur', onBlur, \{ once: true \}\);\s+else target\.removeAttribute\('data-quiet-focus'\);/);
  assert.match(landing, /target\.addEventListener\('blur', onBlur, \{ once: true \}\);/);
});
