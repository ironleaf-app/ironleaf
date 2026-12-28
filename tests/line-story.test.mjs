// node --test tests/line-story.test.mjs — every line has a story (src/shared/line-story.ts, line-said.ts, line-source.ts):
// when a line was first there, what it said before and who changed it, read from the copies of a note; where pasted
// words are from; and who wrote how much, never said to be more than is known. Made-up notes only.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ROOM } from './room.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-line-story-'));
let S;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, ['line-story', 'line-said', 'line-source'].map((f) => `export * from ${JSON.stringify(path.join(root, 'src', 'shared', `${f}.ts`))};`).join('\n'));
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 's.mjs'), format: 'esm' }, logLevel: 'silent' });
  S = await import(pathToFileURL(path.join(work, 's.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const DAY = 86_400_000;
const T0 = new Date(2026, 9, 2, 9, 0).getTime();
const NOW = new Date(2026, 11, 10, 9, 41).getTime();
const day = (n) => T0 + n * DAY;
const tell = (...copies) => S.storiesOf(copies.map(([n, by, text]) => ({ at: day(n), ...(by && { by }), text })));
const of = (s, words) => s.of[s.lines.findIndex((l) => l.includes(words))];

test('a line is known from the copy it was first in, and each change of its words after that', () => {
  const s = tell(
    [0, 'you', '# Kiosk\n\nWe open in February.\n'],
    [32, 'you', '# Kiosk\n\nWe open in February.\n\nThe budget for the fit-out is $4,200.\n'],
    [41, 'assistant', '# Kiosk\n\nWe open in February.\n\nThe budget for the fit-out is $4,650.\n'],
  );
  const line = of(s, 'budget');
  assert.equal(line.since, day(32));
  assert.equal(line.by, 'you');
  assert.deepEqual(line.changes, [{ at: day(41), by: 'assistant', was: 'The budget for the fit-out is $4,200.', kind: 'words' }]);
  assert.equal(of(s, 'February').before, true, 'it was in the oldest copy');
  assert.deepEqual(S.storySaid(line, 'The budget for the fit-out is $4,650.', { now: NOW }), ['You wrote this on Tue 3 Nov.', 'It said ‘$4,200’ until 12 Nov, when the assistant changed it.']);
  assert.match(S.storySaid(of(s, 'February'), 'We open in February.', { now: NOW })[0], /already here on Fri 2 Oct, in the oldest copy kept, so who wrote it isn’t known/);
});

test('moved is the same line, and so is one cut in one copy and put back in a later one', () => {
  const s = tell(
    [0, 'you', 'one\n'],
    [1, 'you', 'one\n\n- Ring the tiler about the grout\n- Order the pendant lights\n- Book the painter\n'],
    [2, 'agent:Research', '- Book the painter\n\none\n\n- Order the pendant lights\n  - Ring the tiler about the grout\n'],
    [3, 'you', 'one\n\n- Order the pendant lights\n'],
    [4, 'you', 'one\n\n- Order the pendant lights\n- Book the painter\n'],
  );
  assert.equal(of(s, 'painter').since, day(1));
  assert.equal(of(s, 'painter').changes.length, 0);
  assert.equal(of(s, 'pendant').since, day(1));
});

test('a line goes by what stands before its colon, unless another begins the same way', () => {
  const s = tell(
    [0, 'you', '- Paint: $2,600\n- Counter and joinery: $18,400\n'],
    [8, 'assistant', '- Paint: $2,600\n- Counter and joinery: $19,200, agreed with Tom on the phone\n'],
  );
  assert.deepEqual(of(s, 'joinery').changes.map((c) => c.was), ['- Counter and joinery: $18,400']);
  const talk = tell([0, 'you', 'Priya: yes please\nPriya: at nine\n'], [1, 'you', 'Priya: bring the ladder round the back\nPriya: at nine\n']);
  assert.equal(of(talk, 'ladder').since, day(1));
});

test('reworded is followed; a different line in the same place is a new one', () => {
  const s = tell(
    [0, 'you', 'top\n'],
    [1, 'you', 'top\n\nTom will bring the tile samples on Friday\n\nCall Mia\n'],
    [2, 'sync:OneDrive', 'top\n\nTom will bring the white tile samples on Thursday\n\nElectrician booked for eight sharp\n'],
  );
  const tiles = of(s, 'tile samples');
  assert.equal(tiles.since, day(1));
  assert.equal(tiles.changes[0].by, 'sync:OneDrive');
  assert.equal(of(s, 'Electrician').since, day(2));
  assert.equal(of(s, 'Electrician').changes.length, 0);
  assert.match(S.storySaid(of(s, 'Electrician'), 'x', { now: NOW })[0], /^It came through OneDrive on Sun 4 Oct\.$/);
});

test('one line made two, or two made one, keeps the day of its words and makes nothing up', () => {
  const long = 'The council wants the plans by Friday. June has the old ones in her office.';
  const s = tell([0, 'you', 'top\n'], [1, 'you', `top\n\n${long}\n`], [5, 'assistant', 'top\n\nThe council wants the plans by Friday.\n\nJune has the old ones in her office.\n']);
  for (const words of ['council', 'June']) {
    const line = of(s, words);
    assert.equal(line.since, day(1), `${words} was written on the first day`);
    assert.equal(line.by, 'you');
    assert.deepEqual(line.changes.map((c) => c.kind), ['split']);
  }
  const back = S.tell(s, { at: day(6), by: 'you', text: `top\n\n${long}\n` });
  assert.equal(of(back, 'council').since, day(1));
  assert.ok(of(back, 'council').changes.every((c) => c.kind !== 'words'), 'never said to have been reworded');
});

test('a tick is a tick, not a change of words, and a line still being typed isn’t a changed one', () => {
  const s = S.storiesOf([
    { at: day(0), by: 'you', text: 'top\n' },
    { at: day(1), by: 'you', text: 'top\n- [ ] Order ti\n' },
    { at: day(1) + 5 * 60_000, by: 'you', text: 'top\n- [ ] Order tiles for the back wall\n' },
    { at: day(9), by: 'you', text: 'top\n- [x] Order tiles for the back wall ✅ 2026-10-11\n' },
  ]);
  const line = of(s, 'tiles');
  assert.equal(line.since, day(1));
  assert.deepEqual(line.changes.map((c) => c.kind), ['tick']);
  assert.equal(S.storySaid(line, s.lines[1], { now: NOW })[1], 'You ticked it on Sun 11 Oct.');
  const figure = S.tell(S.tell(S.tell(S.noStories(), { at: day(0), by: 'you', text: 'x\n' }), { at: day(1), by: 'you', text: 'x\nTiles 4200\n' }), { at: day(1) + 60_000, by: 'you', text: 'x\nTiles 4650\n' });
  assert.equal(of(figure, 'Tiles').changes.length, 1, 'a figure that changed is always told');
});

test('CRLF, Māori and French letters, tables and an empty note', () => {
  const s = tell([0, 'you', ''], [1, 'you', '# Whānau\r\n\r\n| Wāhi | Utu |\r\n| --- | ---: |\r\n| Café à côté | $90 |\r\n'], [2, 'you', '# Whānau\r\n\r\n| Wāhi | Utu |\r\n| --- | ---: |\r\n| Café à côté | $120 |\r\n']);
  const row = of(s, 'Café');
  assert.equal(row.since, day(1));
  assert.equal(row.changes[0].was, '| Café à côté | $90 |');
  assert.deepEqual(S.linesOf('a\r\nb'), ['a', 'b']);
});

test('who wrote what: words, never more than is known', () => {
  const s = tell(
    [0, 'you', 'It was here before anyone kept a copy\n'],
    [1, 'you', 'It was here before anyone kept a copy\n\nI wrote these six words myself\n'],
    [2, 'assistant', 'It was here before anyone kept a copy\n\nI wrote these six words myself\n\nThe assistant suggested this line here\n'],
    [3, 'you', 'It was here before anyone kept a copy\n\nI wrote these six words myself\n\nThe assistant suggested this better line here\n\nPasted words that came from a page\n'],
  );
  const marks = S.pastedBy([{ at: day(3), url: 'https://beanjournal.example/water', lines: [S.lineMark('Pasted words that came from a page')] }]);
  const hands = S.handsOf(s, marks);
  const by = (words) => hands[s.lines.findIndex((l) => l.includes(words))];
  assert.equal(by('before anyone').hand, 'unknown');
  assert.equal(by('myself').hand, 'you');
  assert.deepEqual([by('suggested').hand, by('suggested').changed], ['ai', 'you']);
  assert.equal(by('Pasted').hand, 'pasted');
  assert.equal(S.handSaid(by('suggested'), NOW, String), 'The assistant wrote this on Sun 4 Oct, changed by you on Mon 5 Oct');
  assert.equal(S.handSaid(by('Pasted'), NOW, String), 'Pasted on Mon 5 Oct from beanjournal.example');
  const counted = S.countHands(s, hands);
  assert.deepEqual(counted.by, { you: 7, ai: 6, other: 0, pasted: 7, unknown: 8 });
  assert.equal(counted.words, 28);
  assert.equal(S.countSaid(counted, 'on Fri 2 Oct'), 'You wrote 7 of these 28 words. The assistant wrote 6, and 7 were pasted in. The other 8 were here already on Fri 2 Oct, in the oldest copy kept, so nobody can say.');
  assert.equal(S.countSaid({ words: 5, by: { you: 0, ai: 0, other: 0, pasted: 0, unknown: 5 }, names: { ai: [], other: [] } }, 'on Fri 2 Oct'), 'All 5 words were here already on Fri 2 Oct, in the oldest copy kept, so who wrote them isn’t known.');
});

test('an address is a web page’s, without what tracks people or signs them in', () => {
  assert.equal(S.pageAddress('https://beanjournal.example/water?utm_source=x&id=7&fbclid=abc#:~:text=minerals'), 'https://beanjournal.example/water?id=7');
  assert.equal(S.pageAddress('https://sam:pw@shop.example/cart?session_token=abc123'), 'https://shop.example/cart');
  for (const bad of ['file:///C:/Users/sam/notes.html', 'javascript:alert(1)', 'about:blank', '', null, 'x'.repeat(5000)]) assert.equal(S.pageAddress(bad), null);
  assert.equal(S.clipboardAddress({ html: 'Version:0.9\r\nStartHTML:0000000201\r\nSourceURL:https://beanjournal.example/water?gclid=1\r\n<html><body>SourceURL:https://bad.example/</body></html>' }), 'https://beanjournal.example/water');
  assert.equal(S.clipboardAddress({ html: '<html>SourceURL:https://bad.example/</html>' }), null, 'only what the clipboard itself says');
  assert.equal(S.clipboardAddress({ page: 'https://beanjournal.example/water' }), 'https://beanjournal.example/water');
});

test('the source goes in as a footnote, and every word stays', () => {
  const note = '# Water\n\nMagnesium pulls the flavour out. ^k3x9\n\nAs June said[^1]\n\n[^1]: June, on the phone\n';
  const next = S.withSource(note, 2, { url: 'https://beanjournal.example/water_(cup)', day: 'Thu 3 Dec' });
  assert.equal(next, '# Water\n\nMagnesium pulls the flavour out.[^2] ^k3x9\n\nAs June said[^1]\n\n[^1]: June, on the phone\n[^2]: [beanjournal.example](https://beanjournal.example/water_%28cup%29), copied on Thu 3 Dec\n');
  assert.equal(S.withSource('| a | b |\r\n', 0, { url: 'https://x.example/', day: 'Thu 3 Dec' }), '| a | b[^1] |\r\n\r\n[^1]: [x.example](https://x.example/), copied on Thu 3 Dec\r\n');
});

test('an earlier wording goes back with its tick and its name as they are now', () => {
  assert.equal(S.wordsBack('- [ ] Tiles are $4,200', '- [x] Tiles are $4,650 ^k3x9'), '- [x] Tiles are $4,200 ^k3x9');
  assert.equal(S.wordsBack('Plain words', '## Now a heading'), 'Plain words');
  assert.equal(S.plainLine('| **Café** | [[Notes/Ledger|$90]] | [site](https://x.example/) |'), 'Café, $90, site');
});

test('a saved page, an e-mail and a moment of a recording', () => {
  assert.deepEqual(S.originOf(S.detailsOf('---\nsource: https://beanjournal.example/water\nsite: The Bean Journal\nauthor: Priya Nair\nclipped: 2026-12-06T19:20\n---\nWords')), { kind: 'page', url: 'https://beanjournal.example/water', site: 'The Bean Journal', by: 'Priya Nair' });
  assert.equal(S.originOf(S.detailsOf('---\ntype: email\nemail_from: "June Park <june@example.invalid>"\nsubject: Lease\n---\n')).from, 'June Park');
  assert.equal(S.originOf({ source: 'https://x.example/' }), null, 'a source alone isn’t where the words are from');
  const note = '## Decisions\n\n- Counter faces the door; queue forms inside\n- Buy a boat\n- [[Walk.m4a#4:30|4:30]] Tom can be there\n\n## Transcript\n\n![[Walk.m4a]]\n\n> [!quote]- Transcript · 52 minutes\n> **0:41** *Mia Tran:* The warm white.\n> **9:15** *Tom Bradley:* So the counter. If it faces the door the queue forms inside, which is what you want.\n';
  const at = S.momentOf('- Counter faces the door; queue forms inside', note);
  assert.deepEqual([at.at, at.says, at.exact, at.heard.who], [555, '9:15', false, 'Tom Bradley']);
  assert.equal(S.momentOf('- Buy a boat', note), null);
  assert.deepEqual(S.momentOf('- [[Walk.m4a#4:30|4:30]] Tom can be there', note), { at: 270, says: '4:30', recording: 'Walk.m4a', exact: true });
});

test('a saved page isn’t yours for having saved it, and what was said wasn’t written', () => {
  const page = { kind: 'page', url: 'https://beanjournal.example/water', site: 'The Bean Journal' };
  const s = S.storiesOf([{ at: day(1), by: 'you', begins: true, text: 'Water is nearly all of a cup\n' }, { at: day(3), by: 'you', text: 'Water is nearly all of a cup\n\nTry this at the kiosk\n> **0:41** *Mia Tran:* The warm white\n' }]);
  assert.equal(S.storySaid(s.of[0], s.lines[0], { now: NOW, origin: page })[0], 'It came from The Bean Journal, and has been here since Sat 3 Oct.');
  assert.equal(S.storySaid(s.of[3], s.lines[3], { now: NOW })[0], 'Mia Tran said this, 0:41 into the recording.');
  assert.equal(S.countSaid(S.countHands(s, S.handsOf(s, new Map(), page)), ''), 'You wrote 5 of these 12 words. 7 came from The Bean Journal.');
  const noted = S.tell(s, { at: day(4), by: 'you', text: 'Water is nearly all of a cup[^1]\n' });
  assert.equal(noted.of[0].changes.length, 0, 'a footnote’s number doesn’t change what a line says');
});

test('300 lines by 400 copies in under 150 ms, and one line of 48,000 letters', () => {
  const words = 'the roast curve for winter blend holds its first crack longer than last year and needs a slower finish'.split(' ');
  const lines = Array.from({ length: 300 }, (_, i) => (i % 9 ? `- ${words.slice(i % 7, 8 + (i % 7)).join(' ')} ${i}` : ''));
  const copies = [];
  for (let c = 0; c < 400; c++) {
    const at = (c * 37) % 300;
    lines[at] = `- ${words.slice(c % 9, 9 + (c % 9)).join(' ')} ${at} changed ${c}`;
    if (c % 11 === 0) lines.splice((c * 53) % 290, 0, lines.splice((c * 29) % 290, 1)[0]);
    copies.push({ at: day(0) + c * 3_600_000, by: c % 3 ? 'you' : 'assistant', text: lines.join('\n') });
  }
  let s;
  // The best of a few: this machine may be busy with something else.
  const took = Math.min(...[0, 1, 2, 3].map(() => {
    const t = performance.now();
    s = S.storiesOf(copies);
    return performance.now() - t;
  }));
  assert.equal(s.lines.length, 300);
  assert.ok(took < 150 * ROOM, `took ${took.toFixed(0)} ms`);
  for (const ch of ['a', ' ', '- ', '>', '[', '[[', '*', '| ', 'a ', '1.', '[^1]', '`', '<', ':~']) {
    const line = ch.repeat(48_000 / ch.length);
    const from = performance.now();
    const two = S.storiesOf([{ at: 1, by: 'you', text: 'x' }, { at: 2, by: 'you', text: line }, { at: 3, by: 'assistant', text: `${line}b` }, { at: 4, by: 'you', text: `c${line}` }]);
    const hands = S.handsOf(two, S.pastedBy([{ at: 2, lines: [S.lineMark(line)] }]));
    S.countHands(two, hands);
    if (two.of[0]) S.storySaid(two.of[0], two.lines[0], { now: NOW });
    S.momentOf(line, `${line}\n## Transcript\n> **0:41** *Mia Tran:* The warm white.\n`);
    S.withSource(line, 0, { url: 'https://x.example/', day: 'Thu 3 Dec' });
    S.plainLine(line);
    S.wordsBack(line, `${line} ^x`);
    assert.ok(performance.now() - from < 900 * ROOM, `${JSON.stringify(ch)} took ${(performance.now() - from).toFixed(0)} ms`);
  }
});
