// node --test tests/day-story-31.test.mjs — the day's story and On this day (3.1 wave C, 9 Dec 2026;
// src/shared/day-story.ts, src/main/day-story.ts): ticks found between two versions of a note, the journal kept by
// day, a day's story in time order with each note once, the summary sentence, the look-back days (a month, one to three
// years; short months), a note's first line, and the service over a real index (a tick in a save lands in the story).
// Made-up notes only.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-daystory-'));
let D;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(
    entry,
    `export * from ${JSON.stringify(path.join(root, 'src/shared/day-story.ts'))};\nexport { registerDayStory, DayStoryService, DAY_STORY_FILE } from ${JSON.stringify(path.join(root, 'src/main/day-story.ts'))};\nexport { VaultIndex } from ${JSON.stringify(path.join(root, 'src/main/indexer.ts'))};\nexport { Hub } from ${JSON.stringify(path.join(root, 'src/main/hub.ts'))};\n`,
  );
  await build({ input: entry, platform: 'node', external: ['yaml', 'electron'], output: { file: path.join(work, 'ds.mjs'), format: 'esm' }, logLevel: 'silent' });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml'));
  D = await import(pathToFileURL(path.join(work, 'ds.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const at = (day, h = 10, m = 0) => new Date(2026, 11, day, h, m).getTime();

test('a tick is a task open before and ticked after; done-day marks and moved lines still match', () => {
  const before = '# Plan\n- [ ] Ring the plumber\n- [ ] Pay the water bill 📅 2026-12-10\n- [x] Old one\n';
  const after = '# Plan\n- [x] Pay the water bill 📅 2026-12-10 ✅ 2026-12-09\n- [ ] Ring the plumber\n- [x] Old one\n- [x] Pasted already done\n';
  assert.deepEqual(D.tickedBetween(before, after), [{ words: 'Pay the water bill', line: 1 }]);
  assert.deepEqual(D.tickedBetween(after, before), [], 'unticking is not a tick');
  assert.deepEqual(D.tickedBetween('- [ ] A\n- [ ] A\n', '- [x] A\n- [ ] A\n'), [{ words: 'A', line: 0 }], 'twins count apart');
});

test('the journal keeps one change row per note per day, ticks once, and drops days past its reach', () => {
  let j = {};
  j = D.journalAdd(j, { path: 'a.md', at: at(9, 9), ticked: [{ words: 'One', line: 2 }] });
  j = D.journalAdd(j, { path: 'a.md', at: at(9, 15), ticked: [{ words: 'One', line: 2 }] });
  j = D.journalAdd(j, { path: 'b.md', at: at(9, 11), ticked: [] });
  assert.equal(j['2026-12-09'].changed.length, 2);
  assert.equal(j['2026-12-09'].changed.find((c) => c.path === 'a.md').at, at(9, 15), 'the latest change time wins');
  assert.equal(j['2026-12-09'].ticked.length, 1);
  j['2020-01-01'] = { ticked: [], changed: [] };
  j = D.journalAdd(j, { path: 'c.md', at: at(10), ticked: [] });
  assert.equal(j['2020-01-01'], undefined, 'days older than the journal keeps fall off');
  assert.deepEqual(D.readJournal({ days: { nope: {}, '2026-12-09': { ticked: [{ path: 1 }], changed: [{ path: 'x.md', at: 5 }] } } }), { '2026-12-09': { ticked: [], changed: [{ path: 'x.md', at: 5 }] } });
  assert.deepEqual(D.readJournal(null), {});
});

test('the story: timed rows in order, each note once in the kind that says most, untimed after; the sentence', () => {
  const story = D.buildStory({
    iso: '2026-12-09',
    daily: { path: 'Daily/2026-12-09.md', exists: true, at: at(9, 21), title: 'The day’s note' },
    meetings: [{ path: 'Meetings/Standup.md', title: 'Standup', time: '09:30', attendees: ['Ana Ruiz'] }],
    made: [{ path: 'Ideas.md', title: 'Ideas', at: at(9, 8) }],
    changed: [{ path: 'Ideas.md', title: 'Ideas', at: at(9, 12) }, { path: 'Plan.md', title: 'Plan', at: at(9, 14) }],
    linked: [{ path: 'Trip.md', title: 'Trip', at: at(1) }],
    saved: [],
    journal: { ticked: [{ path: 'Plan.md', words: 'Book flights', line: 3, at: at(9, 13) }], changed: [{ path: 'Old.md', at: at(9, 7) }] },
    doneMarks: [{ path: 'Home.md', title: 'Home', words: 'Fix the gate', line: 1 }],
    titleOf: (p) => ({ 'Plan.md': 'Plan', 'Old.md': 'Old notes' })[p] ?? null,
  });
  assert.deepEqual(
    story.items.map((i) => `${i.kind}:${i.title}${i.words ? `/${i.words}` : ''}`),
    ['changed:Old notes', 'made:Ideas', 'met:Standup', 'ticked:Plan/Book flights', 'changed:Plan', 'wrote:The day’s note', 'ticked:Home/Fix the gate', 'named:Trip'],
  );
  assert.equal(story.counts.changed, 2, 'Ideas counts as made, not changed as well');
  assert.equal(story.items.find((i) => i.kind === 'met').people[0], 'Ana Ruiz');
  assert.equal(story.summary, 'You wrote in the day note, met once, made 1 note, ticked 2 tasks and changed 2 notes.');
  assert.equal(D.storySummary({ wrote: 0, met: 0, made: 0, ticked: 0, changed: 0, saved: 0, named: 3 }), '3 notes name this day.');
  assert.equal(D.storySummary({ wrote: 0, met: 0, made: 0, ticked: 0, changed: 0, saved: 0, named: 0 }), '');
});

test('done-day marks: only ticked lines with that day', () => {
  const text = '- [x] Fix the gate ✅ 2026-12-09\n- [ ] Not done ✅ 2026-12-09\n- [x] Other day ✅ 2026-12-08\n';
  assert.deepEqual(D.doneOnDay(text, '2026-12-09'), [{ words: 'Fix the gate', line: 0 }]);
});

test('done-day marks since a day: ticked lines only, each with its own day', () => {
  const text = '- [x] Fix the gate ✅ 2026-12-09\n- [ ] Not done ✅ 2026-12-09\n- [x] Order the paint 📅 2026-12-03 ✅ 2026-12-02\n- [x] Long ago ✅ 2026-01-02\n- [x] No day\n';
  assert.deepEqual(D.doneSince(text, '2026-12-01'), [{ iso: '2026-12-09', words: 'Fix the gate' }, { iso: '2026-12-02', words: 'Order the paint' }]);
  assert.deepEqual(D.doneSince('- [x] Nothing marked\n', '2026-12-01'), []);
});

test('On this day: a month and one, two and three years back; short months land on their last day', () => {
  assert.deepEqual(D.pastDays('2026-12-09').map((d) => d.iso), ['2026-11-09', '2025-12-09', '2024-12-09', '2023-12-09']);
  assert.deepEqual(D.pastDays('2026-03-31').map((d) => d.iso), ['2026-02-28', '2025-03-31', '2024-03-31', '2023-03-31']);
  assert.deepEqual(D.pastDays('2028-02-29').map((d) => d.iso), ['2028-01-29', '2027-02-28', '2026-02-28', '2025-02-28']);
  assert.deepEqual(D.pastDays('nope'), []);
});

test('a note’s first line skips its properties, headings, empty boxes and links’ brackets', () => {
  assert.equal(D.firstLine('---\ntags: [a]\n---\n# 2026-12-09\n\n- [ ] \n- Walked the [[Coast track|coast]] with **Sam**\n'), 'Walked the coast with Sam');
  assert.equal(D.firstLine('# Only a heading\n'), '');
  // 3.1 (10 Dec 2026): the first line shows whole and the On this day row wraps it, never cut with … (t207).
  assert.equal(D.firstLine(`${'word '.repeat(60)}`), 'word '.repeat(60).trim());
});

test('the service: a tick saved into a note shows in that day’s story; On this day reads the day’s note', async () => {
  const vault = path.join(work, 'vault');
  mkdirSync(vault, { recursive: true });
  const index = new D.VaultIndex();
  const now = at(9, 16);
  index.set('Plan.md', '# Plan\n- [ ] Book flights\n', at(1), 30, at(1));
  index.set('Daily/2026-11-09.md', '- Walked the coast track.\n', at(1), 30, at(1));
  const handles = {};
  const hub = new D.Hub({ index, dailyPath: (d) => `Daily/${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.md`, templatesFolder: () => '', reminders: () => [], write: async () => {}, startDay: async () => '', now: () => now });
  const service = D.registerDayStory({ handle: (c, fn) => (handles[c] = fn), index, root: () => vault, day: (iso) => hub.day(iso), dailyPath: (d) => `Daily/${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.md`, now: () => now });
  index.set('Plan.md', '# Plan\n- [x] Book flights\n', now, 30, at(1));
  await new Promise((r) => setTimeout(r, 20));
  const story = await handles['dayStory:get']('2026-12-09');
  const tick = story.items.find((i) => i.kind === 'ticked');
  assert.equal(tick.words, 'Book flights');
  assert.equal(tick.line, 1);
  assert.ok(story.items.some((i) => i.kind === 'changed' && i.path === 'Plan.md'));
  const past = await handles['dayStory:past']('2026-12-09');
  assert.equal(past.length, 1);
  assert.equal(past[0].label, 'A month ago');
  assert.equal(past[0].daily.line, 'Walked the coast track.');
  // 7.2: what was finished lately, with the day the app saw it ticked, for the figures that draw how work is going.
  const lately = await handles['dayStory:finished'](30);
  assert.deepEqual(lately.finished.map((f) => [f.iso, f.path, f.words]), [['2026-12-09', 'Plan.md', 'Book flights']]);
  assert.equal(lately.since, '2026-12-09', 'nothing is known of before the first day written down');
  assert.equal(lately.wrote['2026-12-09'], 1);
  await service.save();
  const kept = JSON.parse(readFileSync(path.join(vault, D.DAY_STORY_FILE), 'utf8'));
  assert.equal(kept.days['2026-12-09'].ticked[0].words, 'Book flights');
});
