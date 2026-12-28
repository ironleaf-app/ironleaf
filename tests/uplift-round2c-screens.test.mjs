// node --test tests/uplift-round2c-screens.test.mjs — 9.2 fresh-eyes second pass on the screens
// (the findings W5-1 to W5-35): each check fails without its fix. Pure logic is bundled and
// run; the screens are guarded by the mechanism they call, as the earlier uplift tests do.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-w5-'));
let FZ, SS;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * as FZ from ${JSON.stringify(path.join(root, 'src/renderer/src/lib/fuzzy.ts'))};\nexport * as SS from ${JSON.stringify(path.join(root, 'src/renderer/src/lib/settingsSearch.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'r.mjs'), format: 'esm' }, logLevel: 'silent' });
  ({ FZ, SS } = await import(pathToFileURL(path.join(work, 'r.mjs')).href));
});
after(() => rmSync(work, { recursive: true, force: true }));

test('word-wise matching finds names out of order (W5-13)', () => {
  assert.equal(FZ.wordsMatch('upgrade studio', 'Studio Upgrade'), true);
  assert.equal(FZ.wordsMatch('tick box', 'Tick-box task'), true);
  assert.equal(FZ.wordsMatch('studio', 'Studio Upgrade'), true);
  assert.equal(FZ.wordsMatch('upgrade zebra', 'Studio Upgrade'), false);
  const capture = read('src/renderer/src/capture/CaptureBox.tsx');
  assert.ok(capture.includes('wordsMatch(q, p.name)'), 'capture picker uses the shared word matcher');
  assert.doesNotMatch(capture, /p\.name\.toLowerCase\(\)\.includes\(q\)/, 'no whole-phrase substring');
  const slash = read('src/renderer/src/editor/slash.ts');
  assert.ok(slash.includes('wordsMatch(query,'), 'slash menu uses the shared word matcher');
  assert.doesNotMatch(slash, /query\.includes\(' '\)/, 'a space never closes the slash menu');
});

test('settings search finds word forms, ranked below exact words (W5-15)', () => {
  const labels = { general: 'General' };
  const entries = [
    { section: 'general', title: 'Note types', hint: 'What a note can be.', words: 'note kinds' },
    { section: 'general', title: 'Delete', hint: 'Remove things.', words: 'delete remove bin' },
  ];
  const titles = (q) => SS.searchSettings(q, entries, labels, 5).map((h) => h.entry.title);
  assert.ok(titles('notes').includes('Note types'), 'plural finds singular');
  assert.ok(titles('deleting').includes('Delete'), 'ing form finds the row');
  assert.deepEqual(titles('zebra'), [], 'unrelated still finds nothing');
});

test('@-mentions have no word-count gate (W5-14)', () => {
  const src = read('src/renderer/src/editor/typeLinks.ts');
  assert.doesNotMatch(src, /split\(\/\\s\+\/\)\.length > 3/, 'no three-word cap');
});

test('a failed read never becomes an empty document or empty day (W5-1, W5-2, W5-5, W5-6)', () => {
  // t249's one view removed the board's scoped day-note add with the board (REPORT-t249 item 3: scoped adds
  // are gone from Tasks), so no day-note write is left to pin here; the rule stands on the six doors below.
  const ws = read('src/renderer/src/state/projectWorkspace.ts');
  assert.doesNotMatch(ws, /readWorkspace\('', project\)\)/, 'workspace failure is not an empty workspace');
  // t22-note-once, 8 Nov 2026: the backlinks list (and its failed check) moved from the rail to the foot.
  const foot = read('src/renderer/src/components/NoteFoot.tsx');
  assert.ok(foot.includes('failed') && foot.includes('Try again'), 'backlinks failure is not "nothing links here"');
});

test('unreadable areas and types block writes instead of resetting (W5-3)', () => {
  const areas = read('src/renderer/src/state/areas.ts');
  assert.ok(areas.includes('unreadable = true'), 'areas load failure recorded');
  assert.ok(areas.includes("if (unreadable) throw new Error"), 'areas writes blocked while unread');
  const types = read('src/renderer/src/state/noteTypes.ts');
  assert.ok(types.includes('unreadable = true'), 'types load failure recorded');
  assert.ok(types.includes("if (unreadable) throw new Error"), 'types writes blocked while unread');
});

