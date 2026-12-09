// node --test tests/focus-writing.test.mjs — focus writing (3.1, 9 Dec 2026): the block being written stays bright while
// the rest of the note eases back, and the typed line glides to the middle of the window. The block is the paragraph,
// one list item with its own sub-points, a whole table, a whole code block, or a heading alone. It is a setting
// (Settings › Writing, found by search), a command with keys (Ctrl+Shift+Enter) and a row in the note's View menu,
// and it dims only while the editor has the caret. Also here: HTML comments in a note are hidden in Reading, as
// %%comments%% are, while the page columns' markers keep working.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-focus-writing-'));
let F;
let R;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const bundle = async (name, source, plugins = []) => {
    const entry = path.join(work, `${name}.ts`);
    writeFileSync(entry, source);
    await build({ input: entry, platform: 'node', plugins, output: { file: path.join(work, `${name}.mjs`), format: 'esm' }, logLevel: 'silent' });
    return import(pathToFileURL(path.join(work, `${name}.mjs`)).href);
  };
  F = await bundle('focus', `export { focusBlockOf } from ${JSON.stringify(path.join(root, 'src/renderer/src/editor/focusWriting.ts'))};\n`);
  const stub = path.join(work, 'resolve-stub.ts');
  writeFileSync(stub, 'export const fileUrl = (p: string) => p;\nexport const isAudio = () => false;\nexport const isImage = () => false;\nexport const isPdf = () => false;\nexport const isVideo = () => false;\nexport const resolveAny = () => null;\nexport const resolveFile = () => null;\n');
  const stubResolve = { name: 'stub-resolve', resolveId: (id, importer) => (id === './resolve' && importer?.endsWith('markdownRender.ts') ? stub : null) };
  R = await bundle('render', `export * from ${JSON.stringify(path.join(root, 'src/renderer/src/lib/markdownRender.ts'))};\n`, [stubResolve]);
});
after(() => rmSync(work, { recursive: true, force: true }));

const note = [
  '# Winter menu', //                                   0
  '', //                                                1
  'The tasting went well on Thursday.', //              2
  'The soup needs more pepper.', //                     3
  '', //                                                4
  '## To do', //                                        5
  '- [ ] Order the pumpkins', //                        6
  '  - from the Saturday market', //                    7
  '- [x] Print the menu cards', //                      8
  '- [ ] Book the tasting room', //                     9
  '', //                                                10
  '| Dish | Cost |', //                                 11
  '|---|---|', //                                       12
  '| Soup | 9 |', //                                    13
  '', //                                                14
  '```js', //                                           15
  'const a = 1;', //                                    16
  '', //                                                17
  'const b = 2;', //                                    18
  '```', //                                             19
  'After the code.', //                                 20
];

test('the block is the paragraph, the list item with its points, the table, the code block, the heading alone', () => {
  assert.deepEqual(F.focusBlockOf(note, 2), [2, 3], 'a paragraph runs to its blank line');
  assert.deepEqual(F.focusBlockOf(note, 3), [2, 3], 'from either of its lines');
  assert.deepEqual(F.focusBlockOf(note, 0), [0, 0], 'a heading stands alone');
  assert.deepEqual(F.focusBlockOf(note, 5), [5, 5], 'so does a lower one, never joined to the list under it');
  assert.deepEqual(F.focusBlockOf(note, 6), [6, 7], 'a list item takes its own deeper point');
  assert.deepEqual(F.focusBlockOf(note, 7), [7, 7], 'a point written on its own is its own block');
  assert.deepEqual(F.focusBlockOf(note, 8), [8, 8], 'the next item is its own block, not the whole list');
  assert.deepEqual(F.focusBlockOf(note, 12), [11, 13], 'a table reads as a whole');
  assert.deepEqual(F.focusBlockOf(note, 17), [15, 19], 'a code block, blank lines and fences included');
  assert.deepEqual(F.focusBlockOf(note, 20), [20, 20], 'the line after a fence starts afresh');
  assert.deepEqual(F.focusBlockOf(note, 1), [1, 1], 'a blank line is only itself');
  assert.deepEqual(F.focusBlockOf([], 0), [0, 0], 'an empty note');
  assert.deepEqual(F.focusBlockOf(['```', 'still open'], 1), [0, 1], 'an unclosed fence runs to the end');
});

