// The map: where every note stands, the way between two, which note a page is about, and names a person can read.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { load } from './desk-load.mjs';

let M;
let C;
let P;
let N;
before(async () => {
  M = await load('src/renderer/src/desk/map/lay.ts');
  C = await load('src/shared/map-centre.ts');
  P = await load('src/shared/people.ts');
  N = await load('src/shared/notes-list.ts');
});

/** A made-up vault: `size` notes in groups of 24, linked mostly inside their group. */
function vault(size, seed = 7) {
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const notes = Array.from({ length: size }, (_, i) => ({ id: `n${i}`, w: 50 + ((i * 37) % 126), h: i % 5 ? 17 : 34 }));
  const links = [];
  for (let i = 1; i < size; i++) {
    const start = Math.floor(i / 24) * 24;
    if (i > start) links.push({ a: `n${i}`, b: `n${start + Math.floor(rnd() * (i - start))}`, strength: 1 });
    if (rnd() < 0.15) links.push({ a: `n${i}`, b: `n${Math.floor(rnd() * i)}`, strength: 0.5 });
  }
  return { notes, links };
}
const boxes = (notes, map) => notes.map((n) => ({ id: n.id, x0: map.at.get(n.id).x - 9, x1: map.at.get(n.id).x + 9 + n.w, y0: map.at.get(n.id).y - n.h / 2, y1: map.at.get(n.id).y + n.h / 2 }));
function touching(b) {
  let hits = 0;
  for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) if (b[i].x0 < b[j].x1 && b[j].x0 < b[i].x1 && b[i].y0 < b[j].y1 && b[j].y0 < b[i].y1) hits++;
  return hits;
}

test('no name touches another, in a small vault or a large one', () => {
  for (const size of [3, 40, 240, 1200]) {
    const v = vault(size);
    const map = M.layMap(v.notes, v.links);
    assert.equal(map.at.size, size, `${size}: every note has a place`);
    assert.equal(touching(boxes(v.notes, map)), 0, `${size}: names stand clear`);
  }
});

test('the same notes land in the same places', () => {
  const v = vault(120);
  assert.deepEqual([...M.layMap(v.notes, v.links).at], [...M.layMap(v.notes, v.links).at]);
});

test('a new note joins without sending the rest anywhere', () => {
  const v = vault(120);
  const was = M.layMap(v.notes, v.links).at;
  const now = M.layMap([...v.notes, { id: 'new', w: 90, h: 17 }], [...v.links, { a: 'new', b: 'n5', strength: 1 }], was);
  const far = v.notes.filter((n) => Math.hypot(now.at.get(n.id).x - was.get(n.id).x, now.at.get(n.id).y - was.get(n.id).y) > 24);
  assert.ok(far.length <= 6, `${far.length} of ${v.notes.length} moved`);
  assert.ok(Math.hypot(now.at.get('new').x - now.at.get('n5').x, now.at.get('new').y - now.at.get('n5').y) < 320, 'and stands by what it links to');
  assert.equal(touching(boxes([...v.notes, { id: 'new', w: 90, h: 17 }], now)), 0);
});

test('laid out again, nothing has moved', () => {
  const v = vault(200);
  const once = M.layMap(v.notes, v.links).at;
  assert.deepEqual([...M.layMap(v.notes, v.links, once).at], [...once]);
});

test('a note someone moved stays exactly where they put it, and nothing gets out of its way', () => {
  const v = vault(120);
  const was = new Map(M.layMap(v.notes, v.links).at);
  was.set('n30', { x: 4000, y: -900 });
  const now = M.layMap(v.notes, v.links, was, new Set(['n30'])).at;
  assert.deepEqual(now.get('n30'), { x: 4000, y: -900 });
  assert.deepEqual([...now].filter(([id]) => id !== 'n30'), [...was].filter(([id]) => id !== 'n30'));
});

test('a project keeps its own notes round it', () => {
  const ids = ['Plan', 'Budget', 'Photos', 'Quote', 'Shop', 'Bread', 'Oven', 'Flour'];
  const notes = ids.map((id, i) => ({ id, w: 60, h: 17, owner: i < 4 ? 'Plan' : undefined }));
  const links = [['Plan', 'Budget'], ['Plan', 'Photos'], ['Plan', 'Quote'], ['Shop', 'Bread'], ['Shop', 'Oven'], ['Bread', 'Flour'], ['Oven', 'Flour'], ['Quote', 'Shop']].map(([a, b]) => ({ a, b, strength: 1 }));
  const map = M.layMap(notes, links);
  const home = map.in.get('Plan');
  for (const id of ['Budget', 'Photos', 'Quote']) assert.equal(map.in.get(id), home, `${id} stands with its project`);
  assert.notEqual(map.in.get('Bread'), home);
});

test('notes linked to nothing stand together at the side, last', () => {
  const v = vault(60);
  const alone = ['Lease', 'Warranty', 'Kettle'].map((id) => ({ id, w: 60, h: 17 }));
  const map = M.layMap([...v.notes, ...alone], v.links);
  const last = map.regions.at(-1);
  assert.equal(last.hub, null);
  for (const n of alone) assert.ok(last.ids.includes(n.id));
  const others = v.notes.filter((n) => !last.ids.includes(n.id));
  assert.ok(Math.min(...last.ids.map((id) => map.at.get(id).x)) > Math.max(...others.map((n) => map.at.get(n.id).x)), 'off the right-hand coast');
});

