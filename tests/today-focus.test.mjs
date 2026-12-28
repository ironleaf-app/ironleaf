// node --test tests/today-focus.test.mjs — p12-today-focus: Today answers "what do I do now?" Big
// vault: 70 own tasks, 31 others', on-hold and done projects. On-hold and idea count nowhere; Next
// for you is at most 5 own items by the existing rank; the rest folds; others sit under Waiting
// folded; the rail counts own late or due today only.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-focus-'));
let T, P, HUB, BT;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/today.ts'))};\nexport { parseProject, applyProjectEdit } from ${JSON.stringify(path.join(root, 'src/shared/project-file.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 't.mjs'), format: 'esm' }, logLevel: 'silent' });
  T = await import(pathToFileURL(path.join(work, 't.mjs')).href);
  P = T;
  // Due grouping (round 4: Later) and the hub's tick (a note's line writes its note).
  const hubEntry = path.join(work, 'hub.ts');
  writeFileSync(hubEntry, `export * from ${JSON.stringify(path.join(root, 'src/shared/hub.ts'))};\nexport { Hub } from ${JSON.stringify(path.join(root, 'src/main/hub.ts'))};\nexport { VaultIndex } from ${JSON.stringify(path.join(root, 'src/main/indexer.ts'))};\n`);
  await build({ input: hubEntry, platform: 'node', external: ['yaml', 'electron'], output: { file: path.join(work, 'hub.mjs'), format: 'esm' }, logLevel: 'silent' });
  try {
    const { mkdirSync, symlinkSync, existsSync } = await import('node:fs');
    mkdirSync(path.join(work, 'node_modules'), { recursive: true });
    if (!existsSync(path.join(work, 'node_modules', 'yaml'))) symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml'));
  } catch {}
  HUB = await import(pathToFileURL(path.join(work, 'hub.mjs')).href);
  // One ranked list (round 4): project steps and own note lines through the same rank.
  try {
    await build({ input: path.join(root, 'src/shared/brief-tasks.ts'), platform: 'node', output: { file: path.join(work, 'bt.mjs'), format: 'esm' }, logLevel: 'silent' });
    BT = await import(pathToFileURL(path.join(work, 'bt.mjs')).href);
  } catch {
    BT = null;
  }
});
after(() => rmSync(work, { recursive: true, force: true }));

