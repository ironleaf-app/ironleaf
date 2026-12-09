// node --test tests/wave-d2-fixes.test.mjs — 3.1 wave D follow-up (9 Dec 2026): the scanner squares a photographed
// page (a straight line on the page comes out level, whatever order the corners are in), the Highlights library leaves
// drawings and code alone, and Kindle titles and authors come through whole. Made-up pages, notes and clippings only.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-waved2-'));
let B, H, S;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  const src = (f) => JSON.stringify(path.join(root, 'src', 'shared', f));
  writeFileSync(entry, `export * as B from ${src('book-highlights.ts')};\nexport * as H from ${src('highlights-index.ts')};\nexport * as S from ${src('scan.ts')};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'w.mjs'), format: 'esm' }, logLevel: 'silent' });
  ({ B, H, S } = await import(pathToFileURL(path.join(work, 'w.mjs')).href));
});
after(() => rmSync(work, { recursive: true, force: true }));

// ── The scanner ──────────────────────────────────────────────────────────────────────────────────────────────────

/** The inverse of a 3×3 matrix (row-major). */
function invert(m) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const Bv = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * Bv + c * C;
  return [A, -(b * i - c * h), b * f - c * e, Bv, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d].map((v) => v / det);
}

/** A photo (RGBA) of a pale page on a dark table, the page seen at an angle through `quad` (its TL, TR, BR, BL in the
 *  photo). On the page: a dark rule across it at 40% down, from 10% to 90% across, and a dark dot in its top left. */
function photo(W, Hh, quad) {
  const m = S.squareToQuad(...quad);
  const inv = invert(m);
  const px = new Uint8ClampedArray(W * Hh * 4);
  for (let y = 0; y < Hh; y++) {
    for (let x = 0; x < W; x++) {
      const X = x + 0.5;
      const Y = y + 0.5;
      const w = inv[6] * X + inv[7] * Y + inv[8];
      const u = (inv[0] * X + inv[1] * Y + inv[2]) / w;
      const v = (inv[3] * X + inv[4] * Y + inv[5]) / w;
      let g = 60;
      if (u >= 0 && u <= 1 && v >= 0 && v <= 1) {
        g = 235;
        if (Math.abs(v - 0.4) < 0.008 && u > 0.1 && u < 0.9) g = 20;
        if (Math.hypot(u - 0.12, v - 0.08) < 0.03) g = 20;
      }
      const o = (y * W + x) * 4;
      px[o] = g;
      px[o + 1] = g;
      px[o + 2] = g - 10;
      px[o + 3] = 255;
    }
  }
  return px;
}

const lumOf = (px, n) => {
  const l = new Uint8Array(n);
  for (let i = 0; i < n; i++) l[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
  return l;
};

/** The rule's slope in the flattened page, in degrees, from the middle of each column's dark band. */
function ruleAngle(out, w, h) {
  const xs = [];
  const ys = [];
  for (let x = Math.round(w * 0.2); x < Math.round(w * 0.8); x++) {
    let sum = 0;
    let n = 0;
    for (let y = Math.round(h * 0.25); y < Math.round(h * 0.55); y++) {
      if (out[(y * w + x) * 4] < 110) {
        sum += y;
        n++;
      }
    }
    if (n) {
      xs.push(x);
      ys.push(sum / n);
    }
  }
  assert.ok(xs.length > w * 0.5, 'the rule is found across the page');
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  return { angle: (Math.atan2(num, den) * 180) / Math.PI, at: my / h };
}

/** Where the top-left dot ended up, as fractions of the flattened page. */
function dotAt(out, w, h) {
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (out[(y * w + x) * 4] >= 110) continue;
      const u = x / w;
      const v = y / h;
      if (Math.abs(v - 0.4) < 0.05) continue; // the rule
      sx += u;
      sy += v;
      n++;
    }
  }
  return n ? { u: sx / n, v: sy / n } : null;
}

const PAGES = [
  { name: 'turned 12 degrees', quad: [{ x: 300, y: 90 }, { x: 620, y: 158 }, { x: 538, y: 560 }, { x: 214, y: 492 }] },
  { name: 'at an angle (perspective, top further away)', quad: [{ x: 290, y: 110 }, { x: 560, y: 140 }, { x: 650, y: 590 }, { x: 150, y: 540 }] },
  { name: 'turned the other way and skewed', quad: [{ x: 180, y: 190 }, { x: 560, y: 80 }, { x: 650, y: 470 }, { x: 260, y: 600 }] },
];

for (const p of PAGES) {
  test(`scanner: a page ${p.name} is found and squared, its rule level within 1°`, () => {
    const W = 800;
    const Hh = 660;
    const px = photo(W, Hh, p.quad);
    const found = S.findPageCorners(lumOf(px, W * Hh), W, Hh);
    assert.ok(found, 'the page is found');
    const q = found.map((c) => ({ x: c.x * W, y: c.y * Hh }));
    q.forEach((c, i) => assert.ok(Math.hypot(c.x - p.quad[i].x, c.y - p.quad[i].y) < 6, `corner ${i} found near where it is`));
    const { w, h } = S.flatSize(q, 900);
    const out = S.warpPage(px, W, Hh, q, w, h);
    const r = ruleAngle(out, w, h);
    assert.ok(Math.abs(r.angle) < 1, `the rule is level (${r.angle.toFixed(2)}°)`);
    assert.ok(Math.abs(r.at - 0.4) < 0.03, 'the rule is where it is on the page');
    const dot = dotAt(out, w, h);
    assert.ok(dot && dot.u < 0.2 && dot.v < 0.15, 'the page is the right way round (its top-left dot is top left)');
  });
}

test('scanner: corners given in any order (a handle dragged past its neighbour) still square the page, not twist it', () => {
  const W = 800;
  const Hh = 660;
  const quad = PAGES[0].quad;
  const px = photo(W, Hh, quad);
  for (const order of [[1, 0, 2, 3], [2, 3, 0, 1], [3, 2, 1, 0], [0, 2, 1, 3]]) {
    const q = order.map((i) => quad[i]);
    assert.deepEqual(S.orderCorners(q), quad, `order ${order}`);
    const { w, h } = S.flatSize(q, 900);
    const out = S.warpPage(px, W, Hh, q, w, h);
    const r = ruleAngle(out, w, h);
    assert.ok(Math.abs(r.angle) < 1, `order ${order}: the rule is level (${r.angle.toFixed(2)}°)`);
    const dot = dotAt(out, w, h);
    assert.ok(dot && dot.u < 0.2 && dot.v < 0.15, `order ${order}: right way round`);
  }
});

test('scanner: the size comes from the page’s edge lengths (a tall page stays tall)', () => {
  const s = S.flatSize([{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 420 }, { x: 0, y: 420 }], 2400);
  assert.deepEqual(s, { w: 300, h: 420 });
  const t = S.flatSize([{ x: 300, y: 420 }, { x: 0, y: 0 }, { x: 0, y: 420 }, { x: 300, y: 0 }], 2400);
  assert.deepEqual(t, { w: 300, h: 420 }, 'whatever order the corners come in');
});

test('scanner: the window squares the page with the shared warp, and keeps corners in page order after a drag', () => {
  const v = read('src/renderer/src/views/ScanPage.tsx');
  assert.match(v, /warpPage\(sd, W, H, q, w, h\)/);
  assert.match(v, /setQuad\(\(q\) => orderCorners\(q\)\)/);
  assert.match(v, /querySelector\('img'\)/, 'a dragged corner is measured on the photo, not the box round it');
});

// ── The Highlights library: drawings and code are never highlights ───────────────────────────────────────────────

const DRAWN = [
  '---',
  'tags: [art, plans]',
  '---',
  '# Room plan',
  '',
  'The ==walk lane== stays clear.',
  '',
  'Wall elevation (jars, books, a signed gap), drawn without a fence:',
  '',
  '   |~~~~| |==| |~~~~| |==|      |==| |~~~~|',
  '   | jar| |bk| | jar| |bk|  /\\  |bk| | jar|',
  '   =======================/GAP \\===========   <- signed opening >= 8',
  '   |==LANE==|==LANE==|',
  '   ┌──==Box title==──┐',
  '',
  'In code:',
  '',
  '    if (a ==value== b) keep(it)',
  '    x ==another one==',
  '',
  'A ````-long fence with a shorter one inside:',
  '````markdown',
  '```',
  'Not ==inside the fence== either.',
  '```',
  '````',
  '> ```',
  '> quoted ==fenced words== too',
  '> ```',
  '- a list item',
  '  ```',
  '  ==listed fence words==',
  '  ```',
  'And `inline ==code words==` or ``double `==ticks words==` too``, then ==real words== after.',
  '$$',
  'x ==maths words== y',
  '$$',
  'Last, ==the closing thought==.',
].join('\n');

