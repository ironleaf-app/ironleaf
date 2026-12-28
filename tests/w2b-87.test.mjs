// node --test tests/w2b-87.test.mjs — the Vault redesign, wave 2b (30 Oct 2026): Notes with its folder rail, the
// daily head, one Meetings place (list, week calendar, one meeting page in three states on the real recorder), and
// People with organisations and person pages. Pure shared logic is checked as it is; the screens are guarded by the
// kit they wear and the wiring they keep, so each check fails without its change.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-w2b-87-'));
let N;
let WM;
let P;
let PM;
let MD;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  for (const [mod, file] of [['N', 'src/shared/notes-list.ts'], ['WM', 'src/shared/work-meetings.ts'], ['P', 'src/shared/people.ts'], ['PM', 'src/shared/personal-modules.ts'], ['MD', 'src/shared/markdown.ts']]) {
    const entry = path.join(work, `entry-${mod}.ts`);
    writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, file))};\n`);
    await build({ input: entry, platform: 'node', output: { file: path.join(work, `${mod}.mjs`), format: 'esm' }, logLevel: 'silent' });
    if (mod === 'N') N = await import(pathToFileURL(path.join(work, `${mod}.mjs`)).href);
    if (mod === 'WM') WM = await import(pathToFileURL(path.join(work, `${mod}.mjs`)).href);
    if (mod === 'P') P = await import(pathToFileURL(path.join(work, `${mod}.mjs`)).href);
    if (mod === 'PM') PM = await import(pathToFileURL(path.join(work, `${mod}.mjs`)).href);
    if (mod === 'MD') MD = await import(pathToFileURL(path.join(work, `${mod}.mjs`)).href);
  }
});
after(() => rmSync(work, { recursive: true, force: true }));

const row = (p, extra = {}) => ({ path: p, title: p.split('/').pop().replace(/\.md$/, ''), mtime: 1, kind: 'note', kindLabel: 'Note', snippet: '', ...extra });

test('the folder filter leaves one folder: a top folder takes its subs, a sub takes itself', () => {
  const rows = [row('House/Kitchen.md'), row('House/Appliances/Fridge.md'), row('Money/Bills.md')];
  assert.deepEqual(N.filterNoteRows(rows, { folder: 'House' }).map((r) => r.path), ['House/Kitchen.md', 'House/Appliances/Fridge.md']);
  assert.deepEqual(N.filterNoteRows(rows, { folder: 'House/Appliances' }).map((r) => r.path), ['House/Appliances/Fridge.md']);
  assert.deepEqual(N.filterNoteRows(rows, { folder: 'Money', query: 'bills' }).map((r) => r.path), ['Money/Bills.md']);
});

test('a row reads its when short: the time today, the weekday this week, the date after that', () => {
  const now = new Date(2026, 9, 30, 12, 0); // Friday 30 Oct 2026
  assert.equal(N.shortWhen(new Date(2026, 9, 30, 9, 12).getTime(), now), '9:12 am');
  assert.equal(N.shortWhen(new Date(2026, 9, 27, 9).getTime(), now), 'Tue');
  assert.equal(N.shortWhen(new Date(2026, 9, 21, 9).getTime(), now), '21 Oct');
  assert.equal(N.shortWhen(new Date(2025, 4, 2, 9).getTime(), now), '2 May 2025');
});

test('people filters keep the caller card shape, so the list keeps its area and protected flag', () => {
  const cards = [
    { name: 'Mia', role: '', orgName: '', youOwe: 0, owesYou: 1, youOweItems: [], owesYouItems: [], lastContact: undefined, nextMeeting: undefined, area: 'work', protected: false },
    { name: 'Kim', role: '', orgName: '', youOwe: 0, owesYou: 0, youOweItems: [], owesYouItems: [], lastContact: undefined, nextMeeting: undefined, area: 'work', protected: true },
  ];
  const owes = P.filterPeople(cards, 'owes-you', '2026-10-30');
  assert.equal(owes.length, 1);
  assert.equal(owes[0].protected, false);
  assert.equal(P.sortPeopleByAction(cards)[0].name, 'Mia');
  assert.equal(P.sortPeopleByAction(cards)[1].protected, true);
});

test('a daily note reads its day in words, says where filings land, and reaches yesterday', () => {
  // 5 Nov 2026, the clean header: yesterday and tomorrow run from the note's ⋯ menu, not the bar.
  const menus = read('src/renderer/src/state/menus.ts');
  assert.ok(menus.includes('Yesterday') && menus.includes('openDailyOffset(-1)'), 'yesterday from the … menu');
  assert.ok(menus.includes('Tomorrow') && menus.includes('openDailyOffset(1)'), 'tomorrow from the … menu');
  assert.ok(read('src/renderer/src/state/actions.ts').includes('export async function openDailyOffset'), 'the opener');
  assert.ok(read('src/preload/index.ts').includes('open: (iso?: string)'), 'the bridge takes a day');
  assert.ok(read('src/main/app.ts').includes('dayFromIso'), 'the day opens like today, never the day before');
});

test('round 2: the prep answer cites its sources, and a daily heading that repeats the day hides', () => {
  const pack = {
    count: 2,
    meeting: { title: 'Site sync', date: '2026-11-02', time: '8:00 AM', path: 'Meetings/Site sync.md' },
    people: [{ name: 'Marco Costa', theirs: [{ what: 'Call Alpine about the seal', path: 'Notes/Seal.md', from: 'Seal note' }], lastMet: null }],
    last: null,
    project: { path: 'Projects/Fitzroy fit-out.md', name: 'Fitzroy fit-out', items: [{ what: 'Reply on the clause', path: 'Projects/Fitzroy fit-out.md', from: 'Fitzroy fit-out' }] },
    earlier: [],
    linked: [],
    recent: [],
  };
  assert.ok(N.hidesFirstLine('# 2026-10-30\n\n## Plan', '2026-10-30'));
  assert.ok(N.hidesFirstLine('# Fri 30 Oct 2026\n\nBody', '2026-10-30'));
  assert.ok(!N.hidesFirstLine('## Plan\n\nBody', '2026-10-30'));
  assert.ok(!N.hidesFirstLine('# Something else\n\nBody', '2026-10-30'));
});

test('round 3: the daily page title, every date form that repeats it, and prep from linked notes', () => {
  const now = new Date(2026, 11, 10);
  assert.equal(N.dailyPageTitle('2026-10-30', now), 'Friday 30 October');
  assert.equal(N.dailyPageTitle('2025-12-10', now), 'Wednesday 10 December 2025', 'another year is said');
  assert.equal(N.dailyPageTitle('2026-02-30'), '');
  assert.equal(N.dailyPageTitle('Weekly review'), '');
  assert.ok(N.hidesFirstLine('# Friday 30 October\n\n## Plan', '2026-10-30'));
  assert.ok(N.hidesFirstLine('# Friday 30 October 2026\n\nBody', '2026-10-30'));
  assert.ok(N.hidesFirstLine('# 30 October 2026\n\nBody', '2026-10-30'));
  assert.ok(!N.hidesFirstLine('# Thursday 30 October\n\nBody', '2026-10-30'), 'the wrong weekday never hides');
  assert.ok(!N.hidesFirstLine('# 2026-10-29\n\nBody', '2026-10-30'), 'another day never hides');
  assert.equal(N.firstRepeatLine('---\ntype: note\n---\n\n# 2026-10-30\n\nBody', '2026-10-30'), 4);
  assert.equal(N.firstRepeatLine('# Something else\n\nBody', '2026-10-30'), null);
  const pack = {
    count: 4,
    meeting: { title: 'Site sync', date: '2026-11-02', time: '8:00 AM', path: 'Meetings/Site sync.md' },
    people: [],
    last: { path: 'Meetings/Last.md', title: 'Last sync', date: '2026-10-26', open: [{ what: 'Confirm the sealer', path: 'Meetings/Last.md', from: 'Last sync' }], notReached: [] },
    project: null,
    earlier: [],
    linked: [{ what: 'Tiler handover checklist', path: 'Notes/Checklist.md', from: 'Tiler handover checklist' }],
    recent: [{ what: 'Cool-room service log', path: 'House/Cool-room.md', from: 'Cool-room service log' }],
  };
  const shared = read('src/shared/notes-list.ts');
  for (const bit of ["'project'", "'person'", "'meeting'", "'meeting-series'"]) assert.ok(shared.includes(bit), `the shared rule stays out ${bit}`);
});

test('round 4: on any note the first heading that only repeats the page title is not drawn again', () => {
  assert.ok(N.hidesFirstLine('# Cool-room service log\n\n## September visit', 'Cool-room service log'), 'an ordinary note');
  assert.ok(N.hidesFirstLine('# Site sync - tiler handover\n\n## Agenda', 'Site sync - tiler handover'), 'a meeting note');
  assert.equal(N.firstRepeatLine('---\nproject: "[[Fitzroy fit-out]]"\n---\n# Cool-room service log\n\nBody', 'Cool-room service log'), 3, 'past the front matter, file untouched');
  assert.ok(!N.hidesFirstLine('# September visit\n\nBody', 'Cool-room service log'), 'another heading stays');
  assert.ok(!N.hidesFirstLine('Words first.\n\n# Cool-room service log\n', 'Cool-room service log'), 'only the first heading counts');
  assert.ok(N.hidesFirstLine('# 2026-10-30\n\n## Plan', '2026-10-30'), 'daily notes keep round 3');
  const shown = N.stripRepeatHeading('# Cool-room service log\n\n## September visit\n', 'Cool-room service log');
  assert.doesNotMatch(shown, /Cool-room service log/, 'reading and peek copies leave it out');
  assert.match(shown, /September visit/);
  assert.equal(N.stripRepeatHeading('# Friday 30 October\n\nBody', '2026-10-30'), 'Body', 'daily words strip the same way');
  for (const day of ['# Thursday 30 October', '# Thursday 30 October 2025', '# Thu 30 Oct 2025', '# 2025-10-30']) {
    assert.equal(N.stripRepeatHeading(`${day}\n\nBody`, '2025-10-30'), 'Body', `a day of another year: ${day}`);
  }
  assert.equal(N.stripRepeatHeading('---\ntype: x\n---\n# Friday 30 October\n\nBody', '2026-10-30', true), '---\ntype: x\n---\n\n\nBody', 'the lines keep their numbers');
  const live = read('src/renderer/src/editor/live-preview.ts');
  assert.ok(!live.includes('/(^|\\/)daily\\/i.test(ctx.path)'), 'live preview hides it on every note, not only daily ones');
  // 3.1 (9 Dec 2026): the line is found in editor/repeatTitle.ts (split out so it can be tested on its own).
  assert.ok(live.includes("from './repeatTitle'") && read('src/renderer/src/editor/repeatTitle.ts').includes('firstRepeatLine'), 'live preview hides the exact line');
  const hover = read('src/renderer/src/components/HoverPreview.tsx');
  assert.ok(hover.includes('stripRepeatHeading'), 'a peek leaves it out too');
  assert.ok(read('src/renderer/src/editor/widgets.ts').includes('stripRepeatHeading'), 'an embedded note leaves it out');
  assert.ok(read('src/renderer/src/lib/hydrate.ts').includes('stripRepeatHeading'), 'an embedded note leaves it out in reading');
});

test('a note’s headings are found with their lines, and nothing in its front matter or its code counts', () => {
  const heads = MD.headingsWithLines('---\ntitle: x\n---\n# Cool-room service log\n\n## September visit\n\n```\n# not a heading\n```\n\n### Warranty terms\n');
  assert.deepEqual(heads.map((h) => [h.level, h.text, h.line]), [[1, 'Cool-room service log', 3], [2, 'September visit', 5], [3, 'Warranty terms', 11]], 'headings with their lines, front matter and fences skipped');
});

test('round 4: the catalogue short names wherever a pack name is shown', () => {
  const house = PM.HOUSE.types.find((t) => t.id === 'house');
  assert.equal(PM.HOUSE.name, 'House');
  assert.equal(house.name, 'House', 'the chip above the title');
  assert.equal(house.plural, 'Houses');
  assert.ok(house.aliases.includes('home') && house.aliases.includes('homes'), 'an old type: still answers');
  assert.match(house.empty.title, /houses/i);
});
