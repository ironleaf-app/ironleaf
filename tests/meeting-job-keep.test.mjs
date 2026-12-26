// node --test tests/meeting-job-keep.test.mjs — one Keep for a whole meeting, on the main side: the assistant is asked
// once, what it found waits, Keep writes the project, the meeting and tasks in other notes, and Undo puts all of it back.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-meeting-keep-'));
let M;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  const from = (names, file) => `export ${names} from ${JSON.stringify(path.join(root, file))};\n`;
  writeFileSync(entry, from('{ MeetingJobs }', 'src/main/meeting-job.ts') + from('{ parseProject, serializeProject, applyProjectEdit }', 'src/shared/project-file.ts') + from('{ gatherTasks }', 'src/shared/tasks.ts') + from('{ readProps }', 'src/shared/frontmatter.ts'));
  await build({ input: entry, platform: 'node', output: { dir: work, entryFileNames: 'mk.mjs', format: 'esm' }, logLevel: 'silent' });
  M = await import(pathToFileURL(path.join(work, 'mk.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const PROJECT = 'Projects/Harbour cafe/Harbour cafe.md';
const NOTE = 'Meetings/Harbour planning.md';
const OTHER = 'Projects/Harbour cafe/Kickoff.md';
const FILES = {
  [PROJECT]: `---\ntype: project\nstatus: active\nhealth: on track\n---\n# Harbour cafe\n\n## What's next\n\n- [ ] Choose the tiles — Mia Tran — due 2026-12-08\n- [ ] Install the counter — Tom Bradley — due 2026-12-10\n`,
  [OTHER]: `---\nproject: "[[Harbour cafe]]"\n---\n# Kickoff\n\n- [ ] Send the lease to June 📅 2026-12-04\n`,
  [NOTE]: `---\ntype: meeting\ndate: 2026-12-09\npeople: [Tom Bradley, Mia Tran]\n---\n# Harbour planning\n\n## Summary\n\nThe Harbour cafe tiles are settled. The counter slips a week.\n\n## Decisions\n\n- Warm white tiles\n\n## Actions\n\n- [ ] Confirm the delivery — Tom Bradley 📅 2026-12-11\n\n## Transcript\n\n> [!quote]- Transcript\n> **00:05** *Mia:* Right, the tiles are chosen, warm white in the end.\n> **00:20** *Tom:* The counter has to move, so call it Thursday the seventeenth.\n> **00:40** *June:* And the lease went out to me on Monday, all signed.\n`,
  'People/Tom Bradley.md': `---\ntype: person\nemail: tom@example.com\n---\n# Tom Bradley\n`,
};
const ANSWER = {
  tasks: [{ task: 'T2', now: 'done', quote: 'Right, the tiles are chosen, warm white in the end.' }, { task: 'T1', now: 'done', quote: 'the lease went out to me on Monday, all signed' }, { task: 'T3', now: 'moved', day: '2026-12-17', quote: 'so call it Thursday the seventeenth' }],
  health: { to: '', why: '', quote: '' }, progress: { to: '', quote: '' }, risks: [],
  update: 'Tiles are chosen and the counter goes in a week later.', opening: 'Thanks for coming. The tiles are settled, and the counter now goes in on Thursday 17 December.',
};

function desk(over = {}) {
  const files = { ...FILES, ...over.files };
  const history = [];
  let kept = over.kept ?? null;
  const asked = [];
  const props = (rel) => M.readProps(files[rel]);
  const resolve = (t) => Object.keys(files).find((f) => f.split('/').pop().replace(/\.md$/, '').toLowerCase() === String(t).replace(/^\[\[|\]\]$/g, '').toLowerCase()) ?? null;
  const inProject = (rel) => rel === PROJECT || /Harbour cafe/.test(String(props(rel).project ?? ''));
  const d = {
    index: { content: (rel) => files[rel], get: (rel) => (files[rel] === undefined ? undefined : { path: rel, title: rel.split('/').pop().replace(/\.md$/, ''), props: props(rel), mtime: 1 }), resolve },
    context: (rel) => ({ meeting: true, date: '2026-12-09', people: ['Tom Bradley', 'Mia Tran'], projects: inProject(rel) ? [{ path: PROJECT, name: 'Harbour cafe', why: 'property', next: [] }] : [], all: [{ path: PROJECT, name: 'Harbour cafe' }] }),
    tasks: () => M.gatherTasks(Object.keys(files).map((p) => ({ path: p, title: p, content: files[p], mtime: 1, tags: [], props: props(p) })), { resolve, projectOf: (p) => (inProject(p) ? PROJECT : null), projectName: () => 'Harbour cafe', isPerson: () => false, ref: new Date(2026, 11, 9) }),
    jobs: { job: async (ask) => { const words = ask.sources.map((s) => (typeof s.words === 'function' ? s.words(() => true) : s.words)).join('\n\n'); asked.push(words); if (over.answer === null) return { reply: null, error: 'The model took too long to answer. Try again.' }; return { reply: ask.shape(over.answer ?? ANSWER) }; } },
    edit: async (project, edits, words) => {
      if (over.fail) throw new Error('The disk is full.');
      const was = files[project];
      const p = M.parseProject(was, project);
      for (const e of edits) M.applyProjectEdit(p, e, '9 Dec 2026');
      files[project] = M.serializeProject(p, was);
      history.push({ before: was, after: files[project], words });
    },
    step: () => history.at(-1),
    undoProject: async (project) => void (files[project] = history.pop().before),
    tick: async (rel, line, text) => { const l = files[rel].split('\n'); const at = l.findIndex((x) => x.includes(text)); assert.ok(at >= 0); l[at] = l[at].replace('[ ]', '[x]'); files[rel] = l.join('\n'); },
    setDue: async () => undefined,
    write: async (rel, text) => void (files[rel] = text),
    load: async () => kept, save: async (v) => void (kept = JSON.parse(JSON.stringify(v))),
    now: () => new Date(2026, 11, 9, 16),
  };
  return { jobs: new M.MeetingJobs(d), files, history, asked, d, kept: () => kept };
}
const LETTER = { subject: 'Harbour planning', text: 'Hi Tom' };

test('worked out once, waiting through a restart, then kept and undone as one', async () => {
  const w = desk();
  const job = await w.jobs.make(NOTE, { me: 'Alex Rivera' });
  assert.equal(w.asked.length, 2);
  assert.match(w.asked[1], /^Goes to: [^\n]+\nThe meeting was called: “Harbour planning”/, 'the email is opened once the rest is settled');
  assert.doesNotMatch(w.asked[1], /the tiles are chosen, warm white in the end/, 'and never from the talk');
  assert.match(w.asked[0], /T1 Send the lease to June, due 2026-12-04\nT2 Choose the tiles \(Mia Tran\), due 2026-12-08\nT3 Install the counter/, 'open tasks from its page and its other notes, this meeting’s own left out');
  assert.doesNotMatch(w.asked[0], /T\d Confirm the delivery/);
  assert.deepEqual(job.project, { path: PROJECT, name: 'Harbour cafe', guessed: true }, 'the note didn’t say which project');
  assert.deepEqual(job.changes.map((c) => [c.kind, c.what, c.said?.at ?? null]), [['done', 'Choose the tiles', 5], ['done', 'Send the lease to June', 40], ['day', 'Install the counter', 20], ['update', '', null]]);
  assert.deepEqual(job.emails, { 'Tom Bradley': 'tom@example.com' });
  assert.deepEqual(w.files, FILES, 'nothing is written before Keep');
  assert.deepEqual((await w.jobs.waiting()).map((x) => [x.path, x.changes, x.project]), [[NOTE, 4, 'Harbour cafe']]);

  // Another start of the app: it is all still there.
  const later = new M.MeetingJobs(w.d);
  assert.equal((await later.get(NOTE)).changes.length, 4);
  await later.set(NOTE, { id: 'c4', to: 'Tiles chosen; the counter is a week later.' });
  const r = await later.keep(NOTE, LETTER);
  assert.equal(r.words, 'Kept the notes, 1 task, 1 decision and 4 changes to Harbour cafe.');
  assert.match(w.files[PROJECT], /- \[x\] Choose the tiles/);
  assert.match(w.files[PROJECT], /Install the counter — Tom Bradley[^\n]*2026-12-17/);
  assert.match(w.files[PROJECT], /Tiles chosen; the counter is a week later\. \*From:\* \[\[Harbour planning\]\]/);
  assert.match(w.files[OTHER], /- \[x\] Send the lease to June/);
  assert.match(w.files[NOTE], /^project: "?\[\[Harbour cafe\]\]"?$/m);
  assert.equal(w.history.length, 1, 'one step in the project’s history');
  assert.match(w.history[0].words, /^From Harbour planning: “Choose the tiles” done, “Send the lease to June” done, “Install the counter” moved to Thu 17 Dec and an update\.$/);
  assert.deepEqual(await later.waiting(), []);
  await assert.rejects(later.keep(NOTE, LETTER), /nothing waiting/);
  assert.deepEqual((await later.get(NOTE)).kept.letter, LETTER);

  const u = await later.undo(NOTE);
  assert.equal(u.words, 'Undone. It is all in pencil again.');
  assert.deepEqual(w.files, FILES);
  assert.equal(u.job.kept, undefined);
  assert.equal((await later.waiting()).length, 1);
});

test('a line left out is not made, and what has gone is said', async () => {
  const w = desk();
  await w.jobs.make(NOTE);
  await w.jobs.set(NOTE, { id: 'c1', on: false });
  w.files[OTHER] = w.files[OTHER].replace('- [ ] Send the lease', '- [x] Send the lease');
  const r = await w.jobs.keep(NOTE, LETTER);
  assert.match(w.files[PROJECT], /- \[ \] Choose the tiles/);
  assert.equal(r.words, 'Kept the notes, 1 task, 1 decision and 2 changes to Harbour cafe. One change was left out: what it was about isn’t there any more.');
});

test('when any of it can’t be written, none of it is', async () => {
  const w = desk({ fail: true });
  await w.jobs.make(NOTE);
  await assert.rejects(w.jobs.keep(NOTE, LETTER), /disk is full/);
  assert.deepEqual(w.files, FILES);
  assert.equal((await w.jobs.waiting()).length, 1, 'still waiting');
});

test('Undo leaves what somebody changed since', async () => {
  const w = desk();
  await w.jobs.make(NOTE);
  await w.jobs.keep(NOTE, LETTER);
  w.files[PROJECT] += '\nMy own line.\n';
  const u = await w.jobs.undo(NOTE);
  assert.match(u.words, /^Undone, except one page changed since/);
  assert.match(w.files[PROJECT], /My own line/);
  assert.equal(w.files[OTHER], FILES[OTHER]);
  assert.equal((await w.jobs.undo(NOTE)).words, 'There’s nothing to undo for that now.');
});

test('with no answer, the notes still give an update and an email', async () => {
  const w = desk({ answer: null });
  const job = await w.jobs.make(NOTE);
  assert.match(job.error, /took too long/);
  assert.deepEqual(job.changes.map((c) => [c.kind, c.to]), [['update', 'The Harbour cafe tiles are settled. The counter slips a week.']]);
});

test('another project, or none, when the person says; private notes never go', async () => {
  const w = desk();
  assert.equal((await w.jobs.make(NOTE, { project: null })).project, null);
  assert.match(w.asked.at(-2), /Right, the tiles are chosen/);
  assert.doesNotMatch(w.asked.at(-2), /Open tasks/);
  const r = await w.jobs.keep(NOTE, LETTER);
  assert.equal(r.words, 'Kept the notes, 1 task and 1 decision.');
  assert.equal(w.files[NOTE], FILES[NOTE]);
  assert.deepEqual((await w.jobs.make(NOTE, { project: PROJECT })).project, { path: PROJECT, name: 'Harbour cafe' });
  await assert.rejects(w.jobs.make('Private notes/Doctor.md'), /Private/);
});

test('it follows its note, its project and the notes its tasks are in', async () => {
  const w = desk();
  await w.jobs.make(NOTE);
  await w.jobs.moved(NOTE, 'Meetings/Tiles.md');
  await w.jobs.moved(PROJECT, 'Projects/Cafe/Cafe.md');
  const all = w.kept();
  assert.deepEqual(Object.keys(all), ['Meetings/Tiles.md']);
  assert.equal(all['Meetings/Tiles.md'].project.name, 'Cafe');
  assert.equal(all['Meetings/Tiles.md'].changes[0].task.path, 'Projects/Cafe/Cafe.md');
});