test('highlights: drawings, indented code, any fence, inline code and maths never count; real marks do', () => {
  const got = H.noteLibrary({ path: 'Plans/Room plan.md', title: 'Room plan', text: DRAWN, mtime: 1, props: { tags: ['art', 'plans'] } }).map((h) => h.text);
  assert.deepEqual(got, ['walk lane', 'real words', 'the closing thought']);
});

test('highlights: a drawn line is told from a written one', () => {
  for (const l of ['|~~~~| |==| |~~~~|', '=====/GAP \\=====  <- gap >= 8', '┌──── Box ────┐', '| | |~~~~| | |', '#####===#####']) assert.ok(H.drawnLine(l), l);
  for (const l of ['The walk lane stays clear.', '- Plant for the grandchildren', '| Name | Role |', 'Key: x -> y, then done']) assert.ok(!H.drawnLine(l), l);
});

test('highlights: an indented list carrying on is not code, and its marks count', () => {
  const text = ['- first', '    - nested ==kept words== here', '', 'Para', '    continued ==also kept== here'].join('\n');
  const got = H.noteLibrary({ path: 'a.md', title: 'a', text, mtime: 1 }).map((h) => h.text);
  assert.deepEqual(got, ['kept words', 'also kept']);
});

test('highlights: a highlight needs letters (signs and numbers alone are not one)', () => {
  const text = 'Odd ==|~|== and ==12 34== and ==--> <--== but ==3 apples== stays.';
  assert.deepEqual(H.noteLibrary({ path: 'a.md', title: 'a', text, mtime: 1 }).map((h) => h.text), ['3 apples']);
});

