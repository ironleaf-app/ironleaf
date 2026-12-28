// node --test tests/folder-followups-today.test.mjs — item 2 (8 Nov 2026):
// Today's meetings and anything due today always reach Today, even from a
// kept-out folder. A missed meeting or due task hurts more than any noise.
// The rest of a kept-out folder stays out.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-followups-today-'));
let A;
let T;
let F;
let M;
let H;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(
    entry,
    [
      `export * as areas from ${JSON.stringify(path.join(root, 'src/shared/areas.ts'))};`,
      `export * as today from ${JSON.stringify(path.join(root, 'src/shared/today.ts'))};`,
      `export * as fewer from ${JSON.stringify(path.join(root, 'src/shared/fewer-folders.ts'))};`,
      `export * as hubShared from ${JSON.stringify(path.join(root, 'src/shared/hub.ts'))};`,
      '',
    ].join('\n'),
  );
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 's.mjs'), format: 'esm' }, logLevel: 'silent' });
  const S = await import(pathToFileURL(path.join(work, 's.mjs')).href);
  A = S.areas;
  T = S.today;
  F = S.fewer;
  H = S.hubShared;
  const mEntry = path.join(work, 'mentry.ts');
  writeFileSync(mEntry, `export { VaultIndex } from ${JSON.stringify(path.join(root, 'src/main/indexer.ts'))};\nexport { Hub } from ${JSON.stringify(path.join(root, 'src/main/hub.ts'))};\n`);
  await build({ input: mEntry, platform: 'node', external: ['yaml', 'electron'], output: { file: path.join(work, 'm.mjs'), format: 'esm' }, logLevel: 'silent' });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  try {
    symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml'), 'junction');
  } catch {}
  M = await import(pathToFileURL(path.join(work, 'm.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const QUIET = 'Archive';
const NOW = new Date(2026, 10, 8, 9, 0); // Sunday 8 November 2026
const T0 = NOW.getTime();
test('the hub’s day and due lists reach today from a kept-out folder; the rest stays out', async () => {
  const index = new M.VaultIndex();
  // A meeting today in the kept-out folder, and one tomorrow; a task due today, one tomorrow, one undated.
  index.set(`${QUIET}/Meetings/Standup.md`, '---\ntype: meeting\ndate: 2026-11-08\n---\n# Standup\n', T0, 10);
  index.set(`${QUIET}/Meetings/Planning.md`, '---\ntype: meeting\ndate: 2026-11-09\n---\n# Planning\n', T0, 10);
  index.set(`${QUIET}/Website refresh.md`, '# Website refresh\n\n- [ ] Pay the deposit 📅 2026-11-08\n- [ ] Order the till roll 📅 2026-11-09\n- [ ] Tidy the links\n', T0, 10);
  index.set('Work/Notes/Kick-off.md', '# Kick-off\n\n- [ ] Order the till roll 📅 2026-11-08\n', T0, 10);
  index.setQuiet([QUIET]);
  const hub = new M.Hub({
    index,
    dailyPath: () => 'Daily/2026-11-08.md',
    templatesFolder: () => 'Templates',
    reminders: () => [],
    write: async () => {},
    startDay: async () => 'Daily/2026-11-08.md',
    now: () => T0,
  });
  const day = hub.day('2026-11-08');
  assert.ok(day.meetings.some((m) => m.path === `${QUIET}/Meetings/Standup.md`), 'today’s meeting reaches from the kept-out folder');
  assert.ok(!day.meetings.some((m) => m.path === `${QUIET}/Meetings/Planning.md`), 'tomorrow’s meeting is not today’s');
  const tomorrow = hub.day('2026-11-09');
  // Tomorrow viewed tomorrow still shows its meeting (the day’s own), but today does not carry it.
  assert.ok(tomorrow.meetings.some((m) => m.path === `${QUIET}/Meetings/Planning.md`), 'the viewed day carries its own meeting');
  const due = hub.due();
  const paths = [...due.overdue, ...due.today].map((e) => (e.kind === 'task' ? e.item.path : ''));
  assert.ok(paths.includes(`${QUIET}/Website refresh.md`), 'due today reaches from the kept-out folder');
  assert.ok(!due.week.some((e) => e.kind === 'task' && e.item.path === `${QUIET}/Website refresh.md` && e.item.words.includes('till roll')), 'due tomorrow stays out of the week');
  assert.ok(!due.undated.some((t) => t.path === `${QUIET}/Website refresh.md` && t.words.includes('Tidy')), 'undated stays out');
  const marks = hub.marks('2026-11-08', '2026-11-09');
  assert.ok((marks['2026-11-08']?.meetings ?? 0) >= 1, 'today’s dot counts the kept-out meeting');
  assert.equal(marks['2026-11-09']?.meetings ?? 0, 0, 'tomorrow’s dot does not: the rest stays out');
});
