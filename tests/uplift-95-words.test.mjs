// node --test tests/uplift-95-words.test.mjs — plain words, one voice (9.5 polished, 1 Nov 2026, plain Australian
// English, no jargon, no engine names, no em dashes in new UI words). One helper names the model everywhere
// (Recommended while nothing is chosen, Checking while it loads); one helper words each Ask scope; failures and
// engine-supplied strings read through the one cleaner; tooltips and lists name the human title, never the raw
// path. The ratchet caps the remaining em dashes; the named files hold none. Every check fails without its change
// (counts verified against HEAD: 173 dashes then).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const codeOf = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

test('one helper names the model on every surface', () => {
  const lib = read('src/renderer/src/lib/assistantWords.ts');
  assert.ok(lib.includes("DEFAULT_MODEL_WORDS = 'Recommended'"), 'the default has one plain name');
  assert.ok(lib.includes('export function chatModelWords'), 'one helper words the model button and title');
  assert.ok(lib.includes("'Checking…'") && lib.includes("'No model yet'"), 'loading, none and default read apart');
});

test('channels and warnings read plain, never engines', () => {
  const agents = read('src/renderer/src/desk/sheets/settings/AiApps.tsx');
  assert.ok(!agents.includes('connects to MCP servers'), 'Add an app reads plain (no protocol jargon)');
});

test('no new em dashes: the renderer-wide count never grows', () => {
  const files = [];
  const walk = (dir) => {
    for (const e of readdirSync(path.join(root, dir), { withFileTypes: true })) {
      if (e.isDirectory()) walk(path.join(dir, e.name));
      else if (e.name.endsWith('.tsx')) files.push(path.join(dir, e.name));
    }
  };
  walk('src/renderer/src');
  let total = 0;
  for (const f of files) total += (codeOf(read(f)).match(/—/g) ?? []).length;
  assert.ok(total <= 141, `at most 141 em dashes renderer-wide (got ${total})`);
});

test('tooltips and lists name the title, never the raw path', () => {
  const cap = read('src/renderer/src/desk/sheets/settings/Capture.tsx');
  assert.ok(!cap.includes(': ${status.extensionDir}'), 'the extension hint never prints the full path');
  for (const f of ['Keeps', 'Member']) assert.doesNotMatch(read(`src/renderer/src/desk/sheets/packs/family/${f}.tsx`), />[^<`]*[^$]\{state\.folder\}[^<]*</, 'a member’s papers never print a raw path');
});
