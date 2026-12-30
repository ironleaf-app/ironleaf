// node --test tests/pairing-logseq.test.mjs — a Logseq folder as people really keep one: tasks with their days, repeats
// and time spent, line links, picture sizes, quotes, videos and tables all come in as the notes they were; what can't
// come in is said; the folder is never changed; bringing it in twice makes no copies and keeps what was changed here.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-logseq-'));
let E, FM, T, L, S, NT;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  const from = { E: 'main/pairing/engine', FM: 'shared/frontmatter', T: 'shared/tasks', L: 'shared/line-said', S: 'shared/snippet', NT: 'shared/note-task' };
  writeFileSync(entry, Object.entries(from).map(([k, f]) => `export * as ${k} from ${JSON.stringify(path.join(root, 'src', `${f}.ts`))};`).join('\n'));
  await build({ input: entry, platform: 'node', external: [/^node:/], output: { file: path.join(work, 'built.mjs'), format: 'esm' }, logLevel: 'silent' });
  ({ E, FM, T, L, S, NT } = await import(pathToFileURL(path.join(work, 'built.mjs')).href));
});
after(() => rmSync(work, { recursive: true, force: true }));

let n = 0;
/** A folder with these files in it. */
const folder = (name, files) => {
  const at = path.join(work, `${++n}`, name);
  for (const [rel, body] of Object.entries(files)) {
    const f = path.join(at, ...rel.split('/'));
    mkdirSync(path.dirname(f), { recursive: true });
    writeFileSync(f, body);
  }
  mkdirSync(at, { recursive: true });
  return at;
};
const read = (v, rel) => readFileSync(path.join(v, ...rel.split('/')), 'utf8');
const bring = (v, from, o = {}) => {
  const tempDir = path.join(work, 'temp');
  mkdirSync(tempDir, { recursive: true });
  return E.importPath(v, from, { tempDir, now: new Date(2026, 11, 30, 9, 0), ...o });
};
const body = (text) => text.slice(text.indexOf('\n---', 3) + 5).trim();
const everything = (dir) => readdirSync(dir, { recursive: true }).sort().map((r) => path.join(dir, r)).filter((f) => statSync(f).isFile()).map((f) => `${path.relative(dir, f)} ${createHash('sha1').update(readFileSync(f)).digest('hex')} ${statSync(f).mtimeMs}`);

const LINE = '65a1b2c3-0001-4c00-8a00-00000000000a';
const page = (body) => folder('Garden', { 'logseq/config.edn': '{}', 'journals/.keep': '', 'pages/Beds.md': body });
const beds = async (text) => body(read(await (async () => { const v = folder('vault', {}); await bring(v, page(text)); return v; })(), 'From Logseq/Garden/Beds.md'));

test('tasks keep their state, days, times, repeats, rank and the time spent', async () => {
  const said = await beds(`- TODO [#A] Order straw
  SCHEDULED: <2027-01-04 Mon>
  DEADLINE: <2027-01-08 Fri>
- TODO Water the seedlings
  DEADLINE: <2026-12-30 Wed 07:30 .+1d>
- DOING Fix the drip line
  :LOGBOOK:
  CLOCK: [2026-12-28 Mon 09:00:00]--[2026-12-28 Mon 09:45:00] =>  00:45:00
  :END:
- WAITING Council to mark the main
- DONE Net the strawberries
- CANCELED Rent a rotary hoe
- TODO Ring the plumber
  SCHEDULED: <2026-12-31 Thu 10:00>
`);
  assert.deepEqual(said.split('\n'), [
    '- [ ] Order straw ⏫ ⏳ 2027-01-04 📅 2027-01-08',
    '- [ ] Water the seedlings 🔁 every day when done 📅 2026-12-30 07:30',
    '- [/] Fix the drip line [spent:: 45m]',
    '- [ ] Council to mark the main #waiting',
    '- [x] Net the strawberries',
    '- [-] Rent a rotary hoe',
    '- [ ] Ring the plumber 📅 2026-12-31 10:00',
  ]);
});

