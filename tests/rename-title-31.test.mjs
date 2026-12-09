// node --test tests/rename-title-31.test.mjs — renaming a note from its title (3.1 QA, 10 Dec 2026).
// The first heading that only repeated the old name was hidden under the page head; after a rename it showed again
// with the old name, and Enter from the title left the caret at the very top, so the next words ran into "# Old name".
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-rename-title-'));
let N;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/notes-list.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'n.mjs'), format: 'esm' }, logLevel: 'silent' });
  N = await import(pathToFileURL(path.join(work, 'n.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('the heading that repeated the old name follows the new one, and stays hidden', () => {
  const text = '# Plan draft\n\nFirst line.\n';
  const out = N.retitleRepeatLine(text, 'Plan draft', 'Plan final');
  assert.equal(out, '# Plan final\n\nFirst line.\n');
  assert.ok(N.hidesFirstLine(out, 'Plan final'));
});

test('after properties, with Windows line ends, too', () => {
  const text = '---\r\ntags: [a]\r\n---\r\n# Old\r\nBody\r\n';
  assert.equal(N.retitleRepeatLine(text, 'Old', 'New'), '---\r\ntags: [a]\r\n---\r\n# New\r\nBody\r\n');
});

test('any other first line is left alone', () => {
  for (const text of ['# Something else\nBody', 'Body first\n# Old', '', '## Old\nBody']) assert.equal(N.retitleRepeatLine(text, 'Old', 'New'), text);
});

test('the title box renames the heading before the move, and puts the caret past the hidden line', () => {
  const src = readFileSync(path.join(root, 'src/renderer/src/views/NoteView.tsx'), 'utf8');
  assert.match(src, /retitleRepeatLine\(before, A\.titleOf\(path\), name\)/);
  assert.ok(src.indexOf('retitleRepeatLine(before') < src.indexOf('await A.renamePath(path, name)'));
  // 3.0.7: 3.0.6 has no editor rule that keeps a caret out of the hidden line, so focusBodyStart moves it past itself.
  assert.match(src, /onDone=\{\(\) => focusBodyStart\(tab\.id, path\)\}/);
  const fb = src.slice(src.indexOf('function focusBodyStart('), src.indexOf('function InlineTitle('));
  assert.match(fb, /firstRepeatLine\(/);
  assert.match(fb, /view\.dispatch\(\{ selection: \{ anchor: to \+ 1 \} \}\)/);
  // Enter moves into the words at once (the rename is saved on leaving the box), and Escape leaves the old name.
  assert.ok(!/commit\(\)\.then\(onDone\)/.test(src), 'Enter no longer waits for the rename before moving on');
  assert.match(src, /cancelled\.current = true;\s*setValue\(bareHead\(full\)\);/);
});
