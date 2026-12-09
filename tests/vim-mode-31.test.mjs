// node --test tests/vim-mode-31.test.mjs — Vim keys in the editor (3.1, 10 Dec 2026, plan row #30;
// @replit/codemirror-vim, MIT). Off by default and a switch in Settings › General › Writing; while on, Vim answers
// first among the editor's keys, its mode shows at the bottom (the status line, or the corner when that is off), :w
// saves through the Save command itself, and Esc in Insert or Visual mode goes to Vim instead of closing what is
// around the editor (one window listener, first in line). Turning it on or off reconfigures the open editors in place.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-vim-'));
let P;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'prefs.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/prefs.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'prefs.mjs'), format: 'esm' }, logLevel: 'silent' });
  P = await import(pathToFileURL(path.join(work, 'prefs.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('off by default, a plain switch, and the package is MIT and pinned', () => {
  assert.equal(P.DEFAULT_PREFS.vimMode, false);
  assert.equal(P.mergePrefs(P.DEFAULT_PREFS, { vimMode: true }).vimMode, true);
  assert.equal(P.mergePrefs(P.DEFAULT_PREFS, { vimMode: 'yes' }).vimMode, false, 'only a real on/off');
  const pkg = JSON.parse(read('package.json'));
  assert.ok(pkg.dependencies['@replit/codemirror-vim'], 'a dependency');
  for (const name of ['@replit/codemirror-vim', '@replit/codemirror-vim-core'])
    assert.equal(JSON.parse(read(`node_modules/${name}/package.json`)).license, 'MIT', `${name} is MIT`);
});

test('Vim answers first, reconfigures in place, and an editor without it is unchanged', () => {
  const setup = read('src/renderer/src/editor/setup.ts');
  const at = setup.indexOf('export function buildExtensions(');
  const firstExt = setup.indexOf('c.vim.of(vimExtension(prefs.vimMode))', at);
  assert.ok(firstExt > at && firstExt < setup.indexOf('c.hist.of(history())', at), 'first among the extensions');
  assert.ok(setup.includes('vim: new Compartment()'), 'in its own compartment');
  const editor = read('src/renderer/src/editor/NoteEditor.tsx');
  assert.ok(editor.includes('entry.compartments.vim.reconfigure(vimExtension(prefs.vimMode))') && /prefs\.tabSize, prefs\.vimMode, canEdit\]/.test(editor), 'switching it reconfigures open notes');
  const vim = read('src/renderer/src/editor/vimMode.ts');
  assert.ok(/if \(!on\) return \[\];/.test(vim), 'off adds nothing at all to the editor');
  assert.ok(vim.includes('Prec.highest(vim({ status: false }))'), 'Vim first in line; the app shows the mode itself');
});

test(':w saves with the Save command, the mode shows at the bottom, and Esc goes to Vim while typing', () => {
  const vim = read('src/renderer/src/editor/vimMode.ts');
  assert.ok(vim.includes("Vim.defineEx('write', 'w'"), ':w is defined');
  assert.ok(read('src/renderer/src/App.tsx').includes("setVimSave(() => runCommand('save'))"), ':w runs the Save command (the same as Ctrl+S)');
  assert.ok(/window\.addEventListener\(\s*'keydown',[\s\S]*?e\.stopImmediatePropagation\(\);\s*Vim\.handleKey\(hit\.cm, '<Esc>', 'user'\);[\s\S]*?true,\s*\)/.test(vim), 'one capture listener hands Esc to Vim and stops it there');
  assert.ok(/st\.insertMode \|\| st\.visualMode \|\| modeOf\(st\.mode\) === 'replace' \|\| pending/.test(vim), 'only in Insert, Visual, Replace or half-typed keys (Normal mode Esc closes as before)');
  assert.ok(vim.includes(".closest('.cm-vim-panel')"), 'the : line keeps its own Esc');
  const app = read('src/renderer/src/App.tsx');
  assert.ok(app.includes('className="status-item vim-mode" data-mode={vimMode}'), 'in the status line');
  assert.ok(app.includes('className="save-corner vim-corner" role="status"'), 'in the corner when the status line is off');
  for (const w of ["normal: 'Normal'", "insert: 'Insert'", "visual: 'Visual'"]) assert.ok(vim.includes(w), w);
  const settings = read('src/renderer/src/components/Settings.tsx');
  assert.ok(settings.includes('<Row title="Vim keys"') && settings.includes("'Line numbers', 'Vim keys',"), 'a row in Writing, revealed by search');
  assert.ok(read('src/renderer/src/lib/settingsSearch.ts').includes("title: 'Vim keys'"), 'findable');
});

