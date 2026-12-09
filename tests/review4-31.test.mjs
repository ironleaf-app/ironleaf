// node --test tests/review4-31.test.mjs — 3.1 review round 4 (10 Dec 2026): what two outside readings of the newest
// code found, each played out here before it was fixed. Strokes keep their shape when resized and a huge one never holds
// the board up; a link that doesn't decode still drops; a tool change or a resting palm never strands a stroke; a page
// whose corners were dragged into a line still flattens; a scan never goes up a folder by a spaced name; a book titled
// with a number is found again; a word like "constructor" names no room; a bill's supplier shows in its views; the
// meaning index saves soon once its queue is empty; a rule's line reaches every page; reference files gone are let go.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-review4-'));
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const src = (f) => JSON.stringify(path.join(root, f));
let M;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(
    entry,
    [
      `export * as G from ${src('src/renderer/src/views/canvas/geometry.ts')};`,
      `export * as I from ${src('src/renderer/src/views/canvas/ink.ts')};`,
      `export * as CR from ${src('src/shared/canvas-refs.ts')};`,
      `export * as S from ${src('src/shared/scan.ts')};`,
      `export * as B from ${src('src/shared/book-highlights.ts')};`,
      `export * as F from ${src('src/shared/frontmatter.ts')};`,
      `export * as RL from ${src('src/shared/room-links.ts')};`,
      `export * as RM from ${src('src/shared/record-modules.ts')};`,
      `export { MeaningBuilder } from ${src('src/main/meaning-build.ts')};`,
      `export { VaultIndex } from ${src('src/main/indexer.ts')};`,
    ].join('\n'),
  );
  await build({ input: entry, platform: 'node', external: ['yaml', 'electron'], output: { file: path.join(work, 'm.mjs'), format: 'esm' }, logLevel: 'silent' });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml'));
  M = await import(pathToFileURL(path.join(work, 'm.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('#9 a thin stroke resized with others keeps its shape (no card’s least height)', () => {
  const line = { id: 's', type: 'nv-ink', x: 100, y: 100, width: 208, height: 9, nvInk: { tool: 'pen', size: 4, points: [[4, 4], [204, 5]] } };
  const card = { id: 'c', type: 'text', x: 100, y: 200, width: 200, height: 100 };
  const from = M.G.bounds([line, card]);
  const to = { ...from, width: from.width + 10 };
  const [l, c] = M.G.scaleInto([line, card], from, to, M.I.isInk);
  assert.equal(l.height, 9, 'the line stays thin');
  assert.equal(c.height, 100);
  const shaped = M.I.rescaleInk(line, l);
  assert.ok(Math.abs(shaped.nvInk.points[1][1] - shaped.nvInk.points[0][1]) < 2, 'still a flat underline, not a slash');
  // A stroke resized on its own uses the ink minimum too.
  assert.match(read('src/renderer/src/views/CanvasView.tsx'), /inkOnly \? INK_MIN : MIN_H/);
});

test('M6 a stroke is read with at most so many points', () => {
  const points = Array.from({ length: 200_000 }, (_, i) => [i % 500, i % 300]);
  const d = M.I.inkData({ id: 'x', type: 'nv-ink', x: 0, y: 0, width: 500, height: 300, nvInk: { tool: 'pen', size: 4, points } });
  assert.equal(d.points.length, M.I.INK_MAX_POINTS);
});

test('#10 a link dropped on a board that doesn’t decode still names its note', () => {
  assert.equal(M.CR.droppedTarget('[[100% Done]]', '100% Done'), '100% Done');
  assert.equal(M.CR.droppedTarget('[Plan](50%_off.md)', '50%_off.md'), '50%_off.md');
  assert.equal(M.CR.droppedTarget('[Plan](My%20Plan.md)', 'My%20Plan.md'), 'My Plan.md');
  assert.doesNotMatch(read('src/renderer/src/views/CanvasView.tsx'), /decodeURIComponent\(one\[1\]\)/);
});

test('#8 #16 a tool change ends a stroke or rub under way; a resting palm never takes the board from the pen', () => {
  const v = read('src/renderer/src/views/CanvasView.tsx');
  const setTool = v.slice(v.indexOf('const setTool = '), v.indexOf('const startInk = '));
  assert.match(setTool, /gesture\.current\?\.cancel\(\);\s*gesture\.current = null;\s*setToolState\(t\)/);
  assert.match(v, /useEffect\(\(\) => \(\) => gesture\.current\?\.cancel\(\), \[\]\)/, 'and when the board goes');
  assert.match(v, /pointerType === 'touch' && penSeen\.current\) \{[\s\S]{0,120}if \(!gesture\.current\) startPan\(e\);/);
});

test('#13 a page whose corners were dragged into a line, or of no size, never comes out black or throws', () => {
  const W = 40;
  const H = 40;
  const px = new Uint8ClampedArray(W * H * 4).fill(200);
  const out = M.S.warpPage(px, W, H, [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 15, y: 15 }, { x: 0, y: 30 }], 20, 20);
  assert.ok(out.every((v, i) => (i % 4 === 3 ? v === 255 : v === 200)), 'the photo’s own grey, not black');
  assert.equal(M.S.warpPage(px, 0, 0, [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }], 4, 4).length, 64);
});

