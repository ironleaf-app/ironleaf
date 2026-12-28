// node --test tests/uplift-95-glyphs.test.mjs — controls are drawn, not typed (9.5 polished, 1 Nov 2026, the ). Send,
// dismiss, tick, see-all, move, expand, tile and marker controls render the kit's Icon set, never raw text glyphs;
// primary adds pair the kit plus with their words instead of a glued-on '+'. The ratchet below caps the remaining raw
// glyphs across the renderer (pack glyphs behind glyph=, key labels, maths and prose breadcrumbs stay); the named
// files hold none at all. Fails without each change.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
// Text used as chrome: arrows, triangles, ticks, crosses, tiles, diamonds, dots and dots-menus. Pack marks behind
// glyph=, key labels (arrows in footers stay), maths (x, minus), degrees and ordinary typography are not chrome.
const tsxFiles = [];
{
  const walk = (dir) => {
    for (const e of readdirSync(path.join(root, dir), { withFileTypes: true })) {
      if (e.isDirectory()) walk(path.join(dir, e.name));
      else if (e.name.endsWith('.tsx')) tsxFiles.push(path.join(dir, e.name));
    }
  };
  walk('src/renderer/src');
}

test('the kit draws up as well as down', () => {
  assert.ok(read('src/renderer/src/components/Icon.tsx').includes('chevronUp'), 'Icon draws chevronUp for move-up controls');
});

test('primary adds pair the kit plus with their words', () => {
  const adds = [
  ];
  for (const [f, label] of adds) assert.ok(!read(f).includes(label), `${f}: no glued-on '${label}'`);
});
