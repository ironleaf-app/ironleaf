// 3.1 (9 Dec 2026): a merge once dropped a closing brace in palettes.css; the tests passed but the app could not build.
// Every stylesheet must open and close its blocks evenly (comments and strings ignored).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = 'src/renderer/src';
function sheets(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? (e.name === 'node_modules' ? [] : sheets(join(dir, e.name))) : e.name.endsWith('.css') ? [join(dir, e.name)] : []);
}
test('every stylesheet closes each block it opens', () => {
  const bad = [];
  for (const f of sheets(root)) {
    const src = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""');
    let depth = 0, low = 0;
    for (const ch of src) { if (ch === '{') depth++; else if (ch === '}') { depth--; low = Math.min(low, depth); } }
    if (depth !== 0 || low < 0) bad.push(`${f} (ends at depth ${depth})`);
  }
  assert.deepEqual(bad, []);
});
