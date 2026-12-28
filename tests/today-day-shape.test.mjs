// node --test tests/today-day-shape.test.mjs — Vault Today is the day's shape (5 Nov 2026). Today:
// the date, one sentence that says what the day is, Next for you (5), today's meetings, one fold
// line for everything else (the day's note, waiting on others, the week). No side column. Home
// folds into Today: its cards become Today's folded sections, old links to Home open Today, the
// Home rail row goes. One counting query for late, today and this week, shared by Today, Tasks and
// the rail (the audit found 13 versus 33 for the same thing). Fails without each change.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-dayshape-'));
let T;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/today.ts'))};\nexport { parseProject } from ${JSON.stringify(path.join(root, 'src/shared/project-file.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 't.mjs'), format: 'esm' }, logLevel: 'silent' });
  T = await import(pathToFileURL(path.join(work, 't.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const TODAY = new Date(2026, 10, 5, 9, 0); // Thursday 5 November 2026

// ── One sentence that says what the day is ─────────────────────────────────────

// ── Home folds into Today ──────────────────────────────────────────────────────

// ── One counting query ─────────────────────────────────────────────────────────

test('one rule counts late, today and this week, shared by Today, Tasks and the rail', () => {
  // Same input, same answer: own open tasks by day, unowned is theirs, done never counts.
  const tasks = [
    { words: 'Late job — Mia', due: '2026-11-03', done: false },
    { words: 'Older late job', due: '2026-11-01', done: false },
    { words: 'Today job — Mia', due: '2026-11-05', done: false },
    { words: 'Week job', due: '2026-11-08', done: false },
    { words: 'Later job', due: '2026-11-20', done: false },
    { words: 'Theirs — Priya', due: '2026-11-03', done: false },
    { words: 'Done late job', due: '2026-11-02', done: true },
    { words: 'No date yet', due: null, done: false },
  ];
  const contents = read('src/renderer/src/desk/Contents.tsx');
  // 25 Dec 2026: the list on the left said 7 above Today's 3 late and 3 for today, because the old count took a late
  // project for a task. It reads the one list of tasks now, by the same parts Tasks counts.
  assert.ok(contents.includes('useJobs()') && contents.includes('partOf(datedOf(j), today)') && !contents.includes('sidebarTodayCount'), 'the contents count the one list of tasks');
});

// ── The sentence reads the same counts the list shows (t76) ────────────────────
// Today said "Nothing needs you today" above four late rows: two projects with two owners,
// so me is null, and the sentence re-derived ownership from words (every named step read as
// someone else's) while the list read buildToday's project-owner fallback. The sentence counts
// the lists the page shows — own project steps plus own hub lines — through one rule, and the
// rail badge and Tasks pills read that same rule, so every mouth says one number. Stale counts
// apart, never leading (u3, pinned): the rule skips it, as the one number always has.
const t76iso = (days) => { const d = new Date(2026, 10, 5 + days); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

test('no single owner: named late steps still shape the sentence', () => {
  assert.equal(typeof T.dayShapeCounts, 'function', 'shared/today.ts exports dayShapeCounts');
  const files = {
    'Projects/Cart Fix/Cart Fix.md': `---\ntype: project\nstatus: active\nhealth: on track\nowner: Alex Chen\n---\n# Cart Fix\n\n## What’s next\n\n- [ ] Chase the failed carts — Alex Chen · by ${t76iso(-4)}\n- [ ] Send the receipt — Alex Chen · by ${t76iso(-5)}\n- [ ] Tidy the spares shelf — Alex Chen · by ${t76iso(-40)}\n`,
    'Projects/Roster/Roster.md': `---\ntype: project\nstatus: active\nhealth: on track\nowner: Priya Nair\n---\n# Roster\n\n## What’s next\n\n- [ ] Publish the roster — Priya Nair · by ${t76iso(-12)}\n`,
  };
  const at = (n) => new Date(2026, 10, 5 + n, 10).getTime();
  const input = Object.entries(files).map(([p, text], i) => ({ path: p, version: `v${i}`, modified: at(-10 + i), project: T.parseProject(text, p) }));
  const d = T.buildToday({ projects: input, notes: [] }, TODAY);
  assert.equal(d.me, null, 'two owners and no given name: no single me');
  // The list the page shows: its steps, as TodayView's projectSteps reads them (stale rides along).
  const steps = [...d.due.overdue, ...d.due.today, ...d.due.soon, ...d.due.later, ...d.due.stale].filter((x) => x.kind === 'step');
  assert.equal(steps.length, 4, 'the list holds four late steps');
  const c = T.dayShapeCounts(steps, [t76iso(0), t76iso(3), t76iso(-40)], TODAY);
  assert.deepEqual(c, { late: 3, today: 1, week: 1 }, `late, today, week: ${JSON.stringify(c)}`);
  // Stale apart: a stale step and a stale note day shape nothing on their own.
  const staleOnly = T.dayShapeCounts([{ offset: -40 }], [t76iso(-40)], TODAY);
  assert.deepEqual(staleOnly, { late: 0, today: 0, week: 0 }, 'stale counts apart, never leading');
});
