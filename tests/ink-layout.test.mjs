// node --test tests/ink-layout.test.mjs — ink stands where its words stand, at any width and size; letters of the page and of the file; ruled
// paper; the recording some ink was drawn during.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { built } from './ink-kit.mjs';
import { ROOM } from './room.mjs';

let L, W, P, H, D, N;
before(async () => {
  [L, W, P, H, D, N] = await built('src/shared/ink-layout.ts', 'src/shared/ink-letters.ts', 'src/shared/paper-lines.ts', 'src/shared/ink-heard.ts', 'src/shared/pdf-pages.ts', 'src/shared/ink-outline.ts');
});

const stand = (rows, over = {}) => ({ rows, em: 20, column: { left: 100, right: 700 }, edge: { left: 10, right: 790 }, ...over });
const row = (left, right, top, tall = 24) => ({ left, right, top, bottom: top + tall });
const stroke = (dots, more = {}) => ({ tool: 'pen', ink: 'ink', wide: 11, at: 0, took: 100, dots, ...more });
const group = (strokes, wide = 0) => ({ id: 'g', tie: {}, wide, at: 0, strokes });
const box = (pieces) => N.frameOf(pieces.flatMap((p) => p.strokes.map((s) => ({ dots: L.outward(s.dots, p) }))));
const near = (a, b, by = 0.6) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);

test('what is drawn is what comes back, and it grows with the letters', () => {
  const at = stand([row(200, 300, 50)]);
  const from = L.origin('words', at);
  const drawn = [[205, 40, 0.5], [250, 90, 0.7], [298, 44, 0.2]];
  const dots = L.inward(drawn, from, L.unitOf('words', at, 500));
  const g = group([stroke(dots)], 500);
  const [piece] = L.piecesOf(g, 'words', at);
  L.outward(dots, piece).forEach((d, i) => d.forEach((n, k) => near(n, drawn[i][k])));
  const large = box(L.piecesOf(g, 'words', stand([row(400, 600, 100, 48)], { em: 40 })));
  near(large.right - large.left, 186);
  near(large.bottom - large.top, 100);
});

test('a ring or a line goes round the word however it stands, a piece for each row it is broken over', () => {
  const g = group([stroke([[0, 0, 0.5], [500, 0, 0.5]], { mark: 'underline' })], 500);
  const two = L.piecesOf(g, 'words', stand([row(600, 700, 50), row(100, 260, 80)]));
  assert.equal(two.length, 2);
  near(box([two[1]]).left, 98.8);
  near(box([two[1]]).right, 261.2);
  const ring = box(L.piecesOf(group([stroke([[0, 0, 0.5]], { mark: 'ring' })], 500), 'words', stand([row(200, 300, 50)])));
  assert.ok(ring.left < 200 && ring.right > 300 && ring.top < 50 && ring.bottom > 74);
});

test('a bracket stays as tall as its lines; ink in a margin comes in from the edge of a thin one', () => {
  const lip = [[-50, -40, 0.5], [-80, -40, 0.5], [-80, 200, 0.5], [-50, 200, 0.5]];
  const g = group([stroke(lip, { mark: 'bracket' })]);
  const b = box(L.piecesOf(g, 'left', stand([row(100, 100, 50)], { foot: 200 })));
  near(b.top, 50);
  near(b.bottom, 200);
  near(b.left, 84);
  near(b.right, 90);
  const thin = box(L.piecesOf(g, 'left', stand([row(20, 20, 50)], { foot: 200, column: { left: 20, right: 300 }, edge: { left: 8, right: 310 } })));
  assert.ok(thin.left >= 7.9 && thin.right <= 20, 'inside the page, clear of the words');
});

test('flat ink along words that have wrapped goes with each half', () => {
  const g = group([stroke([[0, 20, 0.5], [1000, 20, 0.5]])], 1000);
  const two = L.piecesOf(g, 'words', stand([row(500, 700, 50), row(100, 100, 80)].map((r, i) => (i ? { ...r, right: 100 + 0.1 } : r))));
  assert.equal(two.length, 2);
  const halves = L.piecesOf(g, 'words', stand([row(600, 700, 50), row(100, 200, 80)]));
  near(box([halves[0]]).right, 700, 1);
  near(box([halves[1]]).left, 100, 1);
});

