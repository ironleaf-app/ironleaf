// node --test tests/biz-dash.test.mjs — Business dashboards (dash): 12-column grid widgets,
// collision pushing, keyboard move/resize, undo/redo, deduplicated tasks, friendly dates,
// whole-dashboard filters (including Australian FY Jul-Jun), saved-view query reuse,
// all 8 job templates (populated and thin vaults), 5,000-note caching, and UI house rules.

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'il-biz-dash-'));
let W, G, Q, T, C;

before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(
    entry,
    [
      `export * as W from ${JSON.stringify(path.join(root, 'src/shared/dash-widgets.ts'))};`,
      `export * as G from ${JSON.stringify(path.join(root, 'src/shared/dash-grid.ts'))};`,
      `export * as Q from ${JSON.stringify(path.join(root, 'src/shared/dash-query.ts'))};`,
      `export * as T from ${JSON.stringify(path.join(root, 'src/shared/dash-templates.ts'))};`,
      `export * as C from ${JSON.stringify(path.join(root, 'src/shared/project-canvas.ts'))};`,
    ].join('\n'),
  );
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'dash.mjs'), format: 'esm' }, logLevel: 'silent' });
  ({ W, G, Q, T, C } = await import(pathToFileURL(path.join(work, 'dash.mjs')).href));
});

after(() => rmSync(work, { recursive: true, force: true }));

const NOW = new Date('2026-11-04T10:00:00');
const makeNote = (p, props = {}, tags = [], daysAgo = 2) => ({
  path: p,
  title: p.split('/').pop().replace(/\.md$/, ''),
  mtime: NOW.getTime() - daysAgo * 86_400_000,
  tags,
  props,
});

const makeTask = (overrides) => ({
  key: `${overrides.path}:${overrides.line ?? 0}:${overrides.words}`,
  done: false,
  mark: ' ',
  text: overrides.words,
  words: overrides.words,
  due: null,
  time: null,
  reminder: false,
  repeats: false,
  tags: [],
  links: [],
  path: 'Notes/General.md',
  title: 'General',
  line: 1,
  project: null,
  projectName: null,
  people: [],
  allTags: [],
  mtime: NOW.getTime() - 2 * 86_400_000,
  ...overrides,
});

// ── 1. File format, unknown fields & legacy conversion ──────────────────────────────────────────────────────────────

test('dashboardV2 preserves unknown fields on the canvas and on widgets during round-trip save', () => {
  const original = {
    nodes: [{ id: 'legacy-1', type: 'text', text: 'Keep me', x: 0, y: 0, width: 300, height: 200 }],
    edges: [],
    customTopLevel: { owner: 'studio-a', version: 9 },
    dashboardV2: {
      version: 1,
      futureBoardFlag: 'keep-board-flag',
      widgets: [
        {
          id: 'w-1',
          kind: 'number',
          title: 'Open tasks',
          x: 0,
          y: 0,
          w: 4,
          h: 2,
          futureWidgetField: 42,
        },
      ],
    },
  };
  const parsed = C.readBoardText(JSON.stringify(original));
  assert.equal(parsed.damaged, false);
  const v2 = W.readDashboardV2(parsed.board);
  assert.ok(v2);
  assert.equal(v2.futureBoardFlag, 'keep-board-flag');
  assert.equal(v2.widgets[0].futureWidgetField, 42);

  const saved = W.writeDashboardV2(parsed.board, v2);
  assert.deepEqual(saved.customTopLevel, { owner: 'studio-a', version: 9 });
  assert.equal(saved.nodes.length, 1);
  assert.equal(saved.dashboardV2.futureBoardFlag, 'keep-board-flag');
  assert.equal(saved.dashboardV2.widgets[0].futureWidgetField, 42);
});

test('legacy dashboards without dashboardV2 stay legacy and convert cleanly with Turn into widgets', () => {
  const legacy = {
    dashboardLayout: 'briefing',
    nodes: [
      { id: 's0', type: 'file', file: 'Projects/Kiln/Kiln.md', x: 0, y: 0, width: 460, height: 360, dashboardPanel: 'Status', dashboardTitle: 'Status', dashboardGroup: 's0', dashboardGroupTitle: 'Kiln' },
      { id: 's0-1', type: 'file', file: 'Projects/Kiln/Kiln.md', x: 500, y: 0, width: 460, height: 360, dashboardPanel: 'Next actions', dashboardTitle: 'Next actions', dashboardGroup: 's0', dashboardGroupTitle: 'Kiln' },
      { id: 's1', type: 'text', text: 'Workshop', x: 0, y: 420, width: 380, height: 250, dashboardTitle: 'Workshop', dashboardSource: { kind: 'folder', value: 'Workshop' } },
      { id: 's2', type: 'file', file: 'Views/Orders.view.json', x: 420, y: 420, width: 380, height: 250, dashboardTitle: 'Orders' },
    ],
    edges: [],
  };
  assert.equal(W.hasDashboardV2(legacy), false);
  const converted = W.convertLegacyToWidgets(legacy);
  assert.equal(converted.version, 1);
  assert.ok(converted.widgets.some((w) => w.kind === 'number'));
  assert.ok(converted.widgets.some((w) => w.kind === 'tasks'));
  assert.ok(converted.widgets.some((w) => w.kind === 'recent' && w.data?.noteSource?.value === 'Workshop'));
  assert.ok(converted.widgets.some((w) => w.kind === 'table' && w.data?.viewPath === 'Views/Orders.view.json'));
  const combined = W.writeDashboardV2(legacy, converted);
  assert.equal(combined.nodes.length, 4, 'original canvas nodes stay intact');
});

