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
  const health = read('src/renderer/src/views/modules/health/HealthMore.tsx');
  assert.doesNotMatch(health, /protected by Windows|Windows’ protected store|a Windows notice/);
  assert.match(health, /keyProtectedWords\(window\.nv\.window\.platform, \{ account: true \}\)/);
  assert.match(read('src/renderer/src/views/modules/RoomStart.tsx'), /keyWordsFor\(info\.kept, window\.nv\.window\.platform\)/);
  assert.match(read('src/renderer/src/components/ModulesSettings.tsx'), /keyWordsFor\(m\.kept, window\.nv\.window\.platform\)/);
  assert.doesNotMatch(read('src/renderer/src/components/BackupSettings.tsx'), /encrypted by Windows/);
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

test('a page takes focus from nothing or the side bar, waits out a closing palette, and leaves a person where they are', () => {
  const page = el(['page-top']);
  const inside = el(['btn'], page);
  page.contains = (n) => { for (let x = n; x; x = x.parent) if (x === page) return true; return false; };
  assert.equal(L.landingVerdict(null, page), 'land');
  assert.equal(L.landingVerdict(doc.body, page), 'land');
  assert.equal(L.landingVerdict(el(['srow'], el(['aside', 'sidebar'])), page), 'land');
  assert.equal(L.landingVerdict(el(['input'], el(['picker-overlay'])), page), 'wait');
  assert.equal(L.landingVerdict(inside, page), 'stay');
  assert.equal(L.landingVerdict(el(['tab-item'], el(['tab-strip'])), page), 'stay');
  assert.ok(L.OWN_FOCUS.has('note') && L.OWN_FOCUS.has('canvas'), 'notes and canvases keep their own caret rules');
});

test('every page in a pane lands focus when it opens; the tab strip is one stop with arrows, Enter and Delete', () => {
  const ws = read('src/renderer/src/views/Workspace.tsx');
  assert.match(ws, /<PageTop tab=\{tab\} focused=\{focused\}>/);
  assert.match(ws, /if \(!focused \|\| !root \|\| OWN_FOCUS\.has\(tab\.type\)\) return;\s+return landFocus\(root\);/);
  assert.match(ws, /role="tablist"\s+aria-label="Open tabs"/);
  assert.match(ws, /role="tab"\s+aria-selected=\{isActive\}\s+tabIndex=\{tab\.id === stop \? 0 : -1\}/);
  assert.match(ws, /e\.key === 'ArrowRight' \? at \+ 1 : e\.key === 'ArrowLeft' \? at - 1/);
  assert.match(ws, /e\.key === 'Enter' \|\| e\.key === ' '/);
  assert.match(ws, /e\.key === 'Delete' && !tab\.pinned/);
  // Ctrl+Tab stays the app's own (state/commands.ts): the strip leaves modified keys alone.
  assert.match(ws, /e\.ctrlKey \|\| e\.metaKey \|\| e\.altKey\) return;/);
  assert.match(read('src/renderer/src/state/commands.ts'), /hotkey: 'Ctrl\+Tab'/);
});

test('Escape puts a small form away before it leaves Settings, and the comments panel takes and gives back focus', () => {
  const settings = read('src/renderer/src/components/Settings.tsx');
  assert.match(settings, /closest\('form, \[role="group"\]'\)\?\.querySelector<HTMLButtonElement>\('\[data-esc-cancel\]:not\(:disabled\)'\);\s+if \(cancel\) return void cancel\.click\(\);/);
  const caldav = read('src/renderer/src/components/CalendarLinksSettings.tsx');
  assert.equal((caldav.match(/data-esc-cancel/g) ?? []).length, 2, 'both CalDAV steps cancel on Escape');
  assert.match(caldav, /if \(wasAdding\.current && !adding && document\.activeElement === document\.body\) addButton\.current\?\.focus\(\);/);
  const comments = read('src/renderer/src/components/CommentsPanel.tsx');
  assert.match(comments, /<h2 ref=\{head\} tabIndex=\{-1\}>Comments<\/h2>/);
  assert.match(comments, /closeCommentsPanel\(\);\s+editorsOf\(path\)\[0\]\?\.view\(\)\?\.focus\(\);/);
});

test('focus shows on the boxes and tools the sweep found bare', () => {
  const css = (f) => read(`src/renderer/src/styles/${f}`);
  assert.match(css('premium-31-shell.css'), /\.app \.searchbox:focus-within \{ outline: 2px solid var\(--focus\)/);
  assert.match(css('premium-31-waveB.css'), /\.gl-find:focus-within \{[^}]*outline: 2px solid var\(--focus\)/);
  assert.match(css('premium-31-waveD.css'), /\.wd-field input:focus-visible,\s*\.wd-field select:focus-visible \{[^}]*var\(--focus\)/);
  assert.match(css('premium-31-ink.css'), /\.cv-ink-swatch:focus-visible \{ outline: 2px solid var\(--focus\)/);
  assert.match(css('premium-31-notes.css'), /\.tab-item:focus-visible \{ outline: 2px solid var\(--focus\); outline-offset: -2px; \}/);
});

test('a narrow note never runs under the scroll bar', () => {
  const notes = read('src/renderer/src/styles/premium-31-notes.css');
  assert.match(notes, /\.note-view\.readable \.nv-note-main \.cm-content \{ min-width: 0; \}/);
  assert.match(notes, /@container nvnote \(max-width: 600px\) \{\s*\.w2b-note \.nv-rail\.is-strip \{ width: 40px;/);
});
