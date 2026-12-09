// node --test tests/timeline-plan.test.mjs — the Projects › Timeline planner's pure parts (3.1, 9 Dec 2026): bars from
// start to due with a led-in start, share done, key dates spread apart, a four-step zoom scale that fills the card,
// look-alike status reports folded into their project, groups, clash pairs, and what a drag writes back.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-tlplan-'));
let P, T;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * as P from ${JSON.stringify(path.join(root, 'src/shared/timeline-plan.ts'))};\nexport * as T from ${JSON.stringify(path.join(root, 'src/shared/timeline.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'plan.mjs'), format: 'esm' }, logLevel: 'silent' });
  ({ P, T } = await import(pathToFileURL(path.join(work, 'plan.mjs')).href));
});
after(() => rmSync(work, { recursive: true, force: true }));

const day = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / 86400000);
const TODAY = day(2026, 12, 9);
const project = (over = {}) => ({ name: 'Studio Fit-out', status: 'active', tags: [], summary: '', next: [], dates: [], people: [], risks: [], decisions: [], updates: [], documents: [], notes: '', extra: [], ...over });
const row = (p, file = 'Work/Projects/Studio Fit-out/Studio Fit-out.md') => T.projectTimeline(file, project(p), TODAY);

describe('bars span start to due', () => {
  test('both written: the whole span, late ones overrun to today', () => {
    const b = P.planBar(row({ started: '2026-10-01', due: '2026-11-30' }), TODAY);
    assert.deepEqual({ d1: b.d1, d2: b.d2, lead: b.lead, open: b.open }, { d1: day(2026, 10, 1), d2: day(2026, 11, 30), lead: false, open: false });
    assert.equal(b.overrun, 9, 'nine days past due, not done');
    assert.equal(P.planBar(row({ status: 'done', started: '2026-10-01', due: '2026-11-30' }), TODAY).overrun, 0, 'a finished one never overruns');
  });
  test('no start: leads in from the first key date, else two weeks', () => {
    const b = P.planBar(row({ due: '2027-01-08', dates: [{ when: '2026-11-20', what: 'Survey' }, { when: '2026-12-15', what: 'Build' }] }), TODAY);
    assert.equal(b.d1, day(2026, 11, 20));
    assert.equal(b.lead, true);
    const c = P.planBar(row({ due: '2027-01-08' }), TODAY);
    assert.equal(c.d1, day(2027, 1, 8) - 14);
  });
  test('no due: runs to the last key date, open at its end; neither: a faded span of its dates or nothing', () => {
    const b = P.planBar(row({ started: '2026-11-01', dates: [{ when: '2027-02-01', what: 'Go-live' }] }), TODAY);
    assert.equal(b.d2, day(2027, 2, 1));
    assert.equal(b.open, true);
    const s = P.planBar(row({ dates: [{ when: '2026-11-01', what: 'A' }, { when: '2026-12-20', what: 'B' }] }), TODAY);
    assert.ok(s.lead && s.open);
    assert.equal(P.planBar(row({ dates: [{ when: '2026-11-01', what: 'A' }] }), TODAY), undefined);
  });
});

test('share done: its own figure, else its ticked steps; finished is all done', () => {
  assert.equal(P.doneShare(62.4, [], false), 62);
  assert.equal(P.doneShare(undefined, [{ done: true }, { done: false }, { done: true }, {}], false), 50);
  assert.equal(P.doneShare(undefined, [], false), undefined);
  assert.equal(P.doneShare(10, [], true), 100);
});

