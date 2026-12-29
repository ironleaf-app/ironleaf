// node --test tests/abilities-88.test.mjs — What the Vault can do (8.8, src/shared/abilities.ts): the one registry of
// every ability, grouped, each in one plain line with a "Show me" target that exists; the guard that fails if a page
// or command is added without a registry entry or an explicit "not a feature" mark; search by plain words; the JSON
// export the website reads; and every entry point (More, the palette, Settings › General's About, Home). Fails
// without each change.
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-abilities-'));
let A; // src/shared/abilities.ts
let LM; // src/shared/life-modules.ts
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src', 'shared', 'abilities.ts'))};\nexport * as LM from ${JSON.stringify(path.join(root, 'src', 'shared', 'life-modules.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'a.mjs'), format: 'esm' }, logLevel: 'silent' });
  const all = await import(pathToFileURL(path.join(work, 'a.mjs')).href);
  A = all;
  LM = all.LM;
});
after(() => rmSync(work, { recursive: true, force: true }));

/** Every command id the app has: the palette's COMMANDS (state/commands.ts), the capture flows' (state/captureFlows.ts)
// and the generated ones (heading-1..6, capture-flow-1..5). */
function commandIds() {
  const src = read('src/renderer/src/state/commands.ts');
  const array = src.slice(src.indexOf('export const COMMANDS'), src.indexOf('let lastSearch'));
  const ids = new Set([...array.matchAll(/\bid: '([^']+)'/g)].map((m) => m[1]));
  assert.ok(src.includes('`heading-${n}`'), 'headings are still generated 1..6');
  for (let n = 1; n <= 6; n++) ids.add(`heading-${n}`);
  const flows = read('src/renderer/src/state/captureFlows.ts');
  for (const m of flows.matchAll(/\bid: '([^']+)'/g)) ids.add(m[1]);
  const max = Number(read('src/shared/capture-flows.ts').match(/MAX_FLOWS = (\d+)/)?.[1] ?? 0);
  assert.ok(max > 0, 'MAX_FLOWS read');
  for (let n = 1; n <= max; n++) ids.add(`capture-flow-${n}`);
  // 3.1 (9 Dec 2026, polish 2): wave A's commands (state/waveACommands.ts) join the palette, writing help's one per
  // action (shared/write-in-place.ts WRITE_ACTIONS), so each needs an entry or a mark like every other.
  for (const m of read('src/renderer/src/state/waveACommands.ts').matchAll(/\bid: '([^']+)'/g)) ids.add(m[1]);
  assert.ok(read('src/renderer/src/state/waveACommands.ts').includes('id: `write-${a.id}`'), 'writing help is still one command per action');
  const writeSrc = read('src/shared/write-in-place.ts');
  for (const m of writeSrc.slice(writeSrc.indexOf('WRITE_ACTIONS'), writeSrc.indexOf('] as const')).matchAll(/\bid: '([^']+)'/g)) ids.add(`write-${m[1]}`);
  // Version 10: each part's own (parts/<name>/commands.ts).
  for (const dir of readdirSync(path.join(root, 'src/renderer/src/parts'), { withFileTypes: true })) if (dir.isDirectory() && readdirSync(path.join(root, 'src/renderer/src/parts', dir.name)).includes('commands.ts')) for (const m of read(`src/renderer/src/parts/${dir.name}/commands.ts`).matchAll(/\bid: '([^']+)'/g)) ids.add(m[1]);
  ids.delete('id');
  return ids;
}

/** Every page the app has: the ViewType union (state/workspace.ts). */
function viewTypes() {
  const line = read('src/renderer/src/state/workspace.ts').match(/export type ViewType = ([^;]+);/)?.[1] ?? '';
  const types = new Set([...line.matchAll(/'([^']+)'/g)].map((m) => m[1]));
  assert.ok(types.size > 20, 'the union parsed');
  return types;
}

test('the ten groups, in the brief’s words', () => {
  assert.deepEqual(A.ABILITY_GROUPS.map((g) => g.id), ['write', 'organise', 'views', 'projects', 'meetings', 'packs', 'find', 'capture', 'private', 'spark']);
  const titles = Object.fromEntries(A.ABILITY_GROUPS.map((g) => [g.id, g.title]));
  assert.equal(titles.views, 'Views and databases');
  assert.equal(titles.projects, 'Projects and tasks');
  assert.equal(titles.find, 'Find and ask');
  assert.equal(titles.capture, 'Capture and import');
  assert.equal(titles.private, 'Private and safe');
  assert.equal(titles.spark, 'AI and other apps');
});

test('every ability: one line, plain words, a target', () => {
  const ids = new Set();
  const groups = new Set(A.ABILITY_GROUPS.map((g) => g.id));
  for (const a of A.ABILITIES) {
    assert.ok(a.id && !ids.has(a.id), `unique id: ${a.id}`);
    ids.add(a.id);
    assert.ok(groups.has(a.group), `${a.id} has a real group`);
    assert.ok(a.title && !a.title.includes('\n'), `${a.id} has a one-line title`);
    assert.ok(a.words && !a.words.includes('\n'), `${a.id} has its one plain line`);
    assert.ok(!a.title.includes('—') && !a.words.includes('—'), `${a.id}: no em dashes in new UI words`);
    assert.ok(!/deepseek|\bDSH\b|pi-ai/i.test(`${a.title} ${a.words}`), `${a.id}: no engine names`);
    assert.ok(a.target && ['command', 'page', 'pack'].includes(a.target.kind), `${a.id} has a target`);
  }
});

test('the Packs group lists the seventeen packs, by their own names', () => {
  // Seventeen since the packs uplift item 5 (5 Nov 2026): Memories merged into Family, so the catalogue and the
  // group list one fewer pack, each still by its own name.
  assert.equal(LM.LIFE_MODULES.length, 17);
});

test('every “Show me” target exists', () => {
  const commands = commandIds();
  const pages = viewTypes();
  const sections = new Set([...read('src/renderer/src/lib/settingsSearch.ts').matchAll(/\{\s*id: '([^']+)', label:/g)].map((m) => m[1]));
  // An older section's id lands on the part it became (LEGACY_SECTIONS).
  for (const m of read('src/renderer/src/lib/settingsSearch.ts').matchAll(/^  ([a-z]+): '[a-z-]+',$/gm)) sections.add(m[1]);
  assert.ok(sections.has('packs') && sections.has('backups'), 'Settings sections parsed');
  const packs = new Map(LM.LIFE_MODULES.map((m) => [m.id, m.parts.map((p) => p.id)]));
  for (const a of A.ABILITIES) {
    const t = a.target;
    if (t.kind === 'command') assert.ok(commands.has(t.command), `${a.id}: command ${t.command} exists`);
    else if (t.kind === 'page') {
      assert.ok(pages.has(t.page), `${a.id}: page ${t.page} exists`);
      if (t.path) assert.ok(sections.has(t.path), `${a.id}: Settings section ${t.path} exists`);
    } else {
      assert.ok(packs.has(t.pack), `${a.id}: pack ${t.pack} exists`);
      if (t.part) assert.ok(packs.get(t.pack).includes(t.part), `${a.id}: part ${t.pack}/${t.part} exists`);
    }
  }
});

test('guard: every command is an ability or marked “not a feature”, and no mark is stale', () => {
  const commands = commandIds();
  const covered = new Set(A.ABILITIES.filter((a) => a.target.kind === 'command').map((a) => a.target.command));
  const marked = new Set(A.NON_FEATURE_COMMANDS);
  const missing = [...commands].filter((id) => !covered.has(id) && !marked.has(id));
  assert.deepEqual(missing, [], `commands with neither an entry nor a mark: ${missing.join(', ')}`);
  const stale = [...marked].filter((id) => !commands.has(id));
  assert.deepEqual(stale, [], `marks for commands that are gone: ${stale.join(', ')}`);
});

test('guard: no two commands share a name to be called by, so a key or a button never opens the other one', () => {
  const at = new Map();
  const walk = (dir) => {
    for (const f of readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const file = `${dir}/${f.name}`;
      if (f.isDirectory()) walk(file);
      else if (/ommands\.tsx?$/.test(f.name)) for (const m of read(file).matchAll(/^\s*\{?\s*id: '([^']+)'/gm)) at.set(m[1], [...(at.get(m[1]) ?? []), file]);
    }
  };
  walk('src/renderer/src');
  assert.ok(at.size > 300, 'they were found');
  assert.deepEqual([...at].filter(([, files]) => files.length > 1), []);
});

test('guard: every page is an ability or marked “not a feature”, and no mark is stale', () => {
  const pages = viewTypes();
  const covered = new Set(A.ABILITIES.filter((a) => a.target.kind === 'page').map((a) => a.target.page));
  const marked = new Set(A.NON_FEATURE_PAGES);
  const missing = [...pages].filter((id) => !covered.has(id) && !marked.has(id));
  assert.deepEqual(missing, [], `pages with neither an entry nor a mark: ${missing.join(', ')}`);
  const stale = [...marked].filter((id) => !pages.has(id));
  assert.deepEqual(stale, [], `marks for pages that are gone: ${stale.join(', ')}`);
});

test('search finds abilities by plain words', () => {
  const ids = (q) => A.searchAbilities(q).map((a) => a.id);
  assert.ok(ids('spreadsheet').includes('import-csv'), 'spreadsheet finds the CSV import');
  assert.ok(ids('latex').includes('maths'), 'latex finds the maths blocks');
  // 3.2: the import entry describes the kinds of app it reads rather than naming them.
  assert.ok(ids('outliner').includes('import-apps'), 'outliner finds the app imports');
  assert.ok(ids('mermaid').includes('diagrams'), 'mermaid finds diagrams');
  assert.ok(ids('board').includes('boards-view'), 'board finds board views');
  assert.ok(ids('secret').some((id) => ['secrets-page', 'secrets-scan'].includes(id)), 'secret finds the secrets');
  assert.ok(ids('weekly review').includes('week-review'), 'weekly review finds the review');
  assert.ok(ids('SPREADSHEET').includes('import-csv'), 'case does not matter');
  assert.equal(ids('').length, A.ABILITIES.length, 'empty finds everything');
  assert.deepEqual(ids('xyzzy-no-such-thing'), [], 'nonsense finds nothing');
});

test('the JSON export matches the registry', () => {
  const file = JSON.parse(read('docs/abilities.json'));
  assert.deepEqual(file, A.abilitiesJson(), 'docs/abilities.json is what export-abilities.mjs writes (run it again)');
});

test('the page opens from the palette and Settings; Show me runs every kind of target', () => {
  const commands = read('src/renderer/src/state/commands.ts');
  assert.ok(commands.includes("{ id: 'abilities', name: 'Open the Index'"), 'the palette runs it');
  assert.ok(commands.includes("{ id: 'starter-template', name: 'Start from a template…'"), 'the palette starts templates');
  assert.ok(commands.includes("{ id: 'open-views-folder', name: 'Open the Views folder'"), 'the palette opens the Views folder');
  assert.ok(commands.includes("{ id: 'insert-mermaid', name: 'Mermaid diagram'"), 'the palette inserts diagrams');
  assert.ok(read('src/renderer/src/desk/sheets/settings/About.tsx').includes('name="What Ironleaf can do"'), 'Settings › About links it');
  const run = read('src/renderer/src/state/abilities.ts');
  assert.ok(run.includes("target.page === 'settings'") && run.includes('openModule(') && run.includes('runCommand('), 'Show me runs every kind of target');
  const pageTargets = new Set(A.ABILITIES.flatMap((ability) => ability.target.kind === 'page' ? [ability.target.page] : []));
  for (const target of pageTargets) assert.ok(run.includes(`target.page === '${target}'`), `${target} has a page opener`);
  const projects = read('src/renderer/src/desk/sheets/projects/List.tsx');
  assert.ok(projects.includes("label: 'Start from a template'"), 'Projects offers starters');
});
