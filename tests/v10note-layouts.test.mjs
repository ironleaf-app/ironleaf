// node --test tests/v10note-layouts.test.mjs — note rooms draw gallery, timeline and chart (10.0 Endless Tech,
// v10records2, plan item 17 screens 1): the saved view tab and the note type page draw all eight layouts the same
// way, Display names the timeline's end and the chart's spec, and the picker offers all eight. Made-up notes.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = (p) => readFileSync(path.join(root, p), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-v10layouts-'));
let V;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  await build({ input: path.join(root, 'src/shared/views.ts'), platform: 'node', output: { file: path.join(work, 'views.mjs'), format: 'esm' }, logLevel: 'silent' });
  V = await import(pathToFileURL(path.join(work, 'views.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const rows = [
  { path: 'Notes/A.md', title: 'A', props: { due: '2026-11-10', end: '2026-11-12', status: 'Open', cost: 40 }, computed: {}, rolled: {} },
  { path: 'Notes/B.md', title: 'B', props: { due: '2026-11-11', status: 'Done', cost: 60 }, computed: {}, rolled: {} },
  { path: 'Notes/C.md', title: 'C', props: { status: 'Open' }, computed: {}, rolled: {} },
];

test('the picker offers all nine layouts (eight plus the papercuts map)', () => {
  assert.deepEqual(V.LAYOUTS, ['table', 'cards', 'list', 'board', 'calendar', 'gallery', 'timeline', 'chart', 'map']);
  assert.deepEqual(V.ALL_LAYOUTS, V.LAYOUTS);
});

test('the one page draws them all, a table when nothing else is asked', () => {
  const body = src('src/renderer/src/desk/sheets/view/NotesPage.tsx');
  for (const layout of V.LAYOUTS.filter((l) => l !== 'table')) assert.ok(body.includes(`case '${layout}'`), `draws ${layout}`);
  assert.ok(/default:\s*return \(\s*<Grid/.test(body), 'draws a table');
  assert.ok(!/DeepSeek|\bDSH\b|pi-ai/i.test(body), 'no engine names');
});

test('the row above a view names the timeline’s last day, the chart’s measure and the picture', () => {
  const page = src('src/renderer/src/desk/sheets/view/NotesPage.tsx') + src('src/renderer/src/desk/sheets/view/Chart.tsx');
  for (const words of ['No last day', 'How many', 'Picture']) assert.ok(page.includes(words), words);
});

test('long lists draw a page at a time, and undated ones have a tray', () => {
  assert.ok(src('src/renderer/src/desk/sheets/view/Lines.tsx').includes('useStep('), 'lists and cards');
  assert.ok(src('src/renderer/src/desk/sheets/view/Span.tsx').includes('useStep('), 'the timeline');
  assert.ok(src('src/renderer/src/desk/sheets/view/Span.tsx').includes('<Tray'), 'undated tray');
});

test('the chart adds up and suggests itself in plain words', () => {
  const data = V.chartData(rows, { type: 'bar', by: 'status', measure: 'count' });
  assert.ok(data.points.length >= 2);
  assert.equal(data.total, 3);
  assert.ok(data.caption && !/[—–]/.test(data.caption), 'caption in plain words');
  const cost = V.chartData(rows, { type: 'bar', by: 'status', measure: 'cost', agg: 'sum' });
  assert.equal(cost.total, 100);
  const suggested = V.suggestChart(rows);
  assert.ok(['bar', 'line', 'donut'].includes(suggested.type));
  assert.ok(suggested.by, 'suggests what each bar is');
});
