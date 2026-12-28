// node --test tests/workspace-lazy.test.mjs — every route's view loads with its route, not the boot
// (5 Nov 2026 speed audit item 7: ~6 MB eager, zero lazy). The tab strip's titles and icons stay static and
// light; a tab that fails still shows plain words with Try again.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = (p) => readFileSync(path.join(root, p), 'utf8');

test("the tab strip's helpers stay light", () => {
  for (const [file, heavy] of [
    ['src/renderer/src/views/areaTabs.ts', /views\/AreaPage|views\/LooseView|modules\/registry|editor\//],
    ['src/renderer/src/views/modules/tabHelpers.ts', /views\/AreaPage|views\/LooseView|modules\/registry|editor\//],
    ['src/shared/loose-name.ts', /views\/|editor\/|state\//],
    ['src/renderer/src/editor/tabCache.ts', /@codemirror|views\/|components\//],
  ]) {
    assert.doesNotMatch(src(file), heavy, `${file} loads no view or editor`);
  }
});
