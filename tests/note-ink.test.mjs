// node --test tests/note-ink.test.mjs — ink drawn on a note: the file it is kept in, read back as it was written and safe
// whatever is in it (src/shared/note-ink.ts), and how it stays with its words (src/shared/ink-tie.ts).
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { built, chance, ring, wobbly } from './ink-kit.mjs';
import { ROOM } from './room.mjs';

let I;
let T;
let O;
before(async () => { [I, T, O] = await built('src/shared/note-ink.ts', 'src/shared/ink-tie.ts', 'src/shared/ink-outline.ts'); });

const NOTE = ['# Bathroom', '', 'Call the tiler about the wet area.', '- Grout, light grey', '- Silicone', '', 'The vanity comes on Thursday.', 'Ask Aroha for the plumber’s number.'];
const text = NOTE.join('\n');
const stroke = (over = {}) => ({ tool: 'pen', ink: 'ink', wide: 11, at: 0, took: 300, dots: [[0, 0, 0.5], [40.4, 12.6, 0.61], [90, 3, 0.4]], ...over });
const tied = (line, from, to, on = 'words', lines = NOTE) => T.tieTo(lines, line, from, to, on);
const said = (found, words) => { const { line, from, to } = found.tie; return words.split('\n')[line].slice(from, to); };
const one = (tie) => new Map([['a', { tie, lost: false }]]);

test('the file goes beside the note, and never for a private one', () => {
  assert.equal(I.inkFileOf('Projects/Bathroom.md'), 'Projects/Bathroom (ink).json');
  assert.equal(I.inkFileOf('Private notes/Diary.md'), null);
  assert.equal(I.inkFileOf('Plan.canvas'), null);
  assert.ok(I.isInkFile('Projects/Bathroom (ink).json'));
  assert.ok(!I.isInkFile('Papers/Quote.pdf (ink).json'), 'a PDF’s own ink is another file');
});

test('written and read back the same, in whole numbers', () => {
  const group = { id: 'x', tie: tied(2, 9, 14), wide: 251.3, at: Date.parse('2026-12-10T09:41:12.000Z'), strokes: [stroke(), stroke({ tool: 'highlighter', ink: 'yellow', wide: 110, at: 900, mark: 'mark' })] };
  const file = I.writeInk([group]);
  assert.ok(!/\d\.\d{3}/.test(file.replace(/T[\d:.]+Z/g, '')), 'no long fractions');
  const back = I.readInk(file).groups[0];
  assert.deepEqual(back.tie, group.tie);
  assert.equal(back.at, group.at);
  assert.deepEqual(back.strokes[0].dots, [[0, 0, 0.5], [40, 13, 0.61], [90, 3, 0.4]]);
  assert.equal(back.strokes[1].mark, 'mark');
  assert.equal(I.writeInk(I.readInk(file).groups), file, 'saving again changes nothing');
  assert.equal(JSON.parse(file).groups[0].line, 3, 'lines are counted from 1, as people count them');
  assert.equal(I.writeInk([]), '{"ironleaf":"ink","version":1,"groups":[\n\n]}\n');
});

test('whatever is in the file, only ink comes out of it', () => {
  for (const bad of ['', 'nonsense', '[]', 'null', '{"groups":7}', '{"groups":[null,3,"x",{"strokes":"no"},{"strokes":[{"points":"x"}]},{"strokes":[{"pen":"ink","points":[1]}]}]}']) assert.deepEqual(I.readInk(bad).groups, [], bad);
  const nasty = JSON.stringify({ version: 9, groups: [{ line: -4, words: { a: 1 }, on: '<img src=x onerror=alert(1)>', from: 1e99, to: -3, wide: 'NaN', at: '<b>', strokes: [{ pen: 'url(javascript:alert(1))', wide: 1e9, mark: '__proto__', points: [1e300, -1e300, 5000, null, 2, 3, 4, 5, 6] }] }] });
  const { groups, later } = I.readInk(nasty);
  assert.equal(later, true, 'a later version is shown, never written over');
  const [g] = groups;
  assert.equal(g.tie.on, 'words');
  assert.equal(g.tie.line, 0);
  assert.equal(g.strokes[0].ink, 'ink');
  assert.equal(g.strokes[0].mark, undefined);
  for (const n of g.strokes[0].dots.flat()) assert.ok(Number.isFinite(n) && Math.abs(n) <= 400000);
  assert.match(O.strokePath(g.strokes[0].dots, g.strokes[0].wide), /^[MLAaZ\d\s.-]*$/);
});

