// The line goes to any part of any page by the words people have for it, and those words never get in the way of a note.
//   node --test tests/line-parts.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { readLine, intentWords, readDayOnly } = await load('src/renderer/src/desk/line/intent.ts');
const { PAGE_PARTS, PACK_CALLED } = await load('src/renderer/src/desk/line/parts.ts');
const { PLACES } = await load('src/renderer/src/desk/line/places.ts');
const { LIFE_MODULES } = await load('src/shared/life-modules.ts');

const now = new Date(2026, 11, 10, 9, 0); // a Thursday
const note = (title, folder = '') => ({ path: `${folder ? `${folder}/` : ''}${title}.md`, title, folder, at: 0, aliases: [] });
const settings = (words) => (/^(waiting on|waiting on others)$/i.test(words) ? [{ id: 's', name: 'Waiting on others', place: 'Settings, Today and calendars', named: true, whole: true }] : /^don/i.test(words) ? [{ id: 'd', name: 'Your PCs', place: 'Settings', named: false, whole: false }] : []);
const ctx = (extra = {}) => ({
  notes: [note('Late box in the storm', 'Work'), note('Donna Smith', 'People'), note('Idea board'), note('Harbour Street cafe')],
  places: [
    ...PLACES.map(([id, name, ...aliases]) => ({ id, name, aliases })),
    ...LIFE_MODULES.filter((m) => m.id !== 'meetings').map((m) => ({ id: `pack:${m.id}`, name: m.name, aliases: [...(m.aliases ?? []), ...(PACK_CALLED[m.id] ?? [])] })),
    ...PAGE_PARTS.map((p) => ({ id: `part:${p.id}`, name: p.name, of: p.of, called: p.called })),
  ],
  commands: [], tags: [], recent: [], now, canEdit: true, canAsk: true, settings, ...extra,
});
const first = (typed, extra) => readLine(typed, ctx(extra))[0];
const to = (typed, extra) => first(typed, extra).place;

test('what people type for a part of a page goes to it', () => {
  const said = {
    'tasks/late': ['late', 'overdue', 'what’s late', "what's late", 'Late tasks'],
    'tasks/others': ['waiting on', 'waiting on others', 'who am i waiting for?'],
    'tasks/done': ['done', 'completed', 'what have i done'],
    'tasks/week': ['this week', 'due this week'],
    'tasks/today': ['due today'],
    'tasks/board': ['kanban', 'board'],
    'tasks/person': ['workload', 'who has what'],
    'projects/risk': ['at risk', 'behind', 'projects at risk'],
    'projects/done': ['finished projects', 'archived projects'],
    'meetings/decisions': ['decisions', 'what did we decide?'],
    'meetings/agreed': ['agreed', 'action items', 'actions'],
    'meetings/questions': ['open questions'],
    'meetings/month': ['calendar', 'month'],
    'people/owed': ['who owes me'],
    'people/quiet': ['gone quiet'],
    'settings/about': ['what’s new', "what's new", 'release notes'],
    'pack/health/training': ['workouts', 'gym'],
    'pack/health/sleep': ['sleep'],
    'pack/finance/spending': ['spending', 'budget'],
    'pack/family/overview': ['birthdays'],
  };
  for (const [id, all] of Object.entries(said)) for (const typed of all) assert.equal(to(typed), `part:${id}`, typed);
});

test('it is said with the page it is on, and a setting of the same name comes after it', () => {
  assert.deepEqual(intentWords(first('late')), { does: 'Go to', what: 'Late tasks', aside: 'Tasks' });
  const rows = readLine('waiting on others', ctx());
  assert.deepEqual(rows.slice(0, 2).map((i) => i.kind), ['go', 'set']);
});

