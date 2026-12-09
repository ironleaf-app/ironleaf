// node --test tests/palette-canvas-first-31.test.mjs — Ctrl+K opens the page named exactly (3.1 QA, 10 Dec 2026).
// Typing a canvas's whole name ("QA Board") and pressing Enter opened a note that only matched letter by letter,
// because notes were always listed before canvases and dashboards. The better-matching list now goes first.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-palette-canvas-'));
let fuzzy;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/renderer/src/lib/fuzzy.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'f.mjs'), format: 'esm' }, logLevel: 'silent' });
  fuzzy = await import(pathToFileURL(path.join(work, 'f.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('a canvas named exactly beats a note that only matches letter by letter', () => {
  const notes = ['HQ and Gap Briefs', 'Kitchen gate quarter'];
  const canvases = ['QA Board'];
  const rows = fuzzy.strongerFirst('QA Board', notes, canvases, (r) => r);
  assert.equal(rows[0], 'QA Board');
});

test('a note that matches better stays first', () => {
  const rows = fuzzy.strongerFirst('Weekly plan', ['Weekly plan'], ['Weekly plan board'], (r) => r);
  assert.equal(rows[0], 'Weekly plan');
  assert.deepEqual(fuzzy.strongerFirst('', ['a'], ['b'], (r) => r), ['a', 'b']);
});

test('a page named exactly goes above commands that only match letter by letter', () => {
  // "QA Ink" fuzzily matches "AI field (a query column your AI fills when asked)": Enter inserted an AI field.
  const commands = ['AI field (a query column your AI fills when asked)', 'Query block (live notes, tasks or typed lines)'];
  assert.equal(fuzzy.pagesFirst('QA Ink', commands, ['QA Ink']), true);
  assert.equal(fuzzy.pagesFirst('qa  ink', commands, ['QA Ink notes']), true, 'no command holds the words; a page does');
});

test('commands stay first when one holds the words as typed', () => {
  assert.equal(fuzzy.pagesFirst('new project', ['New project'], ['New project ideas']), false);
  assert.equal(fuzzy.pagesFirst('open today', ['Open Today'], ['Open today list']), false);
  assert.equal(fuzzy.pagesFirst('', ['Open Today'], ['x']), false);
  assert.equal(fuzzy.pagesFirst('graph', ['Open the graph'], []), false);
});

test('the palette orders notes, canvases and commands through them', () => {
  const src = readFileSync(path.join(root, 'src/renderer/src/components/Modals.tsx'), 'utf8');
  assert.match(src, /strongerFirst\(q, pages\(q\)/);
  assert.match(src, /pagesFirst\(q, commandRows\.map\(label\), pageRows\.map\(label\)\)/);
});
