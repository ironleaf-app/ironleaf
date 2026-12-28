// A page that just opened never shows an open dialog or menu (8.6: the checker found "a dialog or menu is still open"
// on the Notes, Docs and Assets pages). The cause was the role, not a stuck popup: those pages' main lists used
// role="listbox" (a select popup's role), so they read as a menu left open. A static list on a page is role="list"
// with role="listitem"; role="listbox"/"option" is only for popups (a picker's choices, suggestions while typing,
// settings found while searching).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'renderer', 'src');
const files = [];
const walk = (d) => {
  for (const n of readdirSync(d)) {
    const p = path.join(d, n);
    if (statSync(p).isDirectory()) { if (n !== 'assets') walk(p); }
    else if (n.endsWith('.tsx')) files.push(p);
  }
};
walk(src);

// Popups whose choices are genuinely a listbox (each only renders while it is open).
const POPUPS = new Set([
  'views/project/Inline.tsx',
  'views/assets/AssetPicker.tsx',
  'components/LevelPicker.tsx',
  'components/Picker.tsx',
  'capture/CaptureBox.tsx',
  // What the line at the foot offers while something is typed in it.
  'desk/Line.tsx',
  // What Find a tool offers on the bar over a note, only while one is being typed.
  'desk/sheets/note/Toolbar.tsx',
  // A cell's own choices, while it is being changed.
  'desk/sheets/view/CellBox.tsx',
  // A team message's @Person and [[Note]] offers, only while one is being typed.
  'desk/sheets/team/Composer.tsx',
]);

// Relative paths with forward slashes, as POPUPS lists them, on Windows too.
const rel = (f) => path.relative(src, f).split(path.sep).join('/');

test('role=listbox is only a popup', () => {
  const bad = [];
  for (const f of files) {
    if (POPUPS.has(rel(f))) continue;
    if (/role="listbox"/.test(readFileSync(f, 'utf8'))) bad.push(rel(f));
  }
  assert.deepEqual(bad, []);
});

test('role=option is only a popup choice', () => {
  const bad = [];
  for (const f of files) {
    if (POPUPS.has(rel(f))) continue;
    if (/role="option"/.test(readFileSync(f, 'utf8'))) bad.push(rel(f));
  }
  assert.deepEqual(bad, []);
});

test('the pages that read as an open menu are plain lists now', () => {
  const kit = readFileSync(path.join(src, 'desk', 'kit', 'parts.tsx'), 'utf8');
  assert.match(kit, /return <ul className=\{`d-rows/, 'rows are a list');
  assert.match(kit, /<li>\s*<div\s+className="d-row"/, 'each one an item');
  assert.match(kit, /children && <Rows name=\{name\}>\{children\}<\/Rows>/, 'a list in columns is rows too');
  assert.match(readFileSync(path.join(src, 'desk', 'sheets', 'library', 'List.tsx'), 'utf8'), /<Ledger /, 'the notes are rows');
});