// ── 2. 12-column grid layout, collisions, keyboard & undo/redo ──────────────────────────────────────────────────────

test('12-column grid pushes colliding widgets out of the way, clamps edges, and supports arrows + Shift+arrows + undo/redo', () => {
  const w1 = W.createDefaultWidget('number', { id: 'a', x: 0, y: 0, w: 4, h: 2 });
  const w2 = W.createDefaultWidget('number', { id: 'b', x: 4, y: 0, w: 4, h: 2 });
  const w3 = W.createDefaultWidget('chart', { id: 'c', x: 0, y: 2, w: 8, h: 4 });
  let list = [w1, w2, w3];

  // Move 'a' onto 'b' -> 'b' moves out of the way with zero overlap
  list = G.moveWidget(list, 'a', 4, 0);
  const aAfter = list.find((w) => w.id === 'a');
  const bAfter = list.find((w) => w.id === 'b');
  assert.equal(aAfter.x, 4);
  assert.equal(aAfter.y, 0);
  assert.equal(G.rectsOverlap(aAfter, bAfter), false, 'moved widget never overlaps neighbour');

  // Keyboard: ArrowRight moves x by 1; Shift+ArrowRight widens w by 1
  const nudgedMove = G.nudgeWidgetByKey([w1, w2], 'a', 'ArrowRight', false);
  assert.equal(nudgedMove.find((w) => w.id === 'a').x, 1);
  assert.equal(G.rectsOverlap(nudgedMove[0], nudgedMove[1]), false);

  const nudgedResize = G.nudgeWidgetByKey([w1, w2], 'a', 'ArrowRight', true);
  assert.equal(nudgedResize.find((w) => w.id === 'a').w, 5);
  assert.equal(G.rectsOverlap(nudgedResize[0], nudgedResize[1]), false);

  // Duplicate and remove
  const dup = G.duplicateWidgetInGrid([w1, w2], 'a');
  assert.equal(dup.widgets.length, 3);
  assert.ok(dup.created);
  for (let i = 0; i < dup.widgets.length; i++) {
    for (let j = i + 1; j < dup.widgets.length; j++) {
      assert.equal(G.rectsOverlap(dup.widgets[i], dup.widgets[j]), false);
    }
  }
  const afterRemove = G.removeWidgetFromGrid(dup.widgets, dup.created.id);
  assert.equal(afterRemove.length, 2);

  // Undo / Redo stack
  let h = G.createHistory([w1]);
  h = G.pushHistory(h, [w1, w2]);
  h = G.pushHistory(h, [w1, w2, w3]);
  assert.equal(h.present.length, 3);
  h = G.undoHistory(h);
  assert.equal(h.present.length, 2);
  h = G.undoHistory(h);
  assert.equal(h.present.length, 1);
  h = G.redoHistory(h);
  assert.equal(h.present.length, 2);
});

// ── 3. Task deduplication, friendly dates & agreeing totals ─────────────────────────────────────────────────────────

test('dedupeDashboardTasks and dedupeActionRecords never list the same task twice and totals match lists', () => {
  const projectPath = 'Projects/Decking/Decking.md';
  const meetingPath = 'Meetings/2026-11-02 Site check.md';
  const rawTasks = [
    makeTask({
      path: projectPath,
      title: 'Decking',
      project: projectPath,
      projectName: 'Decking',
      words: 'Order spotted gum joists — Priya Patel',
      due: '2026-11-01',
      line: 12,
    }),
    makeTask({
      path: meetingPath,
      title: '2026-11-02 Site check',
      project: projectPath,
      projectName: 'Decking',
      words: 'Order spotted gum joists — Priya Patel',
      due: '2026-11-01',
      line: 8,
    }),
    makeTask({
      path: meetingPath,
      title: '2026-11-02 Site check',
      project: projectPath,
      projectName: 'Decking',
      words: 'Confirm council setback — Liam Chen',
      due: '2026-11-08',
      line: 9,
    }),
  ];

  const deduped = Q.dedupeDashboardTasks(rawTasks, new Map(), NOW);
  assert.equal(deduped.length, 2, 'duplicate task from project + meeting collapses to 1');
  assert.equal(deduped[0].path, projectPath, 'project row wins as primary');
  assert.equal(deduped[0].sourcePaths.length, 2, 'both provenance paths kept');

  // Verify legacy VaultRecord dedupe too
  const legacyRecords = [
    { id: 'proj:1', path: projectPath, project: projectPath, item: 'next:0', title: 'Order spotted gum joists', owner: 'Priya Patel', due: '2026-11-01' },
    { id: 'meet:8', path: meetingPath, project: projectPath, line: 8, title: 'Order spotted gum joists', owner: 'Priya Patel', due: '2026-11-01' },
    { id: 'meet:9', path: meetingPath, project: projectPath, line: 9, title: 'Confirm council setback', owner: 'Liam Chen', due: '2026-11-08' },
  ];
  assert.equal(Q.dedupeActionRecords(legacyRecords).length, 2);

  // Verify friendly dates never emit raw ISO
  assert.equal(Q.friendlyDate('2026-11-04', NOW), '4 Nov');
  assert.equal(Q.friendlyDate('2027-02-15', NOW), '15 Feb 2027');
  assert.equal(Q.friendlyRelativeDate('2026-11-04', NOW), 'Today');
  assert.equal(Q.friendlyRelativeDate('2026-11-05', NOW), 'Tomorrow');
  assert.equal(Q.friendlyRelativeDate('2026-11-01', NOW), '1 Nov');
});

