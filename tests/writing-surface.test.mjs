// node --test tests/writing-surface.test.mjs — what the writing page is made of: links read as names, the line keys are
// commands that can be changed, code is coloured alike in Writing and Reading, and a note's links are fetched once.
// The page itself, typed into: window-writing.test.mjs.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
// ── node-side: labels, keys, highlight spec ────────────────────────────────────

const work = mkdtempSync(path.join(tmpdir(), 'nv-writing-surface-'));
let R;
let NL;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  // The page renderer, with the window's link lookups stood in for (labels need no lookups).
  const stub = path.join(work, 'resolve-stub.ts');
  writeFileSync(stub, 'export const fileUrl = (p: string) => p;\nexport const isAudio = () => false;\nexport const isImage = () => false;\nexport const isPdf = () => false;\nexport const isVideo = () => false;\nexport const resolveAny = () => null;\nexport const resolveFile = () => null;\n');
  const entry = path.join(work, 'render.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/renderer/src/lib/markdownRender.ts'))};\n`);
  await build({ input: entry, platform: 'node', plugins: [{ name: 'stub-resolve', resolveId: (id, importer) => (id === './resolve' && importer?.endsWith('markdownRender.ts') ? stub : null) }], output: { file: path.join(work, 'render.mjs'), format: 'esm' }, logLevel: 'silent' });
  R = await import(pathToFileURL(path.join(work, 'render.mjs')).href);
  // The one links read, with React stood in for (fetching needs no React).
  const reactStub = path.join(work, 'react-stub.mjs');
  writeFileSync(reactStub, 'export const useEffect = () => {};\nexport const useState = (v) => [v, () => {}];\n');
  const linksEntry = path.join(work, 'links.ts');
  writeFileSync(linksEntry, `export * from ${JSON.stringify(path.join(root, 'src/renderer/src/lib/noteLinks.ts'))};\n`);
  await build({ input: linksEntry, platform: 'node', plugins: [{ name: 'stub-react', resolveId: (id) => (id === 'react' ? reactStub : null) }], output: { file: path.join(work, 'links.mjs'), format: 'esm' }, logLevel: 'silent' });
  NL = await import(pathToFileURL(path.join(work, 'links.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('Reading shows a link as the note’s name, not its path', () => {
  const html = R.renderMarkdown('See [[People/Alex Chen]] and [[Kickoff]] and [[People/Alex Chen#Early days]].');
  assert.ok(html.includes('>Alex Chen</a>'), 'the name shows');
  assert.ok(html.includes('>Kickoff</a>'), 'a bare name is untouched');
  assert.ok(html.includes('>Alex Chen › Early days</a>'), 'a heading link shortens its note too');
  assert.doesNotMatch(html, />People\/Alex Chen/, 'no full path as a label');
  assert.ok(html.includes('data-href="People/Alex Chen"'), 'the target still addresses the note');
});

test('move, copy, delete and select line are commands with the line keys', () => {
  const src = read('src/renderer/src/state/commands.ts');
  for (const [id, combo] of [['move-line-up', 'Alt+Up'], ['move-line-down', 'Alt+Down'], ['copy-line-up', 'Alt+Shift+Up'], ['copy-line-down', 'Alt+Shift+Down']]) {
    assert.ok(src.includes(`id: '${id}'`), `${id} is a command`);
    assert.ok(src.includes(combo), `${id} answers ${combo}`);
  }
  for (const id of ['delete-line', 'select-line']) assert.ok(src.includes(`id: '${id}'`), `${id} is a command (bound in Settings › Keys)`);
  assert.ok(src.includes('@codemirror/commands'), 'from the installed CodeMirror, not hand-rolled');
  assert.ok(src.includes(`id: 'find', name: 'Find in this note', hotkey: 'Mod+F'`), 'find says Mod+F in Settings › Keys, the key it always answered');
});

test('the editor colours code with the reading palette, in one highlight style', () => {
  const src = read('src/renderer/src/editor/setup.ts');
  assert.doesNotMatch(src, /fallback:\s*true/, 'no fallback style (a fallback only applies with no main style: it left code monochrome)');
  for (const cls of ['tok-keyword', 'tok-string', 'tok-number', 'tok-bool', 'tok-atom', 'tok-comment', 'tok-definition', 'tok-function', 'tok-typeName', 'tok-className', 'tok-propertyName', 'tok-punctuation', 'tok-meta']) {
    assert.ok(src.includes(`'${cls}'`), `code ${cls}, as Reading emits`);
  }
});

test('a note’s links arrive even when one read fails, and once only', async () => {
  const down = async () => { throw new Error('engine down'); };
  const calls = [];
  globalThis.window = { nv: { index: {
    backlinks: async () => { calls.push('b'); return [{ source: 'a.md' }]; },
    unlinked: down,
    relatedNotes: async () => { calls.push('r'); return [{ path: 'b.md' }]; },
  } } };
  try {
    const one = await NL.fetchNoteLinks('n.md', 1);
    assert.equal(one.backlinks.length, 1, 'backlinks arrive');
    assert.deepEqual(one.unlinked, [], 'the failed read is empty, never fatal');
    assert.equal(one.related.length, 1, 'related arrives');
    await NL.fetchNoteLinks('n.md', 1);
    assert.deepEqual(calls, ['b', 'r'], 'read once at a revision, shared after');
    globalThis.window.nv.index.backlinks = down;
    globalThis.window.nv.index.relatedNotes = down;
    await assert.rejects(() => NL.fetchNoteLinks('n.md', 2), 'nothing arrived: the read fails, so the surface keeps its last list');
  } finally {
    delete globalThis.window;
  }
});

test('the tick-box comment names its key', () => {
  assert.ok(read('src/renderer/src/editor/commands.ts').includes('Mod+L'), 'cycleTask says Mod+L, the registry’s binding');
});
