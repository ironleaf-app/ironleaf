// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/phase5-ergonomics-map-plugins.test.mjs
// Comprehensive verification of Phase 5C:
//   1. Stacked / sliding tabs & linked split-pane scrolling (state/workspace.ts, views/Workspace.tsx, phase5-ergonomics.css)
//   2. Offline coordinate map engine (shared/geo.ts) & interactive Map view (views/saved/Map.tsx)
//   3. Plugin API v2: multiple commands, typed per-vault settings with getSetting(key) inside isolated node:vm,
//      strictly sanitized declarative card blocks, SHA-256 hash pinning, and full Plugin API v1 compatibility.

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'rolldown';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-phase5c-'));
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

let W;
let G;
let P;

before(async () => {
  const wsEntry = path.join(work, 'ws-entry.ts');
  writeFileSync(wsEntry, `export * from ${JSON.stringify(path.join(root, 'src/renderer/src/state/workspace.ts'))};\n`);
  await build({
    input: wsEntry,
    platform: 'node',
    output: { file: path.join(work, 'workspace.mjs'), format: 'esm' },
    logLevel: 'silent',
  });
  W = await import(pathToFileURL(path.join(work, 'workspace.mjs')).href);

  const geoEntry = path.join(work, 'geo-entry.ts');
  writeFileSync(geoEntry, `export * from ${JSON.stringify(path.join(root, 'src/shared/geo.ts'))};\n`);
  await build({
    input: geoEntry,
    platform: 'node',
    output: { file: path.join(work, 'geo.mjs'), format: 'esm' },
    logLevel: 'silent',
  });
  G = await import(pathToFileURL(path.join(work, 'geo.mjs')).href);

  const plugEntry = path.join(work, 'plug-entry.ts');
  writeFileSync(
    plugEntry,
    [
      `export * from ${JSON.stringify(path.join(root, 'src/shared/plugins.ts'))};`,
      `export { PluginManager } from ${JSON.stringify(path.join(root, 'src/main/plugins.ts'))};`,
    ].join('\n'),
  );
  await build({
    input: plugEntry,
    platform: 'node',
    external: [/^node:/],
    output: { file: path.join(work, 'plugins.mjs'), format: 'esm' },
    logLevel: 'silent',
  });
  P = await import(pathToFileURL(path.join(work, 'plugins.mjs')).href);
}, { timeout: 120000 });

after(() => rmSync(work, { recursive: true, force: true }));

// ── 1. Stacked Tabs & Linked Split-Pane Scrolling ────────────────────────────────────────────────────────────────────

test('Workspace: stackedTabs & linkedScroll default off, toggle purely, and persist safely through restore/withoutPrivate', () => {
  const base = W.defaultWorkspace();
  assert.ok(!base.stackedTabs, 'stackedTabs defaults falsy');
  assert.ok(!base.linkedScroll, 'linkedScroll defaults falsy');

  // Referential no-op when setting to same effective value
  assert.equal(W.setStackedTabs(base, false), base);
  assert.equal(W.setLinkedScroll(base, false), base);

  // Pure toggle on/off
  const stacked = W.toggleStackedTabs(base);
  assert.notEqual(stacked, base);
  assert.equal(stacked.stackedTabs, true);
  assert.ok(!base.stackedTabs, 'original state unmutated');
  assert.equal(W.setStackedTabs(stacked, true), stacked);
  assert.equal(W.toggleStackedTabs(stacked).stackedTabs, false);

  const linked = W.toggleLinkedScroll(stacked);
  assert.equal(linked.stackedTabs, true);
  assert.equal(linked.linkedScroll, true);
  assert.equal(W.setLinkedScroll(linked, true), linked);
  assert.equal(W.setLinkedScroll(linked, false).linkedScroll, false);

  // withoutPrivate preserves flags while stripping private notes
  const withPriv = W.open(linked, { type: 'note', path: 'Private notes/Secret.md' }, 'current');
  const cleaned = W.withoutPrivate(withPriv);
  assert.equal(cleaned.stackedTabs, true);
  assert.equal(cleaned.linkedScroll, true);
  assert.equal(W.activeTab(cleaned).type, 'empty');

  // restore round-trips boolean true flags and ignores invalid/falsy values
  const restoredOn = W.restore(JSON.parse(JSON.stringify(cleaned)));
  assert.ok(restoredOn);
  assert.equal(restoredOn.stackedTabs, true);
  assert.equal(restoredOn.linkedScroll, true);

  const restoredBogus = W.restore({ ...JSON.parse(JSON.stringify(base)), stackedTabs: 'yes', linkedScroll: 1 });
  assert.ok(restoredBogus);
  assert.equal(restoredBogus.stackedTabs, undefined);
  assert.equal(restoredBogus.linkedScroll, undefined);
});

