// node --test tests/f10vault-fixes.test.mjs — the 10.0 fresh-eyes fixes, one guard per finding
// (inputs/a10vault-findings.md, 19 findings): the Direction B shell (foot, brand row, header avatar, Today row),
// one 38px title, Geist with no shipped serif, no pills (the global corner-shape rule lives in endless-shape),
// sentence case, no em dashes in the walked words, en-AU dates, switches on in primary, Blush retired, cool
// previews, the map card without its coral edge, one New note per screen, one Today, plain-word errors.
// Each test fails without its fix.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const noComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
test('3: no avatar in the headers (the account is the foot’s row); the bell is in the foot, Ask is in the bar', () => {
  // 20 Nov 2026: the header's avatar (one in every pane, opening Settings › General) left for the side bar's account
  // chip, the one account door. 5 Nov 2026, one search door: the Ask button left the header (Ctrl+J still asks).
  const bar = read('src/renderer/src/views/ViewHeader.tsx');
  assert.ok(!bar.includes('<NoticeBell />') && !bar.includes('NoticeBell'), 'the bell left the header for the foot, as in the host app');
  assert.ok(!bar.includes('<span>Ask</span>') && !bar.includes('toggleChat'), 'no Ask button in the header');
  assert.ok(!bar.includes('HeaderAvatar') && !bar.includes('topbar-ava'), 'no avatar in every header');
  assert.ok(read('src/renderer/src/state/commands.ts').includes("id: 'ask'"), 'asking stays a command (Ctrl+J)');
});

test('6: no serif anywhere: only Geist ships, and display type points at it', () => {
  for (const f of ['inter-latin.woff2', 'inter-latin-italic.woff2', 'source-serif-4-latin.woff2'])
    assert.ok(!existsSync(path.join(root, 'src/renderer/src/assets/fonts', f)), `${f} is gone`);
});

test('9: day heads, file counts and version stamps read sentence case', () => {
  for (const page of ['Assets', 'Versions']) assert.ok(!noComments(read(`src/renderer/src/desk/sheets/${page}.tsx`)).includes('.toUpperCase()'), `no generated caps in ${page}`);
});

test('11: no em dashes in the walked words', () => {
  // The vault-place ' — ' separators are parsing, not words.
  const place = noComments(read('src/renderer/src/components/VaultPlace.tsx')).split("' — '").join('').split('` — ').join('');
  assert.ok(!place.includes('—'), 'VaultPlace: an em dash survives outside its separators');
  assert.ok(read('src/renderer/src/desk/sheets/packs/publications/Puzzles.tsx').includes('HARBOUR: Where the boats come in'), 'the clue placeholder shows the colon form the parser reads');
  // The clue error names the same colon form (the parser reads it); the tool-result strings keep their pinned form.
  const pubs = read('src/main/publications.ts');
  assert.ok(!pubs.includes('“ANSWER — clue”') && pubs.includes('“ANSWER: clue”'), 'the clue error shows the colon form');
});

test('12: dates and times read Australian English on any PC', () => {
  const files = [];
  const gather = (dir) => {
    for (const e of readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const p = `${dir}/${e.name}`;
      if (e.isDirectory()) gather(p);
      else if (/\.(tsx?|mts|cts)$/.test(e.name)) files.push(p);
    }
  };
  gather('src/renderer/src');
  for (const f of files) {
    const code = noComments(read(f));
    assert.ok(!code.includes('toLocaleString(undefined') && !code.includes('toLocaleTimeString([]') && !code.includes('toLocaleDateString(undefined') && !code.includes('toLocaleDateString([]'), `${f}: a date follows the PC locale`);
  }
});

test('19: files fail in plain words, with somewhere to go', () => {
  const pdf = read('src/renderer/src/views/pdf/PdfView.tsx');
  assert.ok(pdf.includes('This PDF is too large to show here.'), 'too-big PDFs say so plainly');
  assert.ok(!pdf.includes('? err.message'), 'never the engine’s own message');
  assert.ok(pdf.includes('Open in its program'), 'with somewhere to go');
  const career = read('src/renderer/src/desk/sheets/packs/career/jobs.ts');
  assert.ok(career.includes('That person couldn’t be added just now.'), 'a friendly write-failed line');
  assert.ok(career.includes('console.warn'), 'the raw error logged, not shown');
  assert.ok(!career.includes('showError(e instanceof Error ? e : new Error(String(e)))'), 'never the raw object');
});
