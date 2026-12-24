// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/phase6-migrators-plugins-enterprise.test.mjs
// Verifies Pillars #5 & #6 for Ironleaf 5.2.0:
//   1. 1-Click Notion (.zip nested export & folder) and OneNote (.mht / .html / folder) & Markdown vault migrators.
//   2. Curated 8-plugin offline first-party Plugin Gallery (Plugin API v2 schema, real PluginManager sandbox run, IPC install/uninstall).
//   3. Native Capacitor 7 mobile bridge (browser-safe fallbacks, deep-link parser, Share Sheet, biometric resume gate, wake lock).
//   4. Enterprise Windows code-signing hooks, Flathub AppStream XML/YAML, WinGet 5.2.0 manifests, and CSS token guards.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';
import JSZip from 'jszip';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-phase6-'));
let M;

before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(
    entry,
    [
      `export * as MigrateShared from ${JSON.stringify(path.join(root, 'src/shared/migrate-apps.ts'))};`,
      `export * as MigrateMain from ${JSON.stringify(path.join(root, 'src/main/migrate-apps.ts'))};`,
      `export * as MigrateIpc from ${JSON.stringify(path.join(root, 'src/main/ipc/migrate-gallery.ts'))};`,
      `export * as Gallery from ${JSON.stringify(path.join(root, 'src/shared/plugin-gallery.ts'))};`,
      `export * as PluginsShared from ${JSON.stringify(path.join(root, 'src/shared/plugins.ts'))};`,
      `export * as PluginsMain from ${JSON.stringify(path.join(root, 'src/main/plugins.ts'))};`,
      `export * as Binder from ${JSON.stringify(path.join(root, 'src/shared/binder.ts'))};`,
      `export * as NativeBridge from ${JSON.stringify(path.join(root, 'phone/src/native-bridge.ts'))};`,
    ].join('\n'),
  );
  await build({
    input: entry,
    platform: 'node',
    external: ['jszip', 'yaml', /^node:/],
    output: { file: path.join(work, 'bundle.mjs'), format: 'esm' },
    logLevel: 'silent',
  });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  for (const dep of ['jszip', 'yaml']) {
    try {
      symlinkSync(path.join(root, 'node_modules', dep), path.join(work, 'node_modules', dep), 'junction');
    } catch {}
  }
  M = await import(pathToFileURL(path.join(work, 'bundle.mjs')).href);
}, { timeout: 120_000 });

after(() => rmSync(work, { recursive: true, force: true }));

// ── 1. Notion Nested .zip & Folder Zero-Loss Migrator ───────────────────────────────────────────────────────────