test('saved view reuse, number targets and weekly deltas, board, calendar, timeline, progress, upcoming and recent widgets work end-to-end', () => {
  const viewFile = JSON.stringify({
    version: 1,
    source: { kind: 'folder', value: 'Projects' },
    layout: 'table',
    columns: ['status', 'budget', 'due'],
    filters: [{ prop: 'status', op: 'is-not', value: 'Archived' }],
  });
  const notes = [
    makeNote('Projects/Workshop.md', { type: 'project', status: 'Active', budget: 5000, due: '2026-11-12', progress: 40 }, ['work'], 1),
    makeNote('Projects/Gallery.md', { type: 'project', status: 'Done', budget: 3000, due: '2026-10-20', progress: 100 }, ['work'], 14),
    makeNote('Projects/Old Shed.md', { type: 'project', status: 'Archived', budget: 9000, due: '2026-09-01', progress: 100 }, ['work'], 40),
  ];
  const viewTexts = new Map([['Views/Projects.view.json', viewFile]]);
  const snapshot = Q.buildDashSnapshot({ revision: 2, notes, tasks: [], viewTexts, now: NOW });
  const cache = new Q.DashQueryCache();

  // Saved view source reuses runView and excludes Archived
  const viewNum = W.createDefaultWidget('number', {
    id: 'v-num',
    title: 'Active budget',
    target: 10000,
    prefix: '$',
    showDelta: true,
    data: { source: 'view', viewPath: 'Views/Projects.view.json', measure: 'sum', measureProp: 'budget', dateProp: 'due' },
  });
  // Verify saved-view weekly delta: Workshop (due 12 Nov) + Gallery (due 20 Oct <= 28 Oct) -> prior known ($3,000), delta +$5,000
  const dsView = cache.dataset(viewNum, snapshot, { datePreset: 'all' });
  assert.equal(dsView.rows.length, 2, 'saved view filter excludes Archived');
  const numRes = Q.computeNumberWidget(viewNum, dsView, snapshot);
  assert.equal(numRes.value, 8000);
  assert.equal(numRes.targetPercent, 80);
  assert.equal(numRes.delta, 5000, 'weekly delta compares against 7 days ago when prior dated records exist');
  assert.equal(numRes.deltaLabel, '+5,000 since last week');
  assert.equal(numRes.deltaTone, 'good');

  // Board, Calendar, Timeline, Progress, Upcoming, Recent
  const boardGroups = Q.computeBoardWidget(W.createDefaultWidget('board', { data: { source: 'view', viewPath: 'Views/Projects.view.json', groupBy: 'status' } }), dsView);
  assert.ok(boardGroups.some((g) => g.label === 'Active' && g.rows.length === 1));
  assert.ok(boardGroups.some((g) => g.label === 'Done' && g.rows.length === 1));

  const cal = Q.computeCalendarWidget(W.createDefaultWidget('calendar', { data: { source: 'view', viewPath: 'Views/Projects.view.json', dateProp: 'due' } }), dsView, snapshot);
  assert.equal(cal.byDay.get('2026-11-12')?.length, 1);

  const tl = Q.computeTimelineWidget(W.createDefaultWidget('timeline', { data: { source: 'view', viewPath: 'Views/Projects.view.json', dateProp: 'due' } }), dsView, snapshot);
  assert.equal(tl.spans.length, 2);

  const prog = Q.computeProgressWidget(W.createDefaultWidget('progress', { data: { source: 'projects' } }), cache.dataset(W.createDefaultWidget('progress', { data: { source: 'projects' } }), snapshot, { datePreset: 'all' }));
  assert.equal(prog.overall.total, 3);

  const up = Q.computeUpcomingWidget(W.createDefaultWidget('upcoming', { data: { source: 'view', viewPath: 'Views/Projects.view.json', dateProp: 'due' } }), dsView, snapshot);
  assert.equal(up.length, 1, 'Done items are skipped from upcoming dates');
  assert.equal(up[0].dateLabel, '12 Nov');

  const rec = Q.computeRecentWidget(W.createDefaultWidget('recent', { data: { source: 'view', viewPath: 'Views/Projects.view.json' } }), dsView, snapshot);
  assert.equal(rec[0].title, 'Workshop', 'most recently modified note leads');
});

// ── 4. Whole-dashboard filters (Australian FY Jul-Jun), measures, charts & workload ─────────────────────────────────

