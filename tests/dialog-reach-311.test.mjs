// node --test tests/dialog-reach-311.test.mjs — src/shared/window-bounds.ts fits a window inside its screen's work area:
// a kept size bigger than the screen once ran the window's foot, and its buttons, under the taskbar. That every slip's
// own button is in reach is window-slips.test.mjs.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// ── Unit: the window inside the work area ───────────────────────────────────────
const work = mkdtempSync(path.join(tmpdir(), 'nv-dlgreach-'));
let B;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/window-bounds.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'wb.mjs'), format: 'esm' }, logLevel: 'silent' });
  B = await import(pathToFileURL(path.join(work, 'wb.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

// A 1366x768 laptop with a 40px taskbar at the foot, and a 3440x1440 ultrawide to its right with a 48px one.
const LAPTOP = { x: 0, y: 0, width: 1366, height: 728 };
const WIDE = { x: 1366, y: 0, width: 3440, height: 1392 };
const inside = (b, a) => b.x >= a.x && b.y >= a.y && b.x + b.width <= a.x + a.width && b.y + b.height <= a.y + a.height;

test('the first window (1400x900) on a laptop: no taller or wider than the work area, centred in it', () => {
  const f = B.fitToWorkArea({ width: 1400, height: 900 }, [LAPTOP]);
  assert.deepEqual({ x: f.x, y: f.y, width: f.width, height: f.height }, { x: 0, y: 0, width: 1366, height: 728 });
  assert.equal(f.placed, false);
  const small = B.fitToWorkArea({ width: 1000, height: 600 }, [LAPTOP]);
  assert.deepEqual([small.x, small.y], [183, 64], 'a window smaller than the screen is centred');
});

test('a size kept from the ultrawide comes back inside the laptop once the ultrawide is unplugged', () => {
  const f = B.fitToWorkArea({ x: 40, y: 20, width: 3000, height: 1380 }, [LAPTOP]);
  assert.ok(inside(f, LAPTOP), JSON.stringify(f));
  assert.equal(f.height, 728);
});

test('a window hanging under the taskbar moves up, keeping its size where it fits', () => {
  const f = B.fitToWorkArea({ x: 100, y: 300, width: 1200, height: 600 }, [LAPTOP, WIDE]);
  assert.deepEqual({ x: f.x, y: f.y, width: f.width, height: f.height }, { x: 100, y: 128, width: 1200, height: 600 });
});

test('a window stays on the screen it mostly sits on, and one off every screen goes to the nearest', () => {
  const onWide = B.fitToWorkArea({ x: 2000, y: 100, width: 2000, height: 1500 }, [LAPTOP, WIDE]);
  assert.ok(inside(onWide, WIDE), JSON.stringify(onWide));
  assert.equal(onWide.height, 1392);
  const lost = B.fitToWorkArea({ x: 9000, y: 50, width: 1400, height: 900 }, [LAPTOP, WIDE]);
  assert.ok(inside(lost, WIDE), `the nearest screen: ${JSON.stringify(lost)}`);
  const fine = { x: 10, y: 10, width: 1000, height: 700 };
  assert.ok(B.sameRect(fine, B.fitToWorkArea(fine, [LAPTOP])), 'a window already inside is left exactly where it is');
  assert.deepEqual(B.fitToWorkArea({ x: 5, y: 6, width: 7000, height: 8000 }, []), { x: 5, y: 6, width: 7000, height: 8000, placed: true }, 'no screens known: unchanged');
});

test('the main window and pop-outs are fitted on open, on restore and when the screens change', async () => {
  const app = readFileSync(path.join(root, 'src/main/app.ts'), 'utf8');
  assert.match(app, /fitWindowBounds\(\{ \.\.\.\(onScreen/, 'the kept place is fitted before the window opens');
  assert.match(app, /'restore', 'unmaximize'\][^\n]*keepOnScreen/, 'fitted again when it comes back from maximised');
  assert.match(app, /screen\.on\('display-metrics-changed'/, 'and when a screen changes size, scale or taskbar');
  assert.match(app, /screen\.on\('display-removed'/, 'and when a screen goes');
  const pop = readFileSync(path.join(root, 'src/main/popout.ts'), 'utf8');
  assert.match(pop, /fitToWorkArea\(asked/, 'a pop-out opens inside the screen too');
});