// ── Kindle titles and authors ────────────────────────────────────────────────────────────────────────────────────

const TRICKY = [
  '﻿The Quiet Orchard (Mara Ellison)',
  '- Your Highlight on page 9 | location 120-121 | Added on Sunday, 2 March 2025 07:00:00',
  '',
  'Plant for the grandchildren, prune for yourself.',
  '==========',
  '﻿The Quiet Orchard (Ellison, Mara)',
  '- Your Highlight on page 12 | location 170-172 | Added on Monday, 3 March 2025 10:15:33',
  '',
  'Trees remember every dry summer in their rings.',
  '==========',
  'Dune (Dune Chronicles, Book 1) (Herbert, Frank)',
  '- Your Highlight on location 88-90 | Added on Wednesday, March 5, 2025 9:01:02 PM',
  '',
  'Fear is the mind-killer.',
  '==========',
  '`Working Notes` (Pike, Jon;Lowe, Ada)',
  '- Your Highlight on page 3 | location 40-41 | Added on Thursday, 6 March 2025 08:00:00',
  '',
  'Write it down before it fades.',
  '==========',
  'Nausea - Jean-Paul Sartre',
  '- Your Highlight on page 7 | location 99-100 | Added on Friday, 7 March 2025 08:00:00',
  '',
  'Existence precedes essence.',
  '==========',
  'Stand by Me by Stephen King',
  '- Your Highlight on page 2 | location 20-21 | Added on Friday, 7 March 2025 09:00:00',
  '',
  'The most important things are the hardest to say.',
  '==========',
  'A Field Guide (Smith (Ed.))',
  '- Your Highlight on page 5 | location 60 | Added on Friday, 7 March 2025 10:00:00',
  '',
  'Look twice, write once.',
  '==========',
  '',
].join('\r\n');

