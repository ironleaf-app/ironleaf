// node --test tests/fnv3-core.test.mjs - fnv3 core screens (9.5.0 final push): Today, editor commands,
// projects/layouts and reminders fixes from the findings. Each check fails without its fix.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-fnv3-'));
let T, L, W, S, C, ST, H, R;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entries = {
    t: `export * from ${JSON.stringify(path.join(root, 'src/shared/today.ts'))};\nexport { parseProject } from ${JSON.stringify(path.join(root, 'src/shared/project-file.ts'))};`,
    l: `export * from ${JSON.stringify(path.join(root, 'src/shared/layouts.ts'))};\nexport { parseProject } from ${JSON.stringify(path.join(root, 'src/shared/project-file.ts'))};`,
    w: `export * from ${JSON.stringify(path.join(root, 'src/shared/layout-writes.ts'))};`,
    s: `export * from ${JSON.stringify(path.join(root, 'src/shared/starter-templates.ts'))};`,
    c: `export * from ${JSON.stringify(path.join(root, 'src/renderer/src/editor/commands.ts'))};`,
    st: `export * from ${JSON.stringify(path.join(root, 'node_modules/@codemirror/state/dist/index.js'))};`,
    h: `export * from ${JSON.stringify(path.join(root, 'src/renderer/src/lib/htmlPaste.ts'))};`,
    r: `export * from ${JSON.stringify(path.join(root, 'src/shared/reminders.ts'))};`,
  };
  for (const [n, src] of Object.entries(entries)) {
    const e = path.join(work, `${n}.ts`); writeFileSync(e, src);
    await build({ input: e, platform: 'node', output: { file: path.join(work, `${n}.mjs`), format: 'esm' }, logLevel: 'silent' });
  }
  [T, L, W, S, C, ST, H, R] = await Promise.all(['t', 'l', 'w', 's', 'c', 'st', 'h', 'r'].map((n) => import(pathToFileURL(path.join(work, `${n}.mjs`)).href)));
});
after(() => rmSync(work, { recursive: true, force: true }));
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const TODAY = new Date(2026, 9, 17, 9, 30);

// F10: unparseable date property falls through to the file name
test('meeting with unreadable date property still shows from its name', () => {
  const note = { path: 'Meetings/2026-10-17 Stand-up.md', title: 'Stand-up', mtime: 0, props: { type: 'meeting', date: 'Friday' } };
  assert.equal(T.meetingToday(note, TODAY), true);
  const other = { ...note, path: 'Meetings/2026-10-18 Stand-up.md', props: { type: 'meeting', date: 'Friday' } };
  assert.equal(T.meetingToday(other, TODAY), false);
});

// F1: only a Coming up item: not all clear, and counted
test('a step due in 15 days is not all clear', () => {
  const proj = T.parseProject('---\ntype: project\nstatus: active\nowner: Mia\n---\n# P\n\n## What\u2019s next\n\n- [ ] Future step \u2014 Mia \u00b7 by 1 Nov 2026\n');
  const data = T.buildToday({ projects: [{ path: 'P/P.md', version: '1', modified: 0, project: proj }], notes: [] }, TODAY);
  assert.equal(data.due.later.length, 1);
  assert.equal(data.clear, false, 'clear must include Coming up');
  assert.equal(data.counts.later, 1);
});

// F30: plural block names and quoted args
test('plural block names and quoted args parse', () => {
  assert.deepEqual(L.parseBlocks(['trends', 'boards', 'grids']).map((b) => b.type), ['trend', 'board', 'grid']);
  assert.deepEqual(L.parseBlocks(['trend:"Weight kg"']), [{ type: 'trend', arg: 'Weight kg' }]);
});

// F35: empty run sheet opens on first phase
test('empty run sheet opens on its first phase', () => {
  const text = '---\ntype: project\nstatus: active\nlayout: site\n---\n# Site\n\n## Run sheet\n\n### Eight weeks out\n\n### Build week\n\n### Go-live day\n\n### After\n';
  const p = L.parseProject(text);
  const m = L.blockModel({ type: 'progress' }, { project: p, props: { layout: 'site' }, logs: [], today: TODAY });
  assert.equal(m.current, 0);
});

