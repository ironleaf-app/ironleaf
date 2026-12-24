// node --test tests/vault-settings-look.test.mjs — Settings: few sections, every one drawn and named once, every old
// link and every search result landing on one of them, and no em dash in its words.
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-setlook-'));
let S;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/renderer/src/lib/settingsSearch.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 's.mjs'), format: 'esm' }, logLevel: 'silent' });
  S = await import(pathToFileURL(path.join(work, 's.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const read = (p) => readFileSync(path.join(root, p), 'utf8');
const PAGES = readdirSync(path.join(root, 'src/renderer/src/desk/sheets/settings')).map((f) => `src/renderer/src/desk/sheets/settings/${f}`);
const sections = () => S.SETTINGS_GROUPS;
/** Code and words only: block and line comments hold the person's quoted words, not product words. */
const codeOf = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(?<!:)\/\/.*$/gm, '');

test('every section has its page and its own name', () => {
  const pages = /const PAGES[\s\S]*?ReactNode> = \{([^}]*)\}/.exec(read('src/renderer/src/desk/sheets/Settings.tsx'))[1];
  for (const { id } of sections()) assert.ok(new RegExp(`(?:^|[ '])${id}'?: [A-Z]`).test(pages), `${id} has a page`);
  assert.equal(new Set(sections().map((s) => s.label)).size, sections().length, 'no two share a name');
  assert.ok(sections().length <= 12, 'few sections');
});

test('every old link still resolves to a live section', () => {
  const live = new Set(sections().map((s) => s.id));
  for (const id of [...Object.keys(S.LEGACY_SECTIONS), ...sections().map((s) => s.id), undefined, 'no-such-section']) {
    assert.ok(live.has(S.resolveSection(id)), `${id ?? '(none)'} lands on a live section`);
  }
  // The ids callers still send (menus, palette, notices, moves).
  assert.equal(S.resolveSection('files'), 'general');
  assert.equal(S.resolveSection('capture'), 'quick-add');
  assert.equal(S.resolveSection('modules'), 'packs');
  assert.equal(S.resolveSection('templates'), 'general');
  assert.equal(S.resolveSection('appearance'), 'look');
});

test('every search result still lands on a live section, in honest words', () => {
  const live = new Set(sections().map((s) => s.id));
  for (const e of S.SETTINGS_INDEX) {
    assert.ok(live.has(e.section), `${e.title}: no section ${e.section}`);
    assert.ok(!`${e.title} ${e.hint ?? ''}`.includes('—'), `${e.title}: no em dash`);
  }
});

test('no em dash in any settings words', () => {
  for (const f of ['src/renderer/src/desk/sheets/Settings.tsx', 'src/renderer/src/lib/settingsSearch.ts', ...PAGES]) assert.ok(!codeOf(read(f)).replaceAll("' — '", '').includes('—'), `${f}: an em dash in product words`);
});
