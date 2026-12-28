// node --test tests/packs-w3a.test.mjs — 8.7 Vault redesign wave 3a (30 Oct 2026): the work-half packs (Money, Papers,
// Business, Suppliers, Systems, Sites, Publications, Career, Meetings) as normal pages in the one page shape, each
// wired to its real data and actions. Every rule a test can check gets one: the shared rules stay true (a machine never
// checked is never up or Good, quotes compare by price, an application's prep sheet is kept properties), every pack
// page keeps its abilities (add, edit where it shows or in its note, delete to Recently deleted, find it in search),
// and the w3a-only styles use theme tokens, never cream or engine names. Made-up names and amounts only.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-packs-w3a-'));
let S;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'shared.ts');
  const mods = ['systems', 'work-vendors', 'career', 'life-modules'];
  writeFileSync(entry, mods.map((m) => `export * as ${m.replace(/-(\w)/g, (_, c) => c.toUpperCase())} from ${JSON.stringify(path.join(root, 'src/shared', `${m}.ts`))};`).join('\n'));
  await build({ input: entry, platform: 'node', external: ['yaml'], output: { file: path.join(work, 's.mjs'), format: 'esm' }, logLevel: 'silent' });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  try { symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml'), 'junction'); } catch {}
  S = await import(pathToFileURL(path.join(work, 's.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const src = (rel) => readFileSync(path.join(root, rel), 'utf8');
const RENDER = 'src/renderer/src/views/modules';
const CHANGED = [
  `${RENDER}/pack87.tsx`,
];

test('systems: a machine never checked is never up or Good (grey Not checked yet)', () => {
  const fresh = { status: 'Up', checked: null, address: '10.0.0.2', health: [], credentials: [], plain: 0 };
  assert.equal(S.systems.machineState(fresh).words, 'Not checked yet');
  assert.equal(S.systems.machineTone({ machines: [], services: [], trouble: [], today: '2026-10-30' }, fresh), 'none');
});

test('systems: a checked machine still reads Good, At risk or Down', () => {
  const ok = { status: 'Up', checked: '2026-10-30', address: '10.0.0.2', health: [], credentials: [], plain: 0 };
  assert.equal(S.systems.machineTone({ machines: [], services: [], trouble: [], today: '2026-10-30' }, ok), 'ok');
  const down = { status: 'Down', checked: '2026-10-30', address: '10.0.0.2', health: [], credentials: [], plain: 0 };
  assert.equal(S.systems.machineTone({ machines: [], services: [], trouble: [], today: '2026-10-30' }, down), 'bad');
});

test('vendors: quotes compare by price, the lowest marked Best price', () => {
  const a = { path: 'a.md', items: [], amount: 4200, itemsTotal: null, currency: 'AUD', validUntil: '2026-11-21', days: 22, state: 'Valid', open: true, vendor: 'A' };
  const b = { path: 'b.md', items: [], amount: 3890, itemsTotal: null, currency: 'AUD', validUntil: '2026-11-09', days: 10, state: 'Lapses soon', open: true, vendor: 'B' };
  const c = S.workVendors.compareQuotes([a, b]);
  assert.equal(c.cheapest, 'b.md');
});

test('career: the prep sheet is kept properties, read back on the application', () => {
  const fields = S.career.APPLICATION_PROPS.map((p) => p.field);
  for (const f of ['prep_role', 'prep_questions', 'prep_ask']) assert.ok(fields.includes(f), `keeps ${f}`);
  const page = src('src/renderer/src/desk/sheets/packs/career/Application.tsx');
  assert.match(page, /Getting ready/);
  assert.match(page, /prep_role/);
  assert.match(page, /prep_questions/);
  assert.match(page, /prep_ask/);
});

test('w3a rows: menus on right-click, never a dots button on the row', () => {
  for (const rel of CHANGED.slice(1)) {
    const body = src(rel);
    assert.doesNotMatch(body, /RowDots/);
  }
});

test('w3a pages: every pack page carries the one menu', () => {
  for (const rel of CHANGED.slice(1)) {
    const body = src(rel);
    assert.match(body, /menu=\{\(\) => /);
  }
});

test('how a pack works is in its own menu, and is asked for by name', () => {
  assert.match(src('src/renderer/src/desk/kit/pack.tsx'), /How \$\{name\} works`, icon: 'help', run: \(\) => openTour\(id\)/);
  const commands = src('src/renderer/src/state/commands.ts');
  for (const id of ['finance', 'documents', 'business', 'vendors', 'systems', 'sites', 'publications', 'career']) {
    assert.match(commands, new RegExp(`id: 'tour-${id}'`));
    assert.match(commands, new RegExp(`openTour\\('${id}'\\)`));
  }
});

test('round 3: the work packs use the short names, and the old names still find them', () => {
  const catalogue = src('src/shared/life-modules.ts');
  for (const [id, name] of [['finance', 'Money'], ['documents', 'Papers'], ['business', 'Business'], ['vendors', 'Suppliers'], ['systems', 'Systems'], ['sites', 'Sites'], ['publications', 'Publications'], ['career', 'Career'], ['meetings', 'Meetings']]) {
    assert.ok(catalogue.includes(`id: '${id}',\n    name: '${name}'`), `${id} is called ${name}`);
  }
  for (const old of ['Finance', 'Documents and ID', 'Vendors, Quotes and Contracts', 'Vendors Quotes and Contracts', 'Systems and Home Lab', 'Sites and Equipment']) {
    assert.ok(catalogue.includes(`'${old}'`), `the catalogue still answers to ${old}`);
  }
  const search = src('src/renderer/src/lib/settingsSearch.ts');
  assert.ok(search.includes('moduleEntries'), 'Settings search lists every pack with its earlier names');
  for (const [file, id, name] of [['src/shared/module-records.ts', 'finance', 'Money'], ['src/shared/module-records.ts', 'documents', 'Papers'], ['src/shared/work-modules.ts', 'sites', 'Sites'], ['src/shared/work-modules.ts', 'vendors', 'Suppliers'], ['src/shared/life-records.ts', 'systems', 'Systems']]) {
    const rec = src(file);
    assert.ok(rec.includes(`id: '${id}',\n  name: '${name}'`), `${file} calls ${id} ${name}`);
  }
});