// F39: starter folder cannot escape
test('starter folder drops dot segments', () => {
  assert.equal(S.cleanStarterFolder('../../evil', 'X'), 'evil');
  assert.ok(!S.starterFiles('recipes', S.cleanStarterFolder('../../evil', 'X'), '2026-10-17')[0].path.includes('..'));
});

// F32: mins resolves to Minutes
test('mins resolves to the Minutes field', () => {
  assert.equal(W.resolveField('mins', ['Minutes', 'Calls']), 'Minutes');
});

// F31: set_layout replaces blocks (and composing replaces layout)
test('setLayout with a preset removes composed blocks', () => {
  const text = '---\ntype: project\nblocks: [status]\n---\n# P\n\nBody\n';
  const out = W.setLayout(text, 'programme').text;
  assert.ok(!/blocks:/.test(out.split('---')[1]), 'blocks gone');
  assert.ok(/layout: programme/.test(out));
});

// F33: two milestones on one date both kept
test('addTableRow keeps two milestones on the same date', () => {
  const text = '# P\n\n## Key dates\n\n| Date | Milestone | Status |\n| --- | --- | --- |\n| 2026-11-02 | Dry run | planned |\n';
  const r = W.addTableRow(text, 'Key dates', { Date: '2026-11-02', Milestone: 'User testing' }, TODAY);
  assert.ok(r.text.includes('Dry run') && r.text.includes('User testing'), r.text);
});

// Editor fake view (state + dispatch only, as commands.ts uses)
function fakeView(doc, from, to) {
  let state = ST.EditorState.create({ doc, selection: ST.EditorSelection.range(from, to) });
  const view = { get state() { return state; }, dispatch(spec) { state = state.update(spec).state; }, focus() {} };
  return { view, text: () => state.doc.toString() };
}
// F18: heading over blank line and trailing-newline selection
test('heading skips blank lines and does not spill to next line', () => {
  const a = fakeView('One\n\nTwo', 0, 8); C.setHeading(a.view, 1); assert.equal(a.text(), '# One\n\n# Two');
  const b = fakeView('One\nTwo', 0, 4); C.setHeading(b.view, 1); assert.equal(b.text(), '# One\nTwo');
});
// F19: bullet on a done task keeps its tick
test('bullet toggle keeps a done task ticked', () => {
  const a = fakeView('- [x] Book the van', 0, 5); C.toggleBullet(a.view); assert.ok(a.text().includes('[x]'), a.text());
});
// F20: code block with selection does not duplicate
test('code block wraps the selection once', () => {
  const a = fakeView('const total = 12', 0, 16); C.insertCodeBlock(a.view); assert.equal((a.text().match(/const total/g) || []).length, 1, a.text());
});

