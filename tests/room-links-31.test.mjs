// node --test tests/room-links-31.test.mjs — links between rooms and their records, both ways (3.1 rooms 2, link audit
// #34, #35, #41): a bill names its supplier and the supplier finds its bills and what they cost; a project belongs to
// rooms and the rooms list it; a goal names its projects and each project finds its goals; a trip has albums and an
// album belongs to a trip, written on either side. Made-up names and amounts only; a fixed day.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-roomlinks-'));
let F, L, RM, MR, LR, PM;
const NOW = new Date(2026, 11, 9, 8, 30);
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const src = (p) => JSON.stringify(path.join(root, p));
  const entry = path.join(work, 'shared.ts');
  writeFileSync(entry, ['finance', 'room-links', 'record-modules', 'module-records', 'life-records', 'personal-modules'].map((m) => `export * as ${m.replace(/-(\w)/g, (_, c) => c.toUpperCase())} from ${src(`src/shared/${m}.ts`)};`).join('\n'));
  await build({ input: entry, platform: 'node', external: ['yaml'], output: { file: path.join(work, 's.mjs'), format: 'esm' }, logLevel: 'silent' });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  try {
    symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml'), 'junction');
  } catch {}
  ({ finance: F, roomLinks: L, recordModules: RM, moduleRecords: MR, lifeRecords: LR, personalModules: PM } = await import(pathToFileURL(path.join(work, 's.mjs')).href));
});
after(() => rmSync(work, { recursive: true, force: true }));

const noteOf = (p, content) => {
  const props = {};
  const m = /^---\n([\s\S]*?)\n---/.exec(content);
  if (m) for (const line of m[1].split('\n')) {
    const kv = /^(\w+):\s*(.*)$/.exec(line);
    if (kv) props[kv[1]] = kv[2].replace(/^"|"$/g, '');
  }
  return { path: p, title: p.split('/').pop().replace(/\.md$/, ''), props, content, type: props.type };
};
const read = (p) => readFileSync(path.join(root, p), 'utf8');

// ── #34 a bill names its supplier; the supplier lists its bills and spend ───────────────────────────────────────

test('#34 a bill names its supplier: written as a link, read back, editable on its page', () => {
  const text = F.newBillText({ name: 'Bin hire', amount: 60, cycle: 'Monthly', due: '2026-12-20', category: 'Home and utilities', supplier: 'Coastal Skips' });
  assert.match(text, /supplier: "\[\[Coastal Skips\]\]"/);
  assert.doesNotMatch(F.newBillText({ name: 'Plain', amount: 5 }), /supplier:/, 'a bill without one writes nothing extra');
  const m = F.financeModel([noteOf('Me/Finance/Bills/Bin hire.md', text), noteOf('Me/Finance/Bills/Water.md', F.newBillText({ name: 'Water', amount: 90, cycle: 'Quarterly', due: '2026-12-30' }))], NOW);
  assert.equal(m.bills.find((b) => b.name === 'Bin hire').supplier, 'Coastal Skips');
  assert.equal(m.bills.find((b) => b.name === 'Water').supplier, null);
  assert.ok(RM.EDITABLE.bill.includes('supplier'), 'the bill page can set it');
  assert.equal(RM.PROPERTY_OF.bill.supplier, 'supplier');
  assert.ok(MR.FINANCE.types.find((t) => t.id === 'bill').fields.some((f) => f.key === 'supplier' && f.linkType === 'vendor'), 'a link to a Suppliers record, with its picker');
});

test('#34 the supplier finds its bills by name, link or path, and what they cost', () => {
  const m = F.financeModel([
    noteOf('Me/Finance/Bills/Bin hire.md', F.newBillText({ name: 'Bin hire', amount: 60, cycle: 'Monthly', due: '2026-12-20', supplier: 'Coastal Skips' })),
    noteOf('Me/Finance/Bills/Skip swap.md', F.newBillText({ name: 'Skip swap', amount: 120, cycle: 'Yearly', due: '2027-01-10', supplier: 'Coastal Skips' })),
    noteOf('Me/Finance/Bills/Water.md', F.newBillText({ name: 'Water', amount: 90, cycle: 'Quarterly', due: '2026-12-30' })),
  ], NOW);
  for (const ref of ['Coastal Skips', '[[Coastal Skips]]', 'coastal skips', 'Work/Suppliers/Coastal Skips.md']) {
    assert.deepEqual(F.billsForSupplier(m.bills, ref).map((b) => b.name).sort(), ['Bin hire', 'Skip swap'], ref);
  }
  assert.deepEqual(F.billsForSupplier(m.bills, 'Someone Else'), []);
  const spend = F.supplierSpend(F.billsForSupplier(m.bills, 'Coastal Skips'));
  assert.equal(spend.monthly, 70, 'monthly 60 plus a twelfth of 120');
  assert.equal(spend.yearly, 840);
  assert.equal(spend.due, 2);
});

