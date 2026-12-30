// The desk's own rules: how sheets lie, what opening and closing does to them, and what a saved desk from before 7.0
// turns into.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { BESIDE, BESIDE_MOST, edgesIn, GAP, layDesk, LOOK_MOST, roomFor, SHARE, SPINE, TUCK } = await load('src/renderer/src/desk/lay.ts');
const { menuFlyout } = await load('src/shared/menu-place.ts');

const room = (min, ideal) => ({ min, ideal });
const NOTE = room(500, 760);
const row = (n, r = NOTE) => Array.from({ length: n }, (_, i) => ({ id: `s${i}`, room: r }));
const ends = (lay) => { const s = lay.sheets.at(-1); return s.x + s.width; };

test('the sheet in front always shows in full, whatever the window', () => {
  for (const width of [420, 700, 1000, 1440, 1920, 2560, 3440])
    for (const n of [1, 2, 3, 6, 12]) {
      const sheets = row(n);
      for (const front of sheets) {
        const lay = layDesk(sheets, front.id, width);
        const me = lay.sheets.find((s) => s.id === front.id);
        assert.equal(me.folded, false);
        assert.ok(ends(lay) <= Math.max(width, 0) + n * SPINE + 200, 'nothing runs far past a tiny window');
        if (width >= 500 + (n - 1) * (SPINE + TUCK)) assert.ok(ends(lay) <= width + 1, `${n} sheets fit ${width}`);
      }
    }
});

// The page a person opened is what they came for: it is never set in a corner with other things taking most of the room.
const KINDS = ['note', 'today', 'tasks', 'inbox', 'meetings', 'people', 'type', 'index', 'module', 'ask', 'look', 'design', 'settings', 'search', 'bookmarks', 'tidy', 'review', 'templates', 'binder', 'graph', 'canvas', 'dashboards', 'timeline', 'trial', 'area', 'reading'];
const WIDTHS = Array.from({ length: 74 }, (_, i) => 560 + i * 40);

test('the page leads: whatever is beside it, on every kind of page and at every width', () => {
  for (const width of WIDTHS) for (const type of KINDS) for (const beside of ['near', 'look', null]) for (const n of [1, 2, 3, 7]) for (const at of new Set([0, n >> 1, n - 1])) for (const pair of [null, `s${at - 1}`, `s${at + 1}`]) {
    const lay = layDesk(row(n, roomFor({ type })), `s${at}`, width, beside, pair);
    const open = lay.sheets.filter((s) => !s.folded);
    const me = open.find((s) => s.id === `s${at}`);
    const said = `${type} at ${width} with ${n} sheets: ${me.width}`;
    const edges = (lay.sheets.filter((s) => s.folded && !s.piled).length + lay.piles.length) * (SPINE + TUCK);
    assert.ok(open.length <= 2 && !(open.length === 2 && lay.spare), `${said}, and more than one thing beside it`);
    if (open.length === 2) assert.ok(open.some((s) => s.id === pair) && Math.abs(open[0].width - open[1].width) <= 1, said);
    else assert.ok(me.width >= (width - edges) * (1 - SHARE) - GAP - 1, said);
    if (lay.spare) assert.ok(lay.spare.width >= BESIDE && lay.spare.width <= Math.min(width * SHARE + 1, beside === 'look' ? LOOK_MOST : BESIDE_MOST), `${said}, ${lay.spare.width} beside it`);
  }
});

test('one frame: going from one page to the next moves nothing', () => {
  const sizes = (width, beside) => new Set(KINDS.filter((type) => !roomFor({ type }).whole).map((type) => { const lay = layDesk([{ id: 'a', room: roomFor({ type }) }], 'a', width, beside); return `${lay.sheets[0].x} ${lay.sheets[0].width}`; }));
  for (const width of WIDTHS.filter((w) => w >= 1640)) assert.equal(sizes(width, 'near').size, 1, `at ${width}: ${[...sizes(width, 'near')].join(', ')}`);
  for (const width of WIDTHS) assert.equal(sizes(width, null).size, 1, 'with nothing beside it, a page has the whole desk');
});

// One opened from a list left the list open at its left, and each of them had a notebook's tabs over it (31 Dec 2026).
test('a page is open on its own: whatever else is on the desk is folded, on any window', () => {
  for (const width of WIDTHS) for (const front of ['s0', 's2', 's3']) assert.deepEqual(layDesk(row(4), front, width).sheets.filter((s) => !s.folded).map((s) => s.id), [front]);
});

