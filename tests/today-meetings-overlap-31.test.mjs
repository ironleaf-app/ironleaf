// node --test tests/today-meetings-overlap-31.test.mjs — Today's hero meeting count matches the Meetings card for events
// over midnight (3.1 round 5, 10 Dec 2026). The card lists every calendar event that overlaps the day; the count filed
// each event under its start day only, so a 23:00 Friday to 01:00 Saturday event showed in Saturday's card while the
// hero said 0 Meetings, and a three-day all-day event counted only on its first day. Each day an event is on now counts.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-today-overlap-'));
let M;
before(async () => {
  process.env.TZ = 'Australia/Sydney';
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export { calendarDayCounts } from ${JSON.stringify(path.join(root, 'src/renderer/src/views/today/CalendarDayEvents.tsx'))};\n`);
  await build({ input: entry, platform: 'node', external: ['react', 'react/jsx-runtime'], output: { file: path.join(work, 'm.mjs'), format: 'esm', inlineDynamicImports: true }, logLevel: 'silent' });
  mkdirSync(path.join(work, 'node_modules', 'react'), { recursive: true });
  writeFileSync(path.join(work, 'node_modules', 'react', 'package.json'), '{"name":"react","type":"module","exports":{".":"./index.js","./jsx-runtime":"./index.js"}}');
  writeFileSync(path.join(work, 'node_modules', 'react', 'index.js'), 'export const useEffect = () => {}; export const useState = (v) => [v, () => {}]; export const jsx = () => null; export const jsxs = () => null; export const Fragment = null;');
  M = await import(pathToFileURL(path.join(work, 'm.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const timed = (start, end) => ({ start, end, allDay: false });
const allDay = (start, end) => ({ start, end, allDay: true });

test('an event over midnight counts on the day it runs into', () => {
  const ev = [timed('2026-12-11T23:00:00+11:00', '2026-12-12T01:00:00+11:00')];
  assert.deepEqual(M.calendarDayCounts(ev, '2026-12-12', '2026-12-12'), { '2026-12-12': 1 }, 'Saturday’s hero counts it, as the card lists it');
  assert.deepEqual(M.calendarDayCounts(ev, '2026-12-11', '2026-12-12'), { '2026-12-11': 1, '2026-12-12': 1 });
});

test('a three-day all-day event counts on each of its days, never the day after', () => {
  const ev = [allDay('2026-12-10', '2026-12-13')];
  assert.deepEqual(M.calendarDayCounts(ev, '2026-12-07', '2026-12-13'), { '2026-12-10': 1, '2026-12-11': 1, '2026-12-12': 1 });
  assert.deepEqual(M.calendarDayCounts(ev, '2026-12-11', '2026-12-11'), { '2026-12-11': 1 });
});

test('an ordinary event counts once, and one ending at midnight is not on the next day', () => {
  assert.deepEqual(M.calendarDayCounts([timed('2026-12-11T09:00:00+11:00', '2026-12-11T10:00:00+11:00')], '2026-12-07', '2026-12-13'), { '2026-12-11': 1 });
  assert.deepEqual(M.calendarDayCounts([timed('2026-12-11T22:00:00+11:00', '2026-12-12T00:00:00+11:00')], '2026-12-11', '2026-12-12'), { '2026-12-11': 1 });
  assert.deepEqual(M.calendarDayCounts([allDay('2026-12-11', '')], '2026-12-11', '2026-12-12'), { '2026-12-11': 1 });
});