test('letters of the file and of the page find each other past the marks', () => {
  const written = 'The **lamb** goes in at [[Notes/Ovens|the oven]] by [ten](https://example.com/a).';
  const shown = 'The lamb goes in at the oven by ten.';
  const letters = W.lettersOf(written, shown);
  for (const word of ['lamb', 'goes', 'the oven', 'ten']) assert.equal(letters[written.indexOf(word)], shown.indexOf(word), word);
  assert.equal(W.writtenAt(letters, shown.indexOf('goes')), written.indexOf('goes'));
  assert.equal(letters.length, written.length + 1);
});

test('a line of 48,000 letters is no trouble', () => {
  for (const one of ['a', '[[', '](', '<', '**', '`', ' ', '[[a.m4a']) {
    const long = one.repeat(48_000 / one.length);
    // Its own work, not the time of day: a busy computer mustn't fail it.
    const from = process.cpuUsage();
    W.lettersOf(long, long.slice(0, 20_000));
    P.paperLook(`---\n${long}\npaper lines: ${long}\n---\n`);
    H.soundsIn(long);
    H.beganBy(long);
    D.choosePages(long, 50);
    const { user, system } = process.cpuUsage(from);
    assert.ok(user + system < 400_000 * ROOM, `${one}: ${Math.round((user + system) / 1000)} ms`);
  }
});

test('the paper is read from the details, whoever wrote them, and written back', () => {
  const look = (head) => P.paperLook(`---\n${head}\n---\nWords`);
  assert.deepEqual(look('paper lines: ruled\npaper colour: cream'), { lines: 'ruled', colour: 'cream' });
  assert.deepEqual(look('Paper Lines: "Narrow ruled"\r\npaper color: gray\r'), { lines: 'narrow', colour: 'grey' });
  assert.deepEqual(look('paper lines: <script>\npaper colour: url(x)'), P.PLAIN);
  assert.deepEqual(P.paperLook('paper lines: ruled'), P.PLAIN);
  assert.deepEqual(P.cleanLook({ lines: 'dotted', colour: 7 }), { lines: 'dotted', colour: 'white' });
  assert.deepEqual(P.paperLook(P.paperStart({ lines: 'squared', colour: 'blue' })), { lines: 'squared', colour: 'blue' });
  assert.equal(P.paperStart(P.PLAIN), '');
});

test('rules go under every row, evenly between them, and on to the edges', () => {
  assert.deepEqual(P.rulesAt([100, 120, 160], 20, 50, 210), [60, 80, 100, 120, 140, 160, 180, 200]);
  assert.deepEqual(P.rulesAt([], 20, 0, 60), [20, 40]);
  assert.deepEqual(P.rulesAt([100], 0, 0, 1e9), []);
  assert.deepEqual(P.rulesAt([100], 3, 0, 1e9), []);
});

test('ink finds the recording it was drawn during', () => {
  const began = new Date(2026, 11, 10, 14, 5, 40).getTime();
  const voice = 'Attachments/Voice note 10 Dec 2026 2.05pm.weba';
  const meeting = 'Meetings/Recording – Fit-out check-in 2026-12-10 09.30.m4a';
  assert.deepEqual(H.soundsIn(`---\nvoice recording: "[[${voice}]]"\n---\n[[${meeting}#12:03|12:03]] and [[Notes]]`), [voice, meeting]);
  assert.equal(H.soundOf([meeting, voice], began), voice);
  assert.equal(H.soundOf([meeting], began), null, 'another recording is not played for it');
  assert.equal(H.soundOf(['Attachments/chat with Priya.mp3'], began), 'Attachments/chat with Priya.mp3');
});

test('pages of a PDF as people write them', () => {
  assert.deepEqual(D.choosePages('1-3, 7 9–8, x, 40', 12), [1, 2, 3, 7, 8, 9]);
  assert.equal(D.pagesSaid([3, 1, 2, 7]), '1-3, 7');
  assert.deepEqual(D.choosePages('1-99999', 3), [1, 2, 3]);
});
