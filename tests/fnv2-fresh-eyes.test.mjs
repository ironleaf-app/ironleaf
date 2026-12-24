// node --test tests/fnv2-fresh-eyes.test.mjs — 9.5 fresh eyes (2 Nov 2026): Private notes, Settings, Search and
// Import in plain words a person can act on, and a Private list that counts what it shows. Each check fails
// without its fix in the findings (items 2-6; item 1 is proven in tests/private-notes.test.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');

test('Private notes: searching counts what is shown and keeps newest first', () => {
  const src = read('src/renderer/src/desk/sheets/locked/PrivateNotes.tsx');
  assert.ok(src.includes('shown.length} of ${notes.length}'), 'the count names the matches out of the whole');
  assert.ok(src.includes('.sort((a, b) => b.modified - a.modified)'), 'matches sorted newest first, like the full list');
});

test('Settings, Plugins: no file names where a person decides', () => {
  const src = read('src/renderer/src/desk/sheets/settings/Packs.tsx');
  assert.ok(!src.includes('manifest (plugin.json)'), 'no manifest jargon');
  assert.ok(!src.includes('one script (plugin.js)'), 'no script jargon');
  assert.ok(src.includes('Small add-ons, each with a command of its own.'), 'what a plugin does, in plain words');
});

test('Import: the words a person reads have no em dashes', () => {
  const src = ['Import.tsx', 'import/Bring.tsx', 'import/ways.ts'].map((f) => read(`src/renderer/src/desk/sheets/${f}`)).join('\n');
  assert.ok(!src.replace(/^\s*(\/\/|\*|\/\*).*$/gm, '').includes('—'), 'no em dash');
  assert.ok(src.includes('You see what will happen first, and you can undo it.'), 'the promise kept, plainly');
});