test('#14 a scan’s folder: spaces round a part never hide a step up or a hidden folder', () => {
  for (const f of ['Inbox/.. ', 'Inbox/ .. /secret', 'Inbox/ .neuralvault', ' ../x']) assert.throws(() => M.S.cleanScanFolder(f), /Choose a folder/, f);
  assert.equal(M.S.cleanScanFolder(' Inbox / Receipts '), 'Inbox/Receipts');
  assert.equal(M.S.cleanScanFolder(' / '), '');
});

test('#15 a book titled with a number or a yes/no keeps its title as words, and is found again after a rename', () => {
  for (const title of ['1984', '2001', 'True', 'null', 'Yes']) {
    const note = M.B.bookNote({ title, author: '', highlights: [{ text: 'A line worth keeping.', where: '', at: '' }] }, 'kindle', '2026-12-10');
    assert.equal(M.F.readProps(note).book, title, title);
  }
  assert.equal(M.B.bookNote({ title: 'Plain Title', author: '', highlights: [] }, 'kindle', '2026-12-10').includes('book: Plain Title'), true);
  assert.match(read('src/main/reading.ts'), /typeof said === 'number' \|\| typeof said === 'boolean' \? String\(said\)/);
});

test('#18 only real room names name a room', () => {
  for (const w of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) assert.equal(M.RL.roomIdOf(w), null, w);
  assert.equal(M.RL.roomIdOf('  [[Memories]]  '), 'family');
  assert.deepEqual(M.RL.roomsOfProject({ rooms: ['constructor'] }), []);
});

test('#19 a bill’s supplier shows in its views (it can be changed there)', () => {
  const bill = { path: 'Money/Bills/Power.md', name: 'Power', kind: 'Utility', amount: 120, cycle: 'monthly', next: null, category: null, account: null, project: null, supplier: 'Grid Co', autopay: false, overdue: false, status: 'Active', monthly: 120, paid: [], change: null };
  const [r] = M.RM.financeRecords({ bills: [bill], accounts: [], budgets: [], spending: [], today: '2026-12-10' });
  assert.equal(r.fields.supplier, 'Grid Co');
  assert.ok(M.RM.EDITABLE.bill.includes('supplier'));
});

test('#17 the meaning index is saved soon once the queue is empty, not half a minute later', async () => {
  const dir = path.join(work, 'meaning');
  const index = new M.VaultIndex();
  for (let i = 0; i < 4; i++) index.set(`n${i}.md`, `# Note ${i}\n\nSome words about thing ${i}.`, 1, 10);
  const embedder = { ready: true, threadsUsed: 1, embed: async (texts) => texts.map(() => Array.from({ length: 384 }, (_, k) => (k === 0 ? 1 : 0))), close: async () => {} };
  const builder = new M.MeaningBuilder({
    dir,
    embedder,
    index: index.meanings(),
    list: () => index.allMeta().map((m) => m.path),
    read: (p) => {
      const meta = index.get(p);
      const content = index.content(p);
      return meta && content !== undefined ? { title: meta.label, content } : null;
    },
    isExcluded: () => false,
  });
  index.attachMeaning(builder);
  await builder.start();
  await builder.idle();
  await new Promise((r) => setTimeout(r, 3000));
  assert.ok(existsSync(path.join(dir, 'map.json')), 'kept within a few seconds of the last note');
  await builder.stop?.();
});

test('#20 #21 a rule’s line: each page its own moment to answer; reference files gone are let go', () => {
  const app = read('src/main/app.ts');
  const fn = app.slice(app.indexOf('const appendInEditor ='), app.indexOf('A note written by something that brings words'));
  assert.match(fn, /for \(const page of pages\) \{\s*if \(page\.isDestroyed\(\)\) continue;\s*const until = Date\.now\(\) \+ \d+;/);
  assert.match(read('src/main/waveA.ts'), /for \(const at of \[\.\.\.citeCache\.keys\(\)\]\) if \(!seen\.has\(at\)\) citeCache\.delete\(at\);/);
});