test('Workspace: linkedScrollTop computes proportional scroll positions and clamps safely', () => {
  assert.equal(W.linkedScrollTop(0, 1000, 500), 0);
  assert.equal(W.linkedScrollTop(500, 1000, 400), 200);
  assert.equal(W.linkedScrollTop(1000, 1000, 750), 750);
  assert.equal(W.linkedScrollTop(1500, 1000, 750), 750, 'clamps above 100%');
  assert.equal(W.linkedScrollTop(-20, 1000, 750), 0, 'clamps below 0%');
  assert.equal(W.linkedScrollTop(100, 0, 750), 0, 'guards zero source maxScroll');
  assert.equal(W.linkedScrollTop(100, 500, 0), 0, 'guards zero target maxScroll');
});

test('Workspace UI & CSS: stacked spines, linked-scroll anti-echo guard, and strict design-token CSS', () => {
  const wsx = read('src/renderer/src/views/Workspace.tsx');
  assert.ok(wsx.includes('W.toggleStackedTabs'), 'stacked tabs toggle wired');
  assert.ok(wsx.includes('W.toggleLinkedScroll'), 'linked scroll toggle wired');
  assert.ok(wsx.includes('data-action="toggle-stacked-tabs"'), 'tab bar stacked tabs button');
  assert.ok(wsx.includes('data-action="toggle-linked-scroll"'), 'tab bar linked scroll button');
  assert.ok(wsx.includes('nv-stack-deck') && wsx.includes('nv-stack-spine'), 'stacked sliding deck and vertical spines');
  assert.ok(wsx.includes('pane-body') && wsx.includes('mutedUntil') && wsx.includes('W.linkedScrollTop'), 'linked scroll mirrors .pane-body with anti-echo guard');

  const css = read('src/renderer/src/styles/phase5-ergonomics.css');
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(stripped.includes('writing-mode: vertical-rl'), 'vertical-rl sticky spine');
  assert.ok(stripped.includes('position: sticky'), 'sticky sliding sheets');
  assert.equal(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(\s*[\d.]/g.test(stripped), false, 'zero colour literals');
  assert.equal(/!important/g.test(stripped), false, 'zero !important');
  assert.equal(
    [...stripped.matchAll(/\b(?:padding|margin|gap|row-gap|column-gap)(?:-[a-z-]+)?\s*:\s*([^;}]*)/g)]
      .some((m) => /(?<![\w.-])(?:\d*\.)?[1-9]\d*(?:\.\d+)?px\b/.test(m[1])),
    false,
    'zero raw px spacing',
  );
  assert.equal(
    [...stripped.matchAll(/\bbox-shadow\s*:\s*([^;}]*)/g)]
      .some((m) => !/^\s*(?:none|var\(--[\w-]+\)\s*)$/.test(m[1])),
    false,
    'zero raw box-shadows',
  );
});

// ── 2. Offline Coordinate Map Engine & Map View ──────────────────────────────────────────────────────────────────────