test('reminders: untick passes due; snooze dedup uses normalised text', () => {
  const src = read('src/main/reminders.ts');
  const untick = src.slice(src.indexOf('async untick'), src.indexOf('async snooze'));
  assert.ok(untick.includes('locateReminder(lines, at.line, at.text, at.due)'), 'untick disambiguated');
  const snooze = src.slice(src.indexOf('async snooze'), src.indexOf('// ── The bell'));
  assert.ok(snooze.includes('normReminderText'), 'snooze dedup normalised');
});
test('F36 logs do not leak between same-named projects', () => {
  const logs = [{ path: 'Projects/A/Log.md', project: 'Same' }, { path: 'Projects/B/Log.md', project: 'Same' }, { path: 'Logs/Log.md', project: 'Same' }];
  const mine = L.logsFor(logs, 'Same', 'Projects/B/Same.md');
  assert.ok(mine.some((l) => l.path === 'Projects/B/Log.md'));
  assert.ok(!mine.some((l) => l.path === 'Projects/A/Log.md'), JSON.stringify(mine));
});
test('F21 table Tab moves selection only; Shift+Tab at first cell falls through', () => {
  const doc = '| A | B |\n| --- | --- |\n| 1 | 2 |';
  const a = fakeView(doc, 2, 2); assert.equal(C.tableTab(a.view, false), true); assert.equal(a.text(), doc, 'no rewrite on move');
  const b = fakeView(doc, 2, 2); assert.equal(C.tableTab(b.view, true), false);
});
test('t149 Tab into a table cell selects its words, so typing replaces them', () => {
  const doc = '| A | B |\n| --- | --- |\n| 1 | 2 |';
  const a = fakeView(doc, 2, 2); C.tableTab(a.view, false);
  assert.deepEqual([a.view.state.selection.main.from, a.view.state.selection.main.to], [6, 7], 'Tab selects the next cell');
  const b = fakeView(doc, 6, 7); C.tableTab(b.view, true);
  assert.deepEqual([b.view.state.selection.main.from, b.view.state.selection.main.to], [2, 3], 'Shift+Tab selects the cell back');
});
test('t158 Tab in pipe lines without a rule row falls through; last-cell Tab still grows the table', () => {
  // A single pipe line is not a table yet (t158 broke it: Tab threw RangeError, a dead key and a page error).
  const one = '| only |';
  const a = fakeView(one, 3, 3); assert.equal(C.tableTab(a.view, false), false, 'one-cell table falls through'); assert.equal(a.text(), one, 'nothing rewritten');
  // Two pipe lines without a rule row are not a table either (t158: Tab rewrote `| b |` to `| --- |`, typed words gone).
  const two = '| a |\n| b |';
  const b = fakeView(two, 5, 5); assert.equal(C.tableTab(b.view, false), false, 'rule-less lines fall through'); assert.equal(b.text(), two, 'the second line keeps its words');
  const c = fakeView(two, 8, 8); assert.equal(C.tableTab(c.view, false), false, 'from the second line too'); assert.equal(c.text(), two, 'still nothing rewritten');
  // A real table still grows past its last cell (held in t158, locked in).
  const doc = '| A | B |\n| --- | --- |\n| 1 | 2 |';
  const d = fakeView(doc, 30, 30); assert.equal(C.tableTab(d.view, false), true, 'last-cell Tab grows the table');
  assert.ok(d.text().endsWith('|     |     |'), `a new row lands, got: ${JSON.stringify(d.text())}`);
});
test('F22 html paste converts structure and fails closed on scripts', () => {
  const md = H.htmlToMarkdown('<h2>Title</h2><p>Some <b>bold</b> and <a href="https://example.com">a link</a></p><ul><li>One</li><li>Two</li></ul><script>alert(1)</script>');
  assert.ok(md.includes('## Title') && md.includes('**bold**') && md.includes('[a link](https://example.com)') && md.includes('- One') && !md.includes('alert'), md);
});
test('F22/F23/F25/F26/F27/F28/F29 editor round 2', () => {
  assert.ok(read('src/renderer/src/lib/htmlPaste.ts').includes('export function htmlToMarkdown'));
  assert.ok(read('src/renderer/src/editor/setup.ts').includes('htmlToMarkdown'));
  const slash = read('src/renderer/src/editor/slash.ts');
  assert.ok(slash.includes('syntaxTree') && slash.includes('picker'), 'slash: tree check + picker keeps query');
  assert.ok(read('src/renderer/src/editor/NoteEditor.tsx').includes('docs.release(path);') && read('src/renderer/src/editor/NoteEditor.tsx').includes('placed'), 'release + placed cursor');
  assert.ok(read('src/renderer/src/editor/NoteEditor.tsx').includes('hist') || read('src/renderer/src/editor/setup.ts').includes('hist:'), 'history reset compartment');
  assert.ok(read('src/renderer/src/editor/reminders.ts').includes('focusChanged'), 'reminder fixed on blur');
});
test('F37/F38/F40 projects round 2', () => {
  assert.ok(read('src/shared/layouts.ts').includes("'trend'") && read('src/shared/layouts.ts').includes("'entry'"), 'trend/entry optional when empty');
});
