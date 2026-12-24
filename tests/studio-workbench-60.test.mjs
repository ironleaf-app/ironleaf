// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/studio-workbench-60.test.mjs
// Ironleaf 6.0 Studio Workbench end-to-end structural and design-system guard:
//   1. Far-left 46px Look-tinted Activity Rail (StudioRail) wired in App.tsx (hidden on frameless/popout)
//   2. Contextual Navigator (Places | Sections | Files) with live colour-tabbed Sections & Pages panel
//   3. Browser-style Multi-Tabs ON by default with 1-click Split pane and Right Inspector toggle
//   4. 4-Tab Modern Command Ribbon (Write | Insert | Draw | AI & view) with live inline stylus ink wiring
//   5. Dynamic Look-driven Studio chrome tokens across Light & Dark (zero hardcoded green or dead vars)

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

test('1. Far-left StudioRail is mounted in App.tsx and exposes core spaces & Settings', () => {
  const app = read('src/renderer/src/App.tsx');
  assert.ok(app.includes("import { StudioRail } from './panels/StudioRail';"), 'App imports StudioRail');
  assert.ok(app.includes('{!noLeft && <StudioRail />}'), 'App mounts StudioRail for normal desktop windows');

  const rail = read('src/renderer/src/panels/StudioRail.tsx');
  for (const label of ['Notebooks and sections', 'File tree', 'Inbox', 'Projects', 'Tasks', 'Research Notebook', 'Graph', 'Sticky notes', 'Settings']) {
    assert.ok(rail.includes(label), `StudioRail includes ${label}`);
  }
  assert.ok(rail.includes('openStudioSections()'), 'StudioRail opens Sections mode directly');
  assert.ok(rail.includes('openStudioTree()'), 'StudioRail opens File tree mode directly');
});

test('2. Contextual Navigator has Places | Sections | Files switcher and live .section.json panel', () => {
  const side = read('src/renderer/src/panels/Sidebars.tsx');
  assert.ok(side.includes('export function StudioNavSwitch'), 'StudioNavSwitch exported');
  assert.ok(side.includes('<StudioSectionsPanel />'), 'StudioSectionsPanel rendered in Sections mode');
  assert.ok(side.includes('<FileExplorer />'), 'FileExplorer rendered in Files tree mode');
  assert.ok(side.includes('rside-jump-bar'), 'Right Inspector includes Outline / Graph / Links quick-jump strip');

  const sec = read('src/renderer/src/panels/StudioSectionsPanel.tsx');
  assert.ok(sec.includes('buildBinderTree(') && sec.includes('listSectionMeta'), 'Sections panel reads real .section.json colours & order');
  assert.ok(sec.includes('writeSectionMeta'), 'Sections panel persists colour changes to .section.json');
  assert.ok(sec.includes('bn-col-${sec.color}'), 'Section tabs apply binder colour accents');
});

test('3. Multi-tabs are on by default with 1-click Split and Right Inspector controls in TabStrip', () => {
  const prefs = read('src/shared/prefs.ts');
  assert.ok(prefs.includes('showTabs: true,'), 'showTabs defaults to true in Studio 6.0');
  assert.ok(prefs.includes('if (!prefs.tabsChosen) prefs.showTabs = DEFAULT_PREFS.showTabs;'), 'respects explicit tabsChosen preference');

  const ws = read('src/renderer/src/views/Workspace.tsx');
  assert.ok(ws.includes('data-action="split-right"') && ws.includes("W.split(W.activate(w, group.id), group.id, 'row')"), '1-click Split button in TabStrip');
  assert.ok(ws.includes('tab-strip-show-left') && ws.includes("toggleSide('left')"), 'top-left Navigator toggle in TabStrip');
  assert.ok(ws.includes('tab-side-toggle') && ws.includes("showSide('right')"), 'top-right Inspector toggle in TabStrip');
});

test('4. 4-Tab StudioRibbon (Write | Insert | Draw | AI & view) wires live inline ink into sketchBlock', () => {
  const ribbon = read('src/renderer/src/views/note/StudioRibbon.tsx');
  for (const tab of ['Write', 'Insert', 'Draw', 'AI &amp; view']) {
    assert.ok(ribbon.includes(tab), `StudioRibbon renders ${tab} tab`);
  }
  assert.ok(ribbon.includes('layOutInColumns(') && ribbon.includes('makeSyncedBlock('), 'Insert tab exposes Columns and Synced block');
  assert.ok(ribbon.includes('insertInlineSketch(') && ribbon.includes('dispatchInlineSketchCmd('), 'Draw tab drives live inline stylus ink');
  assert.ok(ribbon.includes('Research Notebook') && ribbon.includes('Ink to Markdown'), 'AI & Draw tools wired');

  const sketch = read('src/renderer/src/editor/sketchBlock.ts');
  assert.ok(sketch.includes('export function dispatchInlineSketchCmd') && sketch.includes('export async function insertInlineSketch'), 'sketchBlock exports live inline ink helpers');

  const noteView = read('src/renderer/src/views/NoteView.tsx');
  assert.ok(noteView.includes('<StudioRibbon'), 'NoteView mounts StudioRibbon');
});

test('5. Dynamic Look-driven Studio chrome tokens are all defined with zero missing references', () => {
  const palettes = read('src/renderer/src/styles/palettes.css');
  const e2030 = read('src/renderer/src/styles/enterprise-2030.css');

  const defs = new Set([...palettes.matchAll(/(--(?:e2030|studio)-[\w-]+)\s*:/g)].map((m) => m[1]));
  const uses = new Set([...e2030.matchAll(/var\((--(?:e2030|studio)-[\w-]+)/g)].map((m) => m[1]));
  const missing = [...uses].filter((u) => !defs.has(u));
  assert.deepEqual(missing, [], `Undefined studio/e2030 tokens: ${missing.join(', ')}`);

  assert.ok(palettes.includes('--studio-rail-bg:') && palettes.includes('--studio-shell-bg:') && palettes.includes('--studio-ribbon-bg:'), 'core Studio Workbench chrome tokens defined');
  assert.equal(/\b(obsidian|notion|onenote)\b/i.test(read('src/renderer/src/panels/StudioRail.tsx') + read('src/renderer/src/panels/StudioSectionsPanel.tsx') + read('src/renderer/src/views/note/StudioRibbon.tsx')), false, 'clean-room: zero competitor names');
});
