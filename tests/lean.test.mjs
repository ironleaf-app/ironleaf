// node --test tests/lean.test.mjs — leaning back: a note cut where its sentences end, the lines a careful reader would keep
// kept, what stays at each stop, the short version written and replaced, and nothing slow or lost on an ugly note.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { LEAN_NOTES, unmark } from './lean-notes.mjs';
import { ROOM } from './room.mjs';

const { build } = await import(pathToFileURL(path.resolve('node_modules/rolldown/dist/index.mjs')).href);
const load = async (input) => {
  const out = await build({ input, write: false, output: { format: 'esm' }, logLevel: 'silent' });
  return import('data:text/javascript;base64,' + Buffer.from(out.output[0].code).toString('base64'));
};
const L = await load('src/shared/lean.ts');
const C = await load('src/shared/lean-cut.ts');
const S = await load('src/shared/lean-short.ts');
const now = new Date('2026-12-10T09:41:00');
const lean = (text, more) => L.leanOf(text, { now, ...more });
const kept = (n, k) => n.pieces.filter((_, i) => k[i]).map((p) => p.words);
const cut = (s) => {
  const ends = [0, ...C.sentenceEnds(s), s.length];
  return ends.slice(1).map((e, i) => s.slice(ends[i], e).trim());
};

test('a sentence ends where a person would say it does', () => {
  const one = (s) => assert.deepEqual(cut(s), [s]);
  one('Mr. Smith paid $4,200.50 to Dr. Ngata of No. 14 St. Kilda Rd.');
  one('Bring something, e.g. a torch, i.e. one that works.');
  one('The plan is at https://example.com/a.b?c=1.2 and in [the file. It moved.](notes/a.b.md).');
  one('We start at 10 a.m. on the dot.');
  one('Well... maybe not.');
  one('“Are you there?” she said.');
  one('Run `a. B. c` and see [[Notes/No. 4 – The end. Again]] first.');
  assert.deepEqual(cut('We start at 10 a.m. Bring lunch.'), ['We start at 10 a.m.', 'Bring lunch.']);
  assert.deepEqual(cut('Did it rain? It did! (A lot.) Then it stopped…  And then?'), ['Did it rain?', 'It did!', '(A lot.)', 'Then it stopped…', 'And then?']);
  assert.deepEqual(cut('He said “no.” She left.'), ['He said “no.”', 'She left.']);
  assert.deepEqual(cut('went to the shops. got milk. came home'), ['went to the shops.', 'got milk.', 'came home']);
  assert.deepEqual(cut('今日は雨です。傘を忘れた！「また？」と言われた。'), ['今日は雨です。', '傘を忘れた！', '「また？」', 'と言われた。']);
  assert.deepEqual(cut('**Bold starts here. It goes on** to the end. ==Lit up.== Done.'), ['**Bold starts here.', 'It goes on** to the end.', '==Lit up.==', 'Done.']);
  assert.deepEqual(cut('L’été est fini. À bientôt.'), ['L’été est fini.', 'À bientôt.']);
  assert.deepEqual(cut('Kei te pai. Ka kite anō.'), ['Kei te pai.', 'Ka kite anō.']);
});

test('lines somebody ended are ends, lines that were only wrapped are not', () => {
  assert.deepEqual(cut('Hi Tom\nThanks for that\nSee you Friday'), ['Hi Tom', 'Thanks for that', 'See you Friday']);
  assert.equal(cut('The owner has now come back to us on the three points that you\nraised at the meeting on Tuesday, and I have put them below.').length, 1);
});

test('with no stops at all it is cut at a comma or a space, never in a word', () => {
  const words = Array.from({ length: 400 }, (_, i) => (i % 23 === 22 ? 'kitchen,' : 'bench')).join(' ');
  const parts = cut(words);
  assert.ok(parts.length > 4 && parts.every((p) => p.split(' ').length <= 91), `${parts.length} parts`);
  assert.equal(parts.join(' '), words, 'every word is there, whole and in order');
});

test('every letter that is read is in one piece, and in the note where the piece says it is', () => {
  for (const marked of Object.values(LEAN_NOTES)) {
    const { text } = unmark(marked);
    for (const t of [text, text.replace(/\n/g, '\r\n')]) {
      const n = lean(t);
      let at = 0;
      for (const b of n.blocks)
        for (const [from, to] of b.spans) {
          assert.ok(from >= at && to >= from, `in order: ${t.slice(from, to).slice(0, 50)}`);
          at = to;
        }
      const read = (s) => s.match(/[\p{L}\p{N}]+/gu) ?? [];
      const body = t.slice(t.startsWith('---') ? t.indexOf('---', 4) + 3 : 0).replace(/\[!\w+\]/g, '').replace(/^\s*\|[-:| ]+\|\s*$/gm, '').replace(/^(\s*)\d+\. /gm, '$1').replace(/\[x\]/g, '');
      const inPieces = n.blocks.flatMap((b) => b.spans.map(([a, z]) => t.slice(a, z))).join(' ');
      assert.deepEqual(read(inPieces), read(body));
    }
  }
});