test('a page of handwriting is under 200 KB', () => {
  // Thirty lines of eight words, each a run of loops: about what a full page of a ruled pad holds.
  const groups = [];
  for (let line = 0; line < 30; line++) {
    const strokes = [];
    for (let word = 0; word < 8; word++) {
      const path = Array.from({ length: 90 }, (_, i) => [i * 3 + Math.sin(i / 2.2) * 22, Math.cos(i / 2.2) * 40]);
      strokes.push(stroke({ dots: O.thin(wobbly(path, line * 8 + word + 1, 2).map(([x, y], i) => [x, y, 0.4 + Math.sin(i / 30) * 0.2])) }));
    }
    groups.push({ id: `g${line}`, tie: tied(2, 0, 4), wide: 300, at: 0, strokes });
  }
  const size = I.writeInk(groups).length;
  assert.equal(size < 200_000 ? "small" : `${Math.round(size / 1024)} KB, ${groups[0].strokes[0].dots.length} dots a word`, "small");
});

test('thinning keeps the shape to within a hair, and a dot stays a dot', () => {
  const drawn = ring(300, 200, 260, 90, 4).map(([x, y]) => [x, y, 0.5]);
  const kept = O.thin(drawn);
  assert.ok(kept.length < drawn.length / 2, `${kept.length} of ${drawn.length}`);
  for (const [x, y] of drawn) assert.ok(O.reach(kept, x, y) < 2.3);
  assert.deepEqual(O.thin([[1, 1, 0.5]]), [[1, 1, 0.5]]);
  assert.match(O.strokePath([[5, 5, 0.5]], 10), /^M.*Z$/);
  assert.equal(O.strokePath([], 10), '');
});

test('typing: above, on the same line before and after, inside the letters, a line split and joined', () => {
  const ties = one(tied(2, 9, 14));
  const after = (now, from = text, was = ties) => T.followTies(was, from, now).get('a');
  let now = `New first line\nAnother\n${text}`;
  assert.deepEqual([after(now).tie.line, said(after(now), now), after(now).lost], [4, 'tiler', false]);
  now = text.replace('Call the', 'Please do call the good');
  assert.equal(said(after(now), now), 'tiler');
  now = text.replace('wet area', 'floor');
  assert.equal(said(after(now), now), 'tiler');
  now = text.replace('tiler', 'tidy tiler');
  assert.match(said(after(now), now), /tiler$/);
  now = text.replace('Call the tiler', 'Call the\ntiler');
  assert.deepEqual([after(now).tie.line, said(after(now), now)], [3, 'tiler']);
  now = text.replace('Bathroom\n\nCall', 'BathroomCall');
  assert.deepEqual([after(now).tie.line, said(after(now), now)], [0, 'tiler']);
  now = text.replace('number.', 'number, please.');
  assert.equal(after(now), ties.get('a'), 'a change far below touches nothing');
  now = text.replace('the tiler about', 'them about');
  assert.equal(after(now).lost, false, 'the word went, the line did not');
});

