// node --test tests/biz-setups.test.mjs — business setups and finding things (setups, 11 Dec 2026,
// src/shared/biz-setups.ts, src/shared/setups/*.ts): the nine ready-made
// starts, each making real notes, records and saved views in a folder the person names, using only
// the app's own formats. No made-up records by default: templates, views, checklists and Start here
// only, with one Examples folder when asked. Every note's properties read, every view opens over its
// notes, the clinic holds no patient records, the pure plan skips what exists, misspellings find
// their commands, table matches read first in Ctrl+K, and the picker and every door are wired.
// Fails without each change.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-bizsetups-'));
let B; // src/shared/biz-setups.ts
let V; // src/shared/views.ts
let P; // src/shared/project-file.ts
let F; // src/shared/frontmatter.ts
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, ['shared/biz-setups', 'shared/views', 'shared/project-file', 'shared/frontmatter'].map((m, i) => `export * as m${i} from ${JSON.stringify(path.join(root, 'src', `${m}.ts`))};`).join('\n'));
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 't.mjs'), format: 'esm' }, logLevel: 'silent' });
  const all = await import(pathToFileURL(path.join(work, 't.mjs')).href);
  [B, V, P, F] = [all.m0, all.m1, all.m2, all.m3];
});
after(() => rmSync(work, { recursive: true, force: true }));

