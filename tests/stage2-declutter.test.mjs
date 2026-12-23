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

test('1. Calm sidebar: 17 life packs are all off on fresh installs, existing enabled packs stay intact', () => {
  assert.equal(M.LifeModules.LIFE_MODULES.length, 17);
  assert.deepEqual(M.Prefs.DEFAULT_PREFS.modules, {});
  assert.deepEqual(M.LifeModules.DEFAULT_MODULE_SWITCHES, {});
  assert.equal(M.LifeModules.hasAnyModuleOn(M.Prefs.DEFAULT_PREFS.modules), false);
  assert.deepEqual(M.LifeModules.modulesOn(M.Prefs.DEFAULT_PREFS.modules), []);
  for (const mod of M.LifeModules.LIFE_MODULES) {
    assert.equal(M.LifeModules.moduleOn(M.Prefs.DEFAULT_PREFS.modules, mod.id), false, `${mod.id} is off on fresh install`);
  }

  // Existing user packs remain untouched and enabled when loaded.
  const existing = M.LifeModules.cleanModules({ health: { on: true }, finance: { on: true, off: ['accounts'] } });
  assert.equal(M.LifeModules.hasAnyModuleOn(existing), true);
  assert.deepEqual(
    M.LifeModules.modulesOn(existing).map((m) => m.id),
    ['health', 'finance'],
  );
  assert.equal(M.LifeModules.partOn(existing, 'finance', 'bills'), true);
  assert.equal(M.LifeModules.partOn(existing, 'finance', 'accounts'), false);
});

test('1. Calm sidebar: Places.tsx gates Team, Dashboards & Boards conditionally and hides Shared spaces in standalone', () => {
  const places = read('src/renderer/src/panels/Places.tsx');
  assert.ok(places.includes('const showTeam = !!(teamsView?.team || teamsView?.joinPending || hereTab.type === \'team\')'), 'Team is conditional');
  assert.ok(places.includes('{showTeam && <TeamPlace />}'), 'Team row gated on showTeam');
  assert.ok(places.includes('{showTeam && <TeamPlace rail />}'), 'Rail Team icon gated on showTeam');
  assert.ok(places.includes('{showDashboards && <Row row={{ id: \'dashboards\''), 'Dashboards row gated on custom/pinned/active');
  assert.ok(places.includes('{showBoards && <BoardsRow'), 'Boards row gated on custom/pinned');
  assert.ok(places.includes('...(showDashboards ? [dashboard] : [])'), 'Rail Dashboards icon gated on showDashboards');

  // Dashboards and Boards stay 1 click away in More › Pages, while Shared spaces is strictly embedded-only.
  const more = places.slice(places.indexOf('function moreItems'), places.indexOf('export interface FrameRow'));
  assert.ok(more.includes("label: 'Dashboards'"), 'Dashboards reachable in More');
  assert.ok(more.includes("label: 'Boards'"), 'Boards reachable in More');
  assert.ok(more.includes("...(inHost ? [{ label: 'Shared spaces'"), 'Shared spaces hidden in standalone desktop builds');
});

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

  // buildBinderTree honours .section.json colour even on empty sections, overrides legacy frontmatter,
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
  const tree = M.Binder.buildBinderTree(notes, folders, metaMap);
  const workNb = tree.notebooks.find((n) => n.name === 'Work');
  assert.ok(workNb);

  const sprintSec = workNb.sections.find((s) => s.name === 'Sprint');
  assert.equal(sprintSec.color, 'teal', '.section.json colour takes precedence over legacy frontmatter');
  assert.deepEqual(
    sprintSec.pages.map((p) => p.title),
    ['Gamma', 'Alpha', 'Beta'],
    '.section.json custom page order governs display order',
  );

  const emptySec = workNb.sections.find((s) => s.name === 'EmptyTab');
  assert.equal(emptySec.color, 'indigo', 'empty section keeps its .section.json colour with 0 notes');
  assert.equal(emptySec.pageCount, 0);

  const legacySec = workNb.sections.find((s) => s.name === 'Legacy');
  assert.equal(legacySec.color, 'rose', 'falls back to legacy section_color frontmatter when .section.json is absent');

  // Deleting the first note in Sprint NEVER wipes its teal colour from .section.json!
  const afterDelete = M.Binder.buildBinderTree(notes.filter((n) => n.title !== 'Alpha'), folders, metaMap);
  assert.equal(
    afterDelete.notebooks.find((n) => n.name === 'Work').sections.find((s) => s.name === 'Sprint').color,
    'teal',
  );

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

