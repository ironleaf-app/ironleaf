// node --test tests/app-icon.test.mjs — the app wears its own mark: the window's picture is the 512 px drawing, and the
// one Windows shows holds every size it asks for.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const root = path.join(import.meta.dirname, '..');

test('the app and window icons are the Ironleaf icon', () => {
  const png = readFileSync(path.join(root, 'resources/icon.png'));
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [512, 512], 'the window icon is the 512 px drawing');
  const ico = readFileSync(path.join(root, 'resources/icon.ico'));
  assert.equal(ico.readUInt16LE(2), 1, 'an ICO file');
  const sizes = [...Array(ico.readUInt16LE(4))].map((_, i) => ico[6 + i * 16] || 256);
  assert.ok(sizes.includes(16) && sizes.includes(32) && sizes.includes(256), `the ICO holds 16, 32 and 256 (got ${sizes})`);
});