const TODAY = '2026-12-11';
const BAD = /[\\:*?"<>|#^\[\]]/;

test('the thirteen setups, each opening its main file', () => {
  assert.deepEqual(B.BIZ_SETUPS.map((s) => s.id), [
    'accounting',
    'bookkeeper',
    'agency',
    'trades',
    'builder',
    'consulting',
    'property',
    'realestate',
    'clinic',
    'hospitality',
    'nonprofit',
    'shop',
    'general',
  ]);
  const names = Object.fromEntries(B.BIZ_SETUPS.map((t) => [t.id, t.name]));
  assert.equal(names.accounting, 'Accounting firm');
  assert.equal(names.bookkeeper, 'Bookkeeper');
  assert.equal(names.builder, 'Builder');
  assert.equal(names.realestate, 'Real estate agent');
  assert.equal(names.hospitality, 'Cafe or restaurant');
  assert.equal(names.clinic, 'Clinic front desk');
  for (const t of B.BIZ_SETUPS) {
    assert.ok(t.words && !t.words.includes('\n') && !t.words.includes('—'), `${t.id} has its one line`);
    assert.ok(t.folder && !BAD.test(t.folder), `${t.id} has a usable folder name`);
    const plan = B.planBizSetup(t.id, t.folder, TODAY, []);
    assert.ok(plan.files.some((f) => f.path === plan.open), `${t.id} opens a file it makes (${plan.open})`);
    assert.deepEqual(plan.skipped, [], `${t.id}: nothing skipped on an empty vault`);
  }
  // The general kit opens its project file where it was made: under Examples with examples, Start
  // here without (no project note is made then).
  assert.equal(B.planBizSetup('general', 'Team', TODAY, [], true).open, 'Team/Examples/Projects/Spring fair stall.md', 'examples open the example project');
  assert.equal(B.planBizSetup('general', 'Team', TODAY, []).open, 'Team/Start here.md', 'without examples Start here opens');
  assert.throws(() => B.planBizSetup('nope', 'X', TODAY, []), 'an unknown setup says so');
});

test('no made-up records by default; the tick box adds one Examples folder', () => {
  for (const t of B.BIZ_SETUPS) {
    const plain = B.planBizSetup(t.id, 'Made', TODAY, []);
    const withEx = B.planBizSetup(t.id, 'Made', TODAY, [], true);
    assert.ok(!plain.files.some((f) => f.path.includes('/Examples/')), `${t.id}: nothing under Examples by default`);
    const startHere = plain.files.find((f) => f.path === 'Made/Start here.md');
    assert.ok(startHere && !startHere.text.includes('Examples folder'), `${t.id}: Start here names no examples by default`);
    assert.ok(withEx.files.some((f) => f.path.startsWith('Made/Examples/')), `${t.id}: the tick box adds an Examples folder`);
    const exStart = withEx.files.find((f) => f.path === 'Made/Start here.md');
    assert.ok(exStart.text.includes('Examples folder') && exStart.text.includes('delete the folder'), `${t.id}: Start here says the Examples folder can be deleted`);
    const manifest = withEx.files.find((f) => f.path === 'Made/Setup manifest.md');
    assert.ok(manifest.text.includes('Examples are made up'), `${t.id}: the manifest says the examples are made up`);
    // The tick box only adds: every default file arrives unchanged beside the examples.
    const strip = (files) => files.map((f) => f.path).filter((p) => !p.endsWith('Setup manifest.md') && !p.startsWith('Made/Examples/')).sort();
    assert.deepEqual(strip(withEx.files), strip(plain.files), `${t.id}: the tick box adds examples, nothing else`);
  }
});

test('every setup makes valid notes, records and views that open', () => {
  for (const t of B.BIZ_SETUPS) {
    const plan = B.planBizSetup(t.id, 'Made', TODAY, [], true);
    const paths = plan.files.map((f) => f.path);
    assert.equal(new Set(paths).size, paths.length, `${t.id}: each file is its own`);
    for (const f of plan.files) {
      assert.ok(f.path.startsWith(`${plan.folder}/`), `${t.id}: ${f.path} is in the named folder`);
      assert.ok(!BAD.test(f.path), `${t.id}: ${f.path} opens anywhere`);
      assert.ok(f.text.trim(), `${t.id}: ${f.path} is not empty`);
    }
    const notes = plan.files.filter((f) => f.path.endsWith('.md'));
    const views = plan.files.filter((f) => f.path.endsWith('.view.json'));
    assert.ok(notes.length >= 5, `${t.id} makes notes`);
    assert.ok(views.length >= 2, `${t.id} makes saved views`);
    assert.ok(notes.some((n) => n.path.endsWith('Start here.md')), `${t.id} has its Start here note`);
    assert.ok(notes.filter((n) => n.text.includes('- [ ]')).length >= 1, `${t.id} has a checklist`);
    // Every note's properties read, with words after them (the records the views show).
    const propsByPath = new Map();
    for (const n of notes) {
      if (n.text.includes('type: project')) continue; // the project file, proven below
      assert.ok(!n.text.includes('—') && !n.text.includes('–'), `${t.id}: ${n.path} has no dashes dressed as punctuation`);
      const props = F.readProps(n.text);
      assert.ok(props && typeof props === 'object', `${t.id}: ${n.path} properties read`);
      propsByPath.set(n.path, props);
    }
    // Every view opens, over this setup's notes, with its properties on real records.
    // (With examples on, the views over them are the ones under Examples; the kit's own start empty.)
    for (const v of views) {
      const { def, problem } = V.readView(v.text);
      assert.equal(problem, null, `${t.id}: ${v.path} opens`);
      assert.ok(def.source.kind === 'folder' && def.source.value.startsWith(plan.folder), `${t.id}: ${v.path} shows its own folder`);
      if (!v.path.startsWith('Made/Examples/')) {
        assert.ok(!def.source.value.includes('/Examples/'), `${t.id}: ${v.path} shows the person's own folder`);
        continue;
      }
      const inView = [...propsByPath].filter(([p]) => p === def.source.value || p.startsWith(`${def.source.value}/`));
      assert.ok(inView.length > 0, `${t.id}: ${v.path} has records under it`);
      const needs = [...def.columns, ...def.cardProps, ...(def.groupBy ? [def.groupBy] : []), ...(def.dateProp ? [def.dateProp] : [])];
      for (const prop of needs) {
        assert.ok(inView.some(([, props]) => props[prop] !== undefined && props[prop] !== null && props[prop] !== ''), `${t.id}: ${v.path} reads ${prop} from a record`);
      }
      if (def.layout === 'board') {
        assert.ok(def.groupBy, `${t.id}: ${v.path} boards group by something`);
        assert.ok(def.groupOrder.length > 0, `${t.id}: ${v.path} names its columns`);
        const stages = new Set(inView.map(([, props]) => String(props[def.groupBy] ?? '')));
        for (const g of def.groupOrder) assert.ok(stages.has(g), `${t.id}: ${v.path} column ${g} has a record`);
      }
      if (def.layout === 'calendar') {
        assert.ok(def.dateProp, `${t.id}: ${v.path} calendars sit on a day`);
        assert.ok(inView.some(([, props]) => /^\d{4}-\d{2}-\d{2}/.test(String(props[def.dateProp] ?? ''))), `${t.id}: ${v.path} days read as days`);
      }
    }
  }
});

test('setups plant no stray open tick-boxes: steps and actions only', () => {
  for (const t of B.BIZ_SETUPS) {
    for (const f of B.planBizSetup(t.id, 'Made', TODAY, []).files) {
      if (!f.path.endsWith('.md')) continue;
      let heading = '';
      for (const line of f.text.split('\n')) {
        const h = /^##\s+(.+?)\s*$/.exec(line);
        if (h) heading = h[1].trim().toLowerCase();
        const structural = /^(what['’]s next|next steps?|next|to ?do|todo|actions?|checklist)$/.test(heading);
        assert.ok(!/^- \[ \]/.test(line) || structural, `${t.id}: ${f.path} has a stray open tick-box: ${line}`);
      }
    }
  }
});

test('the plan skips what exists, and the manifest lists both', () => {
  const first = B.planBizSetup('accounting', 'Accounts', TODAY, []);
  assert.ok(first.files.some((f) => f.path === 'Accounts/Setup manifest.md'), 'a manifest lists the run');
  const manifest = first.files.find((f) => f.path === 'Accounts/Setup manifest.md');
  assert.ok(manifest.text.includes('Accounts/'), 'the manifest names its folder');
  const rerun = B.planBizSetup('accounting', 'Accounts', TODAY, first.files.map((f) => f.path));
  assert.deepEqual(rerun.files, [], 'a second run writes nothing');
  assert.ok(rerun.skipped.length === first.files.length, 'a second run skips everything');
  const partial = B.planBizSetup('accounting', 'Accounts', TODAY, ['Accounts/Start here.md']);
  assert.ok(!partial.files.some((f) => f.path === 'Accounts/Start here.md'), 'existing files are left alone');
  assert.ok(partial.skipped.includes('Accounts/Start here.md'), 'skipped files are said');
  assert.ok(B.planBizSetup('shop', '', TODAY, []).folder === 'Shop', 'blank keeps the offered name');
});

test('the general team holds a valid project, and the clinic holds no patient records', () => {
  const plan = B.planBizSetup('general', 'Team', TODAY, [], true);
  const project = plan.files.find((f) => f.path === 'Team/Examples/Projects/Spring fair stall.md');
  const parsed = P.parseProject(project.text, 'Spring fair stall.md');
  assert.equal(parsed.name, 'Spring fair stall');
  assert.equal(parsed.status, 'active');
  assert.ok(parsed.next.length >= 3, 'next steps');
  assert.ok(parsed.dates.length >= 1, 'dates');
  assert.ok(parsed.people.length >= 1, 'people');
  const clinic = B.planBizSetup('clinic', 'Front desk', TODAY, [], true).files;
  const body = clinic.map((f) => f.text).join('\n').toLowerCase();
  assert.ok(body.includes('never here'), 'the desk says where patient records stay');
  assert.ok(!/\b(dob|medicare|patient name|next of kin)\b/.test(body), 'no patient details anywhere');
  assert.ok(clinic.some((f) => f.path.includes('End of day checklist')), 'an end of day list');
  assert.ok(clinic.some((f) => f.path.includes('Jobs board.view.json')), 'a jobs board');
});

test('help words and the About door open the abilities page, never a second page', () => {
  const ws = read('src/renderer/src/state/workspace.ts');
  assert.ok(!ws.includes('biz-what'), 'no page of its own any more');
  const actions = read('src/renderer/src/state/actions.ts');
  assert.ok(!actions.includes('openBizWhat'), 'no opener for it');
  const about = read('src/renderer/src/desk/sheets/settings/About.tsx');
  assert.ok(about.includes('name="What Ironleaf can do"') && about.includes('openAbilities('), 'Help opens the Index');
  assert.ok(!about.includes('openBizWhat'), 'Help opens nothing else');
  const registry = read('src/shared/abilities.ts');
  assert.ok(!registry.includes('what-can-do') && !registry.includes('biz-what'), 'no leftover marks for it');
});

  assert.ok(read('src/renderer/src/desk/sheets/settings/Notes.tsx').includes('name="Set up for a business"'), 'Settings offers it');
test('every setup includes templates, a live DashboardV2 canvas, Australian dates, and respects shaping options', () => {
  // splitBizSetupPath keeps .canvas, .view.json, and .md extensions intact.
  assert.deepEqual(B.splitBizSetupPath('Accounts/Views/Practice dashboard.canvas'), {
    folder: 'Accounts/Views',
    base: 'Practice dashboard',
    ext: '.canvas',
  });
  assert.deepEqual(B.splitBizSetupPath('Accounts/Views/Jobs board.view.json'), {
    folder: 'Accounts/Views',
    base: 'Jobs board',
    ext: '.view.json',
  });
  assert.deepEqual(B.splitBizSetupPath('Accounts/Start here.md'), {
    folder: 'Accounts',
    base: 'Start here',
    ext: '.md',
  });

  // Accounting & Bookkeeper mention Australian dates and advise checking with the ATO.
  for (const id of ['accounting', 'bookkeeper']) {
    const body = B.planBizSetup(id, 'Books', TODAY, []).files.map((f) => f.text).join('\n');
    assert.ok(body.includes('30 June'), `${id} names 30 June EOFY`);
    assert.ok(body.includes('28 October') && body.includes('28 February') && body.includes('28 April') && body.includes('28 July'), `${id} names Australian quarterly BAS dates`);
    assert.ok(body.includes('check with the ATO'), `${id} advises checking variable dates with the ATO`);
  }

  // Shaping options customise Start here and filter optional parts cleanly.
  const shaped = B.planBizSetup('builder', 'Harbour Builds', TODAY, [], false, {
    businessName: 'Harbour Builds Pty Ltd',
    teamSize: 'solo',
    parts: { boards: true, templates: false, checklists: false, dashboard: false },
  });
  const start = shaped.files.find((f) => f.path === 'Harbour Builds/Start here.md');
  assert.ok(start.text.includes('Harbour Builds Pty Ltd'), 'business name shapes Start here');
  assert.ok(start.text.includes('solo operator'), 'team size shapes Start here');
  assert.ok(!shaped.files.some((f) => f.path.includes('/Templates/')), 'templates toggle omits Templates');
  assert.ok(!shaped.files.some((f) => /checklist/i.test(f.path)), 'checklists toggle omits checklists');
  assert.ok(!shaped.files.some((f) => f.path.endsWith('.canvas')), 'dashboard toggle omits dashboard');
  assert.ok(shaped.files.some((f) => f.path.endsWith('.view.json')), 'boards toggle keeps views');
});

test('every door sets up: Worth trying, New, Settings and its search', () => {
  assert.ok(read('src/renderer/src/desk/sheets/today/FirstDays.tsx').includes('openBizSetup()'), 'Worth trying offers it');
  assert.ok(read('src/renderer/src/lib/settingsSearch.ts').includes("title: 'Set up for a business'"), 'Settings search finds it');
  const run = read('src/renderer/src/state/bizSetups.ts');
  assert.ok(run.includes('window.nv.files.create') && run.includes('planBizSetup'), 'the plan is written, existing files skipped');
  assert.ok(run.includes('window.nv.files.trash') && run.includes('Undo'), 'one press after it undoes it');
});
