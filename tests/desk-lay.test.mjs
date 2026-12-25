// The desk's own rules: how sheets lie, what opening and closing does to them, and what a saved desk from before 7.0
// turns into.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { edgesIn, GAP, layDesk, LOOK, NEARBY, roomFor, SPINE, TUCK } = await load('src/renderer/src/desk/lay.ts');

const room = (min, ideal, max) => ({ min, ideal, max });
const NOTE = room(500, 760, 940);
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

test('neighbours open while they fit, the one it came from first', () => {
  const lay = layDesk(row(4), 's2', 1200);
  assert.deepEqual(lay.sheets.map((s) => s.folded), [true, false, false, true]);
  const wide = layDesk(row(4), 's2', 2300);
  assert.deepEqual(wide.sheets.map((s) => s.folded), [false, false, false, false]);
});

test('spare desk is shown only when there is enough of it, and never left blank otherwise', () => {
  const some = layDesk(row(1), 's0', 760 + GAP + NEARBY);
  assert.ok(some.spare && some.spare.width >= NEARBY);
  const little = layDesk(row(1), 's0', 1000);
  assert.equal(little.spare, null);
  assert.equal(ends(little), 1000, 'the sheet takes the rest');
  const whole = layDesk([{ id: 'map', room: room(700, 1200, Infinity) }], 'map', 2300);
  assert.equal(whole.spare, null);
  assert.equal(ends(whole), 2300);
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

test('on a big desk a list takes what its look has no use for', () => {
  const at = (type, width) => { const lay = layDesk([{ id: 'a', room: roomFor({ type }) }], 'a', width); return [lay.sheets[0].width, lay.spare?.width]; };
  assert.deepEqual(at('tasks', 1771), [1400, 1771 - 1400 - GAP], 'his own window: as it was');
  assert.deepEqual(at('tasks', 2314), [2314 - GAP - LOOK, LOOK]);
  // With room for a third thing, the look keeps its width and what lies near the note stands past it.
  for (const type of ['tasks', 'inbox', 'highlights', 'meetings', 'people']) for (let w = 1500; w < 3400; w += 90) {
    const [list, look] = at(type, w);
    assert.equal(list + GAP + look, w);
    assert.ok(look <= LOOK || look >= LOOK + GAP + NEARBY || list >= roomFor({ type }).big, `${type} at ${w}: ${list} and ${look}`);
  }
  assert.equal(at('note', 2314)[0], roomFor({ type: 'note' }).max, 'a page of words is no wider than it is read');
});
