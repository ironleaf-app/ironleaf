// node --test tests/temp-files.test.mjs — nothing of a note is left in the computer's temporary folder, and nobody else
// can read what is there meanwhile (src/main/temp-files.ts).
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { load } from './desk-load.mjs';

const T = await load('src/main/temp-files.ts');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const base = mkdtempSync(path.join(tmpdir(), 'nv-leftovers-'));
after(() => rmSync(base, { recursive: true, force: true }));
const HOUR = 3600;
const age = (at, seconds) => { const t = Date.now() / 1000 - seconds; utimesSync(at, t, t); };
const put = (name, seconds, dir = false) => {
  const at = path.join(base, name);
  if (dir) { mkdirSync(at); writeFileSync(path.join(at, 'Letter.pdf'), 'words'); } else writeFileSync(at, 'words');
  age(at, seconds);
  return at;
};

test('a shared note goes in a folder only its owner can open', async () => {
  const dir = await T.privateTemp('share', base);
  assert.match(path.basename(dir), /^ironleaf-share-/);
  if (process.platform !== 'win32') assert.equal(statSync(dir).mode & 0o077, 0, 'nobody else can look in it');
  await T.dropTemp(dir);
  assert.equal(existsSync(dir), false);
});

test('what is over an hour old goes, by this version’s names and the older ones, and nothing else does', () => {
  const old = [put('ironleaf-share-aB3xY9', 2 * HOUR, true), put('ironleaf-ocr-pdf-aB3xY9', 2 * HOUR, true), put('nv-share-1798385099706-898008.pdf', 2 * HOUR), put('nv-share-1798385099706-898008.eml', 2 * HOUR), put('nv-asset-aB3xY9', 2 * HOUR, true), put('nv-edition-12-1798385099706.pdf', 2 * HOUR), put('nv-site-preview', 2 * HOUR, true)];
  const kept = [put('ironleaf-share-NewOne', 60, true), put('nv-share-mine.pdf', 2 * HOUR), put('ironleaf-share-of the shop', 2 * HOUR, true), put('My ironleaf-share-aB3xY9', 2 * HOUR), put('somebody-else.pdf', 2 * HOUR)];
  assert.equal(T.clearTemp({ base }), old.length);
  for (const at of old) assert.equal(existsSync(at), false, `${path.basename(at)} went`);
  for (const at of kept) assert.equal(existsSync(at), true, `${path.basename(at)} stays`);
  assert.equal(T.clearTemp({ base: path.join(base, 'not there') }), 0, 'no folder is nothing to clear');
});

test('a link with one of our names is never followed', { skip: process.platform === 'win32' }, () => {
  const real = path.join(base, 'real notes');
  mkdirSync(real);
  writeFileSync(path.join(real, 'Kept.md'), 'words');
  symlinkSync(real, path.join(base, 'ironleaf-asset-LinkOn'));
  T.clearTemp({ base, now: Date.now() + 5 * HOUR * 1000 });
  assert.deepEqual(readdirSync(real), ['Kept.md']);
});

test('quitting clears what was being worked on at once, and leaves a draft only just opened', async () => {
  const scan = await T.privateTemp('ocr-pdf', base);
  const share = await T.privateTemp('share', base);
  const before = await T.privateTemp('share', base);
  age(before, 11 * 60);
  T.leaveTemp(base);
  assert.equal(existsSync(scan), false, 'a page being read goes');
  assert.equal(existsSync(share), true, 'the mail program may still be opening it');
  assert.equal(existsSync(before), false);
});

test('nothing else in the app writes a note to the temporary folder for all to read', () => {
  const src = (f) => readFileSync(path.join(root, 'src/main', f), 'utf8');
  const app = src('app.ts');
  assert.ok(app.includes("privateTemp('share', app.getPath('temp'))") && app.includes("privateTemp('asset')"));
  assert.ok(app.includes("stageSitePreviewsIn(path.join(host.dataDir, 'site-preview'))"), 'a site’s preview is staged in the app’s own folder');
  assert.ok(src('index.ts').includes("app.on('will-quit', () => leaveTemp(app.getPath('temp')))"));
  for (const f of ['publications.ts', 'ipc/ink-stickies.ts']) assert.match(src(f), /writeFile\(tmp(?:File)?, \w+, \{ mode: 0o600 \}\)/, `${f} keeps its own to itself`);
});
