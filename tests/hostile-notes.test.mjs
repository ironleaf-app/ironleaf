// node --test tests/hostile-notes.test.mjs — a note somebody else wrote (shared, synced, imported or pasted) can hold
// anything. None of it may stop the app: every reader of a note gets lines built to be slow, and each must be done in a
// moment (9.0's safety check: 32 KB of open <u> tags once held the app for six seconds, each time it started).
import assert from 'node:assert/strict';
import test from 'node:test';
import { load } from './desk-load.mjs';

const X = await load('src/shared/text-style.ts');
const G = await load('src/shared/given-parts.ts');
const T = await load('src/shared/table-edit.ts');
const P = await load('src/shared/page-parts.ts');
const S = await load('src/shared/share.ts');
const B = await load('src/shared/buttons.ts');
const { htmlToMarkdown } = await load('src/renderer/src/lib/htmlPaste.ts');
const { VaultIndex } = await load('src/main/indexer.ts');

const SIZE = 48_000;
const fill = (s) => s.repeat(Math.ceil(SIZE / s.length)).slice(0, SIZE);
const LINES = {
  'open underlines': fill('<u>'),
  'open and one shut': fill('<u>') + '</u>',
  'underlines inside underlines': '<u>'.repeat(6000) + 'x' + '</u>'.repeat(6000),
  'open colours': fill('<span style="color:#ff0000">'),
  'colours inside colours': '<span style="color:red">'.repeat(1200) + 'x' + '</span>'.repeat(1200),
  'tags crossed over': fill('<u><span style="color:red"></u></span>'),
  'small tags open': fill('<sub>'),
  'small tags open, one shut': fill('<kbd>') + '</kbd>',
  'highlights open': fill('<mark class="nv-green">'),
  'spans of no kind': fill('<span x'),
  'shut only': fill('</u></span>'),
  'words short and coloured': fill('<u>a</u> <span style="color:red">b</span> '),
  'ticks of code': fill('` `` ``` '),
  'a table line of spaces': `<!-- table:${' '.repeat(SIZE)}x`,
  'a table line that never ends': fill('<!-- table: '),
  'spaces then a name': `<span style="background-color:#ff0">x</span>${' '.repeat(SIZE)}^`,
  spaces: `x${' '.repeat(SIZE)}x`,
  'quote bars': fill('> '),
  stars: fill('*a_'),
  brackets: fill('['),
  'links left open': fill('[a]('),
  'pictures left open': fill('![['),
  bars: fill('|'),
  dollars: fill('$a '),
};
/** What it is done in, in thousandths of a second; the second go is the one counted when the first was slow to warm. */
const took = (fn) => {
  let best = Infinity;
  for (let i = 0; i < 2 && best > 400; i++) {
    const at = performance.now();
    fn();
    best = Math.min(best, performance.now() - at);
  }
  return best;
};
const within = (name, ms, fn) => {
  const t = took(fn);
  assert.ok(t < ms, `${name} took ${Math.round(t)} ms`);
};

for (const [name, line] of Object.entries(LINES))
  test(`${name}: read, indexed, searched and copied in a moment`, () => {
    const note = `# A note\n\n${line}\n\nAfter.\n`;
    within('the index', 1500, () => new VaultIndex().set('a.md', note, 1, note.length));
    within('its words', 1000, () => G.saidIn(note));
    within('without looks', 1000, () => X.unstyled(line));
    within('as HTML', 1000, () => X.stylesToHtml(line.replace(/</g, '&lt;').replace(/>/g, '&gt;')));
    within('the look at a place', 1000, () => X.lookAt(line, 10, 20));
    within('for paper', 1000, () => G.forPaper(note));
    within('a contents list', 1000, () => P.contentsOf(note));
    within('a table', 1000, () => T.readGrid(line));
    within('a shared copy', 1500, () => S.shareHtml('A note', note, { url: () => '', embed: () => null, resolve: (x) => x }));
  });