test('Geo: parseCoords resolves numeric pairs, coordinate strings, Australian cities, and global capitals offline', () => {
  // Explicit numeric lat/lng & latitude/longitude
  const num = G.parseCoords({ lat: -37.8136, lng: 144.9631, place: 'Melbourne Office' });
  assert.deepEqual(num, { lat: -37.8136, lng: 144.9631, label: 'Melbourne Office', source: 'explicit' });

  const fullKeys = G.parseCoords({ latitude: '-33.8688', longitude: '151.2093' });
  assert.equal(fullKeys.lat, -33.8688);
  assert.equal(fullKeys.lng, 151.2093);
  assert.equal(fullKeys.source, 'explicit');

  // "lat, lng" strings in coords / location / place + cardinal format
  const coordStr = G.parseCoords({ coords: '-27.4698, 153.0251' });
  assert.equal(coordStr.lat, -27.4698);
  assert.equal(coordStr.lng, 153.0251);

  const cardinal = G.parseCoords({ location: '37.8136° S, 144.9631° E' });
  assert.ok(Math.abs(cardinal.lat - -37.8136) < 1e-4);
  assert.ok(Math.abs(cardinal.lng - 144.9631) < 1e-4);

  // Array & object formats
  assert.deepEqual(G.parseCoords({ coords: [-31.9505, 115.8605] }), { lat: -31.9505, lng: 115.8605, source: 'explicit' });
  assert.equal(G.parseCoords({ lat: 95, lng: 200 }), null, 'rejects out-of-range coordinates');

  // Built-in offline lookup for all 16 major Australian cities/regions
  const aussieCities = [
    'Sydney', 'Melbourne', 'Brisbane', 'Perth', 'Adelaide', 'Canberra', 'Hobart', 'Darwin',
    'Gold Coast', 'Newcastle', 'Geelong', 'Cairns', 'Townsville', 'Wollongong', 'Alice Springs', 'Byron Bay',
  ];
  for (const city of aussieCities) {
    const pt = G.parseCoords({ place: city });
    assert.ok(pt, `resolves Australian city: ${city}`);
    assert.equal(pt.source, 'lookup');
    assert.ok(pt.lat < -10 && pt.lat > -45, `${city} lat in Australia`);
    assert.ok(pt.lng > 110 && pt.lng < 156, `${city} lng in Australia`);
  }

  // Wikilinks, full addresses, custom placeProp, and global capitals
  assert.equal(G.parseCoords({ place: '[[Melbourne]]' }).label, 'Melbourne');
  assert.equal(G.parseCoords({ venue: '42 Collins St, Melbourne, Victoria' }, 'venue').label, 'Melbourne');
  assert.equal(G.parseCoords({ place: 'Tokyo' }).label, 'Tokyo');
  assert.equal(G.parseCoords({ place: 'London' }).label, 'London');
  assert.equal(G.parseCoords({ place: 'Unknown Nowhereville' }), null);
});