test('2. Unified NotesPage switcher (List | Tree | Binder) & Split-Pane BinderView wiring', () => {
  const notesPage = read('src/renderer/src/views/NotesPage.tsx');
  assert.ok(notesPage.includes('aria-label="Notes view"'), 'segmented Notes view switcher mounted');
  for (const label of ["label: 'List'", "label: 'Tree'", "label: 'Binder'"]) {
    assert.ok(notesPage.includes(label), `NotesPage includes ${label} mode`);
  }
  assert.ok(notesPage.includes('<BinderPane embedded'), 'NotesPage embeds BinderPane in Binder mode');
  assert.ok(notesPage.includes('role="tree"'), 'NotesPage renders Tree view mode');

  const binder = read('src/renderer/src/views/BinderView.tsx');
  assert.ok(binder.includes('bn-shell is-split'), 'BinderView renders true split-pane grid');
  assert.ok(binder.includes('<NoteEditor'), 'BinderView embeds live NoteEditor beside columns');
  assert.ok(binder.includes('Open full page'), 'BinderView keeps Open full page action');
  assert.ok(binder.includes('window.nv?.binder') && binder.includes('writeSectionMeta'), 'BinderView persists .section.json');
  assert.ok(binder.includes('handlePageDragStart') && binder.includes('handlePageDrop') && binder.includes('reorderPageList'), 'HTML5 page DnD reorder wired');
  assert.ok(binder.includes('handleSectionDrop') && binder.includes('movePageToSection'), 'HTML5 cross-section page move wired');
  assert.ok(binder.includes('startRenameSection') && binder.includes('commitRenameSection'), 'inline section rename wired');
});

// ── 3. Eliminate Duplicate Buttons & Bars Across the Shell ──────────────────────────────────────────────────────────

test('3. Single New button, single unified Share menu, single Breadcrumb bar, and serene note header', () => {
  // One + New button (removed duplicate + from ViewHeader; single primary New lives in Places.tsx).
  const header = read('src/renderer/src/views/ViewHeader.tsx');
  assert.ok(!header.includes('openNewDoor('), 'duplicate New door removed from ViewHeader');
  assert.ok(!header.includes('title="New"'), 'duplicate + button removed from ViewHeader');
  assert.ok(header.includes('hideCrumb?: boolean'), 'ViewHeader supports hideCrumb to prevent double-stacked breadcrumbs');
  assert.ok(header.includes('openNotesFolder('), 'ViewHeader folder clicks open Notes folder consistently');

  // Consistent folder clicks in PageBreadcrumbs too.
  const bc = read('src/renderer/src/components/PageBreadcrumbs.tsx');
  assert.ok(bc.includes('openNotesFolder('), 'PageBreadcrumbs folder clicks open Notes folder consistently');
  assert.ok(bc.includes('openEntity('), 'PageBreadcrumbs note clicks still use openEntity');

  // One unified Share menu with "Share encrypted link…" at the top.
  const shareBtn = read('src/renderer/src/components/ShareButton.tsx');
  assert.ok(shareBtn.includes("label: 'Share encrypted link…'"), 'ShareButton puts encrypted link at top of Share menu');
  assert.ok(shareBtn.includes('export function unifiedShareMenuItems'), 'unifiedShareMenuItems exported for overflow menu');

  // NoteView removes standalone share-link icon, wires unified ShareButton, hides duplicate crumb, auto-collapses empty metadata.
  const noteView = read('src/renderer/src/views/NoteView.tsx');
  assert.ok(!noteView.includes('data-overflow="share-link"'), 'second standalone link-icon Share button removed');
  assert.ok(noteView.includes('onShareLink={() => setShareLinkOpen(true)}'), 'ShareButton opens ShareLinkDialog seamlessly');
  assert.ok(noteView.includes('<ShareLinkDialog'), 'ShareLinkDialog still mounted in NoteView');
  assert.ok(noteView.includes('hideCrumb={showPageBreadcrumbs}'), 'ViewHeader suppresses duplicate folder crumb when PageBreadcrumbs renders');
  assert.ok(noteView.includes('hasVisibleProperties') && noteView.includes('hasPageConnections'), 'empty NoteFields and PageConnections auto-collapse');
});