test('Australian financial year (Jul-Jun), dashboard filters, opt-out, measures, charts and workload totals all agree', () => {
  const fyNov = Q.resolveDateRange({ datePreset: 'fy' }, new Date('2026-11-04T10:00:00'));
  assert.equal(fyNov.from, '2026-07-01');
  assert.equal(fyNov.to, '2027-06-30');
  const fyFeb = Q.resolveDateRange({ datePreset: 'fy' }, new Date('2027-02-10T10:00:00'));
  assert.equal(fyFeb.from, '2026-07-01');
  assert.equal(fyFeb.to, '2027-06-30');

  const notes = [
    makeNote('Deals/Harbour Cafe.md', { stage: 'Proposal', amount: 12000, owner: 'Priya Patel', due: '2026-11-10' }, ['sales'], 1),
    makeNote('Deals/Bayside Clinic.md', { stage: 'Won', amount: 28000, owner: 'Liam Chen', due: '2026-11-02' }, ['sales'], 12),
    makeNote('Deals/Northside Gym.md', { stage: 'Proposal', amount: 8000, owner: 'Priya Patel', due: '2026-05-01' }, ['sales'], 20),
  ];
  const tasks = [
    makeTask({ path: 'Projects/Site/Site.md', project: 'Projects/Site/Site.md', projectName: 'Site', words: 'Pour slab — Priya Patel', due: '2026-11-01', line: 1 }),
    makeTask({ path: 'Projects/Site/Site.md', project: 'Projects/Site/Site.md', projectName: 'Site', words: 'Inspect frames — Priya Patel', due: '2026-11-12', line: 2 }),
    makeTask({ path: 'Projects/Site/Site.md', project: 'Projects/Site/Site.md', projectName: 'Site', words: 'Book crane — Liam Chen', due: '2026-11-03', line: 3 }),
  ];

  const snapshot = Q.buildDashSnapshot({ revision: 1, notes, tasks, now: NOW });
  const cache = new Q.DashQueryCache();

  // Sum / avg / min / max over Deals in FY 2026-27 (excludes 2026-05-01 which is prior FY!)
  const sumWidget = W.createDefaultWidget('number', {
    id: 'n-sum',
    title: 'FY Pipeline',
    data: { source: 'notes', noteSource: { kind: 'folder', value: 'Deals' }, measure: 'sum', measureProp: 'amount', dateProp: 'due' },
  });
  const dsFY = cache.dataset(sumWidget, snapshot, { datePreset: 'fy' });
  const sumRes = Q.computeNumberWidget(sumWidget, dsFY, snapshot);
  assert.equal(sumRes.value, 40000);
  assert.equal(sumRes.items.length, 2, 'drill-down matches exact FY notes');

  // Opt-out widget ignores FY filter and sees all 3 deals ($48,000)
  const optOutWidget = { ...sumWidget, id: 'n-all', ignoreFilters: true };
  const dsAll = cache.dataset(optOutWidget, snapshot, { datePreset: 'fy' });
  assert.equal(Q.computeNumberWidget(optOutWidget, dsAll, snapshot).value, 48000);
  assert.equal(Q.aggregateRows(dsAll.rows, 'average', 'amount'), 16000);
  assert.equal(Q.aggregateRows(dsAll.rows, 'min', 'amount'), 8000);
  assert.equal(Q.aggregateRows(dsAll.rows, 'max', 'amount'), 28000);

  // Stacked chart totals match sum of segments
  const chartW = W.createDefaultWidget('chart', {
    id: 'c-1',
    chartType: 'stacked',
    data: { source: 'notes', noteSource: { kind: 'folder', value: 'Deals' }, groupBy: 'stage', stackBy: 'owner', measure: 'sum', measureProp: 'amount' },
  });
  const chartRes = Q.computeChartWidget(chartW, dsAll, snapshot);
  assert.equal(chartRes.stacked, true);
  assert.equal(chartRes.total, 48000);
  const segSum = chartRes.series.reduce((s, ser) => s + ser.values.reduce((a, b) => a + b, 0), 0);
  assert.equal(segSum, chartRes.total, 'stacked chart segment sum agrees with chart total');

  // People & workload: Priya has 2 tasks (1 late), Liam has 1 task (1 late)
  const wlWidget = W.createDefaultWidget('workload', { id: 'wl-1', data: { source: 'tasks', taskStatus: 'open' } });
  const wl = Q.computeWorkloadWidget(cache.dataset(wlWidget, snapshot, { datePreset: 'all' }), snapshot);
  assert.equal(wl.totalItems, 3);
  assert.equal(wl.totalLate, 2);
  const priya = wl.people.find((p) => p.name === 'Priya Patel');
  assert.equal(priya.total, 2);
  assert.equal(priya.late, 1);
  assert.equal(priya.items.length, priya.total);
});

// ── 5. Strict template certainty (never invent meaning from unrelated properties like version: 1) ──────────────────