test('a page, and a note as well named, come before a part', () => {
  assert.equal(to('tasks'), 'tasks');
  assert.equal(to('meetings'), 'meetings');
  assert.equal(to('contacts'), 'people', 'not a pack’s');
  assert.equal(to('documents'), 'pack:documents');
  assert.equal(to('vehicles'), 'pack:vehicles');
  assert.equal(first('decisions', { notes: [note('Decisions', 'Work')] }).path, 'Work/Decisions.md');
  assert.equal(readLine('decisions', ctx({ notes: [note('Decisions', 'Work')] }))[1].place, 'part:meetings/decisions');
});

test('the first letters of a note still open the note', () => {
  assert.equal(first('don').path, 'People/Donna Smith.md', 'not Finished tasks, which goes by “done”');
  assert.equal(first('harb').path, 'Harbour Street cafe.md');
  assert.equal(first('idea b').path, 'Idea board.md');
  assert.equal(first('lat', { notes: [note('Latte art')] }).path, 'Latte art.md');
  assert.equal(readLine('don', ctx({ notes: [] })).some((i) => i.kind === 'set'), false, 'three letters inside a setting’s other words are no reason to offer it');
});

test('a week is no one day', () => {
  for (const t of ['this week', 'next week', 'this month', 'week']) assert.equal(readDayOnly(t, now), null, t);
  assert.equal(readDayOnly('next friday', now) !== null, true);
  assert.equal(readDayOnly('tomorrow', now), '2026-12-11');
});

test('something to do is still a task, and a question still a question', () => {
  assert.equal(first('call the late supplier').kind, 'task');
  assert.equal(first('what did we decide about the tiles').kind, 'ask');
  assert.equal(first('what is late at the cafe').kind, 'ask');
});

test('each part is one its page has', () => {
  const read = (f) => readFileSync(new URL(`../src/renderer/src/desk/sheets/${f}`, import.meta.url), 'utf8');
  const has = (text, id) => new RegExp(`(id: '${id}'|\\b${id}: |\\['${id}')`).test(text);
  const pages = { tasks: read('Tasks.tsx') + readFileSync(new URL('../src/renderer/src/lib/openRules.ts', import.meta.url), 'utf8'), projects: read('projects/List.tsx'), meetings: read('Meetings.tsx'), people: read('People.tsx') };
  const packs = { health: 'health/Sheet.tsx', family: 'family/Sheet.tsx', finance: 'Finance.tsx', house: 'House.tsx', vehicles: 'Vehicles.tsx', career: 'Career.tsx', travel: 'Travel.tsx', weekly: 'Weekly.tsx', sites: 'Sites.tsx', vendors: 'Vendors.tsx', business: 'Business.tsx', systems: 'Systems.tsx', goals: 'goals/Sheet.tsx', lists: 'lists/Sheet.tsx', publications: 'Publications.tsx' };
  for (const p of PAGE_PARTS) {
    const [page, at, part] = p.id.split('/');
    if (page === 'settings') continue;
    if (page === 'pack') {
      assert.ok(has(read(`packs/${packs[at]}`), part), `${p.of} has “${part}”`);
      const pack = LIFE_MODULES.find((m) => m.id === at);
      assert.equal(p.of, pack.name);
      if (p.needs[1]) assert.ok(pack.parts.some((x) => x.id === p.needs[1]), `${p.of} has a switch called “${p.needs[1]}”`);
    } else assert.ok(has(pages[page], at) || pages[page].includes(`'${at}'`), `${p.of} has “${at}”`);
  }
});

test('no two parts go by the same words, but for the same thing kept in two packs', () => {
  const by = new Map();
  for (const p of PAGE_PARTS) for (const w of new Set([p.name, ...p.called].map((x) => x.toLowerCase()))) by.set(w, [...(by.get(w) ?? []), p.id]);
  assert.deepEqual([...by].filter(([, ids]) => ids.length > 1), [['habits', ['pack/health/habits', 'pack/goals/habits']]]);
  const places = new Set(PLACES.flatMap(([, ...names]) => names.map((n) => n.toLowerCase())));
  assert.deepEqual([...by.keys()].filter((w) => places.has(w)), ['organisations'], 'and none a page’s own');
});
