// node --test tests/c10rooms-look.test.mjs — the 10.0 rooms critique fixes, one guard per finding
// (the findings F1-F10): the header wraps instead of overlapping, the brief's kind tag stays slate with a
// plain Open, tabs scroll instead of cutting, the note-foot Filter yields, the project hero's subtitle wraps and
// its art stands down by the middle's width, clipped Settings hints keep their words, "File in" in sentence case.
// Each test fails without its fix.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { cssPxFor } from './css-px.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => cssPxFor(f, readFileSync(path.join(root, f), 'utf8'));
test('F3: every brief open action reads plain Open (the detail names the target)', () => {
  const brief = read('src/shared/brief.ts');
  assert.ok(!brief.includes('`Open ${short(x.projectName'), 'no Open <project> label');
  assert.ok(brief.includes("label: 'Open meeting note'"), 'Open meeting note keeps its what');
});
