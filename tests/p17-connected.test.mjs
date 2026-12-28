// node --test tests/p17-connected.test.mjs — p17-connected (4 Nov 2026): everything links both
// ways. A task names its project and opens it; a project lists its meetings, people and notes and
// each opens; a person lists what they owe and are owed, their projects and meetings; a meeting
// links its project and people, and its actions show on the project; a pack row links to its note.
// In the peek's Connected list, things say how they are connected in plain words, without two rows
// reading the same. Made-up notes only. Fails first.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, symlinkSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-p17-'));
let R;
let T;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  await build({ input: path.join(root, 'src/shared/records.ts'), platform: 'node', output: { file: path.join(work, 'r.mjs'), format: 'esm' }, logLevel: 'silent' });
  R = await import(pathToFileURL(path.join(work, 'r.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(
    entry,
    `export { VaultIndex } from ${JSON.stringify(path.join(root, 'src/main/indexer.ts'))};\nexport { Projects } from ${JSON.stringify(path.join(root, 'src/main/projects.ts'))};\n`,
  );
  await build({ input: entry, platform: 'node', external: ['yaml', 'electron'], output: { file: path.join(work, 'p.mjs'), format: 'esm' }, logLevel: 'silent' });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  try { symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml')); } catch { /* already there */ }
  T = await import(pathToFileURL(path.join(work, 'p.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const WORK = 'Projects/Work/Work.md';
const notes = [
  { path: WORK, title: 'Work', label: 'Work', mtime: 1, props: { type: 'project' }, content: `---
type: project
status: active
owner: Ana Ruiz
---
# Work
## What's next
- [ ] Send the quote — Sam Okafor
- [ ] Book the van — Ana Ruiz
## People
- **Ana Ruiz** — Owner
- **Sam Okafor** — Joinery lead
` },
  { path: 'People/Ana.md', title: 'Ana Ruiz', label: 'Ana', mtime: 1, props: { type: 'person', role: 'Owner' }, content: `---
type: person
role: Owner
---
# Ana Ruiz
` },
  { path: 'Meetings/Walk.md', title: 'Walk', label: 'Walk', mtime: 1, props: { type: 'meeting', date: '2026-03-10', project: '[[Work]]', attendees: ['Ana Ruiz'] }, content: `---
type: meeting
date: 2026-03-10
project: "[[Work]]"
attendees: [Ana Ruiz]
---
# Walk
## Actions
- [ ] Book the electrician — Ana Ruiz
` },
  { path: 'Notes/Quote.md', title: 'Quote', label: 'Quote', mtime: 1, props: { type: 'note' }, content: `# Quote\n\nSee [[Work]].\n` },
];
const resolve = (t, from) => {
  const base = t.replace(/^\[\[|\]\]$/g, '').split('|')[0].split('#')[0].trim();
  const hit = notes.find((n) => n.title === base || n.path.endsWith(`${base}.md`));
  return hit ? hit.path : null;
};
const model = () => R.buildRecordModel({ notes, resolve, today: '2026-11-04' });

// ── The peek's Connected list: plain words, no two rows reading the same ──────

test('a project with two actions says how each joins it, in different words', () => {
  const m = model();
  const proj = m.records.get(`project:${WORK}`);
  const groups = R.groupConnected(m, proj.id);
  const actions = groups.find((g) => g.key === 'actions');
  assert.ok(actions && actions.items.length >= 2, 'two actions on the project');
  const readings = actions.items.map((x) => x.whys.filter(Boolean).join(' · '));
  assert.ok(readings.every(Boolean), `each says how it joins (${JSON.stringify(readings)})`);
  assert.equal(new Set(readings).size, readings.length, `no two read the same (got ${JSON.stringify(readings)})`);
});

test('a person with two tasks says how each joins them, in different words', () => {
  const m = model();
  const ana = m.records.get('person:ana ruiz');
  const groups = R.groupConnected(m, ana.id);
  const actions = groups.find((g) => g.key === 'actions');
  assert.ok(actions && actions.items.length >= 2, 'two tasks with Ana');
  const readings = actions.items.map((x) => x.whys.filter(Boolean).join(' · '));
  assert.ok(readings.every(Boolean), 'each says how it joins');
  assert.equal(new Set(readings).size, readings.length, `no two read the same (got ${JSON.stringify(readings)})`);
});

test('one pair reads once: a meeting of a project says so, not twice', () => {
  const m = model();
  const meet = [...m.records.values()].find((r) => r.type === 'meeting');
  const item = R.connectedTo(m, meet.id).find((x) => x.record.type === 'project');
  assert.ok(item, 'meeting reaches its project');
  // The frontmatter project prop ([[Work]]) must not add a second generic link
  // beside the specific one: one pair, one reading.
  assert.equal(item.whys.filter(Boolean).length, 1, `one reading, not ${JSON.stringify(item.whys)}`);
});

// ── A project lists its meetings (outside its folder, by its project prop) ────

test('a project lists a meeting kept elsewhere that names it as its project', () => {
  const index = new T.VaultIndex();
  const projText = `---\ntype: project\nstatus: active\n---\n# Work\n`;
  const meetText = `---\ntype: meeting\ndate: 2026-03-10\nproject: ${WORK}\nattendees: [Ana Ruiz]\n---\n# Walk\n`;
  index.set(WORK, projText, 1, projText.length);
  index.set('Meetings/Walk.md', meetText, 1, meetText.length);
  const projects = new T.Projects(index);
  const view = projects.view(WORK);
  const paths = [...view.notes.map((n) => n.path), ...view.linkedFrom.map((n) => n.path)];
  assert.ok(paths.includes('Meetings/Walk.md'), `the meeting is among the project's notes (got ${JSON.stringify(paths)})`);
});

// ── A meeting's actions show on the project ───────────────────────────────────

test("a meeting's actions show on its project, each opening back to the meeting", () => {
  const m = model();
  const proj = m.records.get(`project:${WORK}`);
  const groups = R.groupConnected(m, proj.id);
  const actions = groups.find((g) => g.key === 'actions');
  const fromMeeting = actions.items.find((x) => x.record.source?.startsWith('meeting:'));
  assert.ok(fromMeeting, 'a meeting action shows on the project');
  const meet = R.connectedTo(m, fromMeeting.record.id).find((x) => x.record.type === 'meeting');
  assert.ok(meet, 'that action opens back to its meeting');
});

// ── A person lists what they owe and are owed, their projects and meetings ────

test('a person reaches their tasks both ways, their projects and their meetings', () => {
  const m = model();
  const items = R.personOpenItems(m, 'Ana Ruiz');
  assert.ok(items, 'Ana');
  assert.ok(items.theirs.length >= 1, 'what they owe');
  assert.ok(items.projects.length >= 1, 'their projects');
  assert.ok(items.meetings.length >= 1, 'their meetings');
  // Each of those opens back to the person with words.
  for (const r of [...items.theirs, ...items.projects, ...items.meetings]) {
    const back = R.connectedTo(m, r.id).find((x) => x.record.id === items.person.id);
    assert.ok(back, `${r.type} opens back to the person`);
    assert.ok(back.whys.length && back.whys.every(Boolean), `${r.type} says how`);
  }
});

// ── The screens open what they name (no dead plain words) ─────────────────────
// The renderer checks below pin the mechanism: the row that names a project,
// person or note opens it in the peek or on its page. Each fails first.
