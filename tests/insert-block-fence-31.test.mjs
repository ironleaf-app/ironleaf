// node --test tests/insert-block-fence-31.test.mjs — a block inserted from the palette never lands inside another
// (3.1 QA, 10 Dec 2026). Inserting a query block leaves the caret in its words; a button block inserted straight after
// went inside the query's fence, so neither block worked and the note showed stray lines. It now goes after the block.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-insert-fence-'));
let M;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, [
    `export { insertBlock } from ${JSON.stringify(path.join(root, 'src/renderer/src/editor/commands.ts'))};`,
    `export { EditorState, EditorSelection } from '@codemirror/state';`,
    `export { markdown } from '@codemirror/lang-markdown';`,
    `export { ensureSyntaxTree } from '@codemirror/language';`,
  ].join('\n'));
  await build({ input: entry, cwd: root, platform: 'node', resolve: { modules: [path.join(root, 'node_modules'), 'node_modules'] }, output: { file: path.join(work, 'm.mjs'), format: 'esm', inlineDynamicImports: true }, logLevel: 'silent' });
  M = await import(pathToFileURL(path.join(work, 'm.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const viewOf = (doc, at) => {
  const view = {
    state: M.EditorState.create({ doc, selection: M.EditorSelection.cursor(at), extensions: [M.markdown()] }),
    dispatch(spec) { this.state = this.state.update(spec).state; M.ensureSyntaxTree(this.state, this.state.doc.length, 5000); },
    focus() {},
  };
  M.ensureSyntaxTree(view.state, doc.length, 5000);
  return view;
};
const QUERY = '```query\nfrom notes\nwhere status exists\nsort by modified desc\nshow table\n```';
const BUTTON = '```button\nlabel: Add a task for today\ntask: \n```';

test('a block asked for with the caret in a query block goes after that block', () => {
  const view = viewOf('Intro\n', 6);
  M.insertBlock(view, QUERY, 9);
  assert.equal(view.state.selection.main.head, view.state.doc.toString().indexOf('from notes'), 'the caret waits in the query, ready to edit');
  M.insertBlock(view, BUTTON, 10);
  const text = view.state.doc.toString();
  assert.ok(text.includes(QUERY), `the query block is whole:\n${text}`);
  assert.ok(text.includes(BUTTON), 'the button block is whole');
  assert.ok(text.indexOf(BUTTON) > text.indexOf(QUERY) + QUERY.length - 1, 'after the query, not inside it');
});

test('outside any block it inserts where the caret is, as before', () => {
  const view = viewOf('One\n\nTwo\n', 4);
  M.insertBlock(view, BUTTON, 10);
  assert.equal(view.state.doc.toString(), `One\n${BUTTON}\n\nTwo\n`);
});

// Round 5 (10 Dec 2026): with words selected inside a block, the inserted block landed inside it as well.
const viewSel = (doc, anchor, head) => {
  const view = viewOf(doc, 0);
  view.state = view.state.update({ selection: M.EditorSelection.range(anchor, head) }).state;
  return view;
};
test('words selected inside a block: the new block still goes after it, and nothing selected is lost', () => {
  const doc = `Intro\n\n${QUERY}\n\nEnd\n`;
  const at = doc.indexOf('status');
  for (const [anchor, head] of [[at, at + 6], [at + 6, at]]) {
    const view = viewSel(doc, anchor, head);
    M.insertBlock(view, BUTTON, 10);
    const text = view.state.doc.toString();
    assert.ok(text.includes(QUERY), `the query block is whole:\n${text}`);
    assert.ok(text.includes(BUTTON) && text.indexOf(BUTTON) > text.indexOf(QUERY), 'after it');
    const code = '```\nstatus\n```';
    const v2 = viewSel(doc, anchor, head);
    M.insertBlock(v2, code, 4, true);
    const t2 = v2.state.doc.toString();
    assert.ok(t2.includes(QUERY), `the query block is whole with replace too:\n${t2}`);
    assert.ok(t2.indexOf(code) > t2.indexOf(QUERY), 'the code block after it');
  }
});