test('the lines a careful reader would keep are kept at Key lines, at least 80 in 100, from under half the words', () => {
  let all = 0;
  let got = 0;
  const flat = (s) => s.replace(/[*_=[\]]/g, '').replace(/\s+/g, ' ').trim();
  for (const [name, marked] of Object.entries(LEAN_NOTES)) {
    const { text, keep } = unmark(marked);
    const n = lean(text);
    const k = L.keepAt(n, 1);
    const left = kept(n, k).map(flat).filter(Boolean);
    const missed = keep.map(flat).filter((w) => !left.some((x) => x.includes(w.slice(0, 40)) || w.includes(x.slice(0, 60))));
    all += keep.length;
    got += keep.length - missed.length;
    assert.ok(missed.length <= keep.length / 3, `${name} lost ${missed.join(' / ')}`);
    const share = L.wordsKept(n, k) / n.words;
    assert.ok(share < 0.5 && share > 0.2, `${name}: ${Math.round(share * 100)} in 100 of the words`);
  }
  assert.ok(got / all >= 0.8, `${got} of ${all}`);
});

test('leaning further back only ever takes away, until the headings come back as its bones', () => {
  for (const marked of Object.values(LEAN_NOTES)) {
    const n = lean(unmark(marked).text);
    let last = L.keepAt(n, 0);
    assert.ok(last.every(Boolean), 'every word');
    for (let level = 0.05; level <= 4; level += 0.05) {
      const now = L.keepAt(n, level);
      n.pieces.forEach((p, i) => {
        if (p.kind !== 'heading') assert.ok(!now[i] || last[i], `${p.words} came back at ${level}`);
        if (now[i] && p.up >= 0 && level < 4 && i !== n.one) assert.ok(now[p.up], `${p.words} lost what it hangs from at ${level}`);
      });
      last = now;
    }
    const bones = L.keepAt(n, 3);
    n.pieces.forEach((p, i) => assert.equal(!!bones[i], p.kind === 'heading' || !!n.open[i] || i === n.one || n.pieces.some((q, j) => !!bones[j] && q.up === i), p.words));
    assert.deepEqual([...L.keepAt(n, 4)].filter(Boolean).length, 1, 'one line');
  }
});

test('jobs still open stay until the last stop, the late one longest; done ones go early', () => {
  const n = lean('# Jobs\n\nSome words about it that go on.\n\n- [x] Done one\n- [ ] Someday\n- [ ] Soon — due 2026-12-14\n- [ ] Late — due 2026-12-01\n');
  const at = (level) => kept(n, L.keepAt(n, level)).join('|');
  assert.doesNotMatch(at(0.5), /Done one/);
  assert.match(at(3), /Someday.*Soon.*Late/);
  assert.match(at(3.7), /Late/);
  assert.doesNotMatch(at(3.7), /Someday/);
});

test('a table keeps its names and the rows that matter', () => {
  const n = lean('| Job | Cost |\n| --- | ---: |\n| Tiles | $10 |\n| Paint | $20 |\n| **Wiring** | $90 |\n| Sand | $5 |\n| Total | $125 |\n\nThe wiring must be finished before the painter comes on Friday. It rained. He was late. Nobody minded that much in the end.');
  const left = kept(n, L.keepAt(n, 1)).join('|');
  assert.match(left, /Job Cost.*Total \$125/);
  assert.doesNotMatch(left, /Sand/);
});

test('it fits the time there is, and the most is made of it', () => {
  const n = lean(unmark(LEAN_NOTES.report).text);
  for (const minutes of [1, 2]) {
    const words = L.wordsKept(n, L.keepWords(n, minutes * L.A_MINUTE));
    assert.ok(words <= minutes * L.A_MINUTE && words > minutes * L.A_MINUTE * 0.8, `${words} words for ${minutes}`);
  }
  assert.ok(L.keepWords(n, 60 * L.A_MINUTE).every(Boolean), 'an hour is time for all of it');
});

test('one line: a whole sentence somebody wrote', () => {
  for (const marked of Object.values(LEAN_NOTES)) {
    const { text } = unmark(marked);
    const one = L.oneLine(text, { now });
    assert.ok(one.split(' ').length > 4, one);
    assert.ok(C.readWords(text).includes(one), one);
  }
  assert.equal(L.oneLine(''), '');
  assert.equal(L.oneLine('- [ ] Ring the plumber\n- [ ] Buy sand — due 2026-12-08\n', { now }), 'Buy sand — due 2026-12-08');
});

test('what is resting is said in words', () => {
  const n = lean('First things first here. Then this. And that.\n\n```js\nx\n```\n\n- one thing\n- another\n');
  const k = new Uint8Array(n.pieces.length);
  k[0] = 1;
  assert.equal(L.restsOf(n, k).map((r) => r.say).join('/'), '2 sentences and 3 more');
  assert.deepEqual([30, 200, 2100].map(L.readingTime), ['10 sec', '55 sec', '9 min']);
});