// ── Round 5 (10 Dec 2026) ───────────────────────────────────────────────────────────────────────────────────────────
test(':w with a name after it saves nothing and says so; a bare :w saves', async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'vim.ts');
  writeFileSync(entry, `export { vimWrite, setVimSave, typingEditor } from ${JSON.stringify(path.join(root, 'src/renderer/src/editor/vimMode.ts'))};\n`);
  await build({ input: entry, cwd: root, platform: 'node', resolve: { modules: [path.join(root, 'node_modules'), 'node_modules'] }, output: { file: path.join(work, 'vim.mjs'), format: 'esm', inlineDynamicImports: true }, logLevel: 'silent' });
  const V = await import(pathToFileURL(path.join(work, 'vim.mjs')).href);
  let saves = 0;
  V.setVimSave(() => saves++);
  V.vimWrite({ argString: '' });
  V.vimWrite(undefined);
  assert.equal(saves, 2, 'a bare :w saves');
  assert.throws(() => V.vimWrite({ argString: ' backup' }), /nothing was saved/);
  assert.equal(saves, 2, ':w backup saves nothing');
  // Esc goes to Vim only from the typing area: never from find, the : line or anything else in the editor's frame.
  const el = (inside) => ({ closest: (sel) => sel.split(',').map((s) => s.trim()).some((s) => inside.includes(s)) ? { sel } : null });
  assert.ok(V.typingEditor(el(['.cm-content', '.cm-editor'])), 'the words');
  assert.equal(V.typingEditor(el(['.cm-panels', '.cm-search', '.cm-editor'])), null, 'find');
  assert.equal(V.typingEditor(el(['.cm-vim-panel', '.cm-panels', '.cm-editor'])), null, 'the : line');
  assert.equal(V.typingEditor(null), null);
});

test('Esc: the guard is first in line from the start, an open suggestion list closes first, and a page never takes an editor panel’s Esc', () => {
  const vim = read('src/renderer/src/editor/vimMode.ts');
  assert.ok(/\n}\nguardEscape\(\);\n/.test(vim), 'installed when the file loads, before any panel listens');
  assert.ok(/completionStatus\(hit\.view\.state\) === 'active'\) \{\s*e\.stopImmediatePropagation\(\);\s*closeCompletion\(hit\.view\);/.test(vim), 'the suggestion list closes, Insert stays');
  const esc = read('src/renderer/src/lib/useEscape.ts');
  assert.ok(esc.includes(".closest?.('.cm-panels, .cm-vim-panel')"), 'find and the : line keep their own Esc');
});

test('the title box saves on Enter and forgets an Escape in Reading mode too (no editor to take the focus)', () => {
  const nv = read('src/renderer/src/views/NoteView.tsx');
  const at = nv.indexOf('function InlineTitle(');
  const body = nv.slice(at, nv.indexOf('export function NoteView(', at));
  assert.ok(/e\.key === 'Enter' \|\| e\.key === 'ArrowDown'\) \{\s*e\.preventDefault\(\);\s*e\.currentTarget\.blur\(\);/.test(body), 'Enter leaves the box itself, so the name is saved');
  assert.ok(/cancelled\.current = true;\s*setValue\(bareHead\(full\)\);\s*e\.currentTarget\.blur\(\);\s*cancelled\.current = false;/.test(body), 'Escape is used up at once');
  assert.ok(/onChange=\{\(e\) => \{\s*cancelled\.current = false;/.test(body), 'typing again always counts');
});
