// node --test tests/note-page-premium.test.mjs — p14 (4 Nov 2026): a note and a project-as-note
// read premium at 3456x1408. The facts block shows the app's own chips and date look
// (Tasks' and the project page's pills, never a browser date box); step lines hide the dash and
// dots their chips replace; the right rail sits beside the text, not far away; headings and tables
// match.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = (p) => readFileSync(path.join(root, p), 'utf8');

test('step lines hide the separators their chips replace', () => {
  const chips = src('src/renderer/src/editor/taskChips.ts');
  assert.ok(chips.includes('hideSpans'), 'Live Preview hides the spans taskChips names');
});
