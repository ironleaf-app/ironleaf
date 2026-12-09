// node --test tests/day-routine.test.mjs — Plan my day and Shut down (3.1, 9 Dec 2026; src/shared/day-routine.ts),
// and the Today side of start, planned and Someday marks (src/shared/hub.ts groupDue). Made-up tasks; a fixed today
// (Wednesday 9 December 2026).
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-day-routine-'));
let D;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/day-routine.ts'))};\nexport { groupDue } from ${JSON.stringify(path.join(root, 'src/shared/hub.ts'))};\nexport { parseTaskLine } from ${JSON.stringify(path.join(root, 'src/shared/tasks.ts'))};\n`);
  await build({ input: entry, platform: 'node', external: ['yaml'], output: { file: path.join(work, 'd.mjs'), format: 'esm' }, logLevel: 'silent' });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml'));
  D = await import(pathToFileURL(path.join(work, 'd.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const TODAY = '2026-12-09';
const REF = new Date(2026, 11, 9, 10);
const mk = (text, extra = {}) => {
  const p = D.parseTaskLine(text.startsWith('- [') ? text : `- [ ] ${text}`, REF);
  return { ...p, key: p.text, path: 'A.md', line: 0, ...extra };
};

test('Plan my day offers late, due, planned, Someday and a few undated, never what starts later', () => {
  const tasks = [mk('Late one 📅 2026-12-07'), mk('Later late 📅 2026-12-08'), mk('Due 📅 2026-12-09'), mk('Planned ⏳ 2026-12-09'), mk('Dream #someday'), mk('Loose'), mk('Not yet 🛫 2026-12-20'), mk('- [x] Done 📅 2026-12-09')];
  const g = D.planGroups(tasks, TODAY);
  assert.deepEqual(g.late.map((t) => t.words), ['Later late', 'Late one']);
  assert.deepEqual(g.due.map((t) => t.words), ['Due']);
  assert.deepEqual(g.planned.map((t) => t.words), ['Planned']);
  assert.deepEqual(g.someday.map((t) => t.words), ['Dream #someday']);
  assert.deepEqual(g.undated.map((t) => t.words), ['Loose']);
  assert.equal(D.plannedAlready(tasks[2], TODAY), true);
  assert.equal(D.plannedAlready(tasks[0], TODAY), false);
});

test('Shut down asks about today’s open work, and counts what got done today', () => {
  const tasks = [mk('Due 📅 2026-12-09'), mk('Planned ⏳ 2026-12-09'), mk('Tomorrow 📅 2026-12-10'), mk('- [x] Ticked 📅 2026-12-09 ✅ 2026-12-09'), mk('- [x] Old ✅ 2026-12-01')];
  assert.deepEqual(D.shutdownRows(tasks, TODAY).map((t) => t.words), ['Due', 'Planned']);
  assert.deepEqual(D.doneToday(tasks, TODAY).map((t) => t.words), ['Ticked']);
});

test('the day as time blocks', () => {
  assert.equal(D.planStart(new Date(2026, 11, 9, 7, 10)), 540);
  assert.equal(D.planStart(new Date(2026, 11, 9, 10, 7)), 615);
  const b = D.timeBlocks([{ key: 'a', text: 'A ⏱ 1h' }, { key: 'b', text: 'B' }, { key: 'c', text: 'C', minutes: 15 }], 540);
  assert.deepEqual(b, [{ key: 'a', from: 540, to: 600, guessed: false }, { key: 'b', from: 600, to: 630, guessed: true }, { key: 'c', from: 630, to: 645, guessed: false }]);
  assert.equal(D.clockAt(615), '10:15');
});

test('Today leaves out what starts later or is for some day, and lists today’s plan under Today', () => {
  const now = REF.getTime();
  const t = (text, due = null) => ({ key: text, path: 'A.md', title: 'A', line: 0, text, words: text, due });
  const g = D.groupDue([t('Starts later 🛫 2026-12-20', '2026-12-08'), t('Someday #someday', '2026-12-09'), t('Planned ⏳ 2026-12-09'), t('Late', '2026-12-08'), t('Loose')], [], now);
  assert.deepEqual(g.overdue.map((e) => e.item.text), ['Late']);
  assert.deepEqual(g.today.map((e) => e.item.text), ['Planned ⏳ 2026-12-09']);
  assert.deepEqual(g.undated.map((e) => e.text), ['Loose']);
});