test('a line moved, cut and pasted elsewhere, deleted and undone keeps its ink', () => {
  const ties = one(tied(2, 9, 14));
  const moved = [NOTE[0], NOTE[1], NOTE[3], NOTE[2], ...NOTE.slice(4)].join('\n');
  let found = T.followTies(ties, text, moved);
  assert.deepEqual([found.get('a').tie.line, said(found.get('a'), moved)], [3, 'tiler']);
  const cut = [...NOTE.slice(0, 2), ...NOTE.slice(3)].join('\n');
  const lost = T.followTies(ties, text, cut);
  const pasted = `${cut}\n${NOTE[2]}`;
  found = T.followTies(lost, cut, pasted);
  assert.deepEqual([found.get('a').lost, said(found.get('a'), pasted)], [false, 'tiler']);
  found = T.followTies(lost, cut, text);
  assert.deepEqual([found.get('a').lost, found.get('a').tie.line], [false, 2]);
  const blanked = NOTE.map((l, i) => (i === 2 ? '' : l)).join('\n');
  const hollow = T.followTies(ties, text, blanked);
  assert.deepEqual([hollow.get('a').lost, hollow.get('a').tie.line], [false, 2], 'an emptied line is still its line');
  const typed = blanked.replace('\n\n\n', '\n\nP\n');
  assert.deepEqual([T.followTies(hollow, blanked, typed).get('a').lost, T.followTies(hollow, blanked, typed).get('a').tie.line], [false, 2]);
  const put = `${blanked}\n${NOTE[2]}`;
  assert.equal(said(T.followTies(hollow, blanked, put).get('a'), put), 'tiler', 'its words, cut and pasted below, take it along');
});

test('changed in another app: found by its words, by most of its words, or left by its neighbours and said', () => {
  const ties = new Map([['tiler', tied(2, 9, 14)], ['vanity', tied(6, 4, 10)], ['grout', tied(3, 2, 7)]]);
  const outside = ['# Bathroom', '', 'Rang the shop first.', '', 'The vanity arrives on Friday, not Thursday.', '- Silicone', 'Call the tiler about the wet area.', '- Something else entirely', 'Ask Aroha for the plumber’s number.'].join('\n');
  const found = T.findTies(ties, outside);
  assert.deepEqual([found.get('tiler').tie.line, said(found.get('tiler'), outside), found.get('tiler').lost], [6, 'tiler', false]);
  assert.deepEqual([found.get('vanity').tie.line, said(found.get('vanity'), outside), found.get('vanity').lost], [4, 'vanity', false]);
  assert.equal(found.get('grout').lost, true);
  assert.ok(found.get('grout').tie.line < outside.split('\n').length);
  assert.equal(found.get('grout').tie.words, '- Grout, light grey', 'what it was on is remembered');
  assert.equal(T.findTies(ties, '').get('tiler').lost, true, 'an emptied note loses nothing but says so');
});

test('the top, the middle and a line taken out, all changed in one go while the note is open', () => {
  const text = '---\npaper lines: ruled\n---\n\nEight for lunch.\n\n- Shoulder of lamb\n- Two loaves and the good butter\n- Lemons for the tart\n';
  const lines = text.split('\n');
  const ties = new Map([['ring', 4], ['gone', 7], ['next', 8]].map(([id, n]) => [id, { tie: T.tieTo(lines, n, 2, 8, 'words'), lost: false }]));
  const now = '---\ntext size: 22\npaper lines: ruled\n---\n\nSomebody typed this.\n\nEight for lunch.\n\n- Shoulder of lamb\n- Lemons for the tart\n';
  const found = T.followTies(ties, text, now);
  const at = now.split('\n');
  assert.equal(at[found.get('ring').tie.line], 'Eight for lunch.');
  assert.equal(at[found.get('next').tie.line], '- Lemons for the tart');
  assert.equal(found.get('gone').lost, true, 'said to be lost');
  assert.equal(at[found.get('gone').tie.line], '- Shoulder of lamb', 'and left by its neighbours');
  assert.deepEqual(T.followTies(found, now, text).get('gone'), ties.get('gone'), 'back with its line when the line is back');
});

