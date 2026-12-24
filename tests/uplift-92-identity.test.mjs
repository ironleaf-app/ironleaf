// node --test tests/uplift-92-identity.test.mjs — the 9.2 uplift's identity batch (F40, F49, F84,
// F86, F87, F125, F141, F153): project chips resolve once, never a silent title pick; module rows join by
// note path through one helper; synced blocks reuse identical words and undo their own insert; made-as-type
// links are written from the made note's path with failures named; picker rows carry their query plus a
// stable file key; flow ids are unique even double-clicked. Each check pins the mechanism, failing without it.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-u92-identity-'));
let ids;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  writeFileSync(path.join(work, 'entry.ts'), `export * from ${JSON.stringify(path.join(root, 'src/renderer/src/lib/ids.ts'))};\n`);
  await build({ input: path.join(work, 'entry.ts'), platform: 'node', output: { file: path.join(work, 'r.mjs'), format: 'esm' }, logLevel: 'silent' });
  ids = await import(pathToFileURL(path.join(work, 'r.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('module rows join by note path through one helper (F49)', () => {
  assert.ok(read('src/renderer/src/desk/sheets/packs/suppliers/pages.tsx').includes('v.path && x.vendorPath ? x.vendorPath === v.path'), 'a supplier’s quotes, orders and contracts too');
  for (const page of ['Update', 'Streams']) assert.match(read(`src/renderer/src/desk/sheets/packs/weekly/${page}.tsx`), /linkedWeeklyProject\(/, `${page} uses the shared resolver`);
});

test('synced blocks reuse identical words, never a 2 copy (F84)', () => {
  const src = read('src/renderer/src/editor/syncedBlocks.ts');
  assert.ok(src.includes("body.replace(/\\s+$/, '') === words"), 'content compared');
  assert.ok(src.includes('Used the'), 'reuse said');
  assert.ok(src.includes('window.nv.notes.read(b.path)'), 'blocks read for it');
});

test('synced-block undo puts back its own insert (F153)', () => {
  const src = read('src/renderer/src/editor/syncedBlocks.ts');
  assert.ok(src.includes('indexOf(ref, Math.min(from, doc.length))'), 'at or after where placed');
  assert.ok(src.includes('const from = range.from;'), 'the insert remembered');
});

test('made-as-type links come from the made note, failures named (F86, F87)', () => {
  const src = read('src/renderer/src/editor/typeLinks.ts');
  assert.ok(src.includes('function makeThen'), 'made first, linked after');
  assert.ok(src.includes('insert(view, from, to, name, type, path)'), 'the link from the made path');
  assert.ok(src.includes('Could not make'), 'failures name the note');
  assert.doesNotMatch(src, /pathFor|void make\(/, 'no assumed path, no unhandled make');
  assert.ok(read('src/renderer/src/editor/setup.ts').includes('linkTarget(made, host.path)'), '[[]] links from the made path');
  assert.ok(src.includes('writeLink(made, host, linkTarget(made, host) !== name ? { alias: name } : {})'), '@ links from the made path, aliased (F154)');
});

test('a project file found opens by what it is, never by its place in the list (F125)', () => {
  const src = read('src/renderer/src/desk/sheets/find/found.ts');
  assert.ok(src.includes('key: `${h.project}|${h.rel}`'), 'stable file identity');
  assert.ok(src.includes('open: (e) => showFileHit(h, q, A.whereOf(e))'), 'each row holds its own file and the words it was found by');
});

test('flow ids are unique even double-clicked (F141)', () => {
  const made = new Set(Array.from({ length: 500 }, () => ids.uniqueId('flow')));
  assert.equal(made.size, 500, '500 ids, 500 different');
  assert.ok([...made].every((id) => id.startsWith('flow-')), 'the prefix kept');
  assert.ok(read('src/renderer/src/desk/sheets/settings/Capture.tsx').includes("uniqueId('flow')"), 'Add a flow uses it');
});