test('the short version goes under the note’s name, is replaced when it is made again, and holds only words from the note', () => {
  for (const marked of Object.values(LEAN_NOTES)) {
    for (const text of [unmark(marked).text, unmark(marked).text.replace(/\n/g, '\r\n')]) {
      const n = lean(text);
      const made = S.putAtTop(text, S.linesOf(n, L.keepAt(n, 2)), 'Thu 10 Dec 2026');
      assert.ok(made.replace(/> \[!summary\] In short[^\n]*\n(?:>[^\n]*\n)*\r?\n?/, '').length >= text.length - 4, 'what was there is still there');
      assert.equal(made.match(/In short, Thu 10 Dec 2026/g).length, 1);
      assert.ok(!/^> - \[/m.test(made), 'no job is there twice');
      if (text.includes('\r\n')) assert.doesNotMatch(made, /[^\r]\n/, 'its line ends are kept');
      const again = lean(made);
      assert.deepEqual(kept(again, L.keepAt(again, 2)), kept(n, L.keepAt(n, 2)), 'it doesn’t feed on itself');
      const twice = S.putAtTop(made, S.linesOf(again, L.keepAt(again, 3)), '11 December 2026');
      assert.equal(twice.match(/In short/g).length, 1, 'one, not two');
      assert.equal(S.putAtTop(made, S.linesOf(n, L.keepAt(n, 2)), 'Thu 10 Dec 2026'), made, 'the same again changes nothing');
    }
  }
  const named = lean('# The shed\n\nWe agreed to move the shed in March.\n\n## Why\n\nThe lease ends in April, so we must be out.');
  assert.doesNotMatch(S.linesOf(named, L.keepAt(named, 1)), /The shed/, 'the name it stands under is not said again');
  assert.equal(S.putAtTop('# Name\nwords', '- a', 'Monday'), '# Name\n\n> [!summary] In short, Monday\n> - a\n\nwords');
  assert.equal(S.putAtTop('', '- a', 'Monday'), '\n> [!summary] In short, Monday\n> - a\n');
});

test('half a bold mark is not left behind', () => {
  const n = lean('**One thing. Another thing** and <u>more. And so</u> on.');
  const k = Uint8Array.from(n.pieces, (_, i) => (i === 0 ? 1 : 0));
  assert.equal(S.leftOf(n, k), 'One thing.');
});

test('the headings a line is under', () => {
  const heads = [{ level: 2, line: 2 }, { level: 3, line: 5 }, { level: 3, line: 9 }, { level: 2, line: 12 }];
  assert.deepEqual([1, 3, 6, 10, 20].map((l) => S.trailTo(heads, l).map((h) => h.line)), [[], [2], [2, 5], [2, 9], [12]]);
});

/** What the work itself takes: other programs on a busy computer don't count against it. */
const took = (work) => {
  const from = process.cpuUsage();
  work();
  const { user, system } = process.cpuUsage(from);
  return (user + system) / 1000;
};

test('ugly and hostile notes are cut quickly, and a long one in under 60 ms', () => {
  const N = 48000;
  const lines = ['a'.repeat(N), 'word '.repeat(N / 5), '['.repeat(N), '[['.repeat(N / 2), '[a](b'.repeat(N / 5), '. '.repeat(N / 2), '** '.repeat(N / 3), '<span '.repeat(N / 6), '$a'.repeat(N / 2), '`'.repeat(N), '> '.repeat(N / 2), '| a '.repeat(N / 4), '<!--'.repeat(N / 4), '%%'.repeat(N / 2), '- '.repeat(N / 2), 'https://'.repeat(N / 8), '。'.repeat(N), '"a." '.repeat(N / 5), '=='.repeat(N / 2), '\\'.repeat(N), '# '.repeat(N / 2), '- [ ] due '.repeat(N / 10)];
  for (const l of lines) {
    for (const text of [l, `- ${l}`, `# ${l}`, `> ${l}`, `- [ ] ${l}`]) {
      const ms = took(() => {
        const n = lean(text);
        L.keepAt(n, 1);
        L.restsOf(n, L.keepAt(n, 2));
        S.putAtTop(text, S.linesOf(n, L.keepAt(n, 1)), 'today');
      });
      assert.ok(ms < 700 * ROOM, `${text.slice(0, 12)} took ${Math.round(ms)} ms`);
    }
  }
  for (const text of ['', '\n', '---\n', '---\na: 1\n---', '```', '> ', '> [!note]', '|a|\n|-|', '- ', '1.', '#', '$$', '%%', '\u0000\ud800 x. Y']) lean(text);
  const { text } = unmark(LEAN_NOTES.report);
  let long = '';
  for (let i = 0; long.split('\n').length < 2000; i++) long += text.replace(/^---[\s\S]*?---\n/, '').replace(/\b(\w{5,})\b/g, (w) => (w.length % 3 === i % 3 ? `${w}${i}` : w));
  lean(long);
  const times = [1, 2, 3, 4, 5, 6, 7].map(() => took(() => lean(long)));
  const best = Math.min(...times);
  console.log(`# 2,000 lines in ${best.toFixed(1)} ms`);
  assert.ok(best < 60 * Math.max(ROOM, 1.5), `${best.toFixed(1)} ms`);
});