test('headings, quotes, tables, code, numbered lines and highlights read as they did', async () => {
  const said = await beds(`- ## Jobs
	- One
		- Two
- #+BEGIN_QUOTE
  If it rains we go inside.
  #+END_QUOTE
- #+BEGIN_TIP
  The key is on the hook.
  #+END_TIP
- | Bed | Crop |
  | --- | --- |
  | 1 | Beans |
- \`\`\`yaml
  seeds:
    - basil
  keep:: dry
  \`\`\`
- First
  logseq.order-list-type:: number
- Second
  logseq.order-list-type:: number
- ^^soon^^ and {{cloze later}}
`);
  assert.match(said, /^## Jobs\n\n- One\n {2}- Two$/m);
  assert.match(said, /^> If it rains we go inside\.$/m);
  assert.match(said, /^> \[!tip\]\n> The key is on the hook\.$/m);
  assert.match(said, /^\| Bed \| Crop \|\n\| --- \| --- \|\n\| 1 \| Beans \|$/m);
  assert.match(said, /^```yaml\nseeds:\n {2}- basil\nkeep:: dry\n```$/m);
  assert.match(said, /^1\. First\n2\. Second$/m);
  assert.match(said, /==soon== and ==later==/);
  assert.doesNotMatch(said, /BEGIN_|logseq\./);
});

test('links to days, lines and pages work, and what only Logseq runs is kept as code and said', async () => {
  const from = folder('Garden', {
    'logseq/config.edn': '{:journal/page-title-format "MMM do, yyyy"}',
    'pages/Beds.md': `- Bed 7 is dry\n  id:: ${LINE}\n- ((65a1b2c3-0009-4c00-8a00-000000000009))\n- {{query (task TODO)}}\n`,
    'pages/Plans___Fair.md': `type:: [[Project]]\nwhen:: [[Apr 11th, 2027]]\nlead:: [[Rosa Lind]]\n\n- See ((${LINE})) and [the dry one](((${LINE})))\n- {{embed ((${LINE}))}}\n- Moved to [[Apr 11th, 2027]] by [[Rosa Lind]]\n- {{youtube-timestamp 95}} on water\n`,
    'pages/Rosa Lind.md': '- Runs the money\n',
    'pages/Someday.md': '-\n',
    'pages/hls__soil_test_1703651400000_0.md': '- Lead is low\n  ls-type:: annotation\n  hl-page:: 2\n',
    'journals/2026_12_29.md': '- [[Plans/Fair]] is on\n',
    'journals/2026_12_28.md': '- \n',
    'pages/Old.org': '* Old\n',
    'whiteboards/Map.edn': '{}',
  });
  const v = folder('vault', {});
  const { plan, summary } = await bring(v, from);
  const [bed, fair] = [read(v, 'From Logseq/Garden/Beds.md'), read(v, 'From Logseq/Garden/Plans/Fair.md')];
  assert.match(bed, /^- Bed 7 is dry \^0000000a$/m);
  assert.match(bed, /^- \(a line that is gone\)$/m);
  assert.match(bed, /^- `\{\{query \(task TODO\)\}\}`$/m);
  assert.deepEqual([FM.readProps(fair).type, FM.readProps(fair).when, FM.readProps(fair).lead], ['Project', '2027-04-11', '[[From Logseq/Garden/Rosa Lind]]']);
  assert.match(fair, /See \[\[From Logseq\/Garden\/Beds#\^0000000a\|Bed 7 is dry\]\] and \[\[From Logseq\/Garden\/Beds#\^0000000a\|the dry one\]\]/);
  assert.match(fair, /^!\[\[From Logseq\/Garden\/Beds#\^0000000a\]\]$/m);
  assert.match(fair, /Moved to \[\[(?:[^\]|]*\/)?2027-04-11\|Apr 11th, 2027\]\] by \[\[From Logseq\/Garden\/Rosa Lind\]\]/);
  assert.match(fair, /^- 1:35 on water$/m);
  assert.match(read(v, 'From Logseq/Garden/Soil test highlights.md'), /Lead is low \(page 2\)/);
  assert.match(plan.words, /4 notes from Logseq “Garden”, into “From Logseq\/Garden” \(1 daily page into your daily notes\)/);
  assert.equal(summary.added, 5);
  const out = Object.fromEntries(summary.skipped.map((s) => [s.what, s.why]));
  assert.deepEqual(Object.keys(out).sort(), ['1 Org page', '1 link to a line', '1 whiteboard or drawing', '2 empty pages', 'Live lists (queries)']);
  assert.match(out['Live lists (queries)'], /on “Beds”$/);
});

test('pictures keep their words and width, a PDF stays a link, and a missing file is said', async () => {
  const from = folder('Garden', {
    'logseq/config.edn': '{}',
    'journals/.keep': '',
    'assets/plan_1703651200000_0.png': 'one',
    'assets/image_(2)_1703651300000_0.png': 'two',
    'assets/report_1703651400000_0.pdf': 'three',
    'pages/Beds.md': '- ![Plan of the beds](../assets/plan_1703651200000_0.png){:height 271, :width 480}\n- Packets ![image.png](../assets/image_(2)_1703651300000_0.png)\n- ![report.pdf](../assets/report_1703651400000_0.pdf)\n- ![gone](../assets/gone.png)\n',
  });
  const v = folder('vault', {});
  const { summary } = await bring(v, from);
  const said = read(v, 'From Logseq/Garden/Beds.md');
  assert.match(said, /^!\[\[From Logseq\/Garden\/Files\/Beds\/plan\.png\|Plan of the beds\|480\]\]$/m);
  assert.match(said, /Packets !\[\[From Logseq\/Garden\/Files\/Beds\/image_\(2\)\.png\]\]/);
  assert.match(said, /(?<!!)\[\[From Logseq\/Garden\/Files\/Beds\/report\.pdf\]\]/);
  assert.equal(read(v, 'From Logseq/Garden/Files/Beds/plan.png'), 'one');
  assert.equal(summary.files, 3);
  assert.ok(summary.skipped.some((s) => /gone\.png/.test(s.why)), 'the missing picture is named');
});

test('a folder kept on Windows, with days written another way and pages in folders of their own', async () => {
  const lines = (s) => s.replaceAll('\n', '\r\n');
  const from = folder('Work', {
    'logseq/config.edn': lines('{;; :journal/page-title-format "MMM do, yyyy"\n :journal/page-title-format "dd-MM-yyyy"\n :journal/file-name-format "yyyy-MM-dd"}\n'),
    'journals/2026-12-29.md': lines('- TODO Ring Ines\n  DEADLINE: <2026-12-31 Thu>\n- Saw [[28-12-2026]]\n'),
    'pages/Clients/Ferry.md': lines('- Ferry timetable\n\t- Due soon\n'),
  });
  const v = folder('vault', {});
  await bring(v, from);
  const day = read(v, readdirSync(v, { recursive: true }).map(String).find((f) => f.endsWith('2026-12-29.md')).split(path.sep).join('/'));
  assert.match(day, /^- \[ \] Ring Ines 📅 2026-12-31$/m);
  assert.match(day, /Saw \[\[[^\]|]*2026-12-28\|28-12-2026\]\]/);
  assert.match(read(v, 'From Logseq/Work/Ferry.md'), /^- Ferry timetable\n {2}- Due soon$/m);
});

test('the folder is never changed; twice makes no copies; what was changed here is kept; one Undo takes it all back', async () => {
  const from = folder('Garden', { 'logseq/config.edn': '{}', 'journals/2026_12_29.md': '- Rain\n', 'pages/Beds.md': '- Twelve beds\n', 'pages/Shed.md': '- Old shed\n' });
  const was = everything(from);
  const v = folder('vault', { 'Mine.md': 'My own note.\n' });
  const mine = everything(v);
  const first = await bring(v, from);
  assert.equal(first.summary.added, 3);
  const again = await bring(v, from);
  assert.deepEqual([again.summary.added, again.summary.updated, again.summary.same], [0, 0, 3]);
  writeFileSync(path.join(v, 'From Logseq', 'Garden', 'Beds.md'), `${read(v, 'From Logseq/Garden/Beds.md')}\nMy words.\n`);
  const third = await bring(v, from);
  assert.deepEqual([third.summary.added, third.summary.updated, third.summary.keptYours], [0, 0, 1]);
  assert.match(read(v, 'From Logseq/Garden/Beds.md'), /My words\./);
  assert.deepEqual(everything(from), was, 'the Logseq folder is as it was, to the byte');

  // Kept side by side for a while: a new page comes in, a changed one is brought up to date, and one changed in both
  // places is kept with Logseq's beside it.
  writeFileSync(path.join(from, 'pages', 'Compost.md'), '- Three bays\n');
  writeFileSync(path.join(from, 'pages', 'Shed.md'), '- Old shed\n- New roof\n');
  writeFileSync(path.join(from, 'pages', 'Beds.md'), '- Thirteen beds\n');
  const later = (await bring(v, from)).summary;
  assert.deepEqual([later.added, later.updated, later.conflicts.length], [1, 1, 1]);
  assert.match(read(v, 'From Logseq/Garden/Shed.md'), /New roof/);
  assert.match(read(v, 'From Logseq/Garden/Beds.md'), /Twelve beds[^]*My words\./);
  assert.match(read(v, later.conflicts[0].copy), /Thirteen beds/);

  const v2 = folder('vault', { 'Mine.md': 'My own note.\n' });
  const { summary } = await bring(v2, from);
  await E.undoImport(v2, summary.pairId, { trash: async (rel) => rmSync(path.join(v2, ...rel.split('/')), { recursive: true, force: true }) });
  assert.deepEqual(readdirSync(v2, { recursive: true }).map(String).filter((f) => f.endsWith('.md')), ['Mine.md']);
  assert.equal(mine.length, 1);
  const back = (await bring(v2, from)).summary;
  assert.deepEqual([back.added, back.files, back.removedHere], [summary.added, summary.files, 0], 'after an Undo it can all come in again');
});

test('a folder from the database version is refused in plain words', async () => {
  const from = folder('Garden', { 'db.sqlite': 'SQLite format 3' });
  await assert.rejects(bring(folder('vault', {}), from, { kind: 'logseq' }), /database version, which keeps every note in one file/);
});

test('a line’s own name and the folders in a link are never read out', () => {
  const now = new Date(2026, 11, 30);
  assert.equal(T.parseTaskLine('- [ ] Water the seedlings 🔁 every day when done 📅 2026-12-30 07:30 ^0000000a', now).words, 'Water the seedlings');
  assert.equal(T.parseTaskLine('- [ ] Water it 🔁 every week ^0000000a', now).words, 'Water it');
  for (const say of [L.plainLine, (l) => S.plainLine(l, []).text]) {
    assert.equal(say('![[From Logseq/Garden/Beds#^0000000a]]'), 'Beds');
    assert.equal(say('- Ask [[People/Rosa Lind]] and [[X|the others]]'), 'Ask Rosa Lind and the others');
  }
  const marks = NT.taskMarks('- [/] Fix it ⏫ [spent:: 1h30m] ⏱ 45m', now).map((m) => m.words);
  assert.deepEqual(marks, ['pressing', '1 hr 30 min spent', 'takes 45 min']);
});
