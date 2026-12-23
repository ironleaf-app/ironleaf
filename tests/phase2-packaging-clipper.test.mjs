// Phase 2B checks: cross-platform packaging (macOS/Linux/Windows MSI), Apple ICNS asset,
// GitHub governance & CI/security/release workflows, and Web Clipper v2 (Firefox MV3, Read-Later, Highlights).
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import yaml from 'yaml';
import {
  formatHighlightMarkdown,
  prepareClipPayload,
  resolveReadLaterPlace,
} from '../extensions/clipper/format.js';

const root = path.resolve(import.meta.dirname, '..');
const readText = (rel) => readFileSync(path.join(root, rel), 'utf8');
const readBuf = (rel) => readFileSync(path.join(root, rel));

/** Strict recursive JSON duplicate-key detector using a lightweight lexer. */
function findDuplicateJsonKeys(source) {
  const tokens = [];
  const re = /"(?:\\.|[^"\\])*"|\{|\}|\[|\]|:|,|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\btrue\b|\bfalse\b|\bnull\b/g;
  for (const m of source.matchAll(re)) tokens.push(m[0]);
  const duplicates = [];
  let i = 0;

  function parseValue(pathPrefix) {
    const tok = tokens[i++];
    if (tok === '{') {
      const seen = new Set();
      if (tokens[i] === '}') {
        i++;
        return;
      }
      while (i < tokens.length) {
        const keyTok = tokens[i++];
        const key = JSON.parse(keyTok);
        const keyPath = pathPrefix ? `${pathPrefix}.${key}` : key;
        if (seen.has(key)) duplicates.push(keyPath);
        seen.add(key);
        assert.equal(tokens[i++], ':', `Expected ':' after ${keyPath}`);
        parseValue(keyPath);
        const sep = tokens[i++];
        if (sep === '}') return;
        assert.equal(sep, ',', `Expected ',' or '}' after ${keyPath}`);
      }
    } else if (tok === '[') {
      if (tokens[i] === ']') {
        i++;
        return;
      }
      let idx = 0;
      while (i < tokens.length) {
        parseValue(`${pathPrefix}[${idx++}]`);
        const sep = tokens[i++];
        if (sep === ']') return;
        assert.equal(sep, ',', `Expected ',' or ']' in ${pathPrefix}`);
      }
    }
  }

  parseValue('');
  return duplicates;
}

