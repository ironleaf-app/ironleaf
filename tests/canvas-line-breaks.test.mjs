// SPDX-License-Identifier: AGPL-3.0-or-later
// Written "\n" in what the assistant writes becomes a real line break, on a canvas card and in any tool's words
// (12 Dec 2026: cards showed "Dependencies\n* Owner: …"). Paths and code keep their backslashes.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-card-lines-'));
let S;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  await build({ input: path.join(root, 'src', 'shared', 'canvas-text.ts'), platform: 'node', output: { file: path.join(work, 'c.mjs'), format: 'esm' }, logLevel: 'silent' });
  S = await import(pathToFileURL(path.join(work, 'c.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('a written \\n becomes a real line break; paths and code are left alone', () => {
  assert.equal(S.cardLines('Critical Dependencies\\n* Sam Lee: rental data.\\n* Finance: cut-off.'), 'Critical Dependencies\n* Sam Lee: rental data.\n* Finance: cut-off.');
  assert.equal(S.cardLines('Logical pathway\\n1. Design\\n2. Quote\\nand then the rest'), 'Logical pathway\n1. Design\n2. Quote\nand then the rest');
  assert.equal(S.cardLines('## Plan\nFirst line\\n* second'), '## Plan\nFirst line\n* second', 'mixed with real breaks');
  assert.equal(S.cardLines('Saved in C:\\notes\\new plan'), 'Saved in C:\\notes\\new plan', 'a Windows path keeps its backslashes');
  assert.equal(S.cardLines('Use `printf("hi\\n")` here'), 'Use `printf("hi\\n")` here', 'code keeps its backslashes');
  assert.equal(S.cardLines('Plain words'), 'Plain words');
});