test('key dates spread apart: on the line, above, below, then folded into the nearest', () => {
  const r = row({ dates: [1, 2, 3, 4].map((d) => ({ when: `2026-12-1${d}`, what: `Step ${d}` })) });
  const ds = P.spreadDiamonds(r.marks, (d) => (d - TODAY) * 2, 16);
  assert.equal(ds.length, 3, 'three lanes hold three that sit 2px apart');
  assert.deepEqual(ds.map((d) => d.lane).sort(), [-1, 0, 1]);
  assert.equal(ds.reduce((n, d) => n + d.more.length, 0), 1, 'the fourth folds in, never lost');
  const wide = P.spreadDiamonds(r.marks, (d) => (d - TODAY) * 30, 16);
  assert.ok(wide.every((d) => d.lane === 0), 'with room they all sit on the line');
  // 3.1 (9 Dec 2026, polish 2): a coarse zoom keeps one lane; the crowd folds into "+n", never a stack, never lost.
  const year = P.spreadDiamonds(r.marks, (d) => (d - TODAY) * 2, P.DIAMOND_PACK.year.gap, P.DIAMOND_PACK.year.lanes);
  assert.ok(year.every((d) => d.lane === 0), 'Year zoom draws every diamond on the line');
  assert.equal(year.length + year.reduce((n, d) => n + d.more.length, 0), ds.length + ds.reduce((n, d) => n + d.more.length, 0), 'every date still counted');
  assert.ok(year.length < ds.length, 'and fewer diamonds are drawn');
});

test('the scale: four zooms, always filling the room it has', () => {
  for (const z of P.PLAN_ZOOMS) {
    const { from, to } = P.planRange([day(2027, 3, 1)], TODAY, z, 2000 / P.PLAN_PPD[z]);
    assert.ok(to - from + 1 >= 2000 / P.PLAN_PPD[z] - 1, `${z} fills 2000 px`);
    assert.ok(from <= TODAY - 30 && to >= day(2027, 3, 1), `${z} holds today and every date`);
    const t = P.planTicks(from, to, z);
    assert.ok(t.minor.length >= 2 && t.major.length >= 1, `${z} has two lines of labels`);
    assert.ok(t.minor.every((x, i) => i === 0 || x.day > t.minor[i - 1].day), `${z} steps run forward`);
  }
  assert.equal(P.planTicks(day(2026, 12, 1), day(2027, 2, 1), 'month').minor[1].label, 'Jan');
  assert.equal(P.planTicks(day(2026, 1, 1), day(2026, 12, 31), 'year').minor[2].label, 'Q3');
});

test('a status report with its project’s name folds into the project: one row, its dates kept', () => {
  const main = row({ owner: 'Sam Lee', due: '2027-01-08', dates: [{ when: '2026-12-15', what: 'Build' }] });
  const report = T.projectTimeline('Work/Projects/Studio Fit-out/Studio Fit-out — Status 19 Nov 2026.md', project({ updates: [{ date: '2026-11-19', what: 'Status' }], dates: [{ when: '2026-12-15', what: 'Build' }, { when: '2026-12-20', what: 'Handover' }] }), TODAY);
  const other = T.projectTimeline('Work/Projects/Other/Studio Fit-out.md', project({}), TODAY);
  const out = P.foldTwins([report, main, other]);
  assert.equal(out.length, 2, 'same name in another folder stays its own row');
  const m = out.find((r) => r.path.endsWith('Fit-out/Studio Fit-out.md'));
  assert.ok(m, 'the project’s own file is the row kept');
  assert.equal(m.marks.filter((x) => x.kind === 'date').length, 2, 'a repeated key date shows once, a new one joins');
  assert.ok(m.marks.filter((x) => x.path !== m.path).every((x) => !x.movable), 'a report’s dates are not dragged from here');
});

test('groups by area, status and owner, each a waterfall by start', () => {
  const a = T.projectTimeline('01 Work/Projects/A/A.md', project({ name: 'A', started: '2026-12-01', due: '2027-01-01' }), TODAY);
  const b = T.projectTimeline('01 Work/Projects/B/B.md', project({ name: 'B', started: '2026-11-01', due: '2027-01-01', owner: 'Ana' }), TODAY);
  const c = T.projectTimeline('02 Personal/C.md', project({ name: 'C', status: 'planning', due: '2027-01-01' }), TODAY);
  assert.equal(P.areaOf('01 Work/Projects/A/A.md'), 'Work');
  assert.equal(P.areaOf('Loose.md'), 'Vault');
  const area = P.planGroups([a, b, c], 'area', TODAY);
  assert.deepEqual(area.map((g) => g.label), ['Personal', 'Work']);
  assert.deepEqual(area[1].rows.map((r) => r.name), ['B', 'A'], 'earliest start first');
  assert.equal(P.planGroups([a, b, c], 'status', TODAY)[0].label, 'Active');
  assert.ok(P.planGroups([a, b, c], 'owner', TODAY).some((g) => g.label === 'No owner'));
});

