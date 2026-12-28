// node --test tests/t171-minutes-once.test.mjs — minutes made twice (t171 break-it third,
// 9 Nov 2026: two doors mount the same card — the note and the Meetings page — and Make
// pressed twice before the re-render ran the ask twice, applying two minutes). The guard
// reads the shared run map itself, synchronously, not only the React busy flag.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(path.join(root, 'src/renderer/src/desk/sheets/meeting/writing.ts'), 'utf8');

test('writing it up guards on the shared map of what is being done, not only the page', () => {
  assert.match(src, /async function run\([^\n]*\n  if \(doing\.has\(path\) && !doing\.get\(path\)\?\.error\) return;/, 'a second press while one runs returns');
  assert.match(src, /export async function writeUp[\s\S]{0,160}await run\(path,/, 'the write-up goes through it');
});
