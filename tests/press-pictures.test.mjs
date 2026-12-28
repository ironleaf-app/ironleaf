// node --test tests/press-pictures.test.mjs — a brand's logo and a note's drawing in Word, PowerPoint and Excel files, made
// by the app's own printer in a real window: a drawing with a shape and no size of its own is whole, to its far corner.
// Left out where there is no Electron or no screen to open a window on.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { rolldown } from 'rolldown';

const root = path.join(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const electron = (() => {
  try {
    const at = require('electron');
    return typeof at === 'string' && existsSync(at) ? at : null;
  } catch {
    return null;
  }
})();
const xvfb = ['/usr/bin/xvfb-run', '/usr/local/bin/xvfb-run'].find(existsSync);
const skip = !electron ? 'no Electron here' : process.platform === 'linux' && !process.env.DISPLAY && !xvfb ? 'no screen here' : false;

// The square in the far corner is red in the logo, which paints nothing else, and blue in the note's drawings.
const drawing = (w, h, colour, size = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"${size}><rect width="${w}" height="${h}" fill="#ffffff"/><rect x="${w - 40}" y="${h - 40}" width="40" height="40" fill="${colour}"/></svg>`;
const dir = mkdtempSync(path.join(os.tmpdir(), 'nv-press-pictures-'));
const at = (name) => pathToFileURL(path.join(dir, name)).href;
let said;

before(async () => {
  if (skip) return;
  writeFileSync(path.join(dir, 'logo.svg'), drawing(420, 120, '#cc0000').replace(/<rect[^>]*#ffffff"\/>/, ''));
  writeFileSync(path.join(dir, 'sign.svg'), drawing(400, 300, '#0000cc'));
  writeFileSync(path.join(dir, 'small.svg'), drawing(200, 160, '#0000cc', ' width="100" height="80"'));
  const entry = path.join(dir, 'entry.ts');
  writeFileSync(entry, ["src/main/press/studio.ts", "src/main/brand-print.ts", "src/shared/brand-document.ts"].map((f) => `export * from ${JSON.stringify(path.join(root, f))};`).join('\n'));
  const b = await rolldown({ input: entry, external: ['electron'], platform: 'node', logLevel: 'silent', resolve: { modules: [path.join(root, 'node_modules')] } });
  await b.write({ format: 'cjs', dir, entryFileNames: 'press.cjs' });
  await b.close();
  writeFileSync(path.join(dir, 'main.cjs'), `
    const { app, nativeImage } = require('electron');
    const fs = require('node:fs/promises');
    const { fileURLToPath } = require('node:url');
    const JSZip = require(${JSON.stringify(require.resolve('jszip'))});
    const { PressStudio, createBrandPrinter, brandContent } = require('./press.cjs');
    app.setPath('userData', ${JSON.stringify(path.join(dir, 'data'))});
    app.on('window-all-closed', () => {});
    app.whenReady().then(async () => {
      const studio = new PressStudio({
        turns: async () => ({ error: 'none' }),
        printer: createBrandPrinter({ dir: ${JSON.stringify(path.join(dir, 'print'))}, log: console.log }),
        fontDirs: () => [],
        picture: (src) => fs.readFile(fileURLToPath(src)),
        log: console.log,
      });
      const text = 'It hangs over the door.\\n\\n## The sign\\n\\n![](sign.svg)\\n\\n![](small.svg)\\n\\n## Cost\\n\\n| Part | Cost |\\n| --- | --- |\\n| Board | $90 |\\n| Paint | $40 |\\n';
      const where = { 'sign.svg': ${JSON.stringify(at('sign.svg'))}, 'small.svg': ${JSON.stringify(at('small.svg'))} };
      const content = brandContent({ title: 'Sign for the shop', text, path: 'Sign.md', kit: null, resolve: (x) => x, url: (x) => where[x] ?? '' });
      const out = {};
      for (const [kind, format] of [['report', 'docx'], ['slides', 'pptx'], ['report', 'xlsx']]) {
        const f = await studio.make({ path: 'Sign.md', title: 'Sign for the shop', content, accent: null, brandName: 'Bean and Co', logos: { primary: ${JSON.stringify(at('logo.svg'))} }, today: '1 March 2027', recipe: { kind, style: 'quiet' } }, format);
        const zip = await JSZip.loadAsync(f.data);
        out[format] = [];
        for (const name of Object.keys(zip.files).filter((n) => /media\\/.*\\.png$/.test(n))) {
          const pic = nativeImage.createFromBuffer(await zip.file(name).async('nodebuffer'));
          const { width, height } = pic.getSize();
          const bits = pic.toBitmap();
          const i = (Math.floor(height * 0.95) * width + Math.floor(width * 0.95)) * 4;
          out[format].push({ width, height, clear: bits[3] === 0, corner: bits[i + 2] > 180 && bits[i] < 60 ? 'red' : bits[i] > 180 && bits[i + 2] < 60 ? 'blue' : 'neither' });
        }
      }
      console.log('REPORT' + JSON.stringify(out));
      app.exit(0);
    }).catch((e) => (console.error(e), app.exit(1)));`);
  const own = process.platform === 'linux' && !process.env.DISPLAY;
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const args = [path.join(dir, 'main.cjs'), '--no-sandbox', '--disable-gpu'];
  const child = own ? spawn(xvfb, ['-a', electron, ...args], { env }) : spawn(electron, args, { env });
  let words = '';
  child.stdout.on('data', (d) => (words += d));
  child.stderr.on('data', (d) => (words += d));
  const stop = setTimeout(() => child.kill('SIGKILL'), 70000);
  await new Promise((r) => child.on('exit', r));
  clearTimeout(stop);
  const line = /REPORT(.*)/.exec(words)?.[1];
  assert.ok(line, `the files were made: ${words.slice(-900)}`);
  said = JSON.parse(line);
}, { timeout: 120000 });
after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));

const like = (list, ratio, corner) => list.filter((p) => Math.abs(p.width / p.height - ratio) < 0.05 && p.corner === corner);

test('the logo is whole in Word, PowerPoint and Excel', { skip }, () => {
  for (const [format, pics] of Object.entries(said)) assert.ok(like(pics, 3.5, 'red').length >= 1, `${format}: ${JSON.stringify(pics)}`);
});

test('what a logo leaves clear stays clear, for a page that isn’t white', { skip }, () => {
  for (const [format, pics] of Object.entries(said)) for (const p of like(pics, 3.5, 'red')) assert.equal(p.clear, true, format);
  for (const p of like(said.docx, 4 / 3, 'blue')) assert.equal(p.clear, false, 'one that paints its own ground keeps it');
});

test('a note’s drawing is whole too, and fine enough to print', { skip }, () => {
  for (const format of ['docx', 'pptx']) {
    const [sign] = like(said[format], 4 / 3, 'blue');
    assert.ok(sign, `${format}: ${JSON.stringify(said[format])}`);
    assert.ok(sign.width >= 1200, `${format}: ${sign.width} wide`);
  }
});

test('a drawing that says its size keeps it', { skip }, () => {
  assert.deepEqual(like(said.docx, 1.25, 'blue').map((p) => [p.width, p.height]), [[100, 80]]);
});
