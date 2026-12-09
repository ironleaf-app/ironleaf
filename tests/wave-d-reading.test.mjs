// node --test tests/wave-d-reading.test.mjs — 3.1 wave D (9 Dec 2026): book highlights in (#13), the Highlights library
// (#16), the Reading list and feeds (#14) and the scanner's PDF and geometry (#6). The pure halves, with made-up books,
// feeds and pages; plus the wiring (commands, pages, the safe web reader, the phone's scan mode). Fails without each.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-waved-'));
let B, H, F, S;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  const src = (f) => JSON.stringify(path.join(root, 'src', 'shared', f));
  writeFileSync(entry, `export * as B from ${src('book-highlights.ts')};\nexport * as H from ${src('highlights-index.ts')};\nexport * as F from ${src('feeds.ts')};\nexport * as S from ${src('scan.ts')};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'w.mjs'), format: 'esm' }, logLevel: 'silent' });
  ({ B, H, F, S } = await import(pathToFileURL(path.join(work, 'w.mjs')).href));
});
after(() => rmSync(work, { recursive: true, force: true }));

const CLIPPINGS = `﻿The Quiet Orchard (Mara Ellison)
- Your Highlight on page 12 | location 170-172 | Added on Monday, 3 March 2025 10:15:33

Trees remember every dry summer in their rings.
==========
The Quiet Orchard (Mara Ellison)
- Your Note on page 12 | location 172 | Added on Monday, 3 March 2025 10:16:01

True of teams too.
==========
The Quiet Orchard (Mara Ellison)
- Your Bookmark on page 30 | location 400 | Added on Tuesday, 4 March 2025 08:00:00


==========
Field Notes on Tides (Jon Pike)
- Your Highlight on location 88-90 | Added on Wednesday, March 5, 2025 9:01:02 PM

The sea keeps time better than any clock.
==========
The Quiet Orchard (Mara Ellison)
- Your Highlight on page 9 | location 120-121 | Added on Sunday, 2 March 2025 07:00:00

Plant for the grandchildren.
==========
`;

test('a Kindle clippings file: one book per title, highlights in reading order, notes on their highlight, bookmarks left out', () => {
  assert.ok(B.isKindleClippings(CLIPPINGS));
  const r = B.readKindleClippings(CLIPPINGS);
  assert.equal(r.source, 'kindle');
  assert.equal(r.books.length, 2);
  const orchard = r.books.find((b) => b.title === 'The Quiet Orchard');
  assert.equal(orchard.author, 'Mara Ellison');
  assert.deepEqual(orchard.highlights.map((h) => h.text), ['Plant for the grandchildren.', 'Trees remember every dry summer in their rings.']);
  assert.equal(orchard.highlights[1].note, 'True of teams too.');
  assert.equal(orchard.highlights[1].where, 'page 12, location 170-172');
  assert.equal(orchard.highlights[1].at, '2025-03-03');
  assert.equal(r.skipped, 1, 'the bookmark is skipped');
  assert.equal(r.books.find((b) => b.author === 'Jon Pike').highlights[0].at, '2025-03-05');
});

test('a book note, and bringing the same file in again adds only new highlights and keeps the person’s words', () => {
  const book = B.readKindleClippings(CLIPPINGS).books.find((b) => b.title === 'The Quiet Orchard');
  const note = B.bookNote(book, 'kindle', '2026-12-09');
  assert.match(note, /^---\ntype: book\nauthor: Mara Ellison\nhighlights-from: Kindle\nhighlights: 2\n/);
  assert.match(note, /^- Trees remember every dry summer in their rings\. \*\(page 12, location 170-172\)\* \^bk-[a-z0-9]+$/m);
  assert.match(note, /^ {2}- Note: True of teams too\.$/m);
  assert.equal(B.bookIdsIn(note).size, 2);
  // The person adds their own words; nothing new in the file changes nothing.
  const mine = `${note}\nMy own thoughts on it.\n`;
  assert.deepEqual(B.mergeBookNote(mine, book), { text: mine, added: 0 });
  // One more highlight later: it joins the Highlights list, the person’s words stay, the count follows.
  const more = { ...book, highlights: [...book.highlights, { text: 'Prune in winter, not in spring.', note: '', where: 'page 40', at: '' }] };
  const m = B.mergeBookNote(mine, more);
  assert.equal(m.added, 1);
  assert.ok(m.text.includes('My own thoughts on it.'));
  assert.match(m.text, /Prune in winter, not in spring\. \*\(page 40\)\* \^bk-/);
  assert.match(m.text, /^highlights: 3$/m);
  assert.ok(m.text.indexOf('Prune in winter') < m.text.indexOf('My own thoughts'), 'the new highlight sits in the Highlights list');
});

test('Kobo exports: text with notes and chapters, and a web page with coloured highlights', () => {
  const txt = 'The Long Road Home\nby Ana Ruiz\n\nChapter 2\n"We walked until the town ran out."\nNote: opening line idea\n\nThe dogs knew the way better than we did.\n';
  const t = B.readKoboText(txt);
  assert.equal(t.books[0].title, 'The Long Road Home');
  assert.equal(t.books[0].author, 'Ana Ruiz');
  assert.equal(t.books[0].highlights.length, 2);
  assert.equal(t.books[0].highlights[0].text, 'We walked until the town ran out.');
  assert.equal(t.books[0].highlights[0].note, 'opening line idea');
  assert.equal(t.books[0].highlights[0].where, 'Chapter 2');
  const html = '<html><head><title>x</title></head><body><h1>Salt &amp; Stone</h1><p class="author">Lee Park</p><h2>Part One</h2><blockquote class="highlight green">Stone holds the heat of the day.</blockquote><p class="note">Use in the talk</p></body></html>';
  const h = B.readBookFile('Salt.html', html);
  assert.equal(h.source, 'kobo');
  assert.equal(h.books[0].title, 'Salt & Stone');
  assert.equal(h.books[0].author, 'Lee Park');
  assert.deepEqual(h.books[0].highlights[0], { text: 'Stone holds the heat of the day.', note: 'Use in the talk', where: 'Part One', at: '', colour: 'green' });
  assert.match(B.bookNote(h.books[0], 'kobo', '2026-12-09'), /- <mark class="nv-green">Stone holds the heat of the day\.<\/mark> \*\(Part One\)\* \^bk-/);
});

test('the Highlights library: marks in notes with colours, book lines, PDF highlights and clips, with filters', () => {
  const book = B.bookNote(B.readKindleClippings(CLIPPINGS).books[0], 'kindle', '2026-12-09');
  const lib = [
    ...H.noteLibrary({ path: 'Ideas.md', title: 'Ideas', text: '# Ideas\n\nA ==plain yellow idea== and <mark class="nv-pink">is this right?</mark> #question\n\n```\n==not this==\n```\n', mtime: 2, props: { tags: ['thinking'] } }),
    ...H.noteLibrary({ path: 'Reading/Books/The Quiet Orchard.md', title: 'The Quiet Orchard', text: book, mtime: 1, props: { 'highlights-from': 'Kindle', author: 'Mara Ellison', tags: ['reading', 'book-highlights'] } }),
    ...H.noteLibrary({ path: 'Clippings/Tide.md', title: 'Tide', text: '---\nsource: "https://example.com/tide"\nclipped: "2026-12-01"\n---\n\nThe tide turns twice a day, near enough.\n\nClipped from [example.com](https://example.com/tide) on 1 Dec 2026.\n', mtime: 3, props: { source: 'https://example.com/tide', clipped: '2026-12-01', site: 'example.com' } }),
    ...H.pdfLibrary({ path: 'Docs/Plan (highlights).md', pdf: 'Docs/Plan.pdf', title: 'Plan', mtime: 0, highlights: [{ id: 'h1', page: 4, colour: 'blue', text: 'Budget is 40k', note: '' }] }),
  ];
  const kinds = lib.map((h) => h.kind).sort();
  assert.deepEqual(kinds, ['book', 'book', 'clip', 'note', 'note', 'pdf']);
  const pink = lib.find((h) => h.colour === 'pink');
  assert.equal(pink.text, 'is this right?');
  assert.deepEqual(pink.tags.sort(), ['question', 'thinking']);
  assert.ok(!lib.some((h) => h.text === 'not this'), 'code is never a highlight');
  assert.ok(!H.wordy('| |~~~~| |') && !H.wordy('/GAP \\') && H.wordy('Key idea'), 'a drawing made of signs is not a highlight');
  const bookHl = lib.find((h) => h.kind === 'book' && h.note);
  assert.equal(bookHl.note, 'True of teams too.');
  assert.equal(bookHl.by, 'Mara Ellison');
  assert.equal(typeof bookHl.line, 'number');
  assert.equal(lib.find((h) => h.kind === 'clip').text, 'The tide turns twice a day, near enough.');
  assert.equal(H.filterLibrary(lib, { kinds: ['book'] }).length, 2);
  assert.equal(H.filterLibrary(lib, { colours: ['blue'] })[0].page, 4);
  assert.equal(H.filterLibrary(lib, { q: 'GRANDCHILDREN' }).length, 1);
  assert.equal(H.filterLibrary(lib, { tag: 'question' }).length, 2, 'a line’s tag belongs to each highlight on it');
  const c = H.libraryCounts(lib);
  assert.equal(c.kinds.book, 2);
  assert.equal(c.sources, 4);
  assert.equal(Object.keys(H.COLOUR_MEANING).length, 6, 'each colour has one meaning');
  const card = H.highlightCardLine('Why plant trees?', { text: 'Plant for the grandchildren.', title: 'The Quiet Orchard', path: 'x.md' }, 'Reading/Books/The Quiet Orchard');
  assert.equal(card, '- Why plant trees? :: Plant for the grandchildren. ([[Reading/Books/The Quiet Orchard|The Quiet Orchard]])');
});

const RSS = `<?xml version="1.0"?><rss version="2.0"><channel><title>Garden Post</title><link>https://garden.example.org/</link>
<item><title>Winter pruning</title><link>https://garden.example.org/prune</link><guid>g-1</guid><pubDate>Mon, 07 Dec 2026 09:00:00 GMT</pubDate><description><![CDATA[<p>Cut back <b>before</b> the sap rises.</p>]]></description></item>
<item><title>Seed swaps &amp; more</title><link>/swaps</link><guid>g-2</guid><pubDate>Tue, 08 Dec 2026 09:00:00 GMT</pubDate><description>&lt;p&gt;Bring a jar.&lt;/p&gt;</description></item>
</channel></rss>`;
const ATOM = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Tide Tables</title><link rel="self" href="https://tides.example.net/feed"/><link href="https://tides.example.net/"/>
<entry><title>King tides</title><link rel="alternate" href="https://tides.example.net/king"/><id>tag:t,1</id><updated>2026-12-01T00:00:00Z</updated><summary>Highest of the year.</summary><author><name>Rae</name></author></entry></feed>`;

test('feeds: RSS and Atom read, newest first, links made whole, words plain; a page’s own feed is found', () => {
  const r = F.parseFeed(RSS, 'https://garden.example.org/feed.xml');
  assert.equal(r.title, 'Garden Post');
  assert.deepEqual(r.items.map((i) => i.title), ['Seed swaps & more', 'Winter pruning']);
  assert.equal(r.items[0].url, 'https://garden.example.org/swaps');
  assert.equal(r.items[0].summary, 'Bring a jar.');
  assert.equal(r.items[1].summary, 'Cut back before the sap rises.');
  const a = F.parseFeed(ATOM, 'https://tides.example.net/feed');
  assert.equal(a.site, 'https://tides.example.net/');
  assert.deepEqual([a.items[0].url, a.items[0].author, a.items[0].id], ['https://tides.example.net/king', 'Rae', 'tag:t,1']);
  assert.throws(() => F.parseFeed('<html><body>hi</body></html>', 'https://x.example/'), /isn’t a feed/);
  assert.deepEqual(F.findFeedLinks('<link rel="alternate" type="application/rss+xml" href="/rss"><link rel="stylesheet" href="/a.css">', 'https://garden.example.org/blog'), ['https://garden.example.org/rss']);
  assert.equal(F.feedLink('javascript:alert(1)', 'https://x.example/'), '', 'only web addresses');
});

test('the reading list: new posts only once, never ones cleared, unread first, kept within its size', () => {
  const s = F.emptyReading();
  const feed = { url: 'https://garden.example.org/feed.xml', title: 'Garden Post' };
  const items = F.parseFeed(RSS, feed.url).items;
  assert.equal(F.addFeedItems(s, feed, items, 1000), 2);
  assert.equal(F.addFeedItems(s, feed, items, 2000), 0, 'the same posts are not added twice');
  const gone = new Set([s.items[0].id]);
  const s2 = F.emptyReading();
  assert.equal(F.addFeedItems(s2, feed, items, 1000, gone), 1, 'a post removed by hand never comes back');
  s.items[0].read = true;
  assert.equal(F.readingOrder(s.items)[0].read, false, 'unread first');
  // Kept within its size: the oldest read feed posts go first, kept ones stay.
  const big = F.emptyReading();
  for (let i = 0; i < F.READING_MAX + 5; i++) big.items.push({ id: `r${i}`, url: `https://x.example/${i}`, title: '', site: '', summary: '', author: '', published: 0, added: i, from: 'feed', read: i < 10, ...(i === 0 ? { saved: 'Reading/Saved/a.md' } : {}) });
  F.trimReading(big);
  assert.equal(big.items.length, F.READING_MAX);
  assert.ok(big.items.some((i) => i.id === 'r0'), 'a kept page stays');
  assert.ok(!big.items.some((i) => i.id === 'r1'), 'the oldest read post went');
  // Read back from disk, anything odd is left out.
  const clean = F.cleanReading({ feeds: [{ url: 'file:///etc/passwd' }, { url: 'https://ok.example/feed', title: 'Ok' }], items: [{ id: 'a', url: 'javascript:x' }, { id: 'b', url: 'https://ok.example/1', read: true, from: 'weird' }] });
  assert.deepEqual(clean.feeds.map((f) => f.url), ['https://ok.example/feed']);
  assert.deepEqual(clean.items.map((i) => [i.id, i.from, i.read]), [['b', 'link', true]]);
});

test('the scanner: four corners flatten a page, and pages become a PDF with each JPEG as it is', () => {
  const m = S.squareToQuad({ x: 10, y: 20 }, { x: 110, y: 20 }, { x: 110, y: 220 }, { x: 10, y: 220 });
  const mid = S.mapPoint(m, 0.5, 0.5);
  assert.ok(Math.abs(mid.x - 60) < 1e-6 && Math.abs(mid.y - 120) < 1e-6);
  const skew = S.squareToQuad({ x: 0, y: 0 }, { x: 100, y: 10 }, { x: 90, y: 120 }, { x: 5, y: 100 });
  const c = S.mapPoint(skew, 1, 1);
  assert.ok(Math.abs(c.x - 90) < 1e-6 && Math.abs(c.y - 120) < 1e-6, 'the far corner lands on the photo’s corner');
  assert.deepEqual(S.flatSize([{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 4000 }, { x: 0, y: 4000 }], 2000), { w: 500, h: 2000 });
  // A tiny made-up JPEG header (start of image, then a baseline frame: 3 x 2 pixels, three channels).
  const jpg = Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x02, 0x00, 0x03, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9]);
  assert.deepEqual(S.jpegInfo(jpg), { width: 3, height: 2, channels: 3 });
  assert.equal(S.jpegInfo(Uint8Array.from([0x89, 0x50, 0x4e, 0x47])), null);
  const pdf = Buffer.from(S.jpegsToPdf([jpg, jpg], 'Receipt (Dec)'));
  const text = pdf.toString('latin1');
  assert.ok(text.startsWith('%PDF-1.4'));
  assert.match(text, /\/Type \/Pages \/Kids \[4 0 R 7 0 R\] \/Count 2/);
  assert.match(text, /\/Filter \/DCTDecode \/Length 23/);
  assert.match(text, /\/Title \(Receipt  Dec \)/, 'brackets in the name never break the PDF');
  // The cross-reference table points at each object.
  const xref = Number(/startxref\n(\d+)/.exec(text)[1]);
  assert.ok(text.slice(xref).startsWith('xref'));
  for (const [, n, off] of [...text.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m, i) => [m, i + 1, Number(m[1])])) assert.ok(text.slice(off).startsWith(`${n} 0 obj`), `object ${n} is where the table says`);
  assert.throws(() => S.jpegsToPdf([]), /no page/);
  // A bright page on a dark table: its four corners are found (a 40 x 30 grey picture with paper from 10..30 x 5..25).
  const w = 40, h = 30, lum = new Uint8Array(w * h).fill(60);
  for (let y = 5; y <= 25; y++) for (let x = 10; x <= 30; x++) lum[y * w + x] = 230;
  const q = S.findPageCorners(lum, w, h);
  assert.deepEqual(q.map((p) => [Math.round(p.x * w - 0.5), Math.round(p.y * h - 0.5)]), [[10, 5], [30, 5], [30, 25], [10, 25]]);
  assert.equal(S.findPageCorners(new Uint8Array(w * h).fill(200), w, h), null, 'no page stands out');
  assert.equal(S.scanName('', new Date(2026, 11, 9, 7, 5)), 'Scan 2026-12-09 0705');
  assert.equal(S.scanName('Gas bill: Dec?', new Date()), 'Gas bill Dec');
  assert.throws(() => S.cleanScanFolder('../outside'), /Choose a folder/);
  assert.throws(() => S.cleanScanFolder('.neuralvault'), /Choose a folder/);
});

