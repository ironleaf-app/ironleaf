// The scan reader's files that ship with Ironleaf (3.1, 10 Dec 2026, plan row #6; src/main/ocr-scan.ts): tesseract.js
// with only its Node sources, and of tesseract.js-core's twelve builds only the three its Node loader opens (relaxed
// SIMD, SIMD, plain), each a small loader beside its .wasm. They are the full builds, not the LSTM ones: the worker
// hands the loader `true` where it wants the engine's number (src/worker-script/index.js), so it never takes the LSTM
// branch, whatever the caller asked for. The full builds read the shipped LSTM data just as well. Everything else (the
// browser bundles, the LSTM builds, the copies with the WASM inlined) is ~35 MB nobody runs.
// tools/release.mjs and tools/pack-win.mjs trim the staged copies to this list; the English data ships in
// resources/models/tesseract/. tests/ocr-scan-31.test.mjs reads a page with a copy trimmed this way.
import { existsSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';

/** tesseract.js-core's files that ship. */
export const TESS_CORE_FILES = [
  'package.json', 'index.js', 'LICENSE',
  'tesseract-core-relaxedsimd.js', 'tesseract-core-relaxedsimd.wasm',
  'tesseract-core-simd.js', 'tesseract-core-simd.wasm',
  'tesseract-core.js', 'tesseract-core.wasm',
];
/** tesseract.js's folders and files that ship (its Node sources and its licence). */
export const TESS_JS_KEEP = ['package.json', 'LICENSE.md', 'src', 'node_modules'];
/** The language data folder in resources/models. */
export const TESS_DATA_DIR = 'tesseract';

/** Trims staged copies of tesseract.js and tesseract.js-core under nodeModules; returns the bytes removed. */
export function trimTesseract(nodeModules) {
  const core = path.join(nodeModules, 'tesseract.js-core');
  const js = path.join(nodeModules, 'tesseract.js');
  if (!existsSync(path.join(core, 'package.json')) || !existsSync(path.join(js, 'package.json'))) throw new Error(`tesseract-ship: tesseract.js is not installed in ${nodeModules} (run npm ci first)`);
  const removed = [];
  for (const name of readdirSync(core)) if (!TESS_CORE_FILES.includes(name)) { rmSync(path.join(core, name), { recursive: true, force: true }); removed.push(`tesseract.js-core/${name}`); }
  for (const name of readdirSync(js)) if (!TESS_JS_KEEP.includes(name)) { rmSync(path.join(js, name), { recursive: true, force: true }); removed.push(`tesseract.js/${name}`); }
  const missing = TESS_CORE_FILES.filter((n) => !existsSync(path.join(core, n)));
  if (missing.length) throw new Error(`tesseract-ship: no ${missing.join(', ')} in ${core}`);
  return removed;
}
