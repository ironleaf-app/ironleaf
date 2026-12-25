// What the project pages say, how the list sorts itself, and that every way in lands.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { rolldown } from 'rolldown';
import { load } from './desk-load.mjs';

const S = await load('src/renderer/src/desk/sheets/projects/say.ts');
const L = await load('src/renderer/src/views/project/memory.ts');
const T = await load('src/shared/timeline.ts');
const sheet = (f) => readFileSync(path.join(import.meta.dirname, '../src/renderer/src/desk/sheets', f), 'utf8');

const today = T.readDay('2026-12-24', 0);
const says = (s) => {
  const r = S.standSays({ today, resting: false, open: 0, late: 0, oldest: 0, ...s });
  return [r.due, r.late, r.rest].filter(Boolean).join(' ');
};

test('a project says its day, what is late and what comes next', () => {
  assert.equal(says({ due: '2026-12-18', open: 7, late: 7, oldest: 16 }), 'It was due Friday 18 December, six days ago. Seven tasks are late, the oldest by 16 days.');
  assert.equal(says({ due: '2027-01-22', open: 3, next: { what: 'Shop test orders done', day: T.readDay('2027-01-08', today) } }), 'Due Friday 22 January 2027, in four weeks. Three tasks to do, none late. Next: Shop test orders done, Friday 8 January 2027.');
  assert.equal(says({ due: '2026-12-25', open: 1 }), 'It is due tomorrow. One task to do, none late.');
  assert.equal(says({}), 'Nothing left to do is written down.');
});
test('nothing is late on a project at rest, and what is still open is said', () => {
  assert.equal(says({ resting: true, due: '2026-12-18', open: 2, late: 2, oldest: 9 }), 'Two tasks are still open.');
  assert.equal(says({ resting: true }), '');
});
test('a day that is only words is said as it was written', () => {
  assert.equal(says({ due: 'before winter', open: 1 }), 'Due before winter. One task to do, none late.');
  assert.equal(S.dayWords('2026-12-18', today), 'Friday 18 December');
  assert.equal(S.dayWords('2026-12-18', today, false), '18 December');
});
test('the person’s own word stands, unless all was well and the dates say otherwise', () => {
  const stands = (p, late = {}) => S.stands(p, { overdue: false, lateMine: 0, ...late }).words;
  assert.equal(stands({ status: 'active', health: 'at risk' }, { overdue: true }), 'At risk');
  assert.equal(stands({ status: 'active', health: 'on track' }), 'On track');
  assert.equal(stands({ status: 'active', health: 'on track' }, { overdue: true }), 'Late');
});
test('the list puts what needs a look first, and never a project at rest', () => {
  const group = (c) => S.cardGroup({ path: 'p.md', name: 'P', tags: [], openNext: 0, risks: 0, modified: 0, ...c }, today);
  assert.equal(group({ status: 'active', health: 'on track', due: '2026-12-18' }), 'look');
  assert.equal(group({ status: 'active', health: 'on track', due: '2027-02-12' }), 'well');
  assert.equal(group({ status: 'on hold', due: '2026-12-18' }), 'hold');
  assert.equal(group({ status: 'done', due: '2026-12-18' }), 'done');
});
test('on the board a project at rest has its own lane, and moving a card says where it really lands', () => {
  const card = (c) => ({ path: 'p.md', name: 'Van run', tags: [], openNext: 0, risks: 0, modified: 0, status: 'active', health: 'on track', due: '2027-02-12', ...c });
  const lane = (c, by = 'health') => S.laneOf(card(c), by, today);
  assert.deepEqual([{}, { status: 'on hold' }, { status: 'idea', health: 'at risk' }, { health: 'at risk' }, { status: 'done' }].map((c) => lane(c)), ['on-track', 'on hold', 'on hold', 'at-risk', 'done']);
  assert.deepEqual([{}, { status: 'paused' }, { status: 'planning' }, { status: 'placeholder' }].map((c) => lane(c, 'status')), ['active', 'on hold', 'planning', 'active']);
  const move = (c, to, by = 'health') => S.toLane(card(c), by, to, today);
  assert.deepEqual(move({}, 'on hold'), { sets: [{ field: 'status', value: 'on hold' }], says: 'Van run moved to On hold.' });
  assert.deepEqual(move({ status: 'on hold' }, 'on-track'), { sets: [{ field: 'status', value: 'active' }, { field: 'health', value: 'on track' }], says: 'Van run is under way.' });
  assert.deepEqual(move({ status: 'done' }, 'at-risk'), { sets: [{ field: 'status', value: 'active' }, { field: 'health', value: 'at risk' }], says: 'Van run is under way.' });
  assert.deepEqual(move({}, 'off-track'), { sets: [{ field: 'health', value: 'off track' }], says: 'Van run moved to Off track or late.' });
  assert.match(move({ health: 'at risk', due: '2026-12-18' }, 'on-track').says, /^Written down as on track\. Van run sits under (At risk|Off track or late) until nothing on it is late\.$/);
  assert.deepEqual(move({ owner: 'Mia Tran' }, S.NOBODY, 'owner'), { sets: [{ field: 'owner', value: null }] });
});
test('a link to a heading, or to a tab an older page had, lands on its part', () => {
  const at = L.projectSectionForHeading;
  for (const [heading, part] of [['Key dates', 'key-dates'], ['key-dates', 'key-dates'], ['Risks', 'risks'], ['Your next', 'whats-next'], ['tasks', 'whats-next'], ['What’s next', 'whats-next'], ['Notes and files', 'notes'], ['Summary', 'about'], ['Decisions', 'decisions'], ['Documents', 'notes']]) assert.equal(at(heading), part, heading);
  assert.equal(at('Budget'), undefined, 'a heading of the person’s own opens the note at it');
  const ids = [...sheet('projects/Project.tsx').matchAll(/\bid: '([\w-]+)'/g)].map((m) => m[1]);
  for (const { id } of L.PROJECT_TABS) if (id !== 'overview' && id !== 'activity') assert.ok(ids.includes(id), `the page has ${id}`);
});
test('a date gone by asks once, on its own line, and either answer is one press', () => {
  const dates = sheet('projects/Written.tsx');
  assert.ok(dates.includes('!gone.includes(m)'), 'it is not listed again among the days ahead');
  assert.ok(dates.includes('Did it happen?') && dates.includes("{ status: 'Happened' }") && dates.includes('Give it another day'));
});
test('the first bill of a project switches bills on, then is written down', () => {
  const holds = sheet('projects/Holds.tsx');
  assert.ok(holds.includes("setModule('finance', true).then(() => setModule('finance', true, 'bills'))"), 'the pack first, then the part');
  assert.ok(sheet('projects/Project.tsx').includes('<RecordFormHost />'), 'the page shows the form a new bill opens');
});
test('deleting a project never takes a folder that is not its own', () => {
  assert.ok(sheet('projects/acts.ts').includes('projectOwnsFolder(c.path) ? A.folderOf(c.path) : c.path'));
});
test('every place counts a project’s tasks from the one list of tasks', () => {
  for (const f of ['projects/List.tsx', 'Area.tsx', 'timeline/Many.tsx']) assert.ok(sheet(f).includes('useCards()') && !sheet(f).includes('window.nv.projects.list()'), f);
  // 7.2: how many are done and late rides on the card, worked out once for every page.
  assert.ok(sheet('projects/cards.ts').includes('useJobs()'));
});
test('of a document’s versions only the newest is listed, with who signed it and when', async () => {
  // held.ts with the notes of the vault stood in for.
  const notes = { docNodes: 'export const noteChainNodes = () => [{ path: "P/Draft.md", title: "Draft", facts: { status: null, signer: "", signedOn: "", replaces: "" } }]', resolve: 'export const resolveNote = () => null', notes: 'export const saidName = (n) => n.title', projectLook: 'export const fileKind = () => ({ kind: "pdf" }), sizeWords = (n) => `${n} bytes`' };
  const bundle = await rolldown({ input: path.join(import.meta.dirname, '../src/renderer/src/desk/sheets/projects/held.ts'), platform: 'node', logLevel: 'silent', plugins: [{ name: 'notes', resolveId: (id) => { const k = Object.keys(notes).find((n) => id.endsWith(`/${n}`) && !id.includes('shared')); return k ? `\0${k}` : null; }, load: (id) => notes[id.slice(1)] ?? null }] });
  const { output } = await bundle.generate({ format: 'esm' });
  await bundle.close();
  const { heldBy } = await import(`data:text/javascript;base64,${Buffer.from(output[0].code.replaceAll('import.meta.url', JSON.stringify(import.meta.url))).toString('base64')}`);
  const file = (rel, modified) => ({ rel, name: rel.split('/').pop(), ext: rel.split('.').pop(), size: 2048, modified });
  const view = {
    path: 'P/P.md',
    notes: [{ path: 'P/Draft.md', title: 'Draft', modified: 1000 }, { path: 'P/Ideas.md', title: 'Ideas', modified: 2000 }],
    linkedFrom: [{ path: 'Other.md', title: 'Other' }],
    project: { documents: [{ path: 'Contracts/supply-v1.pdf', what: 'Supply agreement', more: 'replaces: [[Draft]]' }, { path: 'Contracts/supply-v2.pdf', what: 'Supply agreement, signed', more: `doc_status: signed\nsigned_by: June Park\nsigned_on: ${new Date().getFullYear()}-11-03\nreplaces: Contracts/supply-v1.pdf` }] },
  };
  const held = heldBy(view, { groups: [{ files: [file('Contracts/supply-v1.pdf', 1), file('Contracts/supply-v2.pdf', 2), file('plan.xlsx', 9)] }] }, [], [], new Map());
  assert.deepEqual(held.files.map((f) => f.name), ['Supply agreement, signed', 'plan.xlsx']);
  assert.ok(held.files[0].facts.includes('Signed by June Park on 3 November') && held.files[0].facts.includes('3 versions'), held.files[0].facts.join(', '));
  assert.deepEqual(held.notes.map((n) => n.name), ['Ideas'], 'the draft it began as is not listed beside it');
  assert.deepEqual(held.elsewhere.map((n) => n.name), ['Other']);
});
