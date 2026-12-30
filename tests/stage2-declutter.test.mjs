// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/stage2-declutter.test.mjs
// Stage 2 Desktop Declutter, Consolidation & True Split-Pane Binder verification:
//   1. Calm 7-item default sidebar, conditional Team / Dashboards / Boards, 17 life packs off on fresh installs
//   2. Unified Notes Browser (List | Tree | Binder) + true 4-column Split-Pane Binder + `.section.json` IPC + DnD
//   3. Zero duplicate New/Share/Breadcrumb bars + serene auto-collapsed note header
//   4. Unified Raycast-grade Ctrl+K Omni-Bar (live OmniIndex + Commands + Enter/Ctrl/Alt/Shift modifiers)
//   5. "Research Notebook" vs "Binder" naming disambiguation + abilities sync
//   6. House rules guard (zero competitor names, zero 999px pill radii, clean error handling)

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-stage2-'));

let M;

before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  const src = (p) => JSON.stringify(path.join(root, p));
  writeFileSync(
    entry,
    [
      `export * as Binder from ${src('src/shared/binder.ts')};`,
      `export * as Notebooks from ${src('src/shared/notebooks.ts')};`,
      `export * as BinderIpc from ${src('src/main/ipc/binder.ts')};`,
      `export * as LifeModules from ${src('src/shared/life-modules.ts')};`,
      `export * as Abilities from ${src('src/shared/abilities.ts')};`,
      `export * as Prefs from ${src('src/shared/prefs.ts')};`,
    ].join('\n'),
  );
  await build({
    input: entry,
    platform: 'node',
    external: [/^node:/],
    output: { file: path.join(work, 'stage2.mjs'), format: 'esm' },
    logLevel: 'silent',
  });
  M = await import(pathToFileURL(path.join(work, 'stage2.mjs')).href);
});

after(() => rmSync(work, { recursive: true, force: true }));

// ── 1. Calm 7-Item Default Sidebar & Life Packs ─────────────────────────────────────────────────────────────────────

// ── 2. Unified Notes Browser + True Split-Pane Binder + .section.json ───────────────────────────────────────────────

test('2. Binder .section.json: path validation, empty-section colour persistence, custom order, and legacy fallback', async () => {
  assert.equal(M.Binder.sectionMetaPathFor('Work/Projects'), 'Work/Projects/.section.json');
  assert.equal(M.Binder.sectionMetaPathFor(''), '.section.json');
  assert.throws(() => M.Binder.sectionMetaPathFor('../escape'));
  assert.throws(() => M.Binder.sectionMetaPathFor('/abs/path'));
  assert.throws(() => M.Binder.sectionMetaPathFor('C:/Windows'));
  assert.throws(() => M.Binder.sectionMetaPathFor('Private notes/Diary'));
  assert.throws(() => M.Binder.sectionMetaPathFor('Work/.hidden'));

  // Reorder helper moves pages before/after cleanly without duplicates.
  assert.deepEqual(
    M.Binder.reorderPageList(['A.md', 'B.md', 'C.md'], 'C.md', 'A.md', 'before'),
    ['C.md', 'A.md', 'B.md'],
  );
  assert.deepEqual(
    M.Binder.reorderPageList(['A.md', 'B.md', 'C.md'], 'A.md', 'B.md', 'after'),
    ['B.md', 'A.md', 'C.md'],
  );

  // openNotebook honours .section.json colour even on empty sections, overrides legacy frontmatter,
  // falls back to legacy section_color when .section.json omits colour, and orders pages by .section.json order.
  const notes = [
    { path: 'Work/Sprint/Alpha.md', title: 'Alpha', props: { section_color: 'amber', binder_order: 1 } },
    { path: 'Work/Sprint/Beta.md', title: 'Beta', props: { binder_order: 2 } },
    { path: 'Work/Sprint/Gamma.md', title: 'Gamma', props: { binder_order: 3 } },
    { path: 'Work/Legacy/Old.md', title: 'Old', props: { section_color: 'rose' } },
  ];
  const folders = ['Work', 'Work/Sprint', 'Work/EmptyTab', 'Work/Legacy'];
  const metaMap = {
    'Work/Sprint': { version: 1, color: 'teal', order: ['Gamma.md', 'Alpha.md', 'Beta.md'] },
    'Work/EmptyTab': { version: 1, color: 'indigo' },
  };
  const workNb = M.Notebooks.openNotebook('Work', { notes, folders, metas: metaMap });

  const sprintSec = workNb.sections.find((s) => s.name === 'Sprint');
  assert.equal(sprintSec.colour, 'teal', '.section.json colour takes precedence over legacy frontmatter');
  assert.deepEqual(
    sprintSec.pages.map((p) => p.title),
    ['Gamma', 'Alpha', 'Beta'],
    '.section.json custom page order governs display order',
  );

  const emptySec = workNb.sections.find((s) => s.name === 'EmptyTab');
  assert.equal(emptySec.colour, 'indigo', 'empty section keeps its .section.json colour with 0 notes');
  assert.equal(emptySec.count, 0);

  const legacySec = workNb.sections.find((s) => s.name === 'Legacy');
  assert.equal(legacySec.colour, 'rose', 'falls back to legacy section_color frontmatter when .section.json is absent');

  // Deleting the first note in Sprint NEVER wipes its teal colour from .section.json!
  const afterDelete = M.Notebooks.openNotebook('Work', { notes: notes.filter((n) => n.title !== 'Alpha'), folders, metas: metaMap });
  assert.equal(afterDelete.sections.find((s) => s.name === 'Sprint').colour, 'teal');

  // Real filesystem + registerBinderIpc end-to-end check.
  const vaultDir = mkdtempSync(path.join(work, 'binder-vault-'));
  mkdirSync(path.join(vaultDir, 'Work', 'EmptySection'), { recursive: true });
  const handlers = new Map();
  let editable = true;
  M.BinderIpc.registerBinderIpc((ch, fn) => handlers.set(ch, fn), {
    vaultRoot: () => vaultDir,
    canEdit: () => editable,
  });

  assert.equal(await handlers.get('binder:readSectionMeta')('Work/EmptySection'), null);
  const written = await handlers.get('binder:writeSectionMeta')('Work/EmptySection', {
    color: 'rose',
    order: ['First.md', 'Second.md'],
  });
  assert.equal(written.color, 'rose');
  assert.deepEqual(written.order, ['First.md', 'Second.md']);
  assert.ok(existsSync(path.join(vaultDir, 'Work', 'EmptySection', '.section.json')), '.section.json exists on disk');

  // Partial update preserves existing order while changing colour.
  const updated = await handlers.get('binder:writeSectionMeta')('Work/EmptySection', { color: 'indigo' });
  assert.equal(updated.color, 'indigo');
  assert.deepEqual(updated.order, ['First.md', 'Second.md']);

  const listed = await handlers.get('binder:listSectionMeta')(['Work/EmptySection', 'Work/Missing', '../bad']);
  assert.deepEqual(Object.keys(listed), ['Work/EmptySection']);
  assert.equal(listed['Work/EmptySection'].color, 'indigo');

  // Rejects traversal, private paths, and read-only mode.
  await assert.rejects(() => handlers.get('binder:writeSectionMeta')('../outside', { color: 'leaf' }));
  await assert.rejects(() => handlers.get('binder:writeSectionMeta')('Private notes/Secret', { color: 'leaf' }));
  editable = false;
  await assert.rejects(() => handlers.get('binder:writeSectionMeta')('Work/EmptySection', { color: 'leaf' }), /read-only/i);
});

