// node --test tests/paste-link.test.mjs — a web address pasted on its own becomes [Title](address) (3.1, 9 Dec 2026;
// src/renderer/src/editor/pasteLink.ts, src/main/web-read.ts pageTitle): the title read from the page's head, fetched
// in the main process with no cookies and a short wait, only on the open web; Ctrl+Shift+V and the setting keep it plain.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-pastelink-'));
let W;
let P;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  for (const [name, file] of [['w', 'src/main/web-read.ts'], ['p', 'src/renderer/src/editor/pasteLink.ts']]) {
    const entry = path.join(work, `${name}.ts`);
    writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, file))};\n`);
    await build({ input: entry, platform: 'node', output: { file: path.join(work, `${name}.mjs`), format: 'esm' }, logLevel: 'silent' });
  }
  W = await import(pathToFileURL(path.join(work, 'w.mjs')).href);
  P = await import(pathToFileURL(path.join(work, 'p.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));
const read = (p) => readFileSync(path.join(root, p), 'utf8');
// Names are looked up by a stand-in (every one on the open web), so nothing here asks the real DNS.
const openWeb = async () => ['203.0.113.5'];
const page = (html, type = 'text/html; charset=utf-8') => async (url, init) => {
  page.last = init;
  return { ok: true, status: 200, url, headers: new Map([['content-type', type]]), text: async () => html };
};

test('the title: og:title first, then <title>, entities read, one line', () => {
  assert.equal(W.titleOfHtml('<head><title>Plain &amp; simple</title><meta property="og:title" content="The real one"></head>'), 'The real one');
  assert.equal(W.titleOfHtml('<title>\n  Two\n  lines &#8211; here </title>'), 'Two lines – here');
  assert.equal(W.titleOfHtml('<p>no head</p>'), '');
});

test('fetched plainly with no cookies, never from this PC or a local network, and never an error', async () => {
  assert.equal(await W.pageTitle('https://example.org/a', page('<title>Example page</title>'), 4000, openWeb), 'Example page');
  assert.equal(page.last.credentials, 'omit');
  assert.ok(page.last.signal, 'a short wait, then given up');
  assert.equal(await W.pageTitle('http://localhost:3000/', page('<title>x</title>'), 4000, openWeb), '');
  assert.equal(await W.pageTitle('http://192.168.1.10/', page('<title>x</title>'), 4000, openWeb), '');
  assert.equal(await W.pageTitle('file:///etc/passwd', page('<title>x</title>'), 4000, openWeb), '');
  assert.equal(await W.pageTitle('https://example.org/f.pdf', page('%PDF', 'application/pdf'), 4000, openWeb), '');
  assert.equal(await W.pageTitle('https://example.org/', async () => { throw new Error('down'); }, 4000, openWeb), '');
});

test('what is written: a bare address only, the title made safe, odd addresses in < >', () => {
  assert.equal(P.bareUrl('  https://example.org/x?y=1  '), 'https://example.org/x?y=1');
  assert.equal(P.bareUrl('see https://example.org'), null);
  assert.equal(P.bareUrl('ftp://example.org'), null);
  assert.equal(P.titledLink('Docs [beta] guide', 'https://example.org/a'), '[Docs \\[beta\\] guide](https://example.org/a)');
  assert.equal(P.titledLink('Wiki', 'https://en.wikipedia.org/wiki/Foo_(bar)'), '[Wiki](<https://en.wikipedia.org/wiki/Foo_(bar)>)');
  // 3.1 (10 Dec 2026): a long page title is kept whole on one line, never cut with … (t207).
  assert.equal(P.linkTitle(`${'x'.repeat(300)}\n  y`), `${'x'.repeat(300)} y`);
  assert.ok(P.inLinkSyntax('see [this]('));
  assert.ok(P.inLinkSyntax('a <'));
  assert.ok(P.inLinkSyntax('[[Note'));
  assert.ok(!P.inLinkSyntax('plain words '));
});

test('wired: the editor’s paste, Ctrl+Shift+V, the setting (found by Settings search), the main-side fetch', () => {
  const setup = read('src/renderer/src/editor/setup.ts');
  assert.ok(setup.includes('pasteTitledLink(view'), 'the paste handler names bare addresses');
  assert.ok(setup.includes('notePlainPasteKey(event)'), 'Ctrl+Shift+V is heard');
  assert.ok(setup.indexOf('pasteTitledLink(view') < setup.indexOf('htmlToMarkdown(html)'), 'before rich paste');
  assert.ok(read('src/main/app.ts').includes("handle('web:title', (url: unknown) => pageTitle(url))"));
  assert.ok(read('src/renderer/src/components/Settings.tsx').includes('<Row title="Name pasted links"'));
  assert.ok(read('src/renderer/src/lib/settingsSearch.ts').includes("title: 'Name pasted links'"));
});
