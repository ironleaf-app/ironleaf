// node --test tests/page-fit.test.mjs — a file's pages take up the room they have, and every page stays large enough to read.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-page-fit-'));
let fitPages, GAP, SIDE;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  await build({ input: path.join(root, 'src/shared/page-fit.ts'), platform: 'node', output: { file: path.join(work, 'fit.mjs'), format: 'esm' }, logLevel: 'silent' });
  ({ fitPages, GAP, SIDE } = await import(pathToFileURL(path.join(work, 'fit.mjs')).href));
});
after(() => rmSync(work, { recursive: true, force: true }));

const A4 = { w: 794, h: 1123 };
const three = [A4, A4, A4];
const drawn = (w, of = three) => {
  const fit = fitPages(of, 'fit', { w, h: 900 }, false);
  const wide = fit.across * fit.scale(0) * A4.w + (fit.across - 1) * GAP;
  return { across: fit.across, scale: fit.scale(0), bare: (w - 2 * SIDE - wide) / 2 };
};

test('two pages stand side by side as soon as both still read well, so no window is mostly empty', () => {
  for (let w = 600; w <= 3400; w += 20) {
    const { across, scale, bare } = drawn(w);
    assert.ok(bare < 155 || across === three.length, `${w} wide: ${Math.round(bare)} bare on each side`);
    assert.ok(w < 760 || scale > 0.83, `${w} wide: drawn at ${scale.toFixed(2)}`);
  }
  assert.equal(drawn(1300).across, 1);
  assert.equal(drawn(1420).across, 2);
});

test('one page alone is never blown up past easy reading, and a size that was chosen is kept', () => {
  assert.equal(drawn(3000, [A4]).across, 1);
  assert.equal(drawn(3000, [A4]).scale, 1.36);
  assert.equal(fitPages(three, 1.5, { w: 1400, h: 900 }, false).scale(0), 1.5);
});
