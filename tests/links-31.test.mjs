// node --test tests/links-31.test.mjs - 3.1 links (9 Dec 2026): every feature links to every related feature.
// The pure rules (src/renderer/src/lib/openRules.ts) are run for real; the wiring is read from the views, so a
// person's name, a day, a count, a task's line and a record's room keep their one destination.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, 'src/renderer/src', p), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-links-31-'));
let R;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  await build({ input: path.join(root, 'src/renderer/src/lib/openRules.ts'), platform: 'node', output: { file: path.join(work, 'r.mjs'), format: 'esm' }, logLevel: 'silent' });
  R = await import(pathToFileURL(path.join(work, 'r.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('one rule for a new tab: Ctrl or Cmd opens a tab, a plain click opens here', () => {
  assert.equal(R.whereOf({ ctrlKey: true }), 'tab');
  assert.equal(R.whereOf({ metaKey: true }), 'tab');
  assert.equal(R.whereOf({}), 'current');
  assert.equal(R.whereOf(undefined), 'current');
  assert.equal(R.whereOf(null), 'current');
});

test('a name finds its card the way the records name a person; groups and codes are nobody', () => {
  assert.equal(R.personCardId('Dana Whitlow'), R.personCardId('dana  whitlow'));
  assert.equal(R.personCardId('@Dana Whitlow'), R.personCardId('Dana Whitlow'));
  assert.match(R.personCardId('Dana Whitlow'), /^person:/);
  assert.equal(R.personCardId('Dana Whitlow (Fernhill)'), R.personCardId('Dana Whitlow'));
  assert.equal(R.personCardId('the team'), null);
  assert.equal(R.personCardId('R2 cabinet'), null);
  assert.equal(R.personCardId(''), null);
});

test('a daily note walks from its own day, not from today', () => {
  assert.equal(R.dayOfNote('2026-12-03'), '2026-12-03');
  assert.equal(R.dayOfNote('Thursday', 'Daily/2026-12-03.md'), '2026-12-03');
  assert.equal(R.dayOfNote('Harbour notes', 'Notes/Harbour.md'), null);
  assert.equal(R.dayOfNote('2026-02-31'), null, 'not a real day');
  assert.equal(R.dayBeside('2026-12-03', -1), '2026-12-02');
  assert.equal(R.dayBeside('2026-12-31', 1), '2027-01-01');
  assert.equal(R.dayBeside('soon', 1), null);
});

test('a count opens Tasks on what it counted', () => {
  // Late and Due today: their group, yours.
  assert.deepEqual(R.tasksStart({ when: 'late' }), { narrow: {}, when: 'late', ownership: 'mine' });
  // "N waiting on others": others', never Mine (it hid every counted row).
  assert.equal(R.tasksStart({ ownership: 'others' }).ownership, 'others');
  // A project, person or tag: everyone's in it.
  assert.deepEqual(R.tasksStart({ project: 'Projects/Harbour.md', when: 'late' }), { narrow: { project: 'Projects/Harbour.md' }, when: 'late', ownership: 'everyone' });
  assert.deepEqual(R.tasksStart({ tag: '#urgent' }).narrow, { tag: 'urgent' });
  assert.equal(R.tasksStart({ person: 'People/Dana.md', ownership: 'mine' }).ownership, 'mine', 'an explicit whose wins');
  assert.equal(R.asksAnything({}), false);
  assert.equal(R.asksAnything(null), false);
  assert.equal(R.asksAnything({ when: 'none' }), true);
});

test('a record note knows its room and the page that opens it there', () => {
  const trip = R.roomOf('trip');
  assert.equal(trip.module, 'travel');
  assert.equal(R.roomPart(trip, 'Travel/Japan trip.md'), `trip:${encodeURIComponent('Travel/Japan trip.md')}`);
  assert.equal(R.roomOf('album').module, 'family', 'albums live in Memories, on the Family page');
  assert.equal(R.roomOf('album').name, 'Memories');
  assert.equal(R.roomOf('job-application').kind, 'application');
  assert.equal(R.roomOf('meeting').kind, 'meeting');
  assert.equal(R.roomPart(R.roomOf('bill'), 'Money/Power.md'), 'bills', 'a bill opens Money at its bills');
  assert.equal(R.roomOf('note'), null);
  assert.equal(R.roomOf(''), null);
  assert.equal(R.roomOf(undefined), null);
});

test('the openers exist where every view reaches them', () => {
  const actions = read('state/actions.ts');
  for (const fn of ['openDay', 'openDailyFor', 'openProjectAt', 'openMeeting', 'projectPathByName', 'takeDayAsk', 'whereNow']) assert.match(actions, new RegExp(`export (async )?function ${fn}\\(`), fn);
  assert.match(actions, /export function openAtLine\(path: string, line: number, where: W\.Where = 'current'\)/, 'openAtLine takes where');
  assert.match(actions, /export function openTasks\(where: W\.Where = 'current', ask\?: TasksAsk\)/, 'openTasks takes the wide ask');
  const peek = read('state/peek.ts');
  assert.match(peek, /export async function openPersonByName\(/);
  assert.match(peek, /ref\.type === 'person' && ref\.name && !ref\.id\) return void openPersonByName/, 'a person by name reaches their page');
  assert.ok(!/has no page yet\.`, \{ label: 'Make one', run: \(\) => void makePersonPage\(rec\)/.test(peek), 'a person the records know never gets "has no page yet"');
  assert.match(peek, /ref\.type === 'action' && ref\.line\) return A\.openAtLine/, 'a task opens at its line');
  assert.match(read('state/modules.ts'), /export function openInRoom\(/);
});

test('the views use the one rule', () => {
  const tasks = read('views/TasksView.tsx');
  assert.match(tasks, /tasksStart\(/, 'Tasks honours the whole ask');
  assert.match(tasks, /A\.openAtLine\(task\.path, task\.line, where\)/, 'a task row opens at its line');
  assert.match(read('views/today/DueCard.tsx'), /A\.openAtLine\(entry\.item\.path, entry\.item\.line, A\.whereOf\(e\)\)/, 'a due row honours Ctrl');
  const today = read('views/TodayView.tsx');
  assert.match(today, /A\.openTasks\(A\.whereOf\(e\), \{ ownership: 'others' \}\)/, 'waiting counts open on others');
  assert.match(today, /\{ when: 'late' \}/);
  assert.match(today, /A\.takeDayAsk\(\)/, 'Today opens on an asked day');
  assert.match(today, /openPersonByName\(g\.who\)/, 'a waiting head opens the person');
  assert.match(read('state/menus.ts'), /dayOfNote\(title, path\)/, 'a daily note walks from its own day');
  assert.match(read('views/meeting/MeetingTop.tsx'), /RecordScope at=\{projectPath/, 'the meeting header opens its project');
});

test('a tag page: everything carrying the tag or one under it, grouped by kind, with its neighbours', () => {
  const notes = [
    { path: 'Projects/Harbour.md', title: 'Harbour', tags: ['work', 'retail'], props: { type: 'project' }, mtime: 3 },
    { path: 'Meetings/Kick-off.md', title: 'Kick-off', tags: ['Work/clients'], props: { type: 'meeting' }, mtime: 2 },
    { path: 'People/Dana.md', title: 'Dana Whitlow', tags: ['work'], props: { type: 'person' }, mtime: 1 },
    { path: 'Trips/Japan.md', title: 'Japan', tags: ['work'], props: { type: 'trip' }, mtime: 4 },
    { path: 'Notes/Ideas.md', title: 'Ideas', tags: ['work', 'retail'], props: {}, mtime: 5 },
    { path: 'Notes/Workshop.md', title: 'Workshop', tags: ['workshop'], props: {}, mtime: 6 },
  ];
  const page = R.tagPage(notes, '#work', (n) => n.props.type === 'project');
  assert.equal(page.total, 5, '#workshop is another tag');
  assert.deepEqual(page.groups.map((g) => [g.kind, g.notes.map((n) => n.title)]), [
    ['project', ['Harbour']],
    ['meeting', ['Kick-off']],
    ['person', ['Dana Whitlow']],
    ['record', ['Japan']],
    ['note', ['Ideas']],
  ]);
  assert.deepEqual(page.below, [{ tag: 'Work/clients', count: 1 }]);
  assert.deepEqual(page.beside, [{ tag: 'retail', count: 2 }]);
  assert.equal(R.tagName('  ##Work '), 'Work');
  assert.ok(R.hasTag(['work/clients'], 'WORK') && !R.hasTag(['workshop'], 'work') && !R.hasTag([], 'work'));
  const tasks = [{ tags: ['work'], done: true, k: 1 }, { tags: ['other'], done: false, k: 2 }, { tags: ['work/x'], done: false, k: 3 }];
  assert.deepEqual(R.tasksWithTag(tasks, 'work').map((t) => t.k), [3, 1], 'only tasks carrying it themselves, open first');
});

test('a task’s words keep their links and tags live', () => {
  const parts = R.wordParts('Call Sam Okafor about #harbour, see Plan v2', 'Call [[People/Sam Okafor]] about #harbour, see [[Plan|Plan v2]]');
  assert.deepEqual(parts, [
    { text: 'Call ' },
    { text: 'Sam Okafor', link: 'People/Sam Okafor' },
    { text: ' about ' },
    { text: '#harbour', tag: 'harbour' },
    { text: ', see ' },
    { text: 'Plan v2', link: 'Plan' },
  ]);
  assert.deepEqual(R.wordParts('Ask [[Dana]] today', '- Ask [[Dana]] today').map((p) => p.text).join(''), 'Ask Dana today', 'raw links read as names');
  assert.deepEqual(R.wordParts('Plain words', 'Plain words'), [{ text: 'Plain words' }]);
  assert.deepEqual(R.wordParts('#workshop and #work', '#workshop and #work').filter((p) => p.tag).map((p) => p.tag), ['workshop', 'work']);
});

test('a person in your rooms: room records whose fields or links name them, never a passing word', () => {
  const notes = [
    { path: 'Trips/Japan.md', title: 'Japan', props: { type: 'trip', travellers: 'Dana Whitlow, Sam' }, mtime: 2 },
    { path: 'Albums/Beach.md', title: 'Beach', props: { type: 'album', people: ['[[People/Dana Whitlow]]'] }, mtime: 3 },
    { path: 'House/Gutters.md', title: 'Gutters', props: { type: 'upkeep' }, links: [{ target: 'People/Dana Whitlow' }], mtime: 1 },
    { path: 'Trips/Rome.md', title: 'Rome', props: { type: 'trip', travellers: 'Danae' }, mtime: 4 },
    { path: 'Notes/Dana.md', title: 'Dana', props: { owner: 'Dana Whitlow' }, mtime: 5 },
    { path: 'People/Dana Whitlow.md', title: 'Dana Whitlow', props: { type: 'person' }, mtime: 6 },
  ];
  const rooms = R.personInRooms(notes, ['Dana Whitlow']);
  assert.deepEqual(rooms.map((g) => g.notes.map((n) => n.title)), [['Japan'], ['Beach'], ['Gutters']], 'one group per room');
  assert.equal(rooms[1].room, 'Memories', 'an album lives in Memories');
  assert.equal(rooms.flatMap((g) => g.notes).length, 3, 'Rome names Danae; a plain note and their own page are not rooms');
  assert.deepEqual(R.personInRooms(notes, ['']), []);
});
