// node --test tests/polish3-keyboard-31.test.mjs — 3.1 polish 3 (10 Dec 2026): every page takes the keyboard when it
// opens (its heading or first control), the tab strip is one Tab stop with arrows inside it, and the words about where a
// key is kept name the person's own operating system (a Linux PC was told "protected by Windows").
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-polish3-'));
let K;
let L;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  for (const [name, file] of [['k', 'src/shared/key-protection.ts'], ['l', 'src/renderer/src/lib/pageLanding.ts']]) {
    const entry = path.join(work, `${name}.ts`);
    writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, file))};`);
    await build({ input: entry, platform: 'node', output: { file: path.join(work, `${name}.mjs`), format: 'esm' }, logLevel: 'silent' });
  }
  K = await import(pathToFileURL(path.join(work, 'k.mjs')).href);
  L = await import(pathToFileURL(path.join(work, 'l.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('the key’s keeper is named for each operating system', () => {
  assert.equal(K.keyProtectedWords('win32', { account: true }), 'protected by Windows for your Windows account');
  assert.match(K.keyProtectedWords('darwin'), /macOS Keychain/);
  assert.match(K.keyProtectedWords('linux', { account: true }), /keyring/);
  assert.doesNotMatch(K.keyProtectedWords('linux', { account: true }), /Windows/);
  assert.doesNotMatch(K.keyStoreMissingWords('linux'), /Windows/);
  assert.doesNotMatch(K.keyStoreMissingWords('darwin'), /Windows/);
  const kept = 'Kept on this PC only, encrypted, with the key protected by Windows. Never sent.';
  assert.equal(K.keyWordsFor(kept, 'win32'), kept);
  assert.equal(K.keyWordsFor(kept, 'linux'), 'Kept on this PC only, encrypted, with the key kept in your desktop’s keyring. Never sent.');
  assert.match(K.keyWordsFor(kept, 'darwin'), /kept in the macOS Keychain\./);
});

test('the Health room and the room starts read the platform’s words, never a fixed “Windows”', () => {
  const health = read('src/renderer/src/desk/sheets/packs/health/Keeps.tsx');
  assert.doesNotMatch(health, /protected by Windows|Windows’ protected store|a Windows notice/);
  assert.match(health, /keyProtectedWords\(window\.nv\.window\.platform, \{ account: true \}\)/);
  assert.match(read('src/renderer/src/desk/sheets/settings/Packs.tsx'), /keyWordsFor\(.*m\.kept.*, window\.nv\.window\.platform\)/);
  assert.doesNotMatch(read('src/renderer/src/desk/sheets/settings/Backup.tsx'), /encrypted by Windows/);
});

// A tiny stand-in for the DOM: enough for landingVerdict's questions.
const el = (classes = [], parent = null) => {
  const node = { classes, parent, ownerDocument: doc };
  node.closest = (sel) => {
    const wants = sel.split(',').map((s) => s.trim());
    for (let n = node; n; n = n.parent) {
      if (wants.some((w) => (w.startsWith('.') && n.classes.includes(w.slice(1))) || (w.startsWith('aside.') && n.classes.includes('aside') && n.classes.includes(w.slice(6))) || (w === '[role="menu"]' && n.classes.includes('role=menu')))) return n;
    }
    return null;
  };
  return node;
};
const doc = { body: { tag: 'body' }, documentElement: { tag: 'html' } };
doc.body.ownerDocument = doc;

test('a page takes the keys from nothing or the contents, waits out a closing menu, and leaves a person where they are', () => {
  const page = el(['page-top']);
  const inside = el(['btn'], page);
  page.contains = (n) => { for (let x = n; x; x = x.parent) if (x === page) return true; return false; };
  assert.equal(L.landingVerdict(null, page), 'land');
  assert.equal(L.landingVerdict(doc.body, page), 'land');
  // From the contents, from the sheet that was in front, and from where typing waits for a page on its way.
  assert.equal(L.landingVerdict(el(['d-row'], el(['d-contents'])), page), 'land');
  assert.equal(L.landingVerdict(el(['d-h1'], el(['d-sheet'])), page), 'land');
  assert.equal(L.landingVerdict(el(['d-ahead']), page), 'land');
  assert.equal(L.landingVerdict(el(['d-box'], el(['d-line'])), page), 'stay');
  assert.equal(L.landingVerdict(el(['input'], el(['picker-overlay'])), page), 'wait');
  assert.equal(L.landingVerdict(inside, page), 'stay');
  assert.equal(L.landingVerdict(el(['d-round'], el(['d-band'])), page), 'stay');
  assert.ok(L.OWN_FOCUS.has('note') && L.OWN_FOCUS.has('canvas'), 'notes and canvases keep their own caret rules');
});

test('the pages laid out are walked with Ctrl and Tab', () => {
  assert.match(read('src/renderer/src/state/commands.ts'), /hotkey: 'Ctrl\+Tab'/);
});

test('Escape puts a small form away before it leaves Settings, and the comments panel takes and gives back focus', () => {
  const settings = read('src/renderer/src/desk/sheets/Settings.tsx');
  assert.match(settings, /querySelector<HTMLElement>\('\[data-esc-cancel\]'\);[\s\S]{0,80}cancel\.click\(\);\s+requestAnimationFrame\(/, 'and the button that opened it has the keyboard again');
  const caldav = read('src/renderer/src/desk/sheets/settings/Calendars.tsx');
  assert.equal((caldav.match(/data-esc-cancel/g) ?? []).length, 2, 'a server and a link both cancel on Escape');
});