test('a setting, found by search, a command with keys and a View menu row; off until chosen', () => {
  const prefs = read('src/shared/prefs.ts');
  assert.match(prefs, /focusWriting: boolean;/, 'a pref');
  assert.match(prefs, /focusWriting: false,/, 'off by default: nothing dims until asked');
  assert.match(prefs, /'foldHeadings', 'focusWriting'/, 'read back as a yes or no');
  assert.match(read('src/shared/vault-settings.ts'), /focusWriting: 'personal'/, 'each person’s own');
  assert.match(read('src/renderer/src/components/Settings.tsx'), /<Row title="Focus writing"[\s\S]{0,200}value=\{prefs\.focusWriting\}/, 'a row in Settings › Writing');
  assert.match(read('src/renderer/src/lib/settingsSearch.ts'), /title: 'Focus writing'[^\n]*typewriter/, 'found by search, typewriter and all');
  assert.match(read('src/renderer/src/state/commands.ts'), /id: 'focus-writing'[^\n]*hotkey: 'Mod\+Shift\+Enter'[^\n]*savePrefs\(\{ focusWriting: on \}\)/, 'a command with keys');
  assert.match(read('src/renderer/src/state/menus.ts'), /label: 'Focus writing'[^\n]*checked: prefs\(\)\.focusWriting/, 'a ticked row in the note’s View menu');
  assert.match(read('src/shared/abilities.ts'), /'focus-writing'/, 'listed with the window’s own switches');
  const setup = read('src/renderer/src/editor/setup.ts');
  assert.match(setup, /c\.focus\.of\(focusWritingExtension\(prefs\.focusWriting\)\)/, 'in the editor as its own compartment');
  assert.match(read('src/renderer/src/editor/NoteEditor.tsx'), /compartments\.focus\.reconfigure\(focusWritingExtension\(prefs\.focusWriting\)\)/, 'switched live, without reopening the note');
});

test('it dims only while writing, glides only for typing and keys, and keeps room to centre the last line', () => {
  const src = read('src/renderer/src/editor/focusWriting.ts');
  assert.match(src, /isUserEvent\('select'\) && !tr\.isUserEvent\('select\.pointer'\)/, 'a click never scrolls the page under the pointer');
  assert.match(src, /behavior: 'smooth'/, 'a glide, not a jump');
  const css = read('src/renderer/src/styles/premium-31-notes.css');
  assert.match(css, /\.nv-focus-writing\.cm-focused \.cm-content > :not\(\.cm-focus-on\):not\(:focus-within\)[^{]*\{[^}]*opacity: var\(--notes-focus-dim\)/, 'eased back only while the editor has the caret; a table being edited stays bright');
  assert.match(css, /\.nv-focus-writing \.cm-content \{[^}]*padding-bottom/, 'room under the last line');
  assert.match(css, /prefers-reduced-motion: reduce[\s\S]{0,120}transition: none/, 'still for those who ask for less motion');
  assert.match(read('src/renderer/src/styles/palettes.css'), /\/\* 3\.1 notes tones[\s\S]*--notes-focus-dim:/, 'the dim is a palette token, light and dark');
});

test('HTML comments are hidden in Reading, every line kept; page columns still drawn', () => {
  const html = R.renderMarkdown('<!-- the roll-up keeps the part below up to date -->\nLive roll-up from the projects.\n\n<!-- a note\nover two lines -->\nThe end.');
  assert.ok(!html.includes('roll-up keeps'), 'a one-line comment is gone');
  assert.ok(!html.includes('over two lines'), 'a comment over lines is gone');
  assert.ok(html.includes('Live roll-up from the projects.') && html.includes('The end.'), 'the words around it stay');
  assert.match(html, /data-line="1"/, 'the line after it keeps its number');
  const cols = R.renderMarkdown('<!-- columns:2 -->\nLeft side\n<!-- column -->\nRight side\n<!-- end columns -->');
  assert.match(cols, /class="nv-columns"/, 'columns still drawn side by side');
  const code = R.renderMarkdown('```html\n<!-- kept in code -->\n```');
  assert.ok(code.includes('kept in code'), 'a comment inside code is code, shown as written');
});