test('the way between two notes is the shortest there is, and null when nothing joins them', () => {
  const links = [['a', 'b'], ['b', 'c'], ['c', 'd'], ['d', 'e'], ['a', 'x'], ['x', 'e'], ['p', 'q']].map(([a, b]) => ({ a, b, strength: 1 }));
  assert.deepEqual(M.route(links, 'a', 'e'), ['a', 'x', 'e']);
  assert.deepEqual(M.route(links, 'e', 'a'), ['e', 'x', 'a']);
  assert.equal(M.route(links, 'a', 'q'), null);
  assert.deepEqual(M.route(links, 'a', 'a'), ['a']);
});

test('a person’s page carries one marker, and an old doubled one still finds them', () => {
  assert.equal(P.personTabPath('person:alex chen'), 'person:alex chen');
  assert.equal(P.personTabPath('alex chen'), 'person:alex chen');
  assert.equal(P.personTabPath('person:person:alex chen'), 'person:alex chen');
  assert.equal(P.personTabPath('org:acme'), 'person:org:acme');
  assert.equal(P.personRecordIdOfTab('person:person:alex chen'), 'person:alex chen');
  assert.equal(P.personRecordIdOfTab('person:org:acme'), 'org:acme');
});

test('the map opens on the note a page is about, or on all of it', () => {
  const ctx = { projectInFolder: (f) => (f === 'Projects/Harbourline' ? 'Projects/Harbourline/Harbourline.md' : null) };
  const c = (type, p) => C.mapCentreOf({ type, ...(p === undefined ? {} : { path: p }) }, ctx);
  assert.equal(c('note', 'Work/Plan.md'), 'Work/Plan.md');
  assert.equal(c('media', 'Assets/logo.png'), 'Assets/logo.png');
  assert.equal(c('canvas', 'Boards/Map.canvas'), 'Boards/Map.canvas');
  assert.deepEqual(c('people', 'person:person:alex chen'), { person: 'person:alex chen' }, 'a person by their note');
  assert.equal(c('notebook', 'notebook:Projects/Harbourline'), 'Projects/Harbourline/Harbourline.md');
  assert.equal(c('notebook', 'notebook:Work'), null);
  assert.equal(c('meetings', `meetings:#meeting:${encodeURIComponent('Meetings/Standup.md')}`), 'Meetings/Standup.md');
  assert.equal(c('module', `module:systems#machines:${encodeURIComponent('Machines.md#m1')}`), 'Machines.md', 'a row by its table');
  assert.equal(c('module', `module:finance#bill:${encodeURIComponent('Bills.md#b2')}`), 'Bills.md');
  for (const [type, p] of [['graph', 'Work/Plan.md'], ['people'], ['settings'], ['loose', 'C:\\Temp\\note.md'], ['module', 'module:family#person:Bob'], ['type', 'type:task']]) assert.equal(c(type, p), null, `${type} is about no one note`);
});

test('a preview never shows a callout’s marker', () => {
  assert.equal(N.plainSnippet('> [!note] The plan for May\n> more'), 'The plan for May');
  assert.equal(N.plainSnippet('> [!tip]-\n> Keep it short.'), 'Keep it short.');
  assert.equal(N.snippetForDisplay('[!note] Weekly wrap'), 'Weekly wrap');
  assert.equal(N.snippetForDisplay('Plain words [!x] stay apart'), 'Plain words stay apart');
});

test('a group’s name stands where it hides the fewest dots, near its middle, and never on another name', () => {
  const group = { hub: 'a', ids: [], x: 0, y: 0, w: 400, h: 400 };
  const at = (spot, w, h) => ({ x0: spot.x - w / 2, x1: spot.x + w / 2, y0: spot.y - h / 2, y1: spot.y + h / 2 });
  const hidden = (spot, dots) => { const b = at(spot, 200, 60); return dots.filter((p) => p.x > b.x0 && p.x < b.x1 && p.y > b.y0 && p.y < b.y1).length; };
  const ring = Array.from({ length: 12 }, (_, i) => ({ x: 180 * Math.cos((i * Math.PI) / 6), y: 180 * Math.sin((i * Math.PI) / 6), w: 0, h: 0 }));
  assert.deepEqual(M.clearSpot(group, 200, 60, ring, []), { x: 0, y: 0 }, 'nothing in the way: the middle');
  const heap = Array.from({ length: 12 }, (_, i) => ({ x: -60 + (i % 4) * 40, y: -25 + Math.floor(i / 4) * 25, w: 0, h: 0 }));
  const spot = M.clearSpot(group, 200, 60, heap, []);
  assert.equal(hidden({ x: 0, y: 0 }, heap), 12);
  assert.equal(hidden(spot, heap), 0, 'a heap of them in the middle: clear of it');
  assert.ok(Math.abs(spot.x) <= 160 && Math.abs(spot.y) <= 240, 'and still on its own land');
  const name = { x: -100, y: -30, w: 200, h: 60 };
  const other = at(M.clearSpot(group, 200, 60, ring, [name]), 200, 60);
  assert.ok(other.x0 >= 100 || other.x1 <= -100 || other.y0 >= 30 || other.y1 <= -30, 'another name is there already: beside it');
});