test('books: tricky Kindle title lines (BOM, CRLF, brackets, backticks, "Last, First", dash, "by") come through whole', () => {
  const r = B.readKindleClippings(TRICKY);
  const got = r.books.map((b) => [b.title, b.author, b.highlights.length]);
  assert.deepEqual(got, [
    ['The Quiet Orchard', 'Mara Ellison', 2],
    ['Dune (Dune Chronicles, Book 1)', 'Frank Herbert', 1],
    ['Working Notes', 'Jon Pike and Ada Lowe', 1],
    ['Nausea', 'Jean-Paul Sartre', 1],
    ['Stand by Me', 'Stephen King', 1],
    ['A Field Guide', 'Smith (Ed.)', 1],
  ]);
  assert.ok(B.isKindleClippings(TRICKY));
  assert.equal(B.readBookFile('My Clippings.txt', TRICKY).books.length, 6);
});

test('books: a title line that is only marks or brackets never gives a one-letter title', () => {
  assert.equal(B.splitTitleLine('\uFEFF`').title, 'Untitled');
  assert.equal(B.splitTitleLine('﻿``').title, 'Untitled');
  assert.equal(B.splitTitleLine('"The Quiet Orchard" (Mara Ellison)').title, 'The Quiet Orchard');
  assert.equal(B.splitTitleLine('(Mara Ellison)').title, '(Mara Ellison)', 'a bracket with nothing before it is the title');
  assert.equal(B.splitTitleLine('Clean Code - A Handbook - Robert Martin').title, 'Clean Code - A Handbook');
});

test('highlight cards: a title with hardly any letters falls back to the note’s file name', () => {
  assert.equal(H.cardTitle('T', 'Reading/Books/The Quiet Orchard.md'), 'The Quiet Orchard');
  assert.equal(H.cardTitle('`', 'Reading/Books/The Quiet Orchard.md'), 'The Quiet Orchard');
  assert.equal(H.cardTitle('Dune', 'Reading/Books/x.md'), 'Dune');
  assert.equal(H.cardTitle('`', '`.md'), 'Untitled');
  const book = ['---', 'author: Mara Ellison', 'highlights-from: Kindle', 'tags: [reading, book-highlights]', '---', '', '## Highlights', '', '- Plant for the grandchildren. *(page 9)* ^bk-0evfenz'].join('\n');
  const [h] = H.noteLibrary({ path: 'Reading/Books/The Quiet Orchard.md', title: 'T', text: book, mtime: 1, props: { author: 'Mara Ellison', 'highlights-from': 'Kindle', tags: ['reading', 'book-highlights'] } });
  assert.equal(h.title, 'The Quiet Orchard');
  assert.equal(h.by, 'Mara Ellison');
});

test('highlight cards: the source name and its author wrap, never cut to a letter', () => {
  const css = read('src/renderer/src/styles/premium-31-waveD.css');
  const rule = (sel) => new RegExp(`\\${sel} \\{([^}]*)\\}`).exec(css)?.[1] ?? '';
  for (const sel of ['.wd-hl-title', '.wd-hl-by']) {
    assert.ok(rule(sel), `${sel} is styled`);
    assert.doesNotMatch(rule(sel), /text-overflow:\s*ellipsis|white-space:\s*nowrap/, sel);
  }
});

test('highlights: numbers, dates and prices count as words, heading and list signs do not, one-line maths with words after ends there (3.1 review round 4)', () => {
  const text = [
    '<mark class="nv-blue">Q4 revenue: $1,250,000 (+18.5% YoY)</mark>',
    '- 2026-12-09: ==Budget is $1,250.00==',
    '### ==Key point==',
    '$$a + b = c$$ (equation 1)',
    'After the sum, ==still counted== here.',
  ].join('\n');
  assert.deepEqual(H.noteLibrary({ path: 'a.md', title: 'a', text, mtime: 1 }).map((h) => h.text), ['Q4 revenue: $1,250,000 (+18.5% YoY)', 'Budget is $1,250.00', 'Key point', 'still counted']);
});
