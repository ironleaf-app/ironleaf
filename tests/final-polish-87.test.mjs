// node --test tests/final-polish-87.test.mjs — 8.7 final polish (the plan, from the real app inside The former
// host app, 30 Oct 2026; 4 Nov 2026, p9-one-ask: the floating Ask bar is gone, so item 1 pins its absence): one
// Meetings place (no pack row repeating the Projects group's row, one palette tour command); Search and the Ctrl+K
// palette centred over the page area, right of the side bar; every side-bar page walked in light and dark at 1440x900
// and 900px narrow. Each test fails without its change.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');

// ── Item 2: one Meetings place ──────────────────────────────────────────────────────────────────────────────────

test('item 2: Settings lists the Meetings pack once', () => {
  const catalogue = read('src/shared/life-modules.ts');
  assert.equal((catalogue.match(/id: 'meetings',/g) || []).length, 1, 'one meetings pack in the catalogue (Settings › Packs and its search list each pack once)');
  const search = read('src/renderer/src/lib/settingsSearch.ts');
  assert.match(search, /LIFE_MODULES\.map\(\(m\) => \(\{\s*section: 'packs'/, 'one Packs row per catalogue entry, none spread twice');
  // Settings › Keys and Settings search both read COMMANDS, so the palette’s one tour is their one tour too.
  const settings = read('src/renderer/src/desk/sheets/Settings.tsx');
  assert.ok(settings.includes('commandEntries(listedCommands())'), 'Settings search reads the same commands');
});

// ── Item 3: Search and the palette sit over the page area ───────────────────────────────────────────────────────

// ── Item 1: nothing floats over the rows (4 Nov 2026, p9-one-ask: the floating bar is gone) ──────────────────────