test('two asked for side by side lie so, half each, wherever both have room, and pressing in either moves neither', () => {
  const open = (front, width, pair) => layDesk(row(4), front, width, 'near', pair).sheets.map((s) => (s.folded ? 0 : s.width));
  assert.deepEqual(open('s2', 1100, 's1').map(Boolean), [false, false, true, false], 'no room for the two of them');
  for (const width of [1500, 2300, 3400]) {
    assert.deepEqual(open('s2', width, 's1').map(Boolean), [false, true, true, false]);
    assert.deepEqual(open('s2', width, 's1'), open('s1', width, 's2'));
    assert.deepEqual(open('s0', width, 's2').map(Boolean), [true, false, false, false], 'only its own neighbour');
  }
  const map = { id: 'map', room: roomFor({ type: 'graph' }) };
  for (const front of ['map', 's0']) assert.equal(layDesk([map, ...row(1)], front, 2300, 'near', front === 'map' ? 's0' : 'map').sheets.filter((s) => !s.folded).length, 1, 'a map has all of it');
  // A page that needs more than half of what there is has it.
  const both = layDesk([{ id: 'a', room: room(500, 760) }, { id: 'b', room: room(900, 1200) }], 'a', 1500, 'near', 'b').sheets.map((s) => s.width);
  assert.ok(both[1] >= 900 && both[0] >= 500, both.join(' and '));
});

test('no desk is left blank, and what wants all of it has it', () => {
  for (const width of WIDTHS) for (const n of [1, 3]) {
    const lay = layDesk(row(n), `s${n - 1}`, width);
    if (width >= 700) assert.ok(Math.abs((lay.spare ? lay.spare.x + lay.spare.width : ends(lay)) - width) <= 1, `${n} at ${width}`);
  }
  const map = layDesk([{ id: 'map', room: roomFor({ type: 'graph' }) }], 'map', 2300);
  assert.equal(map.spare, null);
  assert.equal(ends(map), 2300);
});

test('a submenu with no room at the right opens at the left, never over the row it came from', () => {
  const [size, view] = [{ width: 320, height: 110 }, { width: 1919, height: 1142 }];
  assert.equal(menuFlyout({ top: 300, left: 1500, right: 1700 }, size, view, 40).left, 1180);
  assert.equal(menuFlyout({ top: 300, left: 200, right: 400 }, size, view, 40).left, 400);
  assert.equal(menuFlyout({ top: 300, left: 60, right: 260 }, size, { width: 420, height: 900 }, 40).left, 94, 'no room at either side: as far over as it goes');
});

test('a folded sheet is a readable edge, tucked against its neighbour', () => {
  const lay = layDesk(row(3), 's2', 700);
  assert.deepEqual(lay.sheets.map((s) => s.width).slice(0, 2), [SPINE, SPINE]);
  assert.equal(lay.sheets[1].x, SPINE + TUCK);
});

test('many folded sheets never take the desk: a few edges, and one pile for the rest', () => {
  for (const width of [900, 1190, 1440, 2300, 3200])
    for (const n of [4, 9, 25])
      for (const at of [0, Math.floor(n / 2), n - 1]) {
        const sheets = row(n);
        const lay = layDesk(sheets, `s${at}`, width);
        const edges = edgesIn(width);
        assert.equal(lay.sheets.length, n, 'every sheet has a place');
        const folded = lay.sheets.filter((s) => s.folded && !s.piled);
        assert.ok(folded.length <= edges * 2, `${folded.length} edges at ${width}`);
        const spent = (folded.length + lay.piles.length) * (SPINE + TUCK);
        assert.ok(spent <= Math.max(width * 0.36, 4 * (SPINE + TUCK)), `${spent} of ${width} spent on edges`);
        // Everything is on the desk once: open, on an edge, or named in a pile.
        const piled = lay.piles.flatMap((p) => p.ids);
        assert.equal(new Set(piled).size, piled.length);
        assert.equal(piled.length, lay.sheets.filter((s) => s.piled).length);
        for (const p of lay.piles) assert.ok(p.ids.length > 1, 'one sheet alone keeps its own edge');
        if (width >= 500 + edges * 2 * (SPINE + TUCK)) assert.ok(ends(lay) <= width + 1);
      }
});

test('a table of records is never squeezed under a page; a plain list of notes folds its facts under each name', () => {
  const list = roomFor({ type: 'type', path: 'type:note?folder=Work' });
  const table = roomFor({ type: 'type', path: 'type:site' });
  assert.ok(table.min > list.min);
  // Given the room, both stand in columns.
  assert.ok(list.ideal >= 1080 && table.ideal >= 1080);
  assert.deepEqual(roomFor({ type: 'type', path: 'type:note' }), list);
});
