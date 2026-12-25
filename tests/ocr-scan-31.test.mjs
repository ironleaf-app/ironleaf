// node --test tests/ocr-scan-31.test.mjs — words in filed scans (3.1, 10 Dec 2026, plan row #6). A page the scanner
// files is read for its words by Tesseract (tesseract.js, Apache-2.0) in its own worker thread, with the English data
// shipped in resources/models/tesseract/ (nothing is fetched: the reader is pointed at that folder and caches nothing),
// on every system. The words are kept as every picture's are (OcrStore, Ironleaf's own data), so search finds the
// scan and the scanner's "Copy the text" has them. The shipped files are trimmed to what the Node loader can pick
// (tools/tesseract-ship.mjs), and the whole reader adds well under 20 MB. Reads a made-up receipt for real.
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-ocr-scan-'));
let M, O;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  for (const [name, file] of [['scan', 'src/main/ocr-scan.ts'], ['ocr', 'src/main/ocr.ts']]) {
    const entry = path.join(work, `${name}.ts`);
    writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, file))};\n`);
    await build({ input: entry, platform: 'node', external: [/^node:/, 'electron'], output: { file: path.join(work, `${name}.mjs`), format: 'esm' }, logLevel: 'silent' });
  }
  M = await import(pathToFileURL(path.join(work, 'scan.mjs')).href);
  O = await import(pathToFileURL(path.join(work, 'ocr.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('a filed page is read for its words, off the main thread, from the shipped English data', { timeout: 120_000 }, async () => {
  const reader = new M.ScanReader({ base: root });
  try {
    const [page] = await reader.read([readFileSync(path.join(root, 'tests/fixtures/scan-page-31.jpg'))]);
    assert.equal(page.width, 1100);
    assert.equal(page.height, 760);
    const text = page.lines.map((l) => l.text).join('\n');
    for (const words of ['RECEIPT', 'Greenway Garden Supplies', 'Order 4417 on 3 March 2026', 'Total paid $36.50', 'Keep this for your warranty.']) assert.ok(text.includes(words), `read: ${words}\n---\n${text}`);
    // As kept: lines with boxes as fractions of the page and their words (search marks them, Copy the text joins them).
    const lines = O.toLines(page);
    assert.ok(lines.length >= 6 && lines.every((l) => l.box.every((v) => v >= 0 && v <= 1) && l.words.length), 'kept with boxes and words');
    const entry = { rel: 'Scans/Receipt.pdf', mtime: 1, size: 1, state: 'words', pages: { 1: lines }, scanned: [1] };
    const hits = O.searchOcr([entry], 'potting mix');
    assert.equal(hits[0]?.path, 'Scans/Receipt.pdf', 'search finds the scan by its words');
    assert.ok(O.ocrFileText(entry).includes('Seedling trays'), 'its text can be copied whole');
  } finally {
    await reader.stop();
  }
});

test('nothing is fetched: the reader is pointed at the app’s own copy and caches nothing', () => {
  const src = read('src/main/ocr-scan.ts');
  assert.ok(src.includes("langPath: path.join(this.o.base, TESSERACT_DIR)") && src.includes("cacheMethod: 'none'"), 'the shipped data, never a cache');
  assert.ok(!/https?:\/\//.test(src.replace(/\/\/.*$/gm, '')), 'no address in the reader');
  assert.ok(src.includes("req.resolve('tesseract.js/src/worker-script/node/index.js')"), 'Tesseract runs in its own worker thread');
  const data = path.join(root, 'resources/models/tesseract/eng.traineddata.gz');
  assert.ok(existsSync(data) && statSync(data).size > 2_000_000, 'the English data ships');
  assert.ok(existsSync(path.join(root, 'resources/models/tesseract/SOURCE.md')), 'with its source and licence');
  const app = read('src/main/app.ts');
  assert.ok(/filed: \(rel, pages\) => \{\s+void readScanWords\(rel, pages\);/.test(app), 'a filed scan is read');
  assert.ok(/!settings\.raw\.prefs\.ocrRead \|\| isPrivatePath\(rel\)/.test(app), 'only with Words in pictures and scans on, never a private note');
  assert.ok(app.includes("state: 'words', at: Date.now(), pages: kept"), 'kept as every picture’s words are');
  assert.ok(read('src/renderer/src/desk/sheets/Scan.tsx').includes('navigator.clipboard.writeText(filed.text)'), 'its words can be copied');
});

test('an installed copy reads a page: the same packages the installer carries, trimmed the same way', { timeout: 120_000 }, async () => {
  const ship = await import(pathToFileURL(path.join(root, 'tools/tesseract-ship.mjs')).href);
  const base = path.join(work, 'installed');
  mkdirSync(base, { recursive: true });
  writeFileSync(path.join(base, 'package.json'), '{"name":"installed"}');
  for (const p of JSON.parse(read('build-standalone/electron-builder.json')).asarUnpack) {
    const name = /^node_modules\/(.+)\/\*\*$/.exec(p)?.[1];
    if (name && !name.startsWith('onnxruntime')) cpSync(path.join(root, 'node_modules', name), path.join(base, 'node_modules', name), { recursive: true, dereference: true });
  }
  cpSync(path.join(root, M.TESSERACT_DIR), path.join(base, M.TESSERACT_DIR), { recursive: true });
  ship.trimTesseract(path.join(base, 'node_modules'));
  const said = [];
  const reader = new M.ScanReader({ base, log: (l) => said.push(l) });
  try {
    const [page] = await reader.read([readFileSync(path.join(root, 'tests/fixtures/scan-page-31.jpg'))]);
    assert.ok(page.lines.some((l) => l.text.includes('Greenway Garden Supplies')), said.join('\n') || 'no words');
  } finally {
    await reader.stop();
  }
  // Which of the three it opens depends on the processor: the others have to be there too.
  for (const n of ['relaxedsimd', 'simd', '']) for (const ext of ['js', 'wasm']) assert.ok(ship.TESS_CORE_FILES.includes(`tesseract-core${n && `-${n}`}.${ext}`));
});

test('the reader stays under 20 MB', async () => {
  const ship = await import(pathToFileURL(path.join(root, 'tools/tesseract-ship.mjs')).href);
  let bytes = statSync(path.join(root, 'resources/models/tesseract/eng.traineddata.gz')).size;
  for (const f of ship.TESS_CORE_FILES) bytes += statSync(path.join(root, 'node_modules/tesseract.js-core', f)).size;
  assert.ok(bytes < 20 * 1024 * 1024, `${(bytes / 1048576).toFixed(1)} MB`);
  for (const tool of ['tools/release.mjs', 'tools/pack-win.mjs']) assert.ok(read(tool).includes('trimTesseract('), `${tool} trims it`);
  const builder = JSON.parse(read('build-standalone/electron-builder.json'));
  for (const p of ['node_modules/tesseract.js/**', 'node_modules/tesseract.js-core/**']) assert.ok(builder.asarUnpack.includes(p), `${p} sits outside the archive, where its worker thread can load it`);
  assert.ok(builder.asarUnpack.includes('resources/models/**'), 'the data too');
});

// ── Round 5 (10 Dec 2026) ───────────────────────────────────────────────────────────────────────────────────────────
// A stand-in Tesseract in its own app folder: `hang` pages never finish, `odd` pages answer a line with no box.
function fakeBase(script) {
  const base = mkdtempSync(path.join(work, 'base-'));
  const pkg = path.join(base, 'node_modules', 'tesseract.js');
  mkdirSync(path.join(pkg, 'src', 'worker-script', 'node'), { recursive: true });
  writeFileSync(path.join(base, 'package.json'), '{"name":"fake-app"}');
  writeFileSync(path.join(pkg, 'package.json'), '{"name":"tesseract.js","main":"index.js"}');
  writeFileSync(path.join(pkg, 'src', 'worker-script', 'node', 'index.js'), '');
  writeFileSync(path.join(pkg, 'index.js'), `const S = globalThis.__fakeTess; module.exports = { createWorker: async () => { S.started++; const me = S.started; return {
    recognize: (img) => S.answer(img.toString(), me),
    terminate: async () => { S.stopped++; },
  }; } };`);
  return base;
}
const line = (text, bbox = { x0: 0, y0: 0, x1: 10, y1: 10 }) => ({ text, bbox, words: [{ text, bbox }] });

test('a page that never finishes is let go after the page time, tried once more on a fresh worker, and the next scan still reads', { timeout: 20_000 }, async () => {
  const S = (globalThis.__fakeTess = { started: 0, stopped: 0, seen: [], answer: (img, worker) => {
    S.seen.push([img, worker]);
    if (img === 'hang') return new Promise(() => {});
    return Promise.resolve({ data: { blocks: [{ paragraphs: [{ lines: [line(`words of ${img}`)] }] }] } });
  } });
  const reader = new M.ScanReader({ base: fakeBase(), pageMs: 200 });
  try {
    const first = await reader.read([Buffer.from('one'), Buffer.from('hang'), Buffer.from('two')]);
    assert.deepEqual(first.map((p) => p.lines.map((l) => l.text)), [['words of one'], [], ['words of two']], 'the hung page comes back empty, the rest are read');
    assert.equal(S.seen.filter(([img]) => img === 'hang').length, 2, 'the hung page is tried once more');
    assert.ok(S.stopped >= 2 && S.started >= 3, 'each stuck worker is let go and a fresh one started');
    const second = await reader.read([Buffer.from('three')]);
    assert.deepEqual(second[0].lines.map((l) => l.text), ['words of three'], 'the next scan is not stuck behind it');
  } finally {
    await reader.stop();
  }
});

test('a line or word with no box loses only itself, never the page', () => {
  const lines = M.tesseractLines([{ paragraphs: [{ lines: [line('kept one'), { text: 'no box', words: [{ text: 'no' }, { text: 'box', bbox: { x0: 1, y0: 1, x1: 2, y1: 2 } }] }, line('kept two')] }] }]);
  assert.deepEqual(lines.map((l) => l.text), ['kept one', 'no box', 'kept two']);
  assert.deepEqual(lines[1].words.map((w) => w.text), ['box'], 'the box-less word is left out');
  assert.deepEqual(lines[1].box, [1, 1, 1, 1], 'the line is placed by its words');
});

test('the reader is stopped when Ironleaf closes', () => {
  const app = read('src/main/app.ts');
  assert.ok(/ocrQueue\?\.stop\(\);\s*void scanReader\.stop\(\);/.test(app), 'stopped with the picture reader when Ironleaf closes');
});

test('the reader finds tesseract.js in both packed layouts: the installer’s app.asar and the Windows folder', () => {
  const app = read('src/main/app.ts');
  assert.ok(app.includes('new ScanReader({ base: app.isPackaged ? outsideAsar(app.getAppPath()) : app.getAppPath()'), app.match(/new ScanReader\([^\n]*/)?.[0]);
  // The one-line helper as clipper.ts has it (that module pulls in the whole clipper).
  const body = read('src/main/clipper.ts').match(/export function outsideAsar\(p: string\): string \{\s*(return [^\n]+)\s*\}/)?.[1];
  assert.ok(body, 'outsideAsar is in clipper.ts');
  const outsideAsar = new Function('p', body);
  assert.equal(outsideAsar('C:\\Program Files\\Ironleaf\\resources\\app.asar'), 'C:\\Program Files\\Ironleaf\\resources\\app.asar.unpacked', 'electron-builder: beside the archive');
  assert.equal(outsideAsar('C:\\Ironleaf\\resources\\app'), 'C:\\Ironleaf\\resources\\app', 'tools/pack-win.mjs: the app folder itself (no archive there)');
});

test('a filed scan’s pages are kept until their words are, so a scan cut short is read again on the next start', async () => {
  const dir = mkdtempSync(path.join(work, 'jobs-'));
  const jobs = new M.ScanWordsJobs(dir);
  const id = await jobs.add('/v/one', 'Scans/A.pdf', [Buffer.from('p1'), Buffer.from('p2')]);
  await jobs.add('/v/two', 'Scans/B.pdf', [Buffer.from('q1')]);
  // Next start, the same vault: the job is there with its pages.
  const again = new M.ScanWordsJobs(dir);
  const got = await again.pending('/v/one');
  assert.deepEqual(got.map((j) => [j.id, j.rel, j.pages.map((p) => Buffer.from(p).toString())]), [[id, 'Scans/A.pdf', ['p1', 'p2']]]);
  await again.done(id);
  assert.deepEqual(await again.pending('/v/one'), [], 'done is gone');
  // A job that keeps failing is given up after a few starts, never retried for ever.
  for (let i = 0; i < 3; i++) assert.equal((await again.pending('/v/two')).length, 1);
  assert.deepEqual(await again.pending('/v/two'), []);
  const app = read('src/main/app.ts');
  assert.ok(app.includes('scanJobs.add(') && app.includes('scanJobs.done(') && app.includes('scanJobs.pending('), 'the app keeps, clears and resumes them');
});