test('Notion migrator unwraps double-zipped exports, strips 32-hex IDs, converts CSV databases with subpage links, rewrites links/images, and deduplicates repeat imports', async () => {
  const { MigrateMain, MigrateShared } = M;

  assert.equal(MigrateShared.stripNotionId('Project Roadmap 8a9f1234567890abcdef1234567890ab.md'), 'Project Roadmap.md');
  assert.equal(MigrateShared.stripNotionId('Tasks 8a9f1234567890abcdef1234567890ab_all.csv'), 'Tasks.csv');
  assert.equal(MigrateShared.stripNotionId('Engineering 8a9f1234567890abcdef1234567890ab'), 'Engineering');

  // Build a realistic Notion double-zipped export: outer.zip -> Export-block.zip -> notes, CSV DB, row subpages, and image asset.
  const pngBytes = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex');
  const inner = new JSZip();
  inner.file(
    'Workspace 11112222333344445555666677778888/Project Roadmap 8a9f1234567890abcdef1234567890ab.md',
    [
      '# Project Roadmap',
      '',
      'See [Launch Plan](Engineering%20abcdef1234567890abcdef1234567890/Launch%20Plan%2099990000111122223333444455556666.md) and our [Task Board](Tasks%20aaaa1111bbbb2222cccc3333dddd4444.csv).',
      '',
      '![Architecture Diagram](Project%20Roadmap%208a9f1234567890abcdef1234567890ab/diagram.png)',
    ].join('\n'),
  );
  inner.file(
    'Workspace 11112222333344445555666677778888/Project Roadmap 8a9f1234567890abcdef1234567890ab/diagram.png',
    pngBytes,
  );
  inner.file(
    'Workspace 11112222333344445555666677778888/Engineering abcdef1234567890abcdef1234567890/Launch Plan 99990000111122223333444455556666.md',
    '# Launch Plan\n\nAll systems green.\n',
  );
  // Duplicate title collision inside same folder -> should safely become Launch Plan (2).md
  inner.file(
    'Workspace 11112222333344445555666677778888/Engineering abcdef1234567890abcdef1234567890/Launch Plan 12341234123412341234123412341234.md',
    '# Launch Plan (Alt)\n\nBackup checklist.\n',
  );
  // Paired Notion CSV (`Tasks <id>.csv` + `Tasks <id>_all.csv`) + row subpage inside `Tasks <id>/`
  const csvBody = [
    'Name,Status,Owner,Due Date,Tags',
    'Ship Migrator,In Progress,Alex,2026-12-30,"release, priority"',
    'Audit Plugins,Done,Jordan,2026-12-28,security',
  ].join('\n');
  inner.file('Workspace 11112222333344445555666677778888/Tasks aaaa1111bbbb2222cccc3333dddd4444.csv', 'Name,Status\nShip Migrator,In Progress\n');
  inner.file('Workspace 11112222333344445555666677778888/Tasks aaaa1111bbbb2222cccc3333dddd4444_all.csv', csvBody);
  inner.file(
    'Workspace 11112222333344445555666677778888/Tasks aaaa1111bbbb2222cccc3333dddd4444/Ship Migrator ffff1111eeee2222dddd3333cccc4444.md',
    '# Ship Migrator\n\nDetailed notes for the migrator task.\n',
  );

  const outer = new JSZip();
  outer.file('Export-12345678-Part-1.zip', await inner.generateAsync({ type: 'uint8array' }));
  const zipPath = path.join(work, 'Notion-Export.zip');
  writeFileSync(zipPath, await outer.generateAsync({ type: 'uint8array' }));

  const vaultRoot = mkdtempSync(path.join(work, 'vault-notion-'));

  // 1. Dry-run preview must not write anything to disk.
  const dryRun = await MigrateMain.previewAppMigration({
    kind: 'notion',
    sourcePath: zipPath,
    vaultRoot,
    targetFolder: 'Imported Notion',
  });
  assert.equal(dryRun.noteCount, 4);
  assert.equal(dryRun.databaseCount, 1);
  assert.equal(dryRun.attachmentCount, 1);
  assert.ok(dryRun.rewrittenLinks >= 3, `expected >=3 rewritten links, got ${dryRun.rewrittenLinks}`);
  assert.equal(dryRun.renamedCollisions, 1);
  assert.equal(existsSync(path.join(vaultRoot, 'Imported Notion')), false, 'dry-run must not write files');

  // 2. Real import writes clean UUID-free paths, CSV table with frontmatter & row subpage link, and rewritten image/note links.
  const firstRun = await MigrateMain.runAppMigration({
    kind: 'notion',
    sourcePath: zipPath,
    vaultRoot,
    targetFolder: 'Imported Notion',
  });
  assert.equal(firstRun.importedPaths.length, 5);
  assert.equal(firstRun.createdAttachments.length, 1);

  const roadmapPath = path.join(vaultRoot, 'Imported Notion', 'Project Roadmap.md');
  assert.ok(existsSync(roadmapPath));
  const roadmapText = readFileSync(roadmapPath, 'utf8');
  // UUID-accurate link resolution: 9999... landed as `Launch Plan (2).md` after 1234... took `Launch Plan.md`
  const launchLinkMatch = /\[Launch Plan\]\(([^)]+)\)/.exec(roadmapText);
  assert.ok(launchLinkMatch, `rewritten note link present: ${roadmapText}`);
  const linkedFile = path.join(vaultRoot, 'Imported Notion', decodeURIComponent(launchLinkMatch[1]));
  assert.ok(existsSync(linkedFile), `linked Launch Plan target exists: ${linkedFile}`);
  assert.ok(readFileSync(linkedFile, 'utf8').includes('All systems green.'), 'UUID link points to exact disambiguated note');
  assert.ok(roadmapText.includes('[Task Board](Tasks.md)'), `rewritten database link: ${roadmapText}`);
  assert.ok(roadmapText.includes('![Architecture Diagram](Project%20Roadmap/diagram.png)'), `rewritten image link: ${roadmapText}`);
  assert.ok(existsSync(path.join(vaultRoot, 'Imported Notion', 'Project Roadmap', 'diagram.png')));
  assert.ok(existsSync(path.join(vaultRoot, 'Imported Notion', 'Engineering', 'Launch Plan.md')));
  assert.ok(existsSync(path.join(vaultRoot, 'Imported Notion', 'Engineering', 'Launch Plan (2).md')));

  const tasksDbText = readFileSync(path.join(vaultRoot, 'Imported Notion', 'Tasks.md'), 'utf8');
  assert.match(tasksDbText, /^---\ntitle: Tasks\ntype: database\nsource: notion\nrows: 2/m);
  assert.match(tasksDbText, /statuses: \["In Progress", Done\]|statuses: \[In Progress, Done\]/);
  assert.match(tasksDbText, /owners: \[Alex, Jordan\]/);
  assert.match(tasksDbText, /tags: \[release, priority, security\]/);
  assert.ok(tasksDbText.includes('[Ship Migrator](Tasks/Ship%20Migrator.md)'), `row subpage linked: ${tasksDbText}`);

  // 3. Running the exact same Notion import twice into the same folder deduplicates with zero duplicate files!
  const secondRun = await MigrateMain.runAppMigration({
    kind: 'notion',
    sourcePath: zipPath,
    vaultRoot,
    targetFolder: 'Imported Notion',
  });
  assert.equal(secondRun.importedPaths.length, 0);
  assert.equal(secondRun.createdAttachments.length, 0);
  assert.equal(secondRun.duplicateSkipped, 6);
});

