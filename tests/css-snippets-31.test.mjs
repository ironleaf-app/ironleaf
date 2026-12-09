// node --test tests/css-snippets-31.test.mjs — style snippets only change looks (3.1, 10 Dec 2026, plan row #30).
// src/shared/css-snippets.ts cleanSnippet() is the one gate between a .css file in the vault's .neuralvault/snippets/
// and the window: ordinary looks stay, and everything that could load, run or reach out goes, with a word for each.
// The main side cleans on reading and the window cleans again before the <style> takes the text (never markup), and
// the switches are off until the person turns each on. Fails without each part.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-snippets-'));
let C, P;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  for (const [name, file] of [['snip', 'src/shared/css-snippets.ts'], ['prefs', 'src/shared/prefs.ts']]) {
    const entry = path.join(work, `${name}.ts`);
    writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, file))};\n`);
    await build({ input: entry, platform: 'node', output: { file: path.join(work, `${name}.mjs`), format: 'esm' }, logLevel: 'silent' });
  }
  C = await import(pathToFileURL(path.join(work, 'snip.mjs')).href);
  P = await import(pathToFileURL(path.join(work, 'prefs.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('ordinary looks stay as written', () => {
  const src = `/* a calmer side bar */
:root { --accent-base: #2f6fed; --r-3: 12px; }
.nav-row > .nav-note:hover, .cm-content h1 { color: var(--text-strong); font-family: Georgia, serif; }
@media (width < 60rem) and (prefers-color-scheme: dark) { .side { padding: 4px 8px; } }
@supports (display: grid) { .x { display: grid; } }
@container side (inline-size > 20rem) { .y { gap: 1rem; } }
@layer looks, extra;
@layer looks { .z { opacity: 0.9; } }
@keyframes fade { from { opacity: 0; } 50% { opacity: 0.5; } to { opacity: 1; } }
.card { & .title { font-weight: 700; } }
.quote::before { content: "\\201C"; }
.logo { background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg'/>"); }`;
  const { css, dropped } = C.cleanSnippet(src);
  assert.deepEqual(dropped, [], `nothing ordinary is dropped: ${dropped.join(', ')}`);
  for (const kept of ['--accent-base: #2f6fed', '.nav-row > .nav-note:hover, .cm-content h1', 'font-family: Georgia, serif', '@media (width < 60rem)', '@supports (display: grid)', '@container side (inline-size > 20rem)', '@layer looks, extra;', '@keyframes fade', '50% { opacity: 0.5; }', '& .title { font-weight: 700; }', 'content: "\\201C"', 'url("data:image/svg+xml'])
    assert.ok(css.includes(kept), `kept: ${kept}\n---\n${css}`);
  assert.ok(!css.includes('calmer side bar'), 'comments go');
});