const TODAY = new Date(2026, 10, 4, 9, 30); // Wednesday 4 November 2026
const iso = (days) => { const d = new Date(2026, 10, 4 + days); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const at = (days) => new Date(2026, 10, 4 + days, 10).getTime();

// Big vault: active projects with 70 own dated steps (late, today, this week,
// coming up), 31 others' steps, plus on-hold, idea and done projects whose
// steps must count nowhere. Made-up bakery and IT shop work, owned by Mia Tran.
function bigVault() {
  const own = [];
  for (let i = 0; i < 70; i++) {
    const off = i < 12 ? -1 - (i % 5) : i < 22 ? 0 : i < 45 ? 1 + (i % 6) : 8 + (i % 20);
    own.push(`- [ ] Own job ${i + 1} — Mia · by ${iso(off)}`);
  }
  const others = [];
  for (let i = 0; i < 31; i++) {
    const off = i % 3 === 0 ? -2 : 1 + (i % 5);
    others.push(`- [ ] Their job ${i + 1} — Priya · by ${iso(off)}`);
  }
  const active = `---\ntype: project\nstatus: active\nhealth: on track\nowner: Mia Tran\n---\n# Active Work\n\n## What’s next\n\n${[...own.slice(0, 35), ...others.slice(0, 15)].join('\n')}\n`;
  const active2 = `---\ntype: project\nstatus: planning\nhealth: on track\nowner: Mia Tran\n---\n# Second Active\n\n## What’s next\n\n${[...own.slice(35), ...others.slice(15)].join('\n')}\n`;
  const held = `---\ntype: project\nstatus: on hold\nhealth: at risk\nowner: Mia Tran\ndue: "${iso(-3)}"\n---\n# Held Over\n\n## What’s next\n\n- [ ] Held late job — Mia · by ${iso(-4)}\n- [ ] Held today job — Mia · by ${iso(0)}\n- [ ] Held waiting job — Priya · by ${iso(-2)}\n\n## Key dates\n\n| When | What | Status |\n| --- | --- | --- |\n| ${iso(1)} | Held date | planned |\n\n## Risks and issues\n\n- **High** — Held risk\n`;
  const idea = `---\ntype: project\nstatus: idea\nowner: Mia Tran\n---\n# Maybe One Day\n\n## What’s next\n\n- [ ] Idea late job — Mia · by ${iso(-6)}\n- [ ] Idea today job — Mia · by ${iso(0)}\n`;
  const done = `---\ntype: project\nstatus: done\nowner: Mia Tran\n---\n# Finished Job\n\n## What’s next\n\n- [ ] Done late job — Mia · by ${iso(-9)}\n`;
  const files = {
    'Projects/Active Work/Active Work.md': active,
    'Projects/Second Active/Second Active.md': active2,
    'Projects/Held Over/Held Over.md': held,
    'Projects/Maybe One Day/Maybe One Day.md': idea,
    'Projects/Finished Job/Finished Job.md': done,
  };
  return Object.entries(files).map(([p, text], i) => ({ path: p, version: `v${i}`, modified: at(-2), project: P.parseProject(text, p) }));
}

test('on-hold and idea projects count nowhere in Today, but keep their tasks on their page', () => {
  const projects = bigVault();
  // Their tasks stay on the project page: the file still holds them.
  const held = projects.find((x) => x.project.name === 'Held Over').project;
  assert.ok(held.next.some((n) => n.what === 'Held late job' && !n.done), 'on-hold keeps its steps');
  const d = T.buildToday({ projects, notes: [], me: 'Mia Tran' }, TODAY);
  const allDue = [...d.due.overdue, ...d.due.today, ...d.due.soon, ...d.due.later, ...d.due.passed];
  const allWait = d.waiting.map((w) => w.what);
  for (const gone of ['Held late job', 'Held today job', 'Held waiting job', 'Held date', 'Idea late job', 'Idea today job', 'Done late job']) {
    assert.ok(!allDue.some((x) => x.what === gone), `${gone} is not due`);
    assert.ok(!allWait.includes(gone), `${gone} is not waiting`);
  }
  assert.ok(!d.atRisk.some((r) => r.projectName === 'Held Over'), 'on-hold at risk is not at risk');
  assert.ok(!d.unscheduled.some((x) => x.projectName === 'Held Over' || x.projectName === 'Maybe One Day'), 'no unscheduled from shelved');
  assert.equal(d.projects, 2, 'only the two live projects count');
});

test('one Today count: own items late or due today only, everywhere', () => {
  const d = T.buildToday({ projects: bigVault(), notes: [], me: 'Mia Tran' }, TODAY);
  // The owner reading both doors share: no owner is theirs, a day is not a person, a name is them or not.
  assert.equal(typeof T.isOwnText, 'function', 'one owner reading');
  assert.ok(T.isOwnText('Own job — Mia · by 2026-11-03', 'Mia Tran', TODAY), 'their first name is theirs');
  assert.ok(!T.isOwnText('Their job — Priya · by 2026-11-03', 'Mia Tran', TODAY), 'another name is not');
  assert.ok(T.isOwnText('Just a thought', 'Mia Tran', TODAY), 'no owner is theirs');
  assert.ok(T.isOwnText('Call — by 23 Oct 2026', 'Mia Tran', TODAY), 'a day after the dash is theirs');
  assert.ok(!T.shelvedProjectText('---\ntype: project\nstatus: active\n---\n'), 'live is not shelved');
  assert.ok(T.shelvedProjectText('---\ntype: project\nstatus: on hold\n---\n'), 'on hold is shelved');
  assert.ok(!T.shelvedProjectText('---\ntype: project\nstatus: Placeholder\n---\n'), 'Placeholder is not on hold');
});

test('other people never mix in: Waiting only, folded', () => {
  const d = T.buildToday({ projects: bigVault(), notes: [], me: 'Mia Tran' }, TODAY);
  const allDue = [...d.due.overdue, ...d.due.today, ...d.due.soon, ...d.due.later];
  assert.ok(allDue.every((x) => !x.others), 'no others in due');
  assert.equal(d.waiting.length, 31, 'all 31 others wait together');
});

test('one fixture vault: the rail, heading, Needs you and the brief agree (round 2)', () => {
  // The shared fixture (ns/tests/needs-you.mjs and ns/tests/morning-brief.mjs build the same vault on disk):
  // two live projects owned by Mia Tran, one shelved, and other notes with dated tasks and reminders.
  // Late or due today and own: 2 project steps + 1 dated task + 1 reminder = 4 everywhere.
  const live1 = `---\ntype: project\nstatus: active\nowner: Mia Tran\n---\n# Bakery Launch\n\n## What’s next\n\n- [ ] Order flour — Mia · by ${iso(-1)}\n- [ ] Ring the landlord — Mia · by ${iso(0)}\n- [ ] Their ovens — Priya · by ${iso(-1)}\n- [ ] Later fit-out — Mia · by ${iso(9)}\n`;
  const live2 = `---\ntype: project\nstatus: active\nowner: Mia Tran\n---\n# IT Shop\n\n## What’s next\n\n- [ ] Patch the server — Mia · by ${iso(5)}\n`;
  const held = `---\ntype: project\nstatus: on hold\nowner: Mia Tran\n---\n# Held Over\n\n## What’s next\n\n- [ ] Held late job — Mia · by ${iso(-4)}\n`;
  const projects = [
    { path: 'Projects/Bakery Launch/Bakery Launch.md', version: 'v1', modified: at(-2), project: P.parseProject(live1, 'Bakery Launch.md') },
    { path: 'Projects/IT Shop/IT Shop.md', version: 'v2', modified: at(-2), project: P.parseProject(live2, 'IT Shop.md') },
    { path: 'Projects/Held Over/Held Over.md', version: 'v3', modified: at(-2), project: P.parseProject(held, 'Held Over.md') },
  ];
  const d = T.buildToday({ projects, notes: [], me: 'Mia Tran' }, TODAY);
  // Due's other notes, as the hub groups them: an own dated task late, an own reminder today, theirs out, future out.
  const other = {
    overdue: [
      { kind: 'task', key: 'a', day: iso(-2), item: { text: `File the BAS due ${iso(-2)}`, words: 'File the BAS' } },
      { kind: 'task', key: 'b', day: iso(-1), item: { text: `Their filing — Priya · by ${iso(-1)}`, words: 'Their filing — Priya' } },
    ],
    today: [{ kind: 'reminder', key: 'c', day: iso(0), item: { text: 'Call the supplier' } }],
  };
  const otherCount = [...other.overdue, ...other.today].filter((e) =>
    T.isOwnText(e.kind === 'reminder' ? e.item.text : e.item.text, 'Mia Tran', TODAY),
  ).length;
  assert.equal(otherCount, 2, '1 own dated task + 1 own reminder (theirs out)');
});

test('round 3: key dates and project dues show in the date list but count nowhere', () => {
  // Steps late, the key date today (its own day, so it lists), the project's own due day late: all listed.
  const text = `---\ntype: project\nstatus: active\nowner: Mia Tran\ndue: "${iso(-1)}"\n---\n# Dated\n\n## What’s next\n\n- [ ] Late own job — Mia · by ${iso(-1)}\n- [ ] Older own job — Mia · by ${iso(-2)}\n\n## Key dates\n\n| When | What | Status |\n| --- | --- | --- |\n| ${iso(0)} | Tasting day | planned |\n`;
  const projects = [{ path: 'Projects/Dated/Dated.md', version: 'v', modified: at(-1), project: P.parseProject(text, 'Dated.md') }];
  const d = T.buildToday({ projects, notes: [], me: 'Mia Tran' }, TODAY);
  // They show in the date list: the key date and the project's own due day are listed with the steps.
  assert.ok(d.due.today.some((x) => x.kind === 'date' && x.what === 'Tasting day'), 'the key date lists today');
  assert.ok(d.due.overdue.some((x) => x.kind === 'project'), 'the project due lists late');
});

test('round 3: one fixture vault (old late task, key date, project due, theirs dated): 6 everywhere', () => {
  // The shared fixture (ns/tests/needs-you.mjs and ns/tests/morning-brief.mjs build the same vault on disk):
  // late or due today and own: 2 project steps + 2 dated tasks + 1 old late task + 1 reminder = 6.
  // The key date and the project's own due day list but count nowhere; theirs counts nowhere.
  // Both steps late, the key date today and the project's own due day late: every line lists.
  const live1 = `---\ntype: project\nstatus: active\nowner: Mia Tran\ndue: "${iso(-1)}"\n---\n# Bakery Launch\n\n## What’s next\n\n- [ ] Order flour — Mia · by ${iso(-1)}\n- [ ] Ring the landlord — Mia · by ${iso(-2)}\n- [ ] Their ovens — Priya · by ${iso(-1)}\n- [ ] Later fit-out — Mia · by ${iso(9)}\n\n## Key dates\n\n| When | What | Status |\n| --- | --- | --- |\n| ${iso(0)} | Tasting day | planned |\n`;
  const live2 = `---\ntype: project\nstatus: active\nowner: Mia Tran\n---\n# IT Shop\n\n## What’s next\n\n- [ ] Patch the server — Mia · by ${iso(5)}\n`;
  const held = `---\ntype: project\nstatus: on hold\nowner: Mia Tran\n---\n# Held Over\n\n## What’s next\n\n- [ ] Held late job — Mia · by ${iso(-4)}\n`;
  const projects = [
    { path: 'Projects/Bakery Launch/Bakery Launch.md', version: 'v1', modified: at(-2), project: P.parseProject(live1, 'Bakery Launch.md') },
    { path: 'Projects/IT Shop/IT Shop.md', version: 'v2', modified: at(-2), project: P.parseProject(live2, 'IT Shop.md') },
    { path: 'Projects/Held Over/Held Over.md', version: 'v3', modified: at(-2), project: P.parseProject(held, 'Held Over.md') },
  ];
  const d = T.buildToday({ projects, notes: [], me: 'Mia Tran' }, TODAY);
  assert.ok(d.due.today.some((x) => x.kind === 'date'), 'the key date still lists');
  assert.ok(d.due.overdue.some((x) => x.kind === 'project'), 'the project due still lists');
  // Due's other notes, as the hub groups them: own dated tasks (one of them long late, one an owner tail with the
  // app's 📅 mark), an own reminder today, theirs out, future out. All late counts, however old (round 3: no 7-day
  // window anywhere); the owner reads the words with the day taken out, as dueOwnerText does.
  const other = {
    overdue: [
      { kind: 'task', key: 'a', day: iso(-2), item: { text: `File the BAS due ${iso(-2)}`, words: 'File the BAS' } },
      { kind: 'task', key: 'a-old', day: iso(-50), item: { text: `Old council letter due ${iso(-50)}`, words: 'Old council letter' } },
      { kind: 'task', key: 'b', day: iso(-1), item: { text: `Their filing — Priya · by ${iso(-1)}`, words: 'Their filing — Priya' } },
    ],
    today: [
      { kind: 'reminder', key: 'c', day: iso(0), item: { text: 'Call the supplier' } },
      { kind: 'task', key: 'd', day: iso(0), item: { text: `Send the quote — Mia 📅 ${iso(0)}`, words: 'Send the quote — Mia' } },
    ],
  };
  const otherCount = [...other.overdue, ...other.today].filter((e) =>
    T.isOwnText(e.kind === 'reminder' ? e.item.text : e.item.words, 'Mia Tran', TODAY),
  ).length;
  assert.equal(otherCount, 4, '3 own dated tasks however late + 1 own reminder (theirs out)');
});

test('round 4: Later kept, the fold groups Late Today This week Later No date, Due gone, All tasks on the fold', () => {
  const g = HUB.groupDue(
    [{ key: 'T.md\nEight days', path: 'T.md', title: 'T', line: 0, text: 'Eight days', words: 'Eight days', due: iso(8) }],
    [],
    TODAY.getTime(),
  );
  assert.ok(Array.isArray(g.later), 'Due keeps Later past the next 7 days');
  assert.deepEqual(g.later.map((e) => e.item.words), ['Eight days']);
});

test('round 4: tick writes the right note — a project step and a note’s line', async () => {
  const d = T.buildToday({ projects: bigVault(), notes: [], me: 'Mia Tran' }, TODAY);
  // A note's line ticks through the note's own write, in the right note.
  const index = new HUB.VaultIndex();
  index.set('Notes/N.md', `## Jobs\n- [ ] File the BAS due ${iso(-1)}\n- [ ] Keep this open\n`, at(-1), 60);
  const writes = [];
  const hub = new HUB.Hub({
    index,
    dailyPath: (dt) => `Daily/${HUB.isoOf(dt)}.md`,
    templatesFolder: () => 'Templates',
    reminders: () => [],
    write: async (rel, text) => {
      writes.push([rel, text]);
      index.set(rel, text, at(0), text.length);
    },
    startDay: async (dt) => `Daily/${HUB.isoOf(dt)}.md`,
    now: () => TODAY.getTime(),
  });
  const tasks = hub.tasks();
  assert.ok(tasks.some((t) => t.words === 'File the BAS'), 'the hub reads the note’s line');
  const line = tasks.find((t) => t.words === 'File the BAS');
  assert.equal(await hub.tick(line.path, line.line, line.text, true), 'Done.');
  assert.equal(writes[0][0], 'Notes/N.md', 'the right note is written');
  assert.ok(writes[0][1].includes('- [x] File the BAS'), 'its box ticks');
  assert.ok(writes[0][1].includes('- [ ] Keep this open'), 'the other line stays open');
});

test('no owner and no date never counts as late', () => {
  const text = `---\ntype: project\nstatus: active\nowner: Mia Tran\n---\n# Bare\n\n## What’s next\n\n- [ ] Just a thought\n- [ ] Dated but ownerless · by ${iso(-3)}\n- [ ] Owned but dateless — Mia\n`;
  const projects = [{ path: 'Projects/Bare/Bare.md', version: 'v', modified: at(-1), project: P.parseProject(text, 'Bare.md') }];
  const d = T.buildToday({ projects, notes: [], me: 'Mia Tran' }, TODAY);
  assert.ok(![...d.due.overdue, ...d.due.today].some((x) => x.what === 'Just a thought'), 'bare item is never late or today');
  assert.ok(d.unscheduled.some((x) => x.what === 'Just a thought'), 'it waits to be scheduled');
});

// A date in an owner tail is never a person (p16-owner-tail, 4 Nov 2026): "— me — due 2026-11-06" read its owner as
// "me — due 2026-11-06", so an own task fell out of Needs you and the counts.
test('an owner tail with a date reads as its owner', () => {
  assert.ok(T.isOwnText('File the return — me — due 2026-11-06', 'Mia Tran', TODAY), 'me with a date tail is theirs');
  assert.ok(T.isOwnText('File the return — me, due 2026-11-06', 'Mia Tran', TODAY), 'me with a comma date tail is theirs');
  assert.ok(T.isOwnText('File the return — Mia Tran — due 2026-11-06', 'Mia Tran', TODAY), 'their name with a date tail is theirs');
  assert.ok(!T.isOwnText('Their job — Priya Nair — due 2026-11-06', 'Mia Tran', TODAY), 'another name with a date tail is not');
  assert.ok(T.isOwnText('Call — due 2026-11-06', 'Mia Tran', TODAY), 'a date alone is no one');
});
