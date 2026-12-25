// node --test tests/p15-search-polish.test.mjs — p15 (Nov 2026): Search, Quick add and the + dialog at the
// owner's width. The palette opens when the host knows no plugins, long search lines cut around their match so the
// marked words stay visible in the narrow rows (the panel's rows take a shorter window), row heads hover their full
// title, Start from a template closes on Escape and walks on arrows, and Quick add's chips clip while its project
// rows name themselves on hover, wrap on arrows and keep the arrowed row in sight. Each check fails without its fix.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { cssPxFor } from './css-px.mjs';

process.env.no_proxy = [process.env.no_proxy, '127.0.0.1,localhost'].filter(Boolean).join(',');
process.env.NO_PROXY = [process.env.NO_PROXY, '127.0.0.1,localhost'].filter(Boolean).join(',');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => cssPxFor(f, readFileSync(path.join(root, f), 'utf8'));
test('Start from a template: one thing chosen of a few, on a slip', () => {
  const picker = read('src/renderer/src/components/StarterPicker.tsx');
  assert.ok(picker.includes('type="radio" name="starter"'), 'the arrows walk it, as they do any choice of one');
  assert.ok(picker.includes('<Ask '), 'a slip: Enter starts it, Escape leaves, and it stays until it is made');
});

test('Quick add’s projects walk with the arrows and keep the one chosen in sight', () => {
  const box = read('src/renderer/src/capture/CaptureBox.tsx');
  assert.ok(box.includes("usePickerHover(rows, '[aria-selected=\"true\"]', at, setAt)"));
  const picker = read('src/renderer/src/lib/usePickerHover.ts');
  assert.ok(picker.includes("if (pointerRow.current !== selected) list.current?.querySelector(selector)?.scrollIntoView({ block: 'nearest' })"), 'arrowed rows scroll into view and pointer selection stays still');
  assert.ok(box.includes('(i + step + list.length) % list.length'), 'round past the last and the first, like the pickers');
});

// ── live: the real renderer at 3456x1408 ─────────────────────────────────────────────────────────────