test('wiring: feeds and pages go only through the safe web reader; the phone page has a scan mode; pages and commands exist', () => {
  const reading = read('src/main/reading.ts');
  assert.ok(reading.includes("from './web-read'") && reading.includes('webGet(') && reading.includes('readCapped('), 'the safe web reader');
  assert.ok(!/\bfetch\(/.test(reading.replace(/fetchImpl/g, '')), 'never a plain fetch');
  assert.ok(reading.includes('isPrivatePath'), 'private notes never read');
  const phone = read('src/shared/phone-capture.ts');
  assert.ok(phone.includes('Scan a page') && phone.includes("'x-mode':mode"), 'the phone sends a page in document mode');
  assert.ok(read('src/main/phone-capture.ts').includes("req.headers['x-mode'] === 'document'"), 'the server hands it to the scanner');
  const ws = read('src/renderer/src/state/workspace.ts');
  for (const t of ['highlights', 'reading', 'scan']) assert.ok(ws.includes(`'${t}'`), `page ${t}`);
  const cmds = read('src/renderer/src/state/commands.ts');
  for (const id of ['highlights', 'reading-list', 'follow-feed', 'scan-page', 'book-highlights']) assert.ok(cmds.includes(`id: '${id}'`), `command ${id}`);
  const app = read('src/main/app.ts');
  assert.ok(app.includes('registerReading(') && app.includes('registerScan('), 'registered once');
});

test('the phone: Scan a page goes to the scanner; Today on the phone is off until switched on, and read only', async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'phone.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src', 'main', 'phone-capture.ts'))};\n`);
  await build({ input: entry, platform: 'node', external: ['yaml', 'electron', /^node:/], output: { file: path.join(work, 'phone.mjs'), format: 'esm' }, logLevel: 'silent' });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  try {
    symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml'), 'junction');
  } catch {}
  const P = await import(pathToFileURL(path.join(work, 'phone.mjs')).href);
  process.env.NO_PROXY = [process.env.NO_PROXY, '127.0.0.1'].filter(Boolean).join(',');
  const scans = [];
  const photos = [];
  const day = { date: '2026-12-09', tasks: [{ words: 'Call the plumber', late: true, where: 'House' }], agenda: [{ time: '09:30', title: 'Stand-up' }] };
  const pc = new P.PhoneCapture({ dataDir: path.join(work, 'phone-data'), bind: '127.0.0.1', addresses: () => ['127.0.0.1'], vaultName: () => 'Made-up', log: () => {}, add: async () => 'ok', photo: async (b) => (photos.push(b.length), 'Photo in your Inbox.'), scan: async (b, ext) => (scans.push(ext), 'Page in the scanner.'), today: async () => day });
  try {
    const s = await pc.set(true);
    assert.equal(s.today, false, 'Today on the phone starts off');
    const page = await (await fetch(s.link)).text();
    assert.ok(page.includes('Scan a page') && !page.includes('id="day"'), 'the scan button, and no Today while off');
    assert.equal((await fetch(`${s.link}/today`)).status, 404, 'nothing is read while off');
    const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    const r = await fetch(`${s.link}/photo`, { method: 'POST', headers: { 'content-type': 'image/png', 'x-mode': 'document' }, body: PNG });
    assert.equal((await r.json()).words, 'Page in the scanner.');
    assert.deepEqual([scans, photos], [['png'], []], 'a page goes to the scanner, not the Inbox');
    const on = await pc.setToday(true);
    assert.equal(on.today, true);
    assert.ok((await (await fetch(s.link)).text()).includes('id="day"'));
    assert.deepEqual(await (await fetch(`${s.link}/today`)).json(), day);
    assert.equal((await fetch(`${s.link}/today`, { method: 'POST', body: '{}' })).status, 405, 'read only');
    assert.equal((await fetch(`${s.link.replace(/\/c\/.*/, '/c/')}${'z'.repeat(32)}/today`)).status, 404, 'never without the link');
  } finally {
    await pc.stop();
  }
});