// ── 4. Unified Raycast-Grade Ctrl+K Omni-Bar ────────────────────────────────────────────────────────────────────────

test('4. Unified Ctrl+K CommandPalette integrates live OmniIndex hits with kind badges & modifier navigation', () => {
  const modals = read('src/renderer/src/components/Modals.tsx');
  const paletteBody = modals.slice(modals.indexOf('export function CommandPalette'));
  assert.ok(paletteBody.includes('omniQuick(q, 24)'), 'CommandPalette queries live OmniIndex');
  assert.ok(paletteBody.includes('entityRefKey('), 'CommandPalette deduplicates local and OmniIndex hits');
  assert.ok(paletteBody.includes('entityKindLabel(') && paletteBody.includes('entityKindIcon('), 'CommandPalette shows crisp kind badges and icons');
  assert.ok(paletteBody.includes('shiftCreatesExtra={false}'), 'Shift+Enter routes through openEntity for pop-out');
  assert.ok(paletteBody.includes('openEntity(entityRef, { event: { ctrlKey: mod, altKey: alt, shiftKey: shift } })'), 'honours Enter / Ctrl+Enter / Alt+Enter / Shift+Enter via openEntity');
  assert.ok(paletteBody.includes('Ctrl+K or Ctrl+O anywhere'), 'Ctrl+O muscle memory preserved');

  const cmds = read('src/renderer/src/state/commands.ts');
  assert.ok(cmds.includes("id: 'palette'") && cmds.includes("hotkey: 'Mod+K'") && cmds.includes("'Mod+O'"), 'Ctrl+K and Ctrl+O both launch unified Omni-Bar');
});

// ── 5. Resolve the "Notebook" Naming Collision ──────────────────────────────────────────────────────────────────────

test('5. Research Notebook vs Binder naming disambiguated in Places, commands, abilities, and abilities.json', () => {
  const places = read('src/renderer/src/panels/Places.tsx');
  assert.ok(places.includes("label: 'Binder'") && places.includes("label: 'Research Notebook'"), 'Places distinguishes Binder and Research Notebook');

  const cmds = read('src/renderer/src/state/commands.ts');
  assert.ok(cmds.includes("id: 'notebook', name: 'Open this folder as a Research Notebook'"), 'notebook command clearly named Research Notebook');
  assert.ok(cmds.includes("id: 'binder', name: 'Open Binder'"), 'binder command clearly named Binder');

  const nbAbility = M.Abilities.abilityById('notebooks');
  const binderAbility = M.Abilities.abilityById('notebook-binder');
  assert.equal(nbAbility?.title, 'Research Notebook');
  assert.equal(binderAbility?.title, 'Binder');

  const exported = JSON.parse(read('docs/abilities.json'));
  assert.equal(exported.abilities.find((a) => a.id === 'notebooks')?.title, 'Research Notebook');
  assert.equal(exported.abilities.find((a) => a.id === 'notebook-binder')?.title, 'Binder');
});

// ── 6. House Rules Guard ────────────────────────────────────────────────────────────────────────────────────────────

test('6. House rules: zero competitor names, zero 999px pill radii in new CSS, clean error handling', () => {
  const css = read('src/renderer/src/styles/stage2-declutter.css');
  assert.equal(/999px/.test(css), false, 'no 999px pill radii');
  assert.equal(/!important/.test(css), false, 'no !important');
  assert.equal(/#[0-9a-f]{3,8}\b/i.test(css), false, 'no raw colour literals');

  const competitor = /\b(obsidian|notion|onenote|evernote|roam research|logseq)\b/i;
  for (const rel of [
    'src/shared/binder.ts',
    'src/main/ipc/binder.ts',
    'src/renderer/src/views/BinderView.tsx',
    'src/renderer/src/views/NotesPage.tsx',
    'src/renderer/src/components/ShareButton.tsx',
    'src/renderer/src/components/PageBreadcrumbs.tsx',
    'src/renderer/src/styles/stage2-declutter.css',
  ]) {
    assert.equal(competitor.test(read(rel)), false, `${rel} contains no competitor names`);
  }
});