test('Money, Sales pipeline, Client work and Goals never invent meaning from version: 1 and ask Choose what to count when unsure', () => {
  // Vault with unrelated notes carrying `version: 1`, `order: 2`, `priority: 3` and only 1 note with `amount: 50`
  const unrelatedNotes = [
    makeNote('Docs/Spec.md', { version: 1, order: 2, status: 'Draft' }, ['docs']),
    makeNote('Docs/Guide.md', { version: 1, order: 3, priority: 1 }, ['docs']),
    makeNote('Notes/One receipt.md', { amount: 50 }, []), // only 1 note -> still not >= 2 notes!
  ];
  const uncertainCtx = { notes: unrelatedNotes, folders: ['Docs', 'Notes'], tags: ['docs'] };

  // Money in and out must NOT pick `version` or a single-note `amount`
  const moneyUnsure = T.buildTemplateDashboard('money', uncertainCtx);
  for (const w of moneyUnsure.widgets) {
    assert.notEqual(w.data?.measureProp, 'version', 'money template must never use version');
    assert.notEqual(w.data?.measureProp, 'order', 'money template must never use order');
    assert.notEqual(w.prefix, '$', 'unconfirmed money widget must never show a $ prefix');
  }
  assert.ok(moneyUnsure.widgets.some((w) => w.needsSetup === true), 'unconfirmed money widgets ask to choose what to count');
  assert.ok(moneyUnsure.widgets.some((w) => !w.needsSetup && w.data?.source === 'tasks'), 'other widgets on money template still work');

  // Sales pipeline must NOT count all unrelated notes as deals or use version: 1
  const salesUnsure = T.buildTemplateDashboard('sales-pipeline', uncertainCtx);
  assert.ok(salesUnsure.widgets.some((w) => w.needsSetup === true && w.title === 'Pipeline value'));
  assert.ok(salesUnsure.widgets.some((w) => w.needsSetup === true && w.title === 'Open deals'));
  assert.ok(salesUnsure.widgets.some((w) => !w.needsSetup && w.data?.source === 'tasks'), 'follow-up tasks still work');

  // Client work must NOT label all unrelated notes as client items
  const clientUnsure = T.buildTemplateDashboard('client-work', uncertainCtx);
  assert.ok(clientUnsure.widgets.some((w) => w.needsSetup === true && w.title === 'Client items'));
  assert.ok(clientUnsure.widgets.some((w) => !w.needsSetup && w.kind === 'workload'), 'workload still works');

  // Goals must NOT pretend unrelated notes are goals
  const goalsUnsure = T.buildTemplateDashboard('goals', uncertainCtx);
  assert.ok(goalsUnsure.widgets.some((w) => w.needsSetup === true && w.title === 'Active goals'));
  assert.ok(goalsUnsure.widgets.some((w) => !w.needsSetup && w.kind === 'progress'), 'task progress still works');

  // Now with >= 2 real money notes, Money in and out IS sure and uses `amount` with `$`
  const moneySureCtx = {
    notes: [
      makeNote('Finance/Timber invoice.md', { category: 'Materials', amount: 4200, date: '2026-10-15' }, ['finance']),
      makeNote('Finance/Paint order.md', { category: 'Materials', amount: 850, date: '2026-11-01' }, ['finance']),
      makeNote('Docs/Spec.md', { version: 1 }, ['docs']),
    ],
    folders: ['Finance', 'Docs'],
    tags: ['finance', 'docs'],
  };
  const moneySure = T.buildTemplateDashboard('money', moneySureCtx);
  const totalW = moneySure.widgets.find((w) => w.title === 'Total amount');
  assert.ok(totalW);
  assert.equal(totalW.needsSetup, undefined);
  assert.equal(totalW.prefix, '$');
  assert.equal(totalW.data?.measureProp, 'amount');
  assert.equal(totalW.data?.measure, 'sum');
});

// ── 6. Number polarity (more late = bad/danger), honest weekly delta, late-in-this-week workload & undated line charts ──

test('number polarity marks more late as bad (never green), hides unknown weekly deltas, and excludes No date from line charts', () => {
  // Polarity: late/overdue increases are 'bad', decreases are 'good'
  const notes = [
    makeNote('Issues/Old.md', { count: 2, date: '2026-10-20' }),
    makeNote('Issues/New.md', { count: 5, date: '2026-11-03' }),
  ];
  const tasks = [
    makeTask({ path: 'Projects/A/A.md', project: 'Projects/A/A.md', projectName: 'A', words: 'Late job — Priya Patel', due: '2026-10-25', line: 1 }),
    makeTask({ path: 'Projects/A/A.md', project: 'Projects/A/A.md', projectName: 'A', words: 'Due today — Priya Patel', due: '2026-11-04', line: 2 }),
  ];
  const snapshot = Q.buildDashSnapshot({ revision: 1, notes, tasks, now: NOW });
  const cache = new Q.DashQueryCache();

  const lateSeries = W.createDefaultWidget('number', {
    id: 'late-series',
    title: 'Late issues',
    lowerIsBetter: true,
    showDelta: true,
    data: { source: 'notes', noteSource: { kind: 'folder', value: 'Issues' }, measure: 'sum', measureProp: 'count', dateProp: 'date' },
  });
  const lateRes = Q.computeNumberWidget(lateSeries, cache.dataset(lateSeries, snapshot, { datePreset: 'all' }), snapshot);
  assert.equal(lateRes.delta, 5);
  assert.equal(lateRes.deltaTone, 'bad', 'more late things must use danger tone, never green');

  // Unknown last week: open task backlog & due-today never invent "+N since last week"
  const dueTodayW = W.createDefaultWidget('number', {
    id: 'due-today',
    title: 'Due today',
    showDelta: true,
    data: { source: 'tasks', taskStatus: 'open', taskWhen: 'today', measure: 'count' },
  });
  const dueTodayRes = Q.computeNumberWidget(dueTodayW, cache.dataset(dueTodayW, snapshot, { datePreset: 'all' }), snapshot);
  assert.equal(dueTodayRes.value, 1);
  assert.equal(dueTodayRes.delta, null, 'due-today has no known last-week figure');
  assert.equal(dueTodayRes.deltaLabel, '');

  // Line / area chart over time must exclude undated items instead of plotting "No date"
  const timedNotes = [
    makeNote('Ledger/A.md', { date: '2026-11-01', amount: 100 }),
    makeNote('Ledger/B.md', { date: '2026-11-03', amount: 250 }),
    makeNote('Ledger/C.md', { amount: 400 }),
    makeNote('Ledger/D.md', { amount: 150 }),
    makeNote('Ledger/E.md', { amount: 90 }),
  ];
  const snap2 = Q.buildDashSnapshot({ revision: 2, notes: timedNotes, tasks: [], now: NOW });
  const lineW = W.createDefaultWidget('chart', {
    id: 'over-time',
    chartType: 'line',
    data: { source: 'notes', noteSource: { kind: 'folder', value: 'Ledger' }, groupBy: 'date', measure: 'sum', measureProp: 'amount' },
  });
  const lineRes = Q.computeChartWidget(lineW, cache.dataset(lineW, snap2, { datePreset: 'all' }), snap2);
  assert.equal(lineRes.points.length, 2, 'only dated items plotted on line chart');
  assert.equal(lineRes.points.some((p) => p.key === '__empty__' || /no date/i.test(p.label)), false, 'No date never appears as a line point');
  assert.equal(lineRes.undatedCount, 3, 'reports exact count of undated items');
  assert.equal(lineRes.undatedItems.length, 3);
});

