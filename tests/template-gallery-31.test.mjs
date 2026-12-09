// node --test tests/template-gallery-31.test.mjs — the templates gallery and packs (3.1 wave B, #23;
// src/shared/template-gallery.ts): every bundled template is whole, previews show fields in plain marks, and a pack
// brings in only Markdown and views, never a path that climbs out.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-gallery-'));
let G;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/template-gallery.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'g.mjs'), format: 'esm' }, logLevel: 'silent' });
  G = await import(pathToFileURL(path.join(work, 'g.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('every gallery template is whole: a kind, words, properties with a description, unique ids and names', () => {
  const kinds = new Set(G.GALLERY_KINDS.map((k) => k.id));
  assert.ok(G.GALLERY.length >= 12);
  assert.equal(new Set(G.GALLERY.map((g) => g.id)).size, G.GALLERY.length);
  assert.equal(new Set(G.GALLERY.map((g) => g.name)).size, G.GALLERY.length);
  for (const g of G.GALLERY) {
    assert.ok(kinds.has(g.kind), g.id);
    assert.ok(g.body.startsWith('---\ndescription: '), g.id);
    assert.ok(g.about.length > 10, g.id);
  }
  for (const k of kinds) assert.ok(G.filterGallery('', k).length >= 2, k);
});

test('previews show fields as ‹marks› and never the properties', () => {
  const p = G.galleryPreview(G.galleryById('meeting').body);
  assert.ok(p.startsWith('# ‹What the meeting is about›'));
  assert.ok(!p.includes('{{') && !p.includes('description:'));
  assert.deepEqual(G.filterGallery('recipe', 'all').map((g) => g.id), ['recipe']);
});

test('a pack brings in only notes and views, and nothing that climbs out or hides', () => {
  assert.equal(G.packEntryOk('Meetings/Standup.md'), true);
  assert.equal(G.packEntryOk('Boards/Tasks.view.json'), true);
  for (const bad of ['../evil.md', 'a/../../b.md', '.hidden/x.md', 'script.js', 'folder/', 'x.exe']) assert.equal(G.packEntryOk(bad), false, bad);
  assert.equal(G.packFolderName('My pack: v2.zip'), 'My pack v2');
});