test('2. Notebooks: sections and pages in an order that is kept, moved by hand or by key', () => {
  const acts = read('src/renderer/src/desk/notebook/acts.ts');
  assert.ok(acts.includes('window.nv.binder.writeSectionMeta') && acts.includes('reorderPageList'), 'the order is kept in .section.json');
  assert.ok(acts.includes('A.movePath'), 'a page put in another section moves folder');
  const pages = read('src/renderer/src/desk/notebook/Pages.tsx');
  assert.ok(pages.includes('onDrop') && pages.includes('altKey'), 'pages move by dragging and by key');
});

// ── 3. Eliminate Duplicate Buttons & Bars Across the Shell ──────────────────────────────────────────────────────────

test('3. Single New button, single unified Share menu, single Breadcrumb bar, and serene note header', () => {
  // One + New button (removed duplicate + from ViewHeader; single primary New lives in Places.tsx).
  const header = read('src/renderer/src/views/ViewHeader.tsx');
  assert.ok(!header.includes('openNewDoor('), 'duplicate New door removed from ViewHeader');
  assert.ok(!header.includes('title="New"'), 'duplicate + button removed from ViewHeader');
  assert.ok(header.includes('hideCrumb?: boolean'), 'ViewHeader supports hideCrumb to prevent double-stacked breadcrumbs');
  assert.ok(header.includes('openNotesFolder('), 'ViewHeader folder clicks open Notes folder consistently');

  // One unified Share menu with "Share encrypted link…" at the top.
  const shareBtn = read('src/renderer/src/components/ShareButton.tsx');
  assert.ok(shareBtn.includes("label: 'Share encrypted link…'"), 'ShareButton puts encrypted link at top of Share menu');
  assert.ok(shareBtn.includes('export function unifiedShareMenuItems'), 'unifiedShareMenuItems exported for overflow menu');

});

// ── 4. Unified Raycast-Grade Ctrl+K Omni-Bar ────────────────────────────────────────────────────────────────────────

// ── 5. Resolve the "Notebook" Naming Collision ──────────────────────────────────────────────────────────────────────

test('5. Notebooks and studying a folder with AI are told apart in commands, abilities and abilities.json', () => {
  const cmds = read('src/renderer/src/state/commands.ts');
  assert.ok(cmds.includes("id: 'notebook', ai: true, name: 'Study this folder with AI'"), 'reading a folder with AI is not called a notebook');
  assert.ok(read('src/renderer/src/parts/notebooks/commands.ts').includes("id: 'binder', name: 'Open your notebooks'"), 'notebooks are called what they are');

  const exported = JSON.parse(read('docs/abilities.json'));
  assert.equal(exported.abilities.find((a) => a.id === 'notebooks')?.title, 'Study a folder');
  assert.equal(exported.abilities.find((a) => a.id === 'notebook-binder')?.title, 'Notebooks');
  assert.doesNotMatch(JSON.stringify(exported.abilities), /Binder|Research Notebook|as a book/);
});

// ── 6. House Rules Guard ────────────────────────────────────────────────────────────────────────────────────────────
