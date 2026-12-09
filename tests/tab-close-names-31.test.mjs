// node --test tests/tab-close-names-31.test.mjs — each tab's close button says which tab it closes (3.1 QA,
// 10 Dec 2026). A screen reader walking the strip heard "Close, Close, Close…" with nothing to tell them apart.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(path.join(root, 'src/renderer/src/views/Workspace.tsx'), 'utf8');

test('a tab’s close and unpin buttons carry the tab’s name', () => {
  assert.match(src, /className="tab-close"\s+title="Close"\s+aria-label=\{`Close \$\{tabTitle\(tab\) \|\| 'this tab'\}`\}/);
  assert.match(src, /aria-label=\{`Unpin \$\{tabTitle\(tab\) \|\| 'this tab'\}`\}/);
});