test('delete keeps what the person sees, in both delete paths (W5-4)', () => {
  const actions = read('src/renderer/src/state/actions.ts');
  assert.equal((actions.match(/docs\.text\(p\)/g) ?? []).length >= 1, true);
  assert.ok(actions.includes('docs.text(path) ??'), 'single delete keeps open words');
  assert.ok(actions.includes('docs.text(p) ??'), 'bulk delete keeps open words');
  assert.ok(actions.includes("formatDate('YYYYMMDDHHmmss')"), 'timed note names have seconds (W5-23)');
});

test('find before create: close-out, kept answers, imports, bookmarks (W5-7, W5-9, W5-10, W5-21)', () => {
  const md = read('src/renderer/src/state/imports.ts');
  assert.ok(md.includes("id: 'update'"), 'markdown import asks update or keep both');
  assert.ok(md.includes('if (made.length) onDone?.(made, where, source);'), 'part-done markdown import recorded');
  const csv = read('src/renderer/src/state/importCsv.ts');
  assert.ok(csv.includes('freshMade.filter'), 'renamed counted against fresh rows (W5-20)');
  assert.ok(csv.includes('madeSoFar'), 'part-done CSV import recorded (W5-20)');
  const bm = read('src/renderer/src/state/bookmarks.ts');
  assert.ok(bm.includes("b.type !== 'group' && flat(items).some(same)"), 'bookmarks never stack');
  assert.ok(bm.includes('Bookmarks could not be saved'), 'bookmark save failure said');
});

test('fields: dates clear, renames clash out loud (W5-11, W5-16)', () => {
  for (const f of ['src/renderer/src/components/NoteFields.tsx']) {
    const src = read(f);
    assert.doesNotMatch(src, /e\.target\.value && apply/, `${f}: empty date applies`);
    assert.ok(src.includes('There is already a field called'), `${f}: rename clash said`);
  }
});

test('follow-on writes are never swallowed (W5-17, W5-18, W5-19, W5-23)', () => {
  const np = read('src/renderer/src/components/NewProjectDialog.tsx');
  assert.doesNotMatch(np, /workspace\.save\(file.*catch\(\(\) => undefined\)/, 'project sections failure said');
  const rec = read('src/renderer/src/state/recorder.ts');
  assert.ok(rec.includes("loaded = '';"), 'failed jobs read is retried');
  const vf = read('src/renderer/src/state/vaultFiles.ts');
  assert.doesNotMatch(vf, /vfiles\.taken\(record, names\)\.catch/, 'failed name check stops the add');
  assert.ok(vf.includes('Sending '), 'big files are sending, not added');
  const tf = read('src/renderer/src/state/templateFields.ts');
  assert.doesNotMatch(tf, /err instanceof Error \? err\.message/, 'no raw failure text in the toast');
  const attach = read('src/renderer/src/lib/attach.ts');
  assert.ok(attach.includes('size: blob.size'), 're-encoded picture reports its real size');
  assert.ok(attach.includes("second: '2-digit'"), 'pasted pictures named to the second');
});

test('screens read status exactly and label honestly (W5-24 to W5-35)', () => {
  for (const f of ['Week', 'Member']) assert.doesNotMatch(read(`src/renderer/src/desk/sheets/packs/family/${f}.tsx`), /nextBirthday\([^)]*\)!/, 'no forced birthday');
  const goals = read('src/renderer/src/desk/sheets/packs/goals/Home.tsx');
  assert.ok(goals.includes("g.status === 'At risk'"), 'at risk is the exact status');
  assert.doesNotMatch(goals, /\/on track\|achieved\/i/, 'no substring status');
  const veh = read('src/renderer/src/desk/sheets/packs/vehicles/Car.tsx');
  assert.ok(veh.includes("field: 'fuel_type'"), 'fuel saved under its real field');
  assert.ok(read('src/renderer/src/desk/sheets/canvas/projects.ts').includes('await Promise.all(writes)'), 'board waits for project writes');
  assert.ok(read('src/renderer/src/desk/sheets/canvas/hands.ts').includes('c.commit(base, false)'), 'failed board write puts cards back');
  const career = read('src/renderer/src/desk/sheets/packs/career/jobs.ts');
  assert.ok(career.includes('p.trim().toLowerCase() === name.trim().toLowerCase()'), 'career finds the person any case');
  const health = read('src/renderer/src/desk/sheets/packs/health/Track.tsx');
  assert.ok(health.includes('archived: false'), 'a habit put away before is brought back, not made twice');
  const boards = read('src/renderer/src/views/canvas/projectBoards.ts');
  assert.ok(boards.includes('making.get(target)'), 'one board make in flight');
  const ws = read('src/renderer/src/state/projectWorkspace.ts');
  assert.ok(ws.includes('More than one note is called'), 'ambiguous record names never guess');
});