test('Team week includes late tasks belonging to named people (due in range OR late) and splits workload into late / this week / later with initials', () => {
  // Simulate 1,000 late tasks belonging to named people + 5 undated unassigned tasks + 3 due this week + 4 later
  const people = ['Priya Patel', 'Liam Chen', 'Tama Ross', 'Hana Sato', 'Noah Ward'];
  const tasks = [];
  for (let i = 0; i < 1000; i++) {
    tasks.push(
      makeTask({
        path: 'Projects/Build/Build.md',
        project: 'Projects/Build/Build.md',
        projectName: 'Build',
        words: `Late task ${i} — ${people[i % people.length]}`,
        due: '2026-10-15',
        line: i + 1,
      }),
    );
  }
  for (let i = 0; i < 3; i++) {
    tasks.push(
      makeTask({
        path: 'Projects/Build/Build.md',
        project: 'Projects/Build/Build.md',
        projectName: 'Build',
        words: `This week task ${i} — Priya Patel`,
        due: '2026-11-06',
        line: 2000 + i,
      }),
    );
  }
  for (let i = 0; i < 4; i++) {
    tasks.push(
      makeTask({
        path: 'Projects/Build/Build.md',
        project: 'Projects/Build/Build.md',
        projectName: 'Build',
        words: `Later task ${i} — Liam Chen`,
        due: '2026-11-25',
        line: 3000 + i,
      }),
    );
  }
  for (let i = 0; i < 5; i++) {
    tasks.push(
      makeTask({
        path: 'Notes/Scratch.md',
        words: `Undated unassigned ${i}`,
        due: null,
        line: 10 + i,
        mtime: NOW.getTime(),
      }),
    );
  }

  const snapshot = Q.buildDashSnapshot({ revision: 1, notes: [], tasks, now: NOW });
  const cache = new Q.DashQueryCache();
  const teamWeek = T.buildTemplateDashboard('team-week', { notes: [], folders: [], tags: [] });
  const wlWidget = teamWeek.widgets.find((w) => w.kind === 'workload');
  assert.ok(wlWidget);

  // Under Team week's default `{ datePreset: 'week' }` filter, late tasks for named people ARE included!
  const dsWeek = cache.dataset(wlWidget, snapshot, teamWeek.filters);
  const wlWeek = Q.computeWorkloadWidget(dsWeek, snapshot);
  assert.equal(wlWeek.totalLate, 1000, 'all 1,000 late tasks count in this week until done');
  assert.equal(wlWeek.totalItems, 1003, '1,000 late + 3 due this week (undated & next-month excluded)');
  const priyaWeek = wlWeek.people.find((p) => p.name === 'Priya Patel');
  assert.ok(priyaWeek);
  assert.equal(priyaWeek.late, 200);
  assert.equal(priyaWeek.thisWeek, 3);
  assert.equal(priyaWeek.later, 0);
  assert.equal(priyaWeek.initials.toLowerCase(), 'pp');

  // Under All dates, Liam's later tasks appear in the `later` bucket too
  const dsAll = cache.dataset(wlWidget, snapshot, { datePreset: 'all' });
  const wlAll = Q.computeWorkloadWidget(dsAll, snapshot);
  const liamAll = wlAll.people.find((p) => p.name === 'Liam Chen');
  assert.ok(liamAll);
  assert.equal(liamAll.late, 200);
  assert.equal(liamAll.later, 4);
  assert.equal(liamAll.total, 204);
});

// ── 7. All 8 job templates across 0 notes, 5 notes, and 1,000 tasks ───────────────────────────────────────────────────