test('Geo: haversineKm, fitGeoBounds, projectEquirectangular, clustering, and filterNearPoint', () => {
  const sydney = G.parseCoords({ place: 'Sydney' });
  const melbourne = G.parseCoords({ place: 'Melbourne' });
  const geelong = G.parseCoords({ place: 'Geelong' });
  const perth = G.parseCoords({ place: 'Perth' });
  const london = G.parseCoords({ place: 'London' });

  assert.equal(G.haversineKm(sydney, sydney), 0);
  const sydMel = G.haversineKm(sydney, melbourne);
  assert.ok(sydMel > 700 && sydMel < 730, `Sydney-Melbourne ~713 km, got ${sydMel}`);
  const melGee = G.haversineKm(melbourne, geelong);
  assert.ok(melGee > 55 && melGee < 80, `Melbourne-Geelong ~65 km, got ${melGee}`);
  const sydLon = G.haversineKm(sydney, london);
  assert.ok(sydLon > 16900 && sydLon < 17100, `Sydney-London ~16993 km, got ${sydLon}`);

  // fitGeoBounds + projection monotonicity (north = smaller y, east = larger x)
  const bounds = G.fitGeoBounds([sydney, melbourne, perth]);
  assert.ok(bounds.minLat < melbourne.lat && bounds.maxLat > perth.lat);
  assert.ok(bounds.minLng < perth.lng && bounds.maxLng > sydney.lng);

  const pSyd = G.projectEquirectangular(sydney.lat, sydney.lng, bounds, 800, 400);
  const pMel = G.projectEquirectangular(melbourne.lat, melbourne.lng, bounds, 800, 400);
  const pPer = G.projectEquirectangular(perth.lat, perth.lng, bounds, 800, 400);
  assert.ok(pPer.x < pMel.x && pMel.x < pSyd.x, 'west to east increases x');
  assert.ok(pPer.y < pSyd.y && pSyd.y < pMel.y, 'north to south increases y');
  for (const pt of [pSyd, pMel, pPer]) {
    assert.ok(pt.x >= 20 && pt.x <= 780 && pt.y >= 20 && pt.y <= 380, 'projected point inside viewport');
  }

  // Single-point bounds produce usable non-zero span and graticules
  const single = G.fitGeoBounds([melbourne]);
  assert.ok(single.maxLat - single.minLat >= 1);
  const grat = G.geoGraticule(bounds);
  assert.ok(grat.lats.length > 0 && grat.lngs.length > 0);

  // Clustering merges points within threshold and keeps distant ones separate
  const clustered = G.clusterProjectedPoints([
    { id: 'a', lat: melbourne.lat, lng: melbourne.lng, x: 100, y: 100 },
    { id: 'b', lat: melbourne.lat, lng: melbourne.lng, x: 108, y: 106 },
    { id: 'c', lat: sydney.lat, lng: sydney.lng, x: 400, y: 200 },
  ], 24);
  assert.equal(clustered.length, 2);
  assert.equal(clustered[0].items.length, 2);
  assert.equal(clustered[1].items.length, 1);

  // filterNearPoint ("Near here (km)") sorts nearest first and respects radius
  const items = [
    { name: 'Perth site', coords: perth },
    { name: 'Sydney site', coords: sydney },
    { name: 'Geelong site', coords: geelong },
    { name: 'Melbourne HQ', coords: melbourne },
  ];
  const near100 = G.filterNearPoint(items, melbourne, 100);
  assert.deepEqual(near100.map((i) => i.name), ['Melbourne HQ', 'Geelong site']);
  assert.equal(near100[0].distanceKm, 0);
  assert.ok(near100[1].distanceKm > 55 && near100[1].distanceKm < 80);
  assert.deepEqual(G.filterNearPoint(items, melbourne, -5), []);
});