test('looks are the same looks, whichever way they are asked for', () => {
  const s = 'a <u>b <span style="color:#ff0000">c <u>d</u></span> e</u> `<u>` <u>f';
  const u = X.styleAt(s, 2);
  assert.equal(s.slice(u.innerFrom, u.innerTo), 'b <span style="color:#ff0000">c <u>d</u></span> e');
  const c = X.styleAt(s, s.indexOf('<span'));
  assert.deepEqual([c.style, s.slice(c.innerFrom, c.innerTo)], [{ color: '#ff0000' }, 'c <u>d</u>']);
  assert.equal(X.styleAt(s, s.indexOf('`') + 1), null, 'one in code is only words');
  assert.equal(X.styleAt(s, s.lastIndexOf('<u>')), null, 'and one never shut');
  assert.equal(X.styleAt(s, 2, 20), null, 'and one shut past where the words end');
  assert.equal(X.styleAt('<u>a\nb</u>', 0), null, 'never past its line');
  assert.equal(X.unstyled(s), 'a b c d e `<u>` <u>f');
  assert.deepEqual(X.smallAt('x <mark class="nv-green">a</mark>', 2), { tag: 'mark', fill: 'green', innerFrom: 25, innerTo: 26, to: 33 });
  assert.equal(X.smallAt('<sub>a\nb</sub>', 0), null);
  assert.equal(X.stylesToHtml('&lt;u&gt;a &lt;kbd&gt;b&lt;/kbd&gt;&lt;/u&gt; &lt;u&gt;c'), '<u>a <kbd>b</kbd></u> &lt;u&gt;c');
});

test('tables in tables paste in a moment, and a table of a million cells is not made', () => {
  const nest = (n, one = '') => `<table><tr><td>`.repeat(n) + 'x' + `</td>${one}</tr></table>`.repeat(n);
  within('one column, 60 deep', 1500, () => assert.match(htmlToMarkdown(nest(60)), /x/));
  within('two columns, 14 deep', 1500, () => assert.match(htmlToMarkdown(nest(14, '<td>y</td>')), /x/));
  within('cells over thousands', 3000, () => htmlToMarkdown(`<table>${'<tr><td rowspan="60000" colspan="60">a</td></tr>'.repeat(2000)}</table>`));
  assert.equal(htmlToMarkdown('<table><tr><td rowspan="2">a</td><td>b</td></tr><tr><td>c</td></tr></table>').trim().split('\n').length, 3);
});

test('a link out of a pasted page goes to a page or an address, never to something that runs', () => {
  const a = (href) => htmlToMarkdown(`<p><a href="${href}">click</a></p>`).trim();
  assert.equal(a('https://www.google.com/url?q=javascript%3Aalert(1)&amp;sa=D'), 'click');
  assert.equal(a('https://www.google.com/url?q=file%3A%2F%2Fhost%2Fx'), 'click');
  assert.equal(a('https://www.google.com/url?q=https%3A%2F%2Fexample.com%2Fa%0Ab'), 'click');
  assert.equal(a('https://www.google.com/url?q=https%3A%2F%2Fexample.com%2Fa&amp;sa=D'), '[click](https://example.com/a)');
});

test('what is hidden in a note stays hidden in a copy of it', () => {
  assert.equal(G.keepParts('<!-- table: my private remark: do not send -->').trim(), '');
  assert.equal(G.keepParts('<!-- table: widths 30 70; total 2; secret 12 -->'), '<!-- table: widths 30 70; total 2 -->');
  const html = S.shareHtml('A', '[x](https://e.test/%3Cspan%20style=%22color:red%22%3Ey%3C/span%3E) and <span style="color:red">red</span>', { url: () => '', embed: () => null, resolve: (x) => x });
  assert.match(html, /<a href="https:\/\/e\.test\/&lt;span style=&quot;color:red&quot;&gt;y&lt;\/span&gt;">x<\/a>/);
  assert.match(html, /<span style="color:\s?red">red<\/span>/);
});

test('a button says which command it runs', () => {
  const b = B.parseButtons('label: Tidy up\nrun: note.delete')[0];
  assert.match(B.buttonWords(b), /note\.delete/);
  assert.match(B.buttonWords(b, () => 'Delete the note'), /Runs “Delete the note”/);
});