test('all 8 job templates generate valid, non-overlapping 12-column layouts and compute cleanly with 0 notes, 5 notes, and 1,000 tasks', () => {
  assert.equal(T.DASH_TEMPLATES.length, 8);
  const zeroCtx = { notes: [], folders: [], tags: [], tasks: [] };
  const fiveNotesCtx = {
    notes: [
      makeNote('Deals/Acme Fitout.md', { stage: 'Negotiation', value: 15000, owner: 'Sam', due: '2026-11-20' }, ['sales']),
      makeNote('Deals/Bayside Shop.md', { stage: 'Proposal', value: 9000, owner: 'Sam', due: '2026-11-28' }, ['sales']),
      makeNote('Finance/Timber invoice.md', { category: 'Materials', amount: 4200, date: '2026-11-01' }, ['finance']),
      makeNote('Finance/Hardware bill.md', { category: 'Supplies', amount: 680, date: '2026-10-20' }, ['finance']),
      makeNote('Docs/Config.md', { version: 1 }, ['docs']),
    ],
    folders: ['Deals', 'Finance', 'Docs'],
    tags: ['sales', 'finance', 'docs'],
    tasks: [
      makeTask({ path: 'Projects/Deck/Deck.md', project: 'Projects/Deck/Deck.md', projectName: 'Deck', words: 'Call supplier — Sam', due: '2026-11-04', line: 1 }),
    ],
  };
  const bigTasks = Array.from({ length: 1000 }, (_, i) =>
    makeTask({
      path: `Projects/P${i % 8}/P${i % 8}.md`,
      project: `Projects/P${i % 8}/P${i % 8}.md`,
      projectName: `Project Alpha Long Name ${i % 8}`,
      words: `Deliver milestone ${i} — ${['Priya Patel', 'Liam Chen', 'Tama Ross'][i % 3]}`,
      due: i % 3 === 0 ? '2026-10-15' : i % 3 === 1 ? '2026-11-06' : '2026-11-24',
      line: i + 1,
    }),
  );
  const bigCtx = {
    notes: [
      makeNote('Projects/P0/P0.md', { type: 'project', status: 'Active', owner: 'Priya Patel', due: '2026-11-30', progress: 45 }),
      makeNote('Clients/Red Gum Co.md', { status: 'Active', owner: 'Priya Patel', due: '2026-11-18' }, ['client']),
      makeNote('Clients/Harbour Studio.md', { status: 'Review', owner: 'Liam Chen', due: '2026-11-22' }, ['client']),
      makeNote('Goals/Q4 Delivery.md', { status: 'On track', progress: 65, due: '2026-12-20' }, ['goal']),
      makeNote('Goals/Quality Bar.md', { status: 'Active', progress: 40, due: '2026-12-15' }, ['goal']),
    ],
    folders: ['Projects/P0', 'Clients', 'Goals'],
    tags: ['client', 'goal'],
    tasks: bigTasks,
  };

  for (const scenario of [zeroCtx, fiveNotesCtx, bigCtx]) {
    const snap = Q.buildDashSnapshot({ revision: 1, notes: scenario.notes, tasks: scenario.tasks, now: NOW });
    const cache = new Q.DashQueryCache();
    for (const tpl of T.DASH_TEMPLATES) {
      const v2 = T.buildTemplateDashboard(tpl.id, scenario);
      assert.equal(v2.version, 1);
      assert.ok(v2.widgets.length >= 6, `${tpl.id} has full set of widgets`);
      for (let i = 0; i < v2.widgets.length; i++) {
        const a = v2.widgets[i];
        assert.ok(a.x >= 0 && a.x + a.w <= 12, `${tpl.id} widget ${a.title} fits 12 columns`);
        for (let j = i + 1; j < v2.widgets.length; j++) {
          assert.equal(G.rectsOverlap(a, v2.widgets[j]), false, `${tpl.id} widgets do not overlap`);
        }
        if (!a.needsSetup && W.WIDGET_KIND_INFO[a.kind].dataBacked) {
          const ds = cache.dataset(a, snap, v2.filters ?? W.EMPTY_DASH_FILTERS);
          if (a.kind === 'number') {
            const r = Q.computeNumberWidget(a, ds, snap, v2.filters);
            assert.equal(Number.isFinite(r.value), true);
          } else if (a.kind === 'chart') {
            const r = Q.computeChartWidget(a, ds, snap);
            assert.equal(Number.isFinite(r.total), true);
          } else if (a.kind === 'workload') {
            const r = Q.computeWorkloadWidget(ds, snap);
            assert.ok(r.totalItems >= 0);
          }
        }
      }
    }
  }
});

// ── 6. 5,000-note performance & caching test ────────────────────────────────────────────────────────────────────────