/** Verify every GitHub Actions `uses:` reference is pinned to a full 40-char commit SHA. */
function assertPinnedActionShas(yamlText, fileLabel) {
  const usesMatches = [...yamlText.matchAll(/^\s*-?\s*uses:\s*([^\s#]+)/gm)].map((m) => m[1]);
  assert.ok(usesMatches.length > 0, `${fileLabel} should use at least one action`);
  for (const ref of usesMatches) {
    assert.match(ref, /^[^@]+@[0-9a-f]{40}$/, `${fileLabel} action must be pinned to a 40-hex commit SHA: ${ref}`);
  }
}

// ---- 1. Cross-platform packaging & macOS assets ----

test('build-standalone/electron-builder.json is strict JSON with zero duplicate keys and full cross-platform targets', () => {
  const raw = readText('build-standalone/electron-builder.json');
  assert.deepEqual(findDuplicateJsonKeys(raw), [], 'electron-builder.json must not contain duplicate keys');
  const cfg = JSON.parse(raw);

  // Windows: NSIS + Enterprise MSI
  const winTargets = cfg.win.target.map((t) => (typeof t === 'string' ? t : t.target));
  assert.ok(winTargets.includes('nsis'), 'win.target includes nsis');
  assert.ok(winTargets.includes('msi'), 'win.target includes msi');
  assert.equal(cfg.nsis.shortcutName, 'Ironleaf');
  assert.equal(cfg.msi.oneClick, false);
  assert.equal(cfg.msi.perMachine, true);
  assert.equal(cfg.msi.shortcutName, 'Ironleaf');
  assert.equal(cfg.msi.createDesktopShortcut, true);

  // Linux: AppImage + deb + rpm + clean desktop metadata
  const linuxTargets = cfg.linux.target.map((t) => (typeof t === 'string' ? t : t.target));
  assert.ok(linuxTargets.includes('AppImage'), 'linux.target includes AppImage');
  assert.ok(linuxTargets.includes('deb'), 'linux.target includes deb');
  assert.ok(linuxTargets.includes('rpm'), 'linux.target includes rpm');
  assert.equal(cfg.linux.category, 'Office;Utility');
  assert.deepEqual(cfg.linux.mimeTypes, ['x-scheme-handler/ironleaf', 'x-scheme-handler/neuralvault']);
  assert.ok(cfg.linux.desktop?.entry?.Name === 'Ironleaf', 'linux desktop metadata sets Name');
  assert.equal(cfg.deb.packageName, 'ironleaf');
  assert.equal(cfg.rpm.packageName, 'ironleaf');

  // macOS: dmg + zip for universal/arm64/x64, Hardened Runtime, entitlements, icon.icns
  assert.equal(cfg.mac.category, 'public.app-category.productivity');
  assert.equal(cfg.mac.icon, 'resources/icon.icns');
  assert.equal(cfg.mac.hardenedRuntime, true);
  assert.equal(cfg.mac.gatekeeperAssess, false);
  assert.equal(cfg.mac.entitlements, 'build-standalone/entitlements.mac.plist');
  assert.equal(cfg.mac.entitlementsInherit, 'build-standalone/entitlements.mac.plist');
  assert.ok(cfg.mac.extendInfo?.NSMicrophoneUsageDescription, 'mac extendInfo declares microphone usage description');

  const macByTarget = Object.fromEntries(cfg.mac.target.map((t) => [t.target, t.arch]));
  assert.deepEqual(macByTarget.dmg, ['universal', 'arm64', 'x64']);
  assert.deepEqual(macByTarget.zip, ['universal', 'arm64', 'x64']);
});

test('build-standalone/entitlements.mac.plist exists and declares required Hardened Runtime entitlements', () => {
  assert.ok(existsSync(path.join(root, 'build-standalone/entitlements.mac.plist')));
  const plist = readText('build-standalone/entitlements.mac.plist');
  assert.match(plist, /<plist version="1\.0">/);
  for (const key of [
    'com.apple.security.cs.allow-jit',
    'com.apple.security.cs.allow-unsigned-executable-memory',
    'com.apple.security.device.audio-input',
    'com.apple.security.network.client',
    'com.apple.security.network.server',
  ]) {
    assert.ok(plist.includes(`<key>${key}</key>`), `entitlements.mac.plist includes ${key}`);
  }
});

test('resources/icon.icns is a valid Apple ICNS container registered in ASSETS.md', () => {
  const buf = readBuf('resources/icon.icns');
  assert.equal(buf.subarray(0, 4).toString('ascii'), 'icns', 'ICNS magic header must be "icns"');
  const totalLen = buf.readUInt32BE(4);
  assert.equal(totalLen, buf.length, 'ICNS header size must match file length');

  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const chunks = [];
  let offset = 8;
  while (offset < buf.length) {
    const ostype = buf.subarray(offset, offset + 4).toString('ascii');
    const chunkLen = buf.readUInt32BE(offset + 4);
    assert.ok(chunkLen > 16, `ICNS chunk ${ostype} must carry PNG data`);
    assert.deepEqual(buf.subarray(offset + 8, offset + 16), pngSig, `ICNS chunk ${ostype} must contain a PNG`);
    chunks.push(ostype);
    offset += chunkLen;
  }
  assert.equal(offset, buf.length);
  assert.deepEqual(chunks, ['icp4', 'icp5', 'icp6', 'ic07', 'ic08', 'ic09', 'ic10']);

  const assetsMd = readText('ASSETS.md');
  assert.ok(assetsMd.includes('resources/icon.icns'), 'ASSETS.md must register resources/icon.icns');
});

// ---- 2. GitHub governance & workflows ----

test('.github/FUNDING.yml and workflows are valid YAML with hardened pinned actions', () => {
  const fundingRaw = readText('.github/FUNDING.yml');
  const fundingDoc = yaml.parseDocument(fundingRaw);
  assert.deepEqual(fundingDoc.errors, []);
  const funding = fundingDoc.toJS();
  assert.ok(
    Array.isArray(funding.custom) && funding.custom.includes('https://ironleaf.kaitiaki-it.com/pricing/#supporter'),
    'FUNDING.yml links to Ironleaf Supporter page',
  );

  // CI workflow
  const ciRaw = readText('.github/workflows/ci.yml');
  const ciDoc = yaml.parseDocument(ciRaw);
  assert.deepEqual(ciDoc.errors, []);
  const ci = ciDoc.toJS();
  assertPinnedActionShas(ciRaw, 'ci.yml');
  assert.deepEqual(ci.permissions, { contents: 'read' });
  assert.deepEqual(ci.jobs.check.strategy.matrix.os, ['ubuntu-latest', 'windows-latest', 'macos-latest']);
  assert.equal(ci.jobs.check.env.ELECTRON_SKIP_BINARY_DOWNLOAD, '1');

  // Security workflow
  const secRaw = readText('.github/workflows/security.yml');
  const secDoc = yaml.parseDocument(secRaw);
  assert.deepEqual(secDoc.errors, []);
  const sec = secDoc.toJS();
  assertPinnedActionShas(secRaw, 'security.yml');
  assert.deepEqual(sec.permissions, { contents: 'read' });
  assert.ok('pull_request' in sec.on, 'security.yml triggers on pull_request');
  assert.ok(Array.isArray(sec.on.schedule) && sec.on.schedule.length > 0, 'security.yml has weekly schedule');
  assert.ok(secRaw.includes('npm audit --omit=dev --audit-level=high'), 'security.yml runs production npm audit');
  assert.ok(secRaw.includes('tests/clean-room.test.mjs'), 'security.yml runs clean-room test');
  assert.ok(secRaw.includes('third-party-notices.mjs --check'), 'security.yml checks third-party notices');

  // Release workflow
  const relRaw = readText('.github/workflows/release.yml');
  const relDoc = yaml.parseDocument(relRaw);
  assert.deepEqual(relDoc.errors, []);
  const rel = relDoc.toJS();
  assertPinnedActionShas(relRaw, 'release.yml');
  assert.ok('workflow_dispatch' in rel.on, 'release.yml supports manual workflow_dispatch');
  assert.ok(rel.on.push?.tags?.includes('v*.*.*'), 'release.yml supports v*.*.* tags');
  for (const [jobName, job] of Object.entries(rel.jobs)) {
    assert.equal(job.environment, 'release', `release job ${jobName} requires release environment approval`);
    assert.ok(
      String(job.if ?? '').includes("vars.IRONLEAF_RELEASE_ENABLED == 'true'"),
      `release job ${jobName} carries safe-guard condition`,
    );
  }
  assert.ok(relRaw.includes('AZURE_SIGNING_ENDPOINT'), 'release.yml wires optional Azure Artifact Signing env vars');
  assert.ok(relRaw.includes('APPLE_APP_SPECIFIC_PASSWORD'), 'release.yml wires optional Apple notarization env vars');
  assert.ok(relRaw.includes('--linux AppImage deb rpm'), 'release.yml packages AppImage, deb, and rpm');
  assert.ok(relRaw.includes('--win nsis msi'), 'release.yml packages NSIS exe and MSI');
  assert.ok(relRaw.includes('--mac dmg zip'), 'release.yml packages macOS dmg and zip');
  assert.ok(relRaw.includes('SHA256SUMS'), 'release.yml generates unified SHA256SUMS');
  assert.ok(relRaw.includes('KaitiakiIT.Ironleaf'), 'release.yml generates WinGet manifest');
});

// ---- 3. Web Clipper v2 ----

test('extensions/clipper manifests are valid MV3 (Chrome/Edge + Firefox gecko ID) with zero "the Vault" leftovers', () => {
  const chromeRaw = readText('extensions/clipper/manifest.json');
  assert.deepEqual(findDuplicateJsonKeys(chromeRaw), []);
  const chromeManifest = JSON.parse(chromeRaw);
  assert.equal(chromeManifest.manifest_version, 3);
  assert.ok(chromeManifest.permissions.includes('contextMenus'));
  assert.equal(chromeManifest.background.service_worker, 'background.js');

  const ffRaw = readText('extensions/clipper/manifest.firefox.json');
  assert.deepEqual(findDuplicateJsonKeys(ffRaw), []);
  const ffManifest = JSON.parse(ffRaw);
  assert.equal(ffManifest.manifest_version, 3);
  assert.equal(ffManifest.browser_specific_settings.gecko.id, 'clipper@ironleaf.kaitiaki-it.com');
  assert.equal(ffManifest.browser_specific_settings.gecko.strict_min_version, '109.0');
  assert.deepEqual(ffManifest.background.scripts, ['background.js']);
  assert.ok(ffManifest.permissions.includes('contextMenus'));

  // Zero "the Vault" wording anywhere under extensions/clipper/
  const walk = (dir) =>
    readdirSync(path.join(root, dir)).flatMap((name) => {
      const rel = `${dir}/${name}`;
      return statSync(path.join(root, rel)).isDirectory() ? walk(rel) : [rel];
    });
  const textFiles = walk('extensions/clipper').filter((f) => /\.(js|json|html|css|md)$/.test(f));
  const leftovers = textFiles.filter((f) => /\bthe vault\b|\bvault settings\b|\bvault notes\b/i.test(readText(f)));
  assert.deepEqual(leftovers, [], `Found stale "the Vault" wording in: ${leftovers.join(', ')}`);

  const readme = readText('extensions/clipper/README.md');
  assert.match(readme, /Chrome.*Edge/i);
  assert.match(readme, /Firefox/i);
  assert.match(readme, /manifest\.firefox\.json/);
});

test('extensions/clipper v2 supports Read-Later mode and Markdown Highlights (`==selected text==`)', () => {
  // UI & background wiring checks
  const popupJs = readText('extensions/clipper/popup.js');
  const bgJs = readText('extensions/clipper/background.js');
  const contentJs = readText('extensions/clipper/content.js');
  assert.ok(popupJs.includes('id="read-later"'), 'popup.js includes Read-Later toggle');
  assert.ok(popupJs.includes('clip-highlight'), 'popup.js includes Clip Highlight action');
  assert.ok(bgJs.includes('ironleaf-clip-highlight'), 'background.js registers Clip Highlight context menu');
  assert.ok(bgJs.includes('ironleaf-clip-read-later'), 'background.js registers Read-Later context menu');
  assert.ok(contentJs.includes('highlight:'), 'content.js extracts highlight text');

  // Behavioral check: Highlight formatting
  const hl = formatHighlightMarkdown(
    '  First key insight.\n\nSecond insight with   extra spaces.  ',
    'Systems Note',
    'https://example.com/systems',
  );
  assert.equal(
    hl,
    '==First key insight.==\n\n==Second insight with extra spaces.==\n\nSource: [Systems Note](https://example.com/systems)',
  );

  // Behavioral check: Highlight payload maps cleanly to wire `selection` with verbatim `==...==` text
  const hlPayload = prepareClipPayload({
    kind: 'highlight',
    page: {
      url: 'https://example.com/systems',
      title: 'Systems Note',
      site: 'example.com',
      selection: { text: 'Plain Markdown lasts decades.', html: '<p>Plain Markdown lasts decades.</p>' },
    },
    tags: ['architecture'],
  });
  assert.equal(hlPayload.kind, 'selection');
  assert.equal(hlPayload.html, '');
  assert.ok(hlPayload.text.includes('==Plain Markdown lasts decades.=='));
  assert.ok(hlPayload.text.includes('https://example.com/systems'));
  assert.equal(hlPayload.highlight, true);
  assert.deepEqual(hlPayload.tags, ['architecture', 'highlight']);

  // Behavioral check: Read-Later mode tags `#read-later`, sets `read_later: true`, files into Reading List / Inbox
  const rlPayload = prepareClipPayload({
    kind: 'article',
    page: { url: 'https://example.com/longread', title: 'Long Read', site: 'example.com' },
    tags: ['design'],
    readLater: true,
    places: { folders: ['Clippings', 'Inbox'] },
  });
  assert.equal(rlPayload.read_later, true);
  assert.deepEqual(rlPayload.frontmatter, { read_later: true });
  assert.deepEqual(rlPayload.tags, ['design', 'read-later']);
  assert.deepEqual(rlPayload.place, { kind: 'folder', path: 'Inbox' });

  // Prefers Reading List when available
  assert.deepEqual(resolveReadLaterPlace({ folders: ['Clippings', 'Inbox', 'Reading List'] }), {
    kind: 'folder',
    path: 'Reading List',
  });
});