test('#34 both pages carry it: the bill page has its supplier picker and the supplier page its bills', () => {
  const bill = read('src/renderer/src/desk/sheets/packs/money/Bill.tsx');
  assert.match(bill, /saveBill\(b, 'supplier'\)/, 'the picker saves through the one bill write');
  assert.match(bill, /openModule\('vendors', `vendor:/, 'the name opens the supplier');
  const vendors = read('src/renderer/src/desk/sheets/packs/suppliers/pages.tsx') + read('src/renderer/src/desk/sheets/packs/Vendors.tsx');
  assert.match(vendors, /billsForSupplier\(/);
  assert.match(vendors, /supplierSpend\(/);
  assert.match(vendors, /addBill\(f, \{ name: v\.name, supplier: v\.name \}\)/, 'a new bill from the supplier names it');
  const main = read('src/main/record-modules.ts');
  assert.match(main, /if \(key === 'supplier'\) \{[\s\S]*?promoteToBillNote/, 'a row becomes a note to carry its supplier');
});

// ── #35 a project belongs to rooms; a goal names its projects ───────────────────────────────────────────────────

const PROJECTS = [
  { path: 'Projects/Shop Refit/Shop Refit.md', title: 'Shop Refit', props: { type: 'project', rooms: ['House', '[[Business]]'] } },
  { path: 'Projects/New Deck/New Deck.md', title: 'New Deck', props: { type: 'project', rooms: 'house' } },
  { path: 'Projects/Website/Website.md', title: 'Website', props: { type: 'project' } },
];

test('#35 a project belongs to rooms, and each room lists it', () => {
  assert.deepEqual(L.roomsOfProject(PROJECTS[0].props), ['house', 'business']);
  assert.deepEqual(L.roomsOfProject({ rooms: ['Cars', 'Suppliers', 'Money', 'Nowhere'] }), ['vehicles', 'vendors', 'finance'], 'sidebar names read as their rooms; unknown words drop');
  assert.deepEqual(L.projectsInRoom(PROJECTS, 'house').map((p) => p.title), ['Shop Refit', 'New Deck']);
  assert.deepEqual(L.projectsInRoom(PROJECTS, 'Business').map((p) => p.title), ['Shop Refit']);
  assert.deepEqual(L.projectsInRoom(PROJECTS, 'goals'), []);
});

test('#35 a goal names its projects, and each project finds its goals', () => {
  const goals = [
    { path: 'Me/Goals/Open the shop.md', title: 'Open the shop', props: { type: 'goal', projects: ['[[Shop Refit]]', '[[Website]]'] } },
    { path: 'Me/Goals/Fitter.md', title: 'Fitter', props: { type: 'goal' } },
  ];
  assert.deepEqual(L.projectsOfGoal(goals[0], PROJECTS), ['Projects/Shop Refit/Shop Refit.md', 'Projects/Website/Website.md']);
  assert.deepEqual(L.goalsOfProject(goals, 'Projects/Website/Website.md', PROJECTS).map((g) => g.title), ['Open the shop']);
  assert.deepEqual(L.goalsOfProject(goals, 'Projects/New Deck/New Deck.md', PROJECTS), []);
  assert.ok(LR.GOALS?.types?.find?.((t) => t.id === 'goal')?.fields.some((f) => f.key === 'projects' && f.linkType === 'project') ?? /key: 'projects', kind: 'links', linkType: 'project'/.test(read('src/shared/life-records.ts')), 'the goal page picks its projects');
});

// ── #41 a trip has albums; an album belongs to a trip ───────────────────────────────────────────────────────────

test('#41 albums and trips find each other from either side', () => {
  const trips = [
    { path: 'Me/Travel/Trips/Tasmania.md', title: 'Tasmania', props: { type: 'trip', albums: ['[[Cradle Mountain]]'] } },
    { path: 'Me/Travel/Trips/Fiji.md', title: 'Fiji', props: { type: 'trip' } },
  ];
  const albums = [
    { path: 'Family/Albums/Cradle Mountain.md', title: 'Cradle Mountain', props: { type: 'album' } },
    { path: 'Family/Albums/Hobart.md', title: 'Hobart', props: { type: 'album', trip: '[[Tasmania]]' } },
    { path: 'Family/Albums/Birthday.md', title: 'Birthday', props: { type: 'album' } },
  ];
  assert.deepEqual(L.albumsOfTrip(trips[0], albums, trips).map((a) => a.title), ['Cradle Mountain', 'Hobart'], 'named by the trip, and naming the trip');
  assert.deepEqual(L.albumsOfTrip(trips[1], albums, trips), []);
  assert.equal(L.tripOfAlbum(albums[0], trips, albums)?.title, 'Tasmania', 'named on the trip');
  assert.equal(L.tripOfAlbum(albums[1], trips, albums)?.title, 'Tasmania', 'its own trip link');
  assert.equal(L.tripOfAlbum(albums[2], trips, albums), null);
  assert.match(read('src/shared/life-records.ts'), /key: 'trip', kind: 'link', linkType: 'trip'/, 'the album page picks its trip');
  assert.ok(PM.TRAVEL?.types?.find?.((t) => t.id === 'trip')?.fields.some((f) => f.key === 'albums') ?? /key: 'albums', kind: 'links', linkType: 'album'/.test(read('src/shared/personal-modules.ts')), 'the trip page picks its albums');
});

test('#35 and #41 show on both ends: rooms and goals on the project, projects on the room and the goal, albums on the trip, the trip on the album', () => {
  const links = read('src/renderer/src/desk/sheets/packs/self/links.ts');
  assert.match(links, /setProp\(goal, 'projects'/, 'a goal names its projects on the goal note');
  assert.match(links, /setProp\(album, 'trip'/, 'an album names its trip');
  assert.match(read('src/renderer/src/desk/sheets/packs/travel/Trip.tsx'), /setProp\(x\.path, 'albums'/, 'a trip names its albums');
  const facts = read('src/renderer/src/desk/sheets/projects/Holds.tsx');
  assert.ok(facts.includes('roomsOfProject(') && facts.includes('goalsOfProject('), 'a project names its rooms and goals');
  assert.match(facts, /setProp\(path, 'rooms'/, 'and is put in a room from its facts');
  assert.match(read('src/renderer/src/desk/sheets/packs/House.tsx'), /projectsInRoom\(projects, 'house'\)/);
  assert.match(read('src/renderer/src/desk/sheets/packs/Business.tsx'), /projectsInRoom\(projects, 'business'\)/);
  assert.match(read('src/renderer/src/desk/sheets/packs/goals/Goal.tsx'), /useGoalProjects\(path\)/);
  assert.match(read('src/renderer/src/desk/sheets/packs/travel/Trip.tsx'), /albumsOfTrip\(me, albums, trips\)/);
  assert.match(read('src/renderer/src/desk/sheets/packs/family/Albums.tsx'), /useTrip\(path\)/);
});

// ── #37 names in rows are links of their own, never inside the row's button ──────────────────────────────────────

test('#37 family calendar and milestone names, a list item’s maker and a support item’s customer are their own links', () => {
  const names = read('src/renderer/src/desk/sheets/packs/family/Sheet.tsx');
  assert.match(names, /e\.stopPropagation\(\), m \? openMember\(m\.path\)/, 'a name opens its person, not the row');
  assert.match(read('src/renderer/src/desk/sheets/packs/family/Week.tsx'), /<Names of=\{h\.who\} state=\{state\} \/>/, 'the week names each person');
  assert.match(read('src/renderer/src/desk/sheets/packs/family/Keeps.tsx'), /<Names of=\{m\.who\} state=\{state\} \/>/, 'a milestone names each person');
  assert.match(read('src/renderer/src/desk/sheets/packs/lists/useLists.ts'), /openPersonByName\(i\.by\)/, 'who made it opens everything about them');
  assert.match(read('src/renderer/src/desk/sheets/packs/business/tables.tsx'), /onClick=\{\(\) => openAt\('customer', s\.customerPath!\)\}/, 'the customer opens the customer');
});