test('the same words twice: the one among its old neighbours', () => {
  const lines = ['Monday', 'Milk', 'Tuesday', 'Tuesday jobs', 'Milk', 'Bread'];
  const tie = T.tieTo(lines, 4, 0, 4, 'words');
  const now = ['Extra', ...lines].join('\n');
  assert.equal(T.findTies(new Map([['a', tie]]), now).get('a').tie.line, 5);
});

test('a thousand changes at random never put ink outside the note', () => {
  const r = chance(7);
  let now = text;
  let ties = new Map(NOTE.map((l, i) => [`t${i}`, { tie: tied(i, 0, Math.min(6, l.length)), lost: false }]));
  for (let n = 0; n < 1000; n++) {
    const [a, b] = [Math.floor(r() * (now.length + 1)), Math.floor(r() * 14)];
    const next = r() < 0.5 ? now.slice(0, a) + ['x', ' ', '\n', 'word ', '\n\n', 'é🌿'][Math.floor(r() * 6)] + now.slice(a) : now.slice(0, a) + now.slice(a + b);
    ties = T.followTies(ties, now, next);
    now = next;
    const lines = now.split('\n');
    for (const { tie } of ties.values()) assert.ok(tie.line >= 0 && tie.line < lines.length && (tie.from <= tie.to), JSON.stringify(tie));
    for (const { tie, lost } of ties.values()) if (!lost && lines[tie.line].trim()) assert.ok(tie.to <= lines[tie.line].length, `${tie.to} in "${lines[tie.line]}"`);
  }
});

test('one line of 48,000 letters, and 5,000 lines with 500 drawings, take no time', () => {
  const long = 'Whāngārei to Hobart, and back again. '.repeat(1300).slice(0, 48000);
  const tie = T.tieTo([long], 0, 30000, 30010, 'words');
  let from = performance.now();
  const typed = `${long.slice(0, 200)}more ${long.slice(200)}`;
  assert.equal(said(T.followTies(one(tie), long, typed).get('a'), typed), long.slice(30000, 30010));
  assert.equal(said(T.findTies(new Map([['a', tie]]), typed).get('a'), typed), long.slice(30000, 30010));
  assert.ok(performance.now() - from < 150 * ROOM, `${performance.now() - from} ms`);
  const lines = Array.from({ length: 5000 }, (_, i) => `Line ${i} about the ${['roof', 'floor', 'door'][i % 3]} and what it costs`);
  const many = new Map(Array.from({ length: 500 }, (_, i) => [`g${i}`, T.tieTo(lines, i * 9, 5, 8, 'words')]));
  const other = lines.map((l, i) => (i % 9 ? l : `${l} now changed a little`));
  from = performance.now();
  const found = T.findTies(many, other.join('\n'));
  assert.equal([...found.values()].filter((f) => f.lost).length, 0);
  assert.ok(performance.now() - from < 2500 * ROOM, `${performance.now() - from} ms`);
});

test('ink on a free page is tied to the paper, and stays there whatever is done to the words', () => {
  const group = { id: 'x', tie: I.ON_PAGE, wide: 0, at: Date.parse('2026-12-10T09:41:12.000Z'), strokes: [stroke()] };
  const file = I.writeInk([group]);
  assert.equal(JSON.parse(file).version, 2, 'an Ironleaf from before it knows not to write over it');
  const back = I.readInk(file);
  assert.equal(back.later, false);
  assert.deepEqual(back.groups[0].tie, I.ON_PAGE);
  assert.equal(I.writeInk(back.groups), file);
  assert.equal(JSON.parse(I.writeInk([{ ...group, tie: tied(2, 9, 14) }])).version, 1, 'any other note’s ink is written as ever');
  const ties = one(I.ON_PAGE);
  assert.deepEqual(T.followTies(ties, text, 'Nothing like it').get('a'), { tie: I.ON_PAGE, lost: false });
  assert.deepEqual(T.findTies(new Map([['a', I.ON_PAGE]]), '').get('a'), { tie: I.ON_PAGE, lost: false });
});
