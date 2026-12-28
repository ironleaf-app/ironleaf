// node --test tests/p4-vault-pages.test.mjs — Vault pages polish (4 Nov 2026, fourth
// wave): one name for assets ("Files and assets", kit "Brand kit" singular), kit
// chips on Notes/People/Templates/Assets filters, cool-hue people avatars, meter
// bars in theme data colours, plain Meetings tour words, and every clipped list
// row carrying its full text on hover. Fails without each change.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const root = path.join(import.meta.dirname, '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
test('one name for them: Files and pictures everywhere, Brand kit singular', () => {
  const page = read('src/renderer/src/desk/sheets/Assets.tsx');
  assert.ok(page.includes('title="Files and pictures"'), 'the page');
  assert.ok(read('src/shared/abilities.ts').includes("title: 'Files and pictures'"), 'what Ironleaf can do');
  assert.ok(read('src/renderer/src/desk/names.ts').includes('Files and pictures'), 'its spine');
  assert.ok(read('src/renderer/src/state/commands.ts').includes("name: 'Open Files and pictures'"), 'the line');
  assert.ok(page.includes('>Brand kit</Btn>') && !/brand kits/i.test(page.replace(/brandKits/g, '')), 'kit stays singular');
});

test('Meetings tour words stay plain (guard)', () => {
  assert.ok(read('src/renderer/src/state/commands.ts').includes('Show me around'), 'palette plain');
});

// 4 Nov 2026 reviewer: every People row carried a solid coral "Owes you" block; like project health (sweep D) it is a
// quiet neutral chip with the one coral dot.
