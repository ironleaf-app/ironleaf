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
  const css = read('src/renderer/src/styles/premium-31-final.css');
  assert.match(css, /\.app \[data-quiet-focus\]:focus-visible \{ outline: none; \}/);
  // The keyboard's ring itself is untouched (polish 3).
  assert.match(read('src/renderer/src/styles/premium-31-shell.css'), /h1\[tabindex='-1'\]:focus-visible \{[^}]*outline: 2px solid var\(--focus\)/);
});

test('the final sheet loads after the looks and before kit.css', () => {
  const main = read('src/renderer/src/main.tsx');
  const at = (s) => main.indexOf(s);
  assert.ok(at("premium-31-looks.css") > 0 && at("premium-31-final.css") > at("premium-31-looks.css"));
  assert.ok(at("import './styles/kit.css'") > at("premium-31-final.css"));
});

test('quiet pack sections keep their title on the line; the empty Inbox is a card', () => {
  const css = read('src/renderer/src/styles/premium-31-final.css');
  assert.match(css, /\.p87-body > \.p87-sec\[data-quiet='1'\] > \.glabel \{ margin-top: 0; margin-bottom: 0; \}/);
  assert.match(css, /\.vpage:has\(> \.ib31-head\) > \.nv-empty \{[^}]*border-radius: var\(--r-4\)/);
});

test('a fact in words reads at section size; names in split pack cards read whole', () => {
  const stats = read('src/renderer/src/components/RoomStats.tsx');
  assert.match(stats, /const words = typeof s\.n === 'string' && s\.n\.length > 12;/);
  const css = read('src/renderer/src/styles/premium-31-final.css');
  assert.match(css, /\.rm31-stat\.is-words \.rm31-stat-n \{ font-size: var\(--fs-section\);/);
  assert.match(css, /> \.trow > \.t \{\s+flex: 1 1 16rem;\s+white-space: normal;\s+\}/);
  // The checked day keeps its capitals ("Checked Fri 30 Oct"); only today and yesterday read lower case.
  assert.match(read('src/renderer/src/views/modules/life/SystemsPage.tsx'), /replace\(\/\^\(Today\|Yesterday\)\$\/, \(w\) => w\.toLowerCase\(\)\)/);
});

test('three starters go three across only when each has room', () => {
  const css = read('src/renderer/src/styles/premium-31-final.css');
  assert.match(css, /@container \(inline-size >= 56rem\) \{\s+\.app \.rs31-grid:has\(> :nth-child\(3\):last-child\) \{ grid-template-columns: repeat\(auto-fit, minmax\(min\(100%, 13rem\), 1fr\)\); \}/);
});