test('Map.tsx: offline interactive map wiring (zero external tile URLs, hoverProps, openEntity, whereOf, Near here)', () => {
  const src = read('src/renderer/src/views/saved/Map.tsx');
  assert.equal(/https?:\/\//i.test(src), false, '100% offline: zero external HTTP(S) tile requests');
  assert.ok(src.includes('hoverProps('), 'pins use native hoverProps preview');
  assert.ok(src.includes('openEntity(') && src.includes('whereOf('), 'pins navigate via openEntity / whereOf');
  assert.ok(src.includes('Map canvas') && src.includes('Places list'), 'Map canvas / Places list toggle present');
  assert.ok(src.includes('Near here') && src.includes('filterNearPoint'), 'Near here radius filter wired');
  assert.ok(src.includes('groupByPlace'), 'grouped Places list preserved seamlessly');
});

// ── 3. Plugin API v2 ─────────────────────────────────────────────────────────────────────────────────────────────────

let fixtureCount = 0;
function makePluginFixture(notes = {}) {
  const tag = `p5-${++fixtureCount}`;
  const vault = path.join(work, tag, 'vault');
  const dataDir = path.join(work, tag, 'data');
  mkdirSync(vault, { recursive: true });
  const files = new Map(
    Object.entries({
      'Notes/Alpha.md': '# Alpha\n\nFirst note content.\n',
      'Notes/Beta.md': '# Beta\n\nSecond note content.\n',
      'Private notes/Secret.md': '# Secret\n\nMust stay private.\n',
      ...notes,
    }),
  );
  const sent = [];
  const logs = [];
  const host = {
    dataDir,
    vaultRoot: () => vault,
    listNotes: async () => [...files.keys()],
    readNote: async (rel) => {
      if (!files.has(rel)) throw new Error(`Missing note: ${rel}`);
      return files.get(rel);
    },
    writeNote: async (rel, text) => {
      files.set(rel, text);
    },
    existsNote: async (rel) => files.has(rel),
    canWrite: async () => {},
    trashPath: async (abs) => rmSync(abs, { recursive: true, force: true }),
    send: (channel, payload) => sent.push({ channel, payload }),
    log: (m) => logs.push(m),
    scriptTimeoutMs: 500,
    callTimeoutMs: 1200,
  };
  const manager = new P.PluginManager(host);
  manager.load();
  const dir = path.join(vault, '.neuralvault', 'plugins');
  const writePlugin = (folder, manifest, script) => {
    mkdirSync(path.join(dir, folder), { recursive: true });
    writeFileSync(path.join(dir, folder, 'plugin.json'), JSON.stringify(manifest, null, 2));
    writeFileSync(path.join(dir, folder, 'plugin.js'), script);
  };
  const toasts = () => sent.filter((s) => s.channel === 'plugins:toast').map((s) => s.payload.words);
  return { manager, host, files, sent, logs, vault, dataDir, dir, writePlugin, toasts };
}

test('Plugin API v2 manifest: validates multi-command lists, typed settings schemas, and v1 compatibility', () => {
  // v1 compatibility
  const v1 = P.parsePluginManifest({
    id: 'classic-v1',
    name: 'Classic v1',
    version: '1.0.0',
    description: 'Single command v1 plugin.',
    permissions: ['read-notes'],
    command: { id: 'run', title: 'Run classic' },
    card: { id: 'card', title: 'Classic card' },
  });
  assert.equal(v1.ok, true);
  assert.deepEqual(P.manifestCommands(v1.manifest), [{ id: 'run', name: 'Run classic' }]);

  // v2 manifest with multiple commands + all 4 setting kinds
  const v2 = P.parsePluginManifest({
    id: 'toolkit-v2',
    name: 'Toolkit v2',
    version: '2.0.0',
    apiVersion: 2,
    description: 'Multi-command plugin with typed settings.',
    permissions: ['read-notes'],
    commands: [
      { id: 'cmd-one', name: 'First action', description: 'Runs action one.' },
      { id: 'cmd-two', name: 'Second action', description: 'Runs action two.' },
    ],
    card: { id: 'summary', title: 'Toolkit summary' },
    settings: [
      { key: 'prefix', label: 'Prefix', kind: 'text', default: 'Note:', hint: 'Shown before titles' },
      { key: 'includeEmpty', label: 'Include empty', kind: 'toggle', default: false },
      { key: 'maxItems', label: 'Max items', kind: 'number', default: 5 },
      { key: 'sortOrder', label: 'Sort order', kind: 'select', default: 'name', options: ['name', 'recent', 'size'] },
    ],
  });
  assert.equal(v2.ok, true);
  assert.equal(v2.manifest.commands.length, 2);
  assert.equal(v2.manifest.settings.length, 4);

  // Rejects > 10 commands
  const tooMany = Array.from({ length: 11 }, (_, i) => ({ id: `cmd-${i}`, name: `Cmd ${i}` }));
  const overRes = P.parsePluginManifest({ id: 'over', name: 'Over', description: 'Too many', permissions: [], commands: tooMany });
  assert.equal(overRes.ok, false);
  assert.match(overRes.error, /at most 10 commands/);

  // Rejects duplicate command IDs
  const dupRes = P.parsePluginManifest({
    id: 'dup-cmd',
    name: 'Dup',
    description: 'Dup commands',
    permissions: [],
    commands: [{ id: 'same', name: 'One' }, { id: 'same', name: 'Two' }],
  });
  assert.equal(dupRes.ok, false);
  assert.match(dupRes.error, /Duplicate command id/);

  // Rejects bad setting defaults / forbidden keys / invalid select default
  assert.equal(
    P.parsePluginManifest({
      id: 'bad-set',
      name: 'Bad',
      description: 'Bad setting',
      permissions: [],
      settings: [{ key: 'mode', label: 'Mode', kind: 'select', default: 'invalid', options: ['a', 'b'] }],
    }).ok,
    false,
  );
  assert.equal(
    P.parsePluginManifest({
      id: 'bad-key',
      name: 'Bad',
      description: 'Proto key',
      permissions: [],
      settings: [{ key: '__proto__', label: 'Proto', kind: 'text', default: '' }],
    }).ok,
    false,
  );
});

test('Plugin API v2 runtime: executes multiple commands cleanly in isolated node:vm and caps at 10 commands', async () => {
  const t = makePluginFixture();
  const manifest = {
    id: 'multi-cmd',
    name: 'Multi command',
    version: '2.0.0',
    apiVersion: 2,
    description: 'Registers three distinct commands.',
    permissions: ['read-notes'],
    commands: [
      { id: 'count', name: 'Count notes', description: 'Counts readable notes' },
      { id: 'first', name: 'First note', description: 'Shows first note path' },
      { id: 'ping', name: 'Ping', description: 'Sends pong' },
    ],
  };
  const script = `
    module.exports.activate = async (api) => {
      api.addCommand({ id: 'count', name: 'Count notes' }, async () => {
        const list = await api.listNotes();
        api.toast('COUNT:' + list.length);
      });
      api.addCommand({ id: 'first', name: 'First note' }, async () => {
        const list = await api.listNotes();
        api.toast('FIRST:' + list.sort()[0]);
      });
      api.addCommand({ id: 'ping', name: 'Ping' }, async () => {
        api.toast('PONG');
      });
    };
  `;
  t.writePlugin('multi-cmd', manifest, script);
  const views = await t.manager.list();
  const view = views.find((v) => v.id === 'multi-cmd');
  assert.equal(view.hasCommand, true);
  assert.equal(view.commands.length, 3);

  await t.manager.allow('multi-cmd');
  await t.manager.setOn('multi-cmd', true);

  const cmds = t.manager.commands();
  assert.deepEqual(cmds.map((c) => c.commandId).sort(), ['count', 'first', 'ping']);
  assert.equal(cmds.find((c) => c.commandId === 'count').description, 'Counts readable notes');

  assert.deepEqual(await t.manager.runCommand('multi-cmd', 'count'), { ok: true, words: '' });
  assert.deepEqual(await t.manager.runCommand('multi-cmd', 'first'), { ok: true, words: '' });
  assert.deepEqual(await t.manager.runCommand('multi-cmd', 'ping'), { ok: true, words: '' });
  assert.equal((await t.manager.runCommand('multi-cmd', 'missing')).ok, false);

  assert.deepEqual(t.toasts(), ['COUNT:2', 'FIRST:Notes/Alpha.md', 'PONG']);

  // Runtime rejects an 11th command inside activate
  t.writePlugin(
    'too-many-rt',
    { id: 'too-many-rt', name: 'Too many', version: '2.0.0', description: 'Tries 11 commands', permissions: [] },
    `module.exports.activate = async (api) => {
      for (let i = 0; i < 11; i++) api.addCommand({ id: 'cmd-' + i, name: 'Cmd ' + i }, async () => {});
    };`,
  );
  await t.manager.allow('too-many-rt');
  const afterTooMany = await t.manager.setOn('too-many-rt', true);
  assert.match(afterTooMany.find((v) => v.id === 'too-many-rt').error ?? '', /at most 10 commands/);
});

test('Plugin API v2 settings: validates against schema, persists in .neuralvault/plugin-settings.json, and exposes read-only getSetting(key) in vm', async () => {
  const t = makePluginFixture();
  const manifest = {
    id: 'configurable',
    name: 'Configurable',
    version: '2.0.0',
    apiVersion: 2,
    description: 'Uses typed per-vault settings.',
    permissions: ['read-notes'],
    commands: [{ id: 'inspect', name: 'Inspect settings' }],
    settings: [
      { key: 'prefix', label: 'Prefix', kind: 'text', default: 'Vault' },
      { key: 'enabled', label: 'Enabled', kind: 'toggle', default: true },
      { key: 'limit', label: 'Limit', kind: 'number', default: 10 },
      { key: 'style', label: 'Style', kind: 'select', default: 'compact', options: ['compact', 'detailed'] },
    ],
  };
  const script = `
    module.exports.activate = async (api) => {
      api.addCommand({ id: 'inspect', name: 'Inspect settings' }, async () => {
        let escaped = false;
        try {
          const r = api.getSetting.constructor.constructor('return typeof process')();
          if (r === 'object') escaped = true;
        } catch (e) {}
        const snap = [
          api.getSetting('prefix'),
          api.getSetting('enabled'),
          api.getSetting('limit'),
          api.getSetting('style'),
          String(api.getSetting('undeclared')),
          String(api.getSetting('__proto__')),
          'setSetting=' + typeof api.setSetting,
          'escaped=' + escaped,
        ].join('|');
        api.toast(snap);
      });
    };
  `;
  t.writePlugin('configurable', manifest, script);
  await t.manager.allow('configurable');
  await t.manager.setOn('configurable', true);

  // Defaults before saving
  assert.deepEqual(await t.manager.getSettings('configurable'), {
    prefix: 'Vault',
    enabled: true,
    limit: 10,
    style: 'compact',
  });
  await t.manager.runCommand('configurable', 'inspect');
  assert.equal(t.toasts().at(-1), 'Vault|true|10|compact|undefined|undefined|setSetting=undefined|escaped=false');

  // Schema validation rejects wrong types, unknown keys, and disallowed select options
  await assert.rejects(t.manager.saveSettings('configurable', { limit: 'not-a-number' }), /finite number/);
  await assert.rejects(t.manager.saveSettings('configurable', { enabled: 'yes' }), /true or false/);
  await assert.rejects(t.manager.saveSettings('configurable', { style: 'neon' }), /allowed options/);
  await assert.rejects(t.manager.saveSettings('configurable', { sneaky: 'x' }), /Unknown setting/);
  await assert.rejects(t.manager.saveSettings('configurable', JSON.parse('{"__proto__":"x"}')), /not allowed/);

  // Valid save writes .neuralvault/plugin-settings.json and is immediately visible to getSetting(key)
  const saved = await t.manager.saveSettings('configurable', {
    prefix: 'Ironleaf',
    enabled: false,
    limit: 25,
    style: 'detailed',
  });
  assert.deepEqual(saved, { prefix: 'Ironleaf', enabled: false, limit: 25, style: 'detailed' });

  const settingsPath = path.join(t.vault, '.neuralvault', 'plugin-settings.json');
  assert.ok(existsSync(settingsPath), 'persisted in .neuralvault/plugin-settings.json');
  const rawJson = JSON.parse(readFileSync(settingsPath, 'utf8'));
  assert.deepEqual(rawJson.configurable, saved);

  // Live running plugin immediately sees updated setting without breaking SHA-256 code approval
  await t.manager.runCommand('configurable', 'inspect');
  assert.equal(t.toasts().at(-1), 'Ironleaf|false|25|detailed|undefined|undefined|setSetting=undefined|escaped=false');
  const listAfterSave = await t.manager.list();
  assert.equal(listAfterSave.find((v) => v.id === 'configurable').allowed, true);

  // Reloading in a fresh PluginManager restores persisted settings cleanly
  await t.manager.flush();
  const restarted = new P.PluginManager(t.host);
  restarted.load();
  await restarted.useVault(t.vault, true);
  assert.deepEqual(await restarted.getSettings('configurable'), saved);
  await restarted.runCommand('configurable', 'inspect');
  assert.equal(t.toasts().at(-1), 'Ironleaf|false|25|detailed|undefined|undefined|setSetting=undefined|escaped=false');
});

test('Plugin API v2 cards: sanitizes declarative card blocks, rejects HTML/script & unsafe paths, and pins manifest hash', async () => {
  // Unit sanitization checks
  const clean = P.sanitizePluginCardBlock(
    {
      title: '<script>alert(1)</script><b>Daily Radar</b>',
      subtitle: 'Updated <img src=x onerror=alert(1)>today',
      rows: [
        { label: 'Alpha note', value: '<b>Active</b>', path: 'Notes/Alpha.md', badge: '<i>OK</i>' },
        { label: 'Traversal attempt', value: 'bad', path: '../Secrets/Key.md' },
        { label: 'Private attempt', value: 'bad', path: 'Private notes/Diary.md' },
        { label: 'Dotfolder attempt', value: 'bad', path: '.neuralvault/settings.json' },
        { label: 'Scheme attempt', value: 'javascript:alert(1)', path: 'javascript:alert(1)' },
        { label: 'Non-md attempt', value: 'bad', path: 'Assets/photo.png' },
        { label: 'Encoded traversal', value: 'bad', path: 'Notes/%2e%2e/Secret.md' },
        { label: '<script>evil()</script>', value: 'dropped row because empty label' },
      ],
    },
    'Fallback',
  );
  assert.equal(clean.title, 'Daily Radar');
  assert.equal(clean.subtitle, 'Updated today');
  assert.equal(clean.rows.length, 7, 'pure-script row dropped');
  assert.deepEqual(clean.rows[0], { label: 'Alpha note', value: 'Active', path: 'Notes/Alpha.md', badge: 'OK' });
  for (let i = 1; i < clean.rows.length; i++) {
    assert.equal(clean.rows[i].path, undefined, `unsafe path stripped on row ${i}`);
  }
  assert.equal(clean.rows[4].value, 'alert(1)', 'javascript: scheme stripped');

  // End-to-end declarative card execution inside node:vm
  const t = makePluginFixture();
  const manifest = {
    id: 'deck-card',
    name: 'Deck card',
    version: '2.0.0',
    apiVersion: 2,
    description: 'Returns a declarative card block.',
    permissions: ['read-notes'],
    card: { id: 'radar', title: 'Radar' },
  };
  const script = `
    module.exports.activate = async (api) => {
      api.setCard(async () => ({
        title: '<b>Project Radar</b>',
        subtitle: '<script>steal()</script>2 open notes',
        rows: [
          { label: 'Alpha', value: 'Ready', path: 'Notes/Alpha.md', badge: 'P1' },
          { label: 'Sneaky', value: '<img src=x onerror=boom>', path: '../outside.md', badge: 'Warn' },
          { label: 'Private', value: 'Nope', path: 'Private notes/Secret.md' }
        ]
      }));
    };
  `;
  t.writePlugin('deck-card', manifest, script);
  await t.manager.allow('deck-card');
  await t.manager.setOn('deck-card', true);

  const [card] = await t.manager.cards();
  assert.equal(card.failed, false);
  assert.equal(card.title, 'Project Radar');
  assert.equal(card.subtitle, '2 open notes');
  assert.equal(card.rows.length, 3);
  assert.deepEqual(card.rows[0], { label: 'Alpha', value: 'Ready', path: 'Notes/Alpha.md', badge: 'P1' });
  assert.deepEqual(card.rows[1], { label: 'Sneaky', badge: 'Warn' });
  assert.deepEqual(card.rows[2], { label: 'Private', value: 'Nope' });
  assert.deepEqual(card.lines, ['Alpha: Ready', 'Sneaky', 'Private: Nope']);

  // SHA-256 hash pinning: editing plugin.json (e.g. adding a command/setting) revokes approval immediately
  t.writePlugin(
    'deck-card',
    { ...manifest, commands: [{ id: 'extra', name: 'Extra command' }] },
    script,
  );
  const afterTamper = await t.manager.list();
  const entry = afterTamper.find((v) => v.id === 'deck-card');
  assert.equal(entry.allowed, false, 'manifest change invalidates SHA-256 pin');
  assert.equal(entry.on, false, 'plugin disabled until re-approved');
  assert.deepEqual(await t.manager.cards(), [], 'runtime stopped immediately');
});