test('5,000 notes snapshot, filter, aggregate and cache cleanly within budget', () => {
  const statuses = ['Planned', 'Active', 'Review', 'Done'];
  const owners = ['Priya Patel', 'Liam Chen', 'Tama Ross', 'Hana Sato', 'Noah Ward'];
  const notes = [];
  for (let i = 0; i < 5000; i++) {
    notes.push(
      makeNote(
        `Work/Note ${i}.md`,
        {
          status: statuses[i % statuses.length],
          owner: owners[i % owners.length],
          amount: (i % 50) * 10,
          due: `2026-11-${String((i % 28) + 1).padStart(2, '0')}`,
        },
        [i % 3 === 0 ? 'client' : 'internal'],
        i % 30,
      ),
    );
  }
  const t0 = performance.now();
  const snapshot = Q.buildDashSnapshot({ revision: 1, notes, tasks: [], now: NOW });
  const cache = new Q.DashQueryCache();
  const chartW = W.createDefaultWidget('chart', {
    id: 'perf-chart',
    chartType: 'bar',
    data: { source: 'notes', noteSource: { kind: 'all' }, groupBy: 'status', measure: 'sum', measureProp: 'amount' },
  });
  const ds1 = cache.dataset(chartW, snapshot, { datePreset: 'all' });
  const chart = Q.computeChartWidget(chartW, ds1, snapshot);
  const firstMs = performance.now() - t0;

  const t1 = performance.now();
  const ds2 = cache.dataset(chartW, snapshot, { datePreset: 'all' });
  const cachedMs = performance.now() - t1;

  assert.equal(ds1, ds2, 'cache returns identical dataset on repeated read');
  assert.equal(chart.points.length, 4);
  assert.equal(ds1.rows.length, 5000);
  assert.ok(firstMs < 1500, `5,000-note first pass took ${firstMs.toFixed(1)} ms`);
  assert.ok(cachedMs < 5, `cached read took ${cachedMs.toFixed(3)} ms`);
});

// ── 7. House rules & design token checks on our new files ───────────────────────────────────────────────────────────

test('new biz-dash CSS and TSX files obey all Ironleaf house rules (tokens, no !important, no ellipsis, no toUpperCase)', () => {
  const css = readFileSync(path.join(root, 'src/renderer/src/styles/biz-dash.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(\s*[\d.]/.test(css), false, 'no colour literals in biz-dash.css');
  assert.equal(/!important/.test(css), false, 'no !important in biz-dash.css');
  assert.equal(/text-overflow\s*:\s*ellipsis/.test(css), false, 'no ellipsis truncation in biz-dash.css');
  for (const m of css.matchAll(/\b(?:padding|margin|gap|row-gap|column-gap)(?:-[a-z-]+)?\s*:\s*([^;}]*)/g)) {
    assert.equal(/(?<![\w.-])(?:\d*\.)?[1-9]\d*(?:\.\d+)?px\b/.test(m[1]), false, `no raw px spacing in: ${m[0]}`);
  }
  for (const m of css.matchAll(/\bbox-shadow\s*:\s*([^;}]*)/g)) {
    assert.ok(/^\s*(?:none|var\(--e-[123]\))\s*$/.test(m[1]), `box-shadow must use --e-1..3 token: ${m[0]}`);
  }

  const tsxFiles = [
    'src/renderer/src/views/dash/DashChart.tsx',
    'src/renderer/src/views/dash/DashDrillDrawer.tsx',
    'src/renderer/src/views/dash/DashFilterBar.tsx',
    'src/renderer/src/views/dash/DashGridBoard.tsx',
    'src/renderer/src/views/dash/DashMiniPreview.tsx',
    'src/renderer/src/views/dash/DashWidgetEditor.tsx',
    'src/renderer/src/views/dash/DashWidgets.tsx',
    'src/renderer/src/views/dash/StartDashboard.tsx',
    'src/renderer/src/views/DashboardsPage.tsx',
    'src/renderer/src/components/DashboardStudio.tsx',
  ];
  for (const rel of tsxFiles) {
    const src = readFileSync(path.join(root, rel), 'utf8');
    assert.equal(/\.toUpperCase\(/.test(src), false, `no toUpperCase in ${rel}`);
    const badClickable = [...src.matchAll(/<(?:div|span|li)\b((?:[^>"'{}]|"[^"]*"|'[^']*'|\{[^{}]*\})*?)\bonClick=/g)].filter((m) => !/\brole=/.test(m[1]));
    assert.equal(badClickable.length, 0, `no clickable div/span/li without role in ${rel}`);
  }

  // Verify second-pass UI contracts directly in TSX sources
  const pageSrc = readFileSync(path.join(root, 'src/renderer/src/views/DashboardsPage.tsx'), 'utf8');
  assert.equal(/dash-offer/.test(pageSrc), false, 'template cards do not use coloured dash-offer stripes');
  assert.equal(/Use template/.test(pageSrc), false, 'no repeated Use template line');
  assert.ok(/saved\.length\s*>=\s*7/.test(pageSrc), 'search box only appears at 7 or more dashboards');

  const boardSrc = readFileSync(path.join(root, 'src/renderer/src/views/dash/DashGridBoard.tsx'), 'utf8');
  assert.equal(/All dashboards/.test(boardSrc), false, 'All dashboards button removed from widget dashboard header');
  assert.ok(/popover="auto"/.test(boardSrc), 'overflow actions sit in a native popover menu');

  const chartSrc = readFileSync(path.join(root, 'src/renderer/src/views/dash/DashChart.tsx'), 'utf8');
  assert.ok(/label\.length\s*>\s*14/.test(chartSrc), 'bar chart flips to horizontal when any label exceeds 14 chars');
  assert.ok(/biz-dash-sr-only/.test(chartSrc), 'chart drill-down chips are screen-reader-only');
});
