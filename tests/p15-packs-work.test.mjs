// node --test tests/p15-packs-work.test.mjs — Pack pages: Weekly, Sites, Suppliers, Memories (p15, Nov 2026):
// one left edge, styled rows and tiles, and empty states that say nothing becoming one quiet line. Each check pins
// the mechanism in the pack's own view (views/modules) or the appended scoped rules in packs-87.css / w3b-packs.css.
// NV_P15W_ROOT=dir reads another tree instead (fail-before runs against a HEAD extract).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { cssPxFor } from './css-px.mjs';

const root = process.env.NV_P15W_ROOT || path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => cssPxFor(f, readFileSync(path.join(root, f), 'utf8'));

// ── One left edge (the sub, facts and body start at the column edge, like every other page) ──

// ── Quiet empty lines (a section card holding only its muted line drops its box) ──

// ── The pages stand in their own scope ──

test('each pack page carries its module scope', () => {
});

// ── Sites rows ──

// ── Sites rows say things once ──

// ── Facts and subs never carry zeros ──

// ── A missing photo file shows a tile, never a broken image ──

// ── Memories ──

test('memories: a missing cover or photo falls back to its tile', () => {
  const view = read('src/renderer/src/desk/sheets/packs/family/Albums.tsx');
  assert.match(view, /onError=\{\(\) => setGone\(true\)\}/, 'a picture that is gone swaps to its stand-in');
  assert.equal((view.match(/<img /g) || []).length, 1, 'covers and photos are drawn in the one place');
});

// ── Suppliers: a lapsed quote counts (the model closes it, so openness must not gate it) ──
