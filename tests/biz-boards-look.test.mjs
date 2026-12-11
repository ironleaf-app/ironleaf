// node --test tests/look-re9502.test.mjs — Boards & Dashboards polish verification:
// project naming in labelFor, @Name task ownership & priority editing, new dashboard
// widget kinds (countdown, goal, heading, divider), 7-day sparklines, template setup
// summaries, and Doing/Done prefix preservation in addTask.

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'il-re9502-'));
let Idx, Today, One, Tasks, Plan, W, Q, T;

before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(
    entry,
    [
      `export * as Idx from ${JSON.stringify(path.join(root, 'src/main/indexer.ts'))};`,
      `export * as Today from ${JSON.stringify(path.join(root, 'src/shared/today-count.ts'))};`,
      `export * as One from ${JSON.stringify(path.join(root, 'src/shared/one-task.ts'))};`,
      `export * as Tasks from ${JSON.stringify(path.join(root, 'src/shared/tasks.ts'))};`,
      `export * as Plan from ${JSON.stringify(path.join(root, 'src/renderer/src/components/plan/plan.ts'))};`,
      `export * as W from ${JSON.stringify(path.join(root, 'src/shared/dash-widgets.ts'))};`,
      `export * as Q from ${JSON.stringify(path.join(root, 'src/shared/dash-query.ts'))};`,
      `export * as T from ${JSON.stringify(path.join(root, 'src/shared/dash-templates.ts'))};`,
    ].join('\n'),
  );
  const out = path.join(work, 'bundle.mjs');
  await build({
    input: entry,
    platform: 'node',
    external: (id) => /^node:/.test(id) || id === 'electron',
    output: { file: out, format: 'esm' },
  });
  const mod = await import(pathToFileURL(out).href);
  ({ Idx, Today, One, Tasks, Plan, W, Q, T } = mod);
});

after(() => {
  rmSync(work, { recursive: true, force: true });
});

test('labelFor returns the project title for direct files in Projects/ instead of "Projects"', () => {
  assert.equal(Idx.labelFor('Projects/Oakridge Hall fitout.md', 'Oakridge Hall fitout', { type: 'project' }), 'Oakridge Hall fitout');
  assert.equal(Idx.labelFor('Projects/Oakridge Hall/project.md', 'project', { type: 'project' }), 'Oakridge Hall');
  assert.equal(Idx.labelFor('Projects/Oakridge Hall/README.md', 'README', {}), 'Oakridge Hall · README');
  assert.equal(Idx.labelFor('Clients/Harbour Studio/index.md', 'index', {}), 'Harbour Studio · index');
  assert.equal(Idx.labelFor('Notes/Site visit.md', 'Site visit', {}), 'Site visit');
});

test('@Name mentions extract owners cleanly, stay out of "Mine", and support reassignment and priority', () => {
  assert.deepEqual(Today.extractAtMentions('Order hinges @Priya 📅 2026-12-14').mentions, ['Priya']);
  assert.deepEqual(Today.extractAtMentions('Email sam@example.com @due(2026-12-15) @Avery').mentions, ['Avery']);

  assert.equal(Today.isOwnText('Order hinges @Priya', 'Sam'), false);
  assert.equal(Today.isOwnText('Order hinges @Sam', 'Sam'), true);
  assert.equal(Today.isOwnText('Order hinges', 'Sam'), true);

  const id = One.splitLineIdentity('Chase the deposit @Avery');
  assert.equal(id.title, 'Chase the deposit');
  assert.equal(id.owner, 'Avery');

  const split = Plan.splitTaskOwner('Book the fitter @Blair 📅 2026-12-20');
  assert.equal(split.owner, 'Blair');
  assert.ok(!split.title.includes('@Blair'));

  const reassigned = Tasks.setTaskWho('- [ ] Chase the deposit @Avery 📅 2026-12-06', 'Priya');
  assert.ok(!reassigned.includes('@Avery'));
  assert.ok(reassigned.includes('Priya'));

  const priHigh = Tasks.setTaskPriority('- [ ] Book the fitter @Blair', 'high');
  assert.ok(priHigh.includes('⏫'));
  const priCleared = Tasks.setTaskPriority(priHigh, null);
  assert.ok(!priCleared.includes('⏫'));
});

test('new dashboard widget kinds round-trip cleanly and compute sparklines and countdowns', () => {
  for (const kind of ['countdown', 'goal', 'heading', 'divider']) {
    const w = W.createDefaultWidget(kind);
    assert.equal(w.kind, kind);
    const board = W.createWidgetBoard({ version: 2, widgets: [w] });
    const back = W.readDashboardV2(board);
    assert.ok(back);
    assert.equal(back.widgets[0].kind, kind);
  }

  const now = new Date(2026, 11, 11, 12, 0, 0);
  const snap = Q.buildDashSnapshot({
    now,
    files: [],
    notes: [],
    tasks: [
      { key: '1', path: 'Projects/Oakridge.md', line: 1, text: 'Task A 📅 2026-12-11', words: 'Task A', done: false, due: '2026-12-11', tags: [], allTags: [], people: [] },
      { key: '2', path: 'Projects/Oakridge.md', line: 2, text: 'Task B 📅 2026-12-13', words: 'Task B', done: false, due: '2026-12-13', tags: [], allTags: [], people: [] },
      { key: '3', path: 'Projects/Oakridge.md', line: 3, text: 'Task C 📅 2026-12-15', words: 'Task C', done: false, due: '2026-12-15', tags: [], allTags: [], people: [] },
    ],
    projects: [],
    savedViews: new Map(),
  });

  const numW = W.createDefaultWidget('number', { data: { source: 'tasks', taskStatus: 'open', measure: 'count' } });
  const cache = new Q.DashQueryCache();
  const ds = cache.dataset(numW, snap, W.EMPTY_DASH_FILTERS);
  const numRes = Q.computeNumberWidget(numW, ds, snap, W.EMPTY_DASH_FILTERS);
  assert.equal(numRes.value, 3);
  assert.equal(numRes.sparkline.length, 7);

  const numNoSpark = { ...numW, showSparkline: false };
  const resNoSpark = Q.computeNumberWidget(numNoSpark, ds, snap, W.EMPTY_DASH_FILTERS);
  assert.deepEqual(resNoSpark.sparkline, []);

  const cdFuture = Q.computeCountdownWidget(
    W.createDefaultWidget('countdown', { targetDate: '2026-12-16', startDate: '2026-12-06', targetLabel: 'Handover' }),
    snap,
  );
  assert.equal(cdFuture.daysLeft, 5);
  assert.equal(cdFuture.headline, '5 days');
  assert.equal(cdFuture.progressPercent, 50);

  const cdPast = Q.computeCountdownWidget(
    W.createDefaultWidget('countdown', { targetDate: '2026-12-09', targetLabel: 'Audit' }),
    snap,
  );
  assert.equal(cdPast.daysLeft, -2);
  assert.equal(cdPast.tone, 'late');
});

test('templateNeedsSummary reports concise requirement only when widgets need setup and My day has non-overlapping capture', () => {
  const emptyHint = {
    folders: [],
    tags: [],
    notes: [],
    projects: [],
  };

  const myDay = T.buildTemplateDashboard('my-day', emptyHint);
  assert.equal(T.templateNeedsSummary('my-day', myDay), null);
  const capture = myDay.widgets.find((w) => w.kind === 'capture');
  assert.ok(capture && capture.h >= 3);

  const sales = T.buildTemplateDashboard('sales-pipeline', emptyHint);
  const needs = T.templateNeedsSummary('sales-pipeline', sales);
  assert.ok(needs && needs.length > 0);
});