test('clashes come as pairs and stop once a day on the lane', () => {
  const pa = T.projectTimeline('W/A.md', project({ name: 'A', owner: 'Ana', due: '2027-01-08', people: [{ name: 'Kim' }] }), TODAY);
  const pb = T.projectTimeline('W/B.md', project({ name: 'B', owner: 'Ana', due: '2027-01-08', people: [{ name: 'Kim' }] }), TODAY);
  const pairs = P.clashPairs(T.findProblems([pa, pb], TODAY));
  assert.equal(pairs.length, 1);
  assert.deepEqual([pairs[0].a, pairs[0].b].sort(), ['W/A.md', 'W/B.md']);
  const stops = P.clashStops(pairs);
  assert.deepEqual(stops.map((s) => s.count), [1]);
});

describe('a drag writes back the project’s own start and due', () => {
  const both = () => row({ started: '1/12/2026', due: '2027-01-08' });
  test('moving the body shifts both, written as before', () => {
    const bar = P.planBar(both(), TODAY);
    const next = P.dragBar(bar, 'move', 7);
    assert.deepEqual(P.dragEdits(both(), bar, next, 'move'), [
      { kind: 'set', field: 'started', value: '8/12/2026' },
      { kind: 'set', field: 'due', value: '2027-01-15' },
    ]);
  });
  test('an end writes that end and never passes the other', () => {
    const bar = P.planBar(both(), TODAY);
    assert.deepEqual(P.dragBar(bar, 'start', 400), { d1: bar.d2, d2: bar.d2 });
    assert.deepEqual(P.dragEdits(both(), bar, P.dragBar(bar, 'end', -8), 'end'), [{ kind: 'set', field: 'due', value: '2026-12-31' }]);
    assert.deepEqual(P.dragEdits(both(), bar, bar, 'end'), [], 'no move, no write');
  });
  test('a led-in bar moves its due only; giving its start a date writes the start', () => {
    const led = row({ due: '2027-01-08' });
    const bar = P.planBar(led, TODAY);
    assert.deepEqual(P.dragEdits(led, bar, P.dragBar(bar, 'move', 1), 'move').map((e) => e.field), ['due']);
    assert.deepEqual(P.dragEdits(led, bar, P.dragBar(bar, 'start', -3), 'start').map((e) => e.field), ['started']);
  });
  test('words for the label and the toast', () => {
    assert.equal(P.rangeWords(day(2026, 12, 9), day(2027, 1, 8), TODAY), '9 Dec 2026 – 8 Jan 2027');
    assert.equal(P.rangeWords(day(2026, 12, 9), day(2026, 12, 20), TODAY), '9 Dec – 20 Dec');
  });
});

test('the planner is wired: it writes through the project edit with Undo, and reads again on every change', () => {
  const src = read('src/renderer/src/views/project/TimelinePlanner.tsx');
  assert.ok(src.includes('window.nv.projects.edit('), 'writes through the project file edit');
  assert.ok(src.includes('window.nv.projects.undo('), 'with Undo');
  assert.ok(src.includes('useApp((s) => s.revision)') && src.includes('}, [revision]);'), 'reads again when the notes change');
  for (const f of ['foldTwins(', 'planBar(', 'spreadDiamonds(', 'planGroups(', 'clashPairs(', 'dragEdits(', 'planTicks(']) assert.ok(src.includes(f), `uses ${f}`);
});
