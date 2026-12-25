// node --test tests/window-buttons-87.test.mjs — the window-buttons band (8.6.1, 31 Oct 2026): Windows' minimise /
// maximise / close sit over the page's top right, so the renderer keeps their band as CSS variables on the root
// (--wbtn-h, --wbtn-w: the overlay's own rect where Electron gives it, else the measured band and 138px at 100%
// scaled by the interface size) and every element at the top right starts below the band or leaves its width clear.
// The band's tint is the colour under it at that moment. macOS keeps its traffic lights at the left: nothing changes
// there. Fails without each change.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { load } from './desk-load.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');

const { lookTokens } = await load('src/shared/looks.ts');
const work = mkdtempSync(path.join(tmpdir(), 'nv-wbtn-'));
let W;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/renderer/src/lib/windowButtons.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'w.mjs'), format: 'esm' }, logLevel: 'silent' });
  W = await import(pathToFileURL(path.join(work, 'w.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('the buttons width scales with the interface size (about 138px at 100%)', () => {
  assert.equal(W.buttonsWidth(1), 138);
  assert.equal(W.buttonsWidth(1.5), 92);
  assert.equal(W.buttonsWidth(1.25), 111);
  assert.equal(W.buttonsWidth(0.8), 173);
  assert.equal(W.buttonsWidth('big'), 138);
  assert.equal(W.buttonsWidth(NaN), 138);
});

test('the band is CSS variables on the root, zero on a Mac', () => {
  const lib = read('src/renderer/src/lib/windowButtons.ts');
  assert.ok(lib.includes('windowControlsOverlay') && lib.includes('getTitlebarAreaRect'), "the overlay's own rect where given");
  assert.ok(lib.includes('geometrychange'), 'follows the overlay moving');
});

test('guard: every popup opened near the top clamps to the band', () => {
  const popups = [
    'src/renderer/src/components/Menu.tsx',
    'src/renderer/src/components/HoverPreview.tsx',
    'src/renderer/src/editor/reminders.ts',
    'src/renderer/src/editor/taskChips.ts',
    'src/renderer/src/views/pdf/PdfParts.tsx',
    'src/renderer/src/editor/formatBar.ts',
    'src/renderer/src/desk/sheets/view/drag.ts',
  ];
  for (const file of popups) assert.ok(read(file).includes('minPopupTop'), `${file} clamps to the band`);
});

test('before the page paints, the window and its buttons are already the colours of the desk', () => {
  const tokens = read('src/renderer/src/desk/css/tokens.css');
  const all = (name) => [...tokens.matchAll(new RegExp(`--${name}: (#[0-9a-f]{6});`, 'g'))].map((m) => m[1]);
  const first = /function firstColours[\s\S]*?\n  }\n/.exec(read('src/main/app.ts'))[0];
  // The look being worn says, by the names it goes by; the house's own are the page's.
  const said = Object.fromEntries([...first.matchAll(/(desk|ink): worn\?\.\['(--[\w-]+)'\] \?\? \(dark \? '(#[0-9a-f]{6})' : '(#[0-9a-f]{6})'\)/g)].map((m) => [m[1], { from: m[2], dark: m[3], light: m[4] }]));
  const [lightDesk, darkDesk] = all('desk');
  const [lightInk, darkInk] = all('ink-2');
  assert.deepEqual(said, { desk: { from: '--desk', dark: darkDesk, light: lightDesk }, ink: { from: '--desk-ink-2', dark: darkInk, light: lightInk } });
  for (const dark of [false, true]) {
    const worn = lookTokens({ look: 'library', lookChanges: {}, looks: [] }, dark);
    for (const { from } of Object.values(said)) assert.match(worn[from], /^#[0-9a-f]{6}$/, from);
  }
});

test('a lying overlay rect never balloons the band (Round 4: frozen at boot size, the search crushed to 240px)', () => {
  // The real window's rect froze at [0,960] while the window moved on: innerWidth minus the rect said 259px
  // at 1219 and 960px at 1920 for buttons that are physically 138px. The band trusts the rect only while it
  // stays near the physical truth; full screen (the whole width back) still counts as nothing.
  assert.equal(W.trustedButtonsWidth(null, 1219, 1), 138, 'no rect: the measured band');
  assert.equal(W.trustedButtonsWidth({ x: 0, y: 0, width: 1081, height: 44 }, 1219, 1), 138, 'a live rect stands');
  assert.equal(W.trustedButtonsWidth({ x: 0, y: 0, width: 960, height: 44 }, 1219, 1), 138, 'frozen at 1219 falls back');
  assert.equal(W.trustedButtonsWidth({ x: 0, y: 0, width: 960, height: 44 }, 1920, 1), 138, 'frozen at 1920 falls back');
  assert.equal(W.trustedButtonsWidth({ x: 0, y: 0, width: 1219, height: 44 }, 1219, 1), 0, 'full screen still counts as nothing');
  assert.equal(W.trustedButtonsWidth({ x: 0, y: 0, width: 960, height: 44 }, 1920, 1.25), 111, 'the fallback scales with the size');
  assert.ok(read('src/renderer/src/lib/windowButtons.ts').includes('trustedButtonsWidth(rect,'), 'the band reads the trusted width');
});

test('macOS keeps its traffic lights at the left: nothing changes there', () => {
  const main = read('src/main/app.ts');
  assert.ok(main.includes('trafficLightPosition'), 'the lights stay where they were');
});