// ── 2. OneNote MHTML / HTML Migrator + Binder `.section.json` Tabs ─────────────────────────────────────────────

test('OneNote migrator decodes MHTML multipart archives, extracts base64 images into Attachments, converts checklists/tables/callouts, and creates Binder .section.json tabs', async () => {
  const { Binder, MigrateMain } = M;

  const oneNoteFolder = mkdtempSync(path.join(work, 'onenote-src-'));
  mkdirSync(path.join(oneNoteFolder, 'Product Specs'), { recursive: true });
  mkdirSync(path.join(oneNoteFolder, 'Client Notes'), { recursive: true });

  const pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const mhtContent = [
    'MIME-Version: 1.0',
    'Content-Type: multipart/related; type="text/html"; boundary="----=_NextPart_01"',
    '',
    '------=_NextPart_01',
    'Content-Type: text/html; charset="utf-8"',
    'Content-Transfer-Encoding: quoted-printable',
    'Content-Location: file:///C:/notebook/architecture.htm',
    '',
    '<html><head><title>Architecture Overview</title></head><body>',
    '<h1>Architecture Overview</h1>',
    '<p>This covers <strong>offline</strong> sync and <em>Binder</em> tabs=E2=80=99 layout.</p>',
    '<div data-tag="important"><p>All notes remain plain Markdown.</p></div>',
    '<p data-tag="to-do">Verify encryption key rotation</p>',
    '<p data-tag="to-do:completed">Ship desktop release</p>',
    '<table><tr><th>Component</th><th>State</th></tr><tr><td>Binder</td><td>Ready</td></tr></table>',
    '<p><img src="cid:diagram01@onenote" alt="Sync Flow" /></p>',
    '</body></html>',
    '',
    '------=_NextPart_01',
    'Content-Type: image/png',
    'Content-Transfer-Encoding: base64',
    'Content-ID: <diagram01@onenote>',
    'Content-Location: file:///C:/notebook/sync-flow.png',
    '',
    pngBase64,
    '------=_NextPart_01--',
  ].join('\r\n');

  writeFileSync(path.join(oneNoteFolder, 'Product Specs', 'Architecture.mht'), mhtContent, 'utf8');
  writeFileSync(
    path.join(oneNoteFolder, 'Client Notes', 'Kickoff.html'),
    '<html><head><title>Client Kickoff</title></head><body><h1>Client Kickoff</h1><ul><li><input type="checkbox" checked /> Confirm scope</li><li><input type="checkbox" /> Send timeline</li></ul></body></html>',
    'utf8',
  );

  const vaultRoot = mkdtempSync(path.join(work, 'vault-onenote-'));
  const result = await MigrateMain.runAppMigration({
    kind: 'onenote',
    sourcePath: oneNoteFolder,
    vaultRoot,
    targetFolder: 'Work Notebook',
  });

  assert.equal(result.noteCount, 2);
  assert.equal(result.sectionCount, 2);
  assert.equal(result.attachmentCount, 1);
  assert.equal(result.createdSections.length, 2);

  // Verify MHTML HTML -> Markdown conversion + extracted base64 PNG in Attachments/
  const archNote = readFileSync(path.join(vaultRoot, 'Work Notebook', 'Product Specs', 'Architecture Overview.md'), 'utf8');
  assert.match(archNote, /^# Architecture Overview/m);
  assert.ok(archNote.includes('**offline**'));
  assert.ok(archNote.includes('*Binder*'));
  assert.ok(archNote.includes('> [!important]'));
  assert.ok(archNote.includes('- [ ] Verify encryption key rotation'));
  assert.ok(archNote.includes('- [x] Ship desktop release'));
  assert.ok(archNote.includes('| Component | State |'));
  assert.ok(archNote.includes('![Sync Flow](Attachments/sync-flow.png)'), `image ref rewritten: ${archNote}`);
  assert.ok(existsSync(path.join(vaultRoot, 'Work Notebook', 'Product Specs', 'Attachments', 'sync-flow.png')));

  const kickoffNote = readFileSync(path.join(vaultRoot, 'Work Notebook', 'Client Notes', 'Client Kickoff.md'), 'utf8');
  assert.ok(kickoffNote.includes('- [x] Confirm scope'));
  assert.ok(kickoffNote.includes('- [ ] Send timeline'));

  // Verify Binder `.section.json` metadata files are valid and load into `buildBinderTree` with distinct colours!
  const specMeta = Binder.parseSectionMeta(readFileSync(path.join(vaultRoot, 'Work Notebook', 'Product Specs', '.section.json'), 'utf8'));
  const clientMeta = Binder.parseSectionMeta(readFileSync(path.join(vaultRoot, 'Work Notebook', 'Client Notes', '.section.json'), 'utf8'));
  assert.ok(specMeta?.color && clientMeta?.color);
  assert.notEqual(specMeta.color, clientMeta.color, 'adjacent OneNote sections receive distinct Binder colours');

  const tree = Binder.buildBinderTree(
    [
      { path: 'Work Notebook/Product Specs/Architecture Overview.md', title: 'Architecture Overview' },
      { path: 'Work Notebook/Client Notes/Client Kickoff.md', title: 'Client Kickoff' },
    ],
    ['Work Notebook/Product Specs', 'Work Notebook/Client Notes'],
    {
      'Work Notebook/Product Specs': specMeta,
      'Work Notebook/Client Notes': clientMeta,
    },
  );
  assert.equal(tree.notebooks.length, 1);
  assert.equal(tree.notebooks[0].sections.length, 2);
});

// ── 3. Curated 8-Plugin Offline Gallery: Schema, Syntax, Sandbox Execution & IPC Round-Trip ────────────────────

test('All 8 Plugin Gallery entries pass Plugin API v2 validation, execute inside PluginManager sandbox, and support install/uninstall IPC round-trip', async () => {
  const { Gallery, MigrateIpc, PluginsMain, PluginsShared } = M;

  assert.equal(Gallery.PLUGIN_GALLERY.length, 8, 'exactly 8 curated offline first-party plugins');
  const seenIds = new Set();

  for (const entry of Gallery.PLUGIN_GALLERY) {
    assert.ok(!seenIds.has(entry.id), `unique plugin id: ${entry.id}`);
    seenIds.add(entry.id);
    assert.equal(entry.offline, true);
    assert.equal(entry.manifest.apiVersion, 2);

    const parsed = PluginsShared.parsePluginManifest(entry.manifest);
    assert.equal(parsed.ok, true, `${entry.id} manifest valid: ${parsed.ok ? '' : parsed.error}`);

    // Verify plugin.js parses with zero syntax errors and never uses blocked `import(...)`.
    assert.doesNotThrow(() => new vm.Script(entry.script, { filename: `${entry.id}/plugin.js` }), `${entry.id} syntax valid`);
    assert.ok(!/\bimport\s*[(/<-]/.test(entry.script), `${entry.id} uses no import()`);
  }

  // Stand up a real temporary vault and real PluginManager to verify full install -> activate -> card -> command -> uninstall!
  const vaultRoot = mkdtempSync(path.join(work, 'vault-plugins-'));
  const dataDir = mkdtempSync(path.join(work, 'data-plugins-'));
  const trashDir = mkdtempSync(path.join(work, 'trash-plugins-'));

  const seedNotes = {
    'Focus log.md': '# Focus log\n\n- [2026-12-23 09:00] Completed focus session (25 min focus)\n',
    'Daily standup.md': '# Daily standup\n\n- [x] Finished review\n- [ ] Blocked on server key\n- [ ] Ship update\n',
    'Client time log.md': '# Client time log\n',
    'Meetings/Weekly sync.md': '# Weekly sync\n\n- [ ] Send summary to client\nAction: Book quarterly review\n',
    'Meeting follow-ups.md': '# Meeting follow-ups\n',
    'Tables.md': '# Tables\n\n| Name | Value |\n|---|---|\n| Alpha | 1 |\n| Longer name | 200 |\n',
    'Diagrams.md': '# Diagrams\n',
    'Compliance checklist.md': '# Compliance checklist\n',
  };
  for (const [rel, text] of Object.entries(seedNotes)) {
    const abs = path.join(vaultRoot, rel);
    mkdirSync(path.dirname(abs), { recursive: true });
    writeFileSync(abs, text, 'utf8');
  }

  const noteFiles = new Set(Object.keys(seedNotes));
  const manager = new PluginsMain.PluginManager({
    dataDir,
    vaultRoot: () => vaultRoot,
    listNotes: async () => [...noteFiles].sort(),
    readNote: async (rel) => readFileSync(path.join(vaultRoot, rel), 'utf8'),
    writeNote: async (rel, text) => writeFileSync(path.join(vaultRoot, rel), text, 'utf8'),
    existsNote: async (rel) => existsSync(path.join(vaultRoot, rel)),
    canWrite: async () => {},
    trashPath: async (abs) => {
      const dest = path.join(trashDir, `${path.basename(abs)}-${Date.now()}`);
      mkdirSync(trashDir, { recursive: true });
      rmSync(abs, { recursive: true, force: true });
      writeFileSync(dest, 'trashed');
    },
    send: () => {},
    log: () => {},
  });

  // Register modular IPC handlers and drive gallery:list / gallery:install / gallery:uninstall!
  const handlers = new Map();
  MigrateIpc.registerMigrateGalleryIpc(
    (ch, fn) => handlers.set(ch, fn),
    { vaultRoot: () => vaultRoot, plugins: manager },
  );

  const initialList = await handlers.get('gallery:list')();
  assert.equal(initialList.length, 8);
  assert.ok(initialList.every((p) => p.installed === false));

  // Install every single one of the 8 plugins and verify sandbox activation + Home cards + command execution!
  for (const entry of Gallery.PLUGIN_GALLERY) {
    const installed = await handlers.get('gallery:install')(entry.id);
    assert.equal(installed.ok, true);
    assert.equal(installed.plugin.installed, true);
    assert.equal(installed.plugin.enabled, true);

    const pluginDir = path.join(vaultRoot, '.neuralvault', 'plugins', entry.id);
    assert.ok(existsSync(path.join(pluginDir, 'plugin.json')));
    assert.ok(existsSync(path.join(pluginDir, 'plugin.js')));

    // Run first command of each plugin inside real PluginSandbox!
    const firstCmd = entry.manifest.commands[0].id;
    const cmdRes = await manager.runCommand(entry.id, firstCmd);
    assert.equal(cmdRes.ok, true, `${entry.id}.${firstCmd} ran cleanly: ${cmdRes.words}`);
  }

  // Verify all 8 Home cards render without crashing!
  const cards = await manager.cards();
  assert.equal(cards.length, 8);
  for (const c of cards) {
    assert.equal(c.failed, false, `card ${c.pluginId} rendered cleanly`);
  }

  // Verify table-formatter actually aligned Tables.md cleanly!
  const formattedTables = readFileSync(path.join(vaultRoot, 'Tables.md'), 'utf8');
  assert.ok(formattedTables.includes('| Alpha       | 1     |'), `table formatted: ${formattedTables}`);

  // Verify compliance-checklist inserted Australian BAS / ATO / PAYG items!
  const complianceText = readFileSync(path.join(vaultRoot, 'Compliance checklist.md'), 'utf8');
  assert.ok(complianceText.includes('BAS') && complianceText.includes('ATO') && complianceText.includes('PAYG'));

  // Uninstall round-trip removes plugin cleanly!
  const uninstalled = await handlers.get('gallery:uninstall')('focus-timer');
  assert.equal(uninstalled.ok, true);
  assert.equal(existsSync(path.join(vaultRoot, '.neuralvault', 'plugins', 'focus-timer')), false);
  const afterList = await handlers.get('gallery:list')();
  assert.equal(afterList.find((p) => p.id === 'focus-timer').installed, false);
  await manager.flush();
});

// ── 4. Native Capacitor 7 Mobile Bridge (Browser Fallback + Deep Links + Mock Native) ──────────────────────────

test('native-bridge provides safe browser PWA fallbacks, parses deep links & Share Sheet payloads, and wires Capacitor native hooks', async () => {
  const { NativeBridge } = M;

  // Browser PWA fallback (no window.Capacitor)
  const webWin = { location: { search: '' }, localStorage: new Map() };
  assert.equal(NativeBridge.isNativeApp(webWin), false);
  assert.equal(NativeBridge.getNativePlatform(webWin), 'web');
  assert.equal(await NativeBridge.isBiometricAvailable(webWin), false);
  assert.deepEqual(await NativeBridge.verifyBiometricUnlock('Unlock', webWin), { ok: true, mode: 'browser-bypass' });
  const webWake = await NativeBridge.acquireRecordingWakeLock({ win: webWin });
  assert.equal(webWake.mode, 'noop');
  await webWake.release();

  // Deep-link parser tests
  assert.deepEqual(
    NativeBridge.parseDeepLink('ironleaf://capture?title=Site%20Walk&text=Check%20roof%20bolts&url=https%3A%2F%2Fexample.com%2Fspec'),
    { kind: 'capture', title: 'Site Walk', text: 'Check roof bolts', url: 'https://example.com/spec' },
  );
  assert.deepEqual(
    NativeBridge.parseDeepLink('ironleaf://note/Projects/Harbour%20Plan.md'),
    { kind: 'note', path: 'Projects/Harbour Plan.md' },
  );
  assert.equal(NativeBridge.parseDeepLink('ironleaf://note/../../etc/passwd'), null, 'rejects path traversal');
  assert.deepEqual(NativeBridge.parseDeepLink('ironleaf://channel/ch-general'), { kind: 'channel', channelId: 'ch-general' });
  assert.deepEqual(NativeBridge.parseDeepLink('ironleaf://record?title=Standup'), { kind: 'record', title: 'Standup' });
  assert.deepEqual(NativeBridge.parseDeepLink('ironleaf://tasks'), { kind: 'tasks' });
  assert.equal(NativeBridge.parseDeepLink('javascript:alert(1)'), null, 'rejects non-ironleaf scheme');

  // Share Sheet normalization & Markdown formatting
  const share = NativeBridge.parseIncomingSharePayload({
    title: 'Quarterly Tax Update',
    description: 'Key dates for lodgement',
    url: 'https://example.com/tax',
    additionalItems: [{ title: 'invoice.pdf', url: 'file:///tmp/invoice.pdf', type: 'application/pdf' }],
  });
  assert.ok(share);
  const formatted = NativeBridge.formatSharedInboxMarkdown(share);
  assert.equal(formatted.title, 'Quarterly Tax Update');
  assert.ok(formatted.body.includes('[Quarterly Tax Update](https://example.com/tax)'));
  assert.ok(formatted.body.includes('invoice.pdf'));

  // Mock Capacitor 7 iOS runtime: wake lock, biometric resume lock, and deep-link capture!
  let keepAwakeCalls = 0;
  let allowSleepCalls = 0;
  let stateCb = null;
  let biometricShouldFail = true;
  let lockedCount = 0;
  const captured = [];
  const storage = new Map([['il.phone.biometricLock', '1']]);

  const iosWin = {
    localStorage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
    Capacitor: {
      isNativePlatform: () => true,
      getPlatform: () => 'ios',
      Plugins: {
        KeepAwake: {
          keepAwake: async () => { keepAwakeCalls++; },
          allowSleep: async () => { allowSleepCalls++; },
        },
        NativeBiometric: {
          isAvailable: async () => ({ isAvailable: true }),
          verifyIdentity: async () => {
            if (biometricShouldFail) throw new Error('Face ID cancelled');
          },
        },
        App: {
          addListener: (name, cb) => {
            if (name === 'appStateChange') stateCb = cb;
            return { remove: () => {} };
          },
        },
      },
    },
  };

  assert.equal(NativeBridge.isNativeApp(iosWin), true);
  assert.equal(NativeBridge.getNativePlatform(iosWin), 'ios');
  const nativeWake = await NativeBridge.acquireRecordingWakeLock({ title: 'Board call', win: iosWin });
  assert.equal(nativeWake.mode, 'capacitor');
  assert.equal(keepAwakeCalls, 1);
  await nativeWake.release();
  assert.equal(allowSleepCalls, 1);

  let fakeNow = 1000;
  const bridge = NativeBridge.initNativeBridge({
    win: iosWin,
    idleGraceMs: 5000,
    now: () => fakeNow,
    controller: {
      s: { phase: 'open', readOnly: false, activeVault: { kind: 'personal' } },
      subscribe: () => () => {},
      captureNote: async (input) => {
        captured.push(input);
        return 'Inbox.md';
      },
      openChannel: async () => {},
      lock: async () => { lockedCount++; },
      say: () => {},
    },
  });

  await bridge.handleDeepLink('ironleaf://capture?text=Buy%20coffee');
  assert.equal(captured.length, 1);
  assert.equal(captured[0].body, 'Buy coffee');

  // Background -> wait > grace -> resume -> biometric denied -> locks vault!
  stateCb({ isActive: false });
  fakeNow += 10_000;
  stateCb({ isActive: true });
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(lockedCount, 1, 'denied biometric prompt locks open vault on resume');
  bridge.destroy();
});

// ── 5. Enterprise Packaging, Windows Signing Hooks & Strict CSS Token Guards ───────────────────────────────────

test('Flathub AppStream XML/YAML, WinGet manifests, Capacitor mobile config, Windows signing hooks, and CSS token guards are valid', () => {
  const pkgVersion = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version;
  // Flathub manifest & AppStream XML
  const flatYml = readFileSync(path.join(root, 'packaging/flathub/com.kaitiaki_it.Ironleaf.yml'), 'utf8');
  assert.ok(flatYml.includes('id: com.kaitiaki_it.Ironleaf'));
  assert.ok(flatYml.includes('org.electronjs.Electron2.BaseApp'));
  assert.ok(flatYml.includes(`Ironleaf-${pkgVersion}.AppImage`));

  const metainfo = readFileSync(path.join(root, 'packaging/flathub/com.kaitiaki_it.Ironleaf.metainfo.xml'), 'utf8');
  assert.ok(metainfo.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(metainfo.includes('<id>com.kaitiaki_it.Ironleaf</id>'));
  assert.ok(metainfo.includes('<project_license>AGPL-3.0-or-later</project_license>'));
  assert.ok(metainfo.includes('<metadata_license>CC0-1.0</metadata_license>'));
  assert.ok(metainfo.includes(`<release version="${pkgVersion}"`));
  assert.ok(metainfo.includes('<screenshots>'));
  assert.ok(metainfo.includes('<content_rating type="oars-1.1" />'));
  assert.ok(metainfo.includes('</component>'));

  // WinGet manifests
  const wingetBase = path.join(root, 'packaging/winget/manifests/k/KaitiakiIT/Ironleaf', pkgVersion);
  const wgVer = readFileSync(path.join(wingetBase, 'KaitiakiIT.Ironleaf.yaml'), 'utf8');
  const wgLoc = readFileSync(path.join(wingetBase, 'KaitiakiIT.Ironleaf.locale.en-AU.yaml'), 'utf8');
  const wgInst = readFileSync(path.join(wingetBase, 'KaitiakiIT.Ironleaf.installer.yaml'), 'utf8');
  assert.ok(wgVer.includes(`PackageVersion: ${pkgVersion}`));
  assert.ok(wgLoc.includes('License: AGPL-3.0-or-later'));
  assert.ok(wgInst.includes(`Ironleaf-Setup-${pkgVersion}.exe`));

  // Capacitor 7 mobile wrapper files
  const mobilePkg = JSON.parse(readFileSync(path.join(root, 'mobile/package.json'), 'utf8'));
  assert.ok(mobilePkg.dependencies['@capacitor/core'].startsWith('^7'));
  const capCfg = readFileSync(path.join(root, 'mobile/capacitor.config.ts'), 'utf8');
  assert.ok(capCfg.includes("webDir: '../phone/dist'"));
  const iosPlist = readFileSync(path.join(root, 'mobile/ios-info-additions.plist'), 'utf8');
  assert.ok(iosPlist.includes('UIBackgroundModes') && iosPlist.includes('<string>audio</string>') && iosPlist.includes('NSFaceIDUsageDescription'));
  const androidXml = readFileSync(path.join(root, 'mobile/android-manifest-additions.xml'), 'utf8');
  assert.ok(androidXml.includes('FOREGROUND_SERVICE_MICROPHONE') && androidXml.includes('USE_BIOMETRIC') && androidXml.includes('android.intent.action.SEND'));

  // Windows signing hooks syntax & env-gated guards
  for (const script of ['tools/pack-win.mjs', 'tools/release.mjs']) {
    const check = spawnSync(process.execPath, ['--check', path.join(root, script)], { encoding: 'utf8' });
    assert.equal(check.status, 0, `${script} passes node --check: ${check.stderr}`);
    const src = readFileSync(path.join(root, script), 'utf8');
    assert.ok(src.includes('AZURE_SIGNING_ENDPOINT') && src.includes('AZURE_SIGNING_ACCOUNT') && src.includes('AZURE_SIGNING_CERT_PROFILE'));
    assert.ok(src.includes('http://timestamp.acs.microsoft.com'));
    assert.ok(src.includes('WIN_CSC_LINK'));
  }

  // Strict CSS guard on phase6-migrator-gallery.css
  const css = readFileSync(path.join(root, 'src/renderer/src/styles/phase6-migrator-gallery.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(\s*[\d.]/.test(css), false, 'zero raw color literals');
  assert.equal(/\b(?:padding|margin|gap|row-gap|column-gap)(?:-[a-z-]+)?\s*:\s*[^;}]*(?<![\w.-])(?:\d*\.)?[1-9]\d*(?:\.\d+)?px\b/.test(css), false, 'zero raw px spacing');
  assert.equal(/box-shadow\s*:\s*(?!\s*(?:none|var\(--[\w-]+\)\s*;))/.test(css), false, 'zero raw box-shadows');
  assert.equal(/999px/i.test(css), false, 'zero 999px radii');
  assert.equal(/!important/i.test(css), false, 'zero !important');
});