test('everything that loads, runs or reaches out is taken out, with a word for each', () => {
  const cases = [
    ['@import url("https://example.com/x.css");', '@import'],
    ['@import "theme.css";', '@import'],
    ['@charset "utf-8";', '@charset'],
    ['@namespace svg url(http://www.w3.org/2000/svg);', '@namespace'],
    ['.a { background: url(https://example.com/track.png); }', 'url() to somewhere outside the snippet'],
    ['.a { background: url("file:///etc/passwd"); }', 'url() to somewhere outside the snippet'],
    ['.a { background: url(//example.com/a.png); }', 'url() to somewhere outside the snippet'],
    ['.a { background: url(../../secret.png); }', 'url() to somewhere outside the snippet'],
    ['.a { background: URL( "http://x.test/a" ); }', 'url() to somewhere outside the snippet'],
    ['.a { cursor: url(data:text/html;base64,PHNjcmlwdD4=), auto; }', 'url() to somewhere outside the snippet'],
    ['.a { background: u\\72l(https://example.com/a.png); }', 'a backslash escape'],
    ['.a { --x: \\75rl(https://example.com/a.png); }', 'a backslash escape'],
    ['.a\\3c script { color: red; }', 'a backslash escape'],
    ['.a { background: image-set("https://example.com/a.png" 1x); }', 'image-set()'],
    ['.a { background: -webkit-image-set("a.png" 1x); }', 'image-set()'],
    ['.a { background-image: src("https://example.com/a.png"); }', 'src()'],
    ['.a { width: expression(alert(1)); }', 'expression()'],
    ['.a { behavior: url(x.htc); }', 'behavior'],
    ['.a { -moz-binding: url(x.xml#y); }', '-moz-binding'],
    ['.a { background: url(javascript:alert(1)); }', 'a script link'],
    ['@font-face { font-family: X; src: url(https://example.com/f.woff2); }', 'url() to somewhere outside the snippet'],
    ['@document url-prefix() { .a { color: red; } }', '@document'],
    ['@media screen { @import "x.css"; .a { color: red; } }', '@import'],
    ['.a { color: red; } } .b { color: blue; }', 'broken braces'],
    ['.a { content: "never closed; }', 'broken braces'],
    ['</style><script>alert(1)</script><style>', 'markup'],
    ['.a < .b { color: red; }', 'markup'],
    ['alert(1)', 'something that isn’t CSS'],
    ['.a { color red; }', 'something that isn’t CSS'],
  ];
  for (const [src, why] of cases) {
    const { css, dropped } = C.cleanSnippet(src);
    assert.ok(dropped.includes(why), `${src}\n  says ${JSON.stringify(dropped)}, wanted "${why}"`);
    assert.ok(!/https?:|file:|javascript:|\/\/example|\.htc|\.xml|x\.css|<script|\\/i.test(css), `${src}\n  left nothing that reaches out: ${css}`);
  }
  // Script never survives in any form, and a nested good rule beside a bad one stays.
  const mixed = C.cleanSnippet('@media screen { @import "x.css"; .ok { color: green; } }');
  assert.ok(mixed.css.includes('.ok { color: green; }'), 'the good rule beside a dropped one stays');
  const font = C.cleanSnippet('@font-face { font-family: Mine; src: url(data:font/woff2;base64,AAAA) format("woff2"); }');
  assert.deepEqual(font.dropped, [], 'a font written into the snippet stays');
  assert.equal(C.cleanSnippet('x'.repeat(C.SNIPPET_MAX_BYTES + 1)).css, '', 'a huge file is refused whole');
});

test('snippet names are plain, and the switches are off until turned on', () => {
  for (const ok of ['calm.css', 'My look (dark).css', 'wide-tables.css']) assert.ok(C.isSnippetName(ok), ok);
  for (const bad of ['.hidden.css', '../x.css', 'a/b.css', 'x.js', 'x.css.js', 'x']) assert.ok(!C.isSnippetName(bad), bad);
  assert.deepEqual(P.DEFAULT_PREFS.snippets, [], 'no snippet is on by default');
  assert.deepEqual(P.mergePrefs(P.DEFAULT_PREFS, { snippets: ['calm.css', '../x.css', 'x.js'] }).snippets, ['calm.css'], 'only plain .css names are kept');
});

test('the window loads cleaned text into a <style>, never markup or script, and Settings offers Open folder and Reload', () => {
  const loader = read('src/renderer/src/lib/snippets.ts');
  assert.ok(loader.includes('cleanSnippet('), 'the window cleans again before loading');
  assert.ok(/\.textContent\s*=/.test(loader), 'the text goes in as text');
  assert.ok(!/innerHTML|insertAdjacentHTML|new Function|eval\(|<script/.test(loader), 'never as markup or script');
  const main = read('src/main/css-snippets.ts');
  assert.ok(main.includes('cleanSnippet(') && main.includes('SNIPPET_MAX_BYTES'), 'the main side cleans on reading, and reads no more than the limit');
  assert.ok(main.includes('isSnippetName('), 'only plain names are read from the folder');
  const ui = read('src/renderer/src/components/SnippetsSettings.tsx');
  for (const words of ['Open folder', 'Reload']) assert.ok(new RegExp(`>\\s*${words}\\s*<`).test(ui), `Settings offers ${words}`);
  assert.ok(ui.includes('role="switch"') || ui.includes('<Toggle'), 'each snippet is a switch');
});
