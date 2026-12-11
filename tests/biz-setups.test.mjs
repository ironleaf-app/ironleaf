// node --test tests/biz-setups.test.mjs — business setups and finding things (setups, 11 Dec 2026,
// src/shared/biz-setups.ts, src/shared/setups/*.ts, src/shared/find-words.ts): the nine ready-made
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
let FW; // src/shared/find-words.ts
let V; // src/shared/views.ts
let P; // src/shared/project-file.ts
let F; // src/shared/frontmatter.ts
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, ['shared/biz-setups', 'shared/find-words', 'shared/views', 'shared/project-file', 'shared/frontmatter'].map((m, i) => `export * as m${i} from ${JSON.stringify(path.join(root, 'src', `${m}.ts`))};`).join('\n'));
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 't.mjs'), format: 'esm' }, logLevel: 'silent' });
  const all = await import(pathToFileURL(path.join(work, 't.mjs')).href);
  [B, FW, V, P, F] = [all.m0, all.m1, all.m2, all.m3, all.m4];
});
after(() => rmSync(work, { recursive: true, force: true }));

const TODAY = '2026-12-11';
const BAD = /[\\:*?"<>|#^\[\]]/;

test('the thirteen setups, each opening its main file', () => {
  assert.deepEqual(B.BIZ_SETUP_IDS, [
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

test('finding things: what people call things finds its command, misspellings too', () => {
  const ids = (q) => FW.findCommandsByWords(q);
  assert.ok(ids('kanban').includes('new-view-board'), 'kanban finds the board view');
  assert.ok(ids('kanban').includes('new-board'), 'kanban finds the boards worker too');
  assert.ok(ids('kanben').includes('new-view-board'), 'a misspelling still finds it');
  assert.ok(ids('whiteboard').includes('new-whiteboard'), 'whiteboard is known though its worker lands later');
  assert.ok(ids('team').some((id) => ['open-team', 'shared-spaces'].includes(id)), 'team finds its doors');
  assert.ok(ids('invite').includes('open-team'), 'invite finds the team door');
  assert.ok(ids('start a team').includes('start-team'), 'starting a team finds its door');
  assert.ok(ids('join a team').includes('join-team'), 'joining finds its door');
  assert.ok(ids('setup').includes('biz-setup'), 'setup finds the setup picker');
  assert.ok(ids('starter kit').includes('biz-setup'), 'starter kit finds the setup picker');
  assert.ok(ids('dashboard').includes('dashboards'), 'dashboard finds dashboards');
  assert.ok(ids('dashboard').includes('build-dashboard'), 'dashboard finds the builder too');
  assert.ok(ids('what can it do').includes('abilities'), 'what can it do finds the abilities page');
  assert.ok(ids('help').includes('abilities'), 'help finds the abilities page');
  assert.ok(ids('features').includes('abilities'), 'features finds the abilities page');
  assert.ok(ids('sso').includes('account-sign-in'), 'sso signs in');
  assert.ok(ids('sign in').includes('account-sign-in'), 'sign in signs in');
  assert.ok(ids('dashboard').includes('dashboards'), 'dashboard finds dashboards');
  assert.ok(ids('dashbord').includes('dashboards'), 'a misspelling still finds it');
  assert.ok(ids('calender').includes('new-view-calendar'), 'calender finds the calendar view');
  assert.ok(ids('gantt').includes('timeline'), 'gantt finds the timeline');
  assert.ok(ids('crm').includes('people'), 'crm finds people');
  assert.ok(ids('clients').includes('people'), 'clients finds people');
  assert.ok(ids('todo').includes('tasks'), 'todo finds tasks');
  assert.ok(ids('to do').includes('tasks'), 'to do finds tasks');
  assert.ok(ids('reminder').includes('plan-my-day'), 'reminder plans the day');
  assert.ok(ids('meeting').includes('meetings'), 'meeting finds meetings');
  assert.ok(ids('record').includes('record-meeting'), 'record records');
  assert.ok(ids('forms').includes('new-view'), 'forms come from a view');
  assert.ok(ids('invoice').includes('starter-template'), 'invoice starts from a setup');
  assert.ok(ids('backup').includes('export-everything'), 'backup exports');
  assert.ok(ids('sync').includes('export-everything'), 'sync backs up');
  assert.ok(ids('share').some((id) => ['shared-spaces', 'publish'].includes(id)), 'share shares');
  assert.ok(ids('export').includes('export-pdf'), 'export saves a pdf');
  assert.ok(ids('pdf').includes('open-pdf'), 'pdf opens the reader');
  assert.ok(ids('import').includes('import'), 'import imports');
  assert.deepEqual(ids(''), [], 'empty finds nothing');
  assert.deepEqual(ids('xyzzy-no-such-thing'), [], 'nonsense finds nothing');
  // Commands owned by other workers wait quietly: known ids pass, missing ones are skipped.
  const known = ['new-view-board', 'dashboards', 'tasks'];
  assert.ok(FW.matchFindCommands('kanban dashboard tasks', known).every((id) => known.includes(id)), 'only known ids');
  assert.deepEqual(FW.matchFindCommands('whiteboard', known), [], 'a missing worker command skips quietly');
  assert.deepEqual(FW.matchFindCommands('whiteboard', [...known, 'new-whiteboard']), ['new-whiteboard'], 'and lands when it exists');
});

test('the palette answers to what people call things, first', () => {
  const modals = read('src/renderer/src/components/Modals.tsx');
  assert.ok(modals.includes("from '../../../shared/find-words'"), 'the palette reads the words table');
  assert.ok(modals.includes('matchFindCommands(q,'), 'typed words resolve to commands');
  assert.ok(modals.includes('synonymRows'), 'synonym rows join the list');
  // A table match is never dropped when the command exists, and reads above the letter matches.
  assert.ok(modals.indexOf('...synonymRows,') < modals.indexOf('...matched.map('), 'table matches read first, in the same list');
  assert.ok(modals.includes('synonymRows.length > 0'), 'table matches stand above Pages');
  assert.ok(modals.includes('pagesFirst(q, commandRows.map(label), pageRows.map(label))'), 'an exactly-named page still outranks letter matches');
  const commands = read('src/renderer/src/state/commands.ts');
  assert.ok(commands.includes("{ id: 'business-setup', name: 'Set up for a business…'"), 'the palette sets up');
  assert.ok(commands.includes("{ id: 'biz-setup', name: 'Set up for a business…', aliasOf: 'business-setup'"), 'setup answers by the table’s id too');
  assert.ok(!commands.includes('what-can-do'), 'no What can it do command any more');
  const words = read('src/shared/find-words.ts');
  for (const id of ['new-board', 'new-whiteboard', 'open-team', 'start-team', 'join-team', 'biz-setup', 'dashboards']) {
    assert.ok(words.includes(`command: '${id}'`), `the table names ${id}`);
  }
});

test('help words and the About door open the abilities page, never a second page', () => {
  const ws = read('src/renderer/src/state/workspace.ts');
  assert.ok(!ws.includes('biz-what'), 'no page of its own any more');
  const frame = read('src/renderer/src/views/Workspace.tsx');
  assert.ok(!frame.includes('biz-what') && !frame.includes('BizWhat'), 'the frame routes nothing to it');
  const sync = read('src/renderer/src/state/tabSync.ts');
  assert.ok(!sync.includes('biz-what'), 'no tab name for it');
  assert.ok(sync.includes("case 'abilities': return 'What Ironleaf can do'"), 'the tab is still named');
  const actions = read('src/renderer/src/state/actions.ts');
  assert.ok(!actions.includes('openBizWhat'), 'no opener for it');
  const about = read('src/renderer/src/components/about/AboutPage.tsx');
  assert.ok(about.includes('Open what Ironleaf can do') && about.includes('openAbilities('), 'Help opens the abilities page');
  assert.ok(!about.includes('openBizWhat'), 'Help opens nothing else');
  const registry = read('src/shared/abilities.ts');
  assert.ok(!registry.includes('what-can-do') && !registry.includes('biz-what'), 'no leftover marks for it');
  assert.ok(registry.includes("'biz-setup'"), 'the table’s alias is marked not-a-feature');
});

test('every door sets up: first run, New, Ctrl+K, Settings and Help', () => {
  assert.ok(read('src/renderer/src/views/HomeView.tsx').includes('Set up for a business'), 'first run offers it');
  assert.ok(read('src/renderer/src/state/noteTypes.ts').includes("label: 'Set up for a business…'"), 'the New menu offers it');
  assert.ok(read('src/renderer/src/components/Settings.tsx').includes('title="Set up for a business"'), 'Settings offers it');
  assert.ok(read('src/renderer/src/lib/settingsSearch.ts').includes("title: 'Set up for a business'"), 'Settings search finds it');
  const run = read('src/renderer/src/state/bizSetups.ts');
  assert.ok(run.includes('window.nv.files.create') && run.includes('planBizSetup'), 'the plan is written, existing files skipped');
  assert.ok(run.includes('window.nv.files.trash') && run.includes('Undo'), 'one press after Start undoes it');
  assert.ok(run.includes('includeExamples'), 'the tick box reaches the run');
  const picker = read('src/renderer/src/components/BizSetupPicker.tsx');
  assert.ok(picker.includes('What you get'), 'plain words, not file paths');
  assert.ok(picker.includes('Add examples so I can see how it works'), 'the tick box, off by default');
  assert.ok(picker.includes('const [examples, setExamples] = useState(false)'), 'examples stay out unless asked');
  assert.ok(picker.includes('planBizSetup(picked,') && picker.includes(', examples,'), 'the tick box reaches the plan and the run');
  assert.ok(picker.includes('>Set up<') || picker.includes("'Set up'"), 'one solid button sets up');
  assert.ok(picker.includes('bz-page') && picker.includes('<PageHead') && picker.includes('<BizSetupArt'), 'full-page studio with shared PageHead and bespoke SVG art');
  assert.ok(picker.includes('Folders') && picker.includes('Templates') && picker.includes('Board & calendar') && picker.includes('Checklists') && picker.includes('Dashboard'), 'visual preview tabs for every part');
  assert.ok(picker.includes('Business name') && picker.includes('How many people') && picker.includes('Parts to include'), 'three short shaping questions');
  assert.ok(picker.includes('Undo setup') && picker.includes('bz-home-hero'), 'designed business home screen with safe Undo');
  assert.ok(!picker.includes('Will be added') && !picker.includes('Already there, left alone'), 'no file-path preview any more');
  assert.ok(!picker.includes('files} files'), 'no bare file counts');
  const css = read('src/renderer/src/styles/biz-setups.css');
  assert.ok(css.includes('@container bz-page (max-width: 840px)'), 'stacks cleanly on narrow viewports');
  assert.ok(css.includes('@container bz-page (min-width: 2200px)'), 'expands into 5 columns on 3440px ultrawide');
  assert.ok(css.includes('.bz-card') && css.includes('var(--space-3)'), 'cards use design spacing tokens');
});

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

  // Every setup has templates, a live dashboard .canvas, category and highlights.
  for (const t of B.BIZ_SETUPS) {
    assert.ok(B.BIZ_SETUP_CATEGORIES.includes(t.category), `${t.id} belongs to a valid category`);
    assert.ok(t.highlights.length >= 3, `${t.id} lists highlights`);
    const plan = B.planBizSetup(t.id, t.folder, TODAY, []);
    assert.ok(plan.files.some((f) => f.path.includes('/Templates/')), `${t.id} includes note templates`);
    const dash = plan.files.find((f) => f.path.endsWith('.canvas'));
    assert.ok(dash, `${t.id} includes a live dashboard .canvas`);
    const parsedDash = JSON.parse(dash.text);
    assert.equal(parsedDash.dashboardV2?.version, 1, `${t.id} dashboard uses DashboardV2`);
    assert.ok(Array.isArray(parsedDash.dashboardV2?.widgets) && parsedDash.dashboardV2.widgets.length >= 5, `${t.id} dashboard has live widgets`);
  }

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
