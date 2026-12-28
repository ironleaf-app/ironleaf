// node --test tests/mindmap-keyboard-31.test.mjs — the mind map from the keyboard (3.1 QA, 10 Dec 2026). Opening it
// put focus nowhere (Tab started at the top of the window) and closing it left focus nowhere either.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(path.join(root, 'src/renderer/src/views/MindMapView.tsx'), 'utf8');

test('opening the map focuses the note’s own branch; Escape still closes it', () => {
  assert.match(src, /querySelector<HTMLElement>\('\[data-line="-1"\]'\)\?\.focus\(/);
  assert.match(src, /e\.key === 'Escape' && closeMindMap\(\)/);
  assert.match(src, /role="dialog"/);
});

test('closing it gives focus back: to where it was, else to the note’s words', () => {
  assert.match(src, /was\?\.isConnected && was !== document\.body \? was : page\.querySelector<HTMLElement>\('\.cm-content'\)/);
});
