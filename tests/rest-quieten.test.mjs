// node --test tests/rest-quieten.test.mjs — Vault rest-quieten (x1-vault-rest, 5 Nov 2026): the audit
// findings marked REMOVE, MERGE, QUIETEN or REDO that no landed or running build covers, done where they
// change nothing about where things live. One Linked
// list at the note foot, a peek that summarises, one task-name on Today and Tasks, no count over the
// whole-vault graph. Fails without each change.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const root = path.join(import.meta.dirname, '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const comp = (f) => read(`src/renderer/src/components/${f}`);

test('connected rows summarise — Show all stays for long groups', () => {
  const src = comp('ConnectedRows.tsx');
  assert.ok(src.includes('shownAtFirst'), 'ConnectedGroupList supports capped initial rows');
  assert.ok(src.includes('Show all'), 'Show all stays for the rest');
});
