// What is copied from Word, Google Docs and web pages, as a note (9.0). The HTML is written as those programs put it on
// the clipboard: Word's lists are paragraphs with their marks spelled out, Google Docs dresses every word in a span.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'rolldown';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let work, H, N;
before(async () => {
  work = mkdtempSync(path.join(os.tmpdir(), 'nv-paste-'));
  const e = path.join(work, 'e.ts');
  writeFileSync(e, `export * as H from ${JSON.stringify(path.join(root, 'src/renderer/src/lib/htmlPaste.ts'))};\nexport * as N from ${JSON.stringify(path.join(root, 'src/shared/note-task.ts'))};\n`);
  await build({ input: e, platform: 'node', output: { file: path.join(work, 'e.mjs'), format: 'esm' }, logLevel: 'silent' });
  ({ H, N } = await import(pathToFileURL(path.join(work, 'e.mjs')).href));
});
after(() => rmSync(work, { recursive: true, force: true }));

const word = (body) => `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta name=Generator content="Microsoft Word 15"><style><!-- p.MsoNormal {font-size:11.0pt} --></style></head><body lang=EN-AU><!--StartFragment-->${body}<!--EndFragment--></body></html>`;
const item = (level, mark, words, list = 0) => `<p class=MsoListParagraph style='margin-left:${36 * level}pt;text-indent:-18.0pt;mso-list:l${list} level${level} lfo1'><![if !supportLists]><span style='font-family:Symbol'><span style='mso-list:Ignore'>${mark}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp;</span></span></span><![endif]>${words}<o:p></o:p></p>`;

test('Word: lists inside lists keep their depth, their numbers and their boxes', () => {
  const md = H.htmlToMarkdown(word(item(1, '·', 'Beans') + item(2, 'o', 'Huila') + item(3, '§', 'Washed') + item(1, '·', 'Milk') + `<p class=MsoNormal>Then:</p>` + item(1, '1.', 'Grind', 1) + item(2, 'a.', 'Fine', 1) + item(2, 'b.', 'Finer', 1) + item(1, '2.', 'Pour', 1) + item(1, '☐', 'Sweep', 2)));
  assert.equal(md, '- Beans\n    - Huila\n        - Washed\n- Milk\n\nThen:\n\n1. Grind\n    1. Fine\n    2. Finer\n2. Pour\n- [ ] Sweep');
});

test('Word on the way through Chrome: the conditional marks come as comments', () => {
  const md = H.htmlToMarkdown(word(item(1, '·', 'One').replace('<![if !supportLists]>', '<!--[if !supportLists]-->').replace('<![endif]>', '<!--[endif]-->')));
  assert.equal(md, '- One');
});

test('Word: where a line stands, its colours, sizes, underline and highlighter come with it', () => {
  const md = H.htmlToMarkdown(
    word(
      `<p class=MsoTitle>Tasting notes</p>` +
        `<p class=MsoNormal align=center style='text-align:center'>In the middle</p>` +
        `<p class=MsoNormal><span style='font-size:11.0pt'>Plain words that say how big most of it is, and </span><span style='color:#C00000'>red ones</span>, <u>under</u>, <span style='background:yellow;mso-highlight:yellow'>marked</span>, <span style='background:lime;mso-highlight:lime'>green</span> and <span style='font-size:22.0pt'>big</span>.</p>` +
        `<p class=MsoNormal><b><i>Both</i></b> <span style='color:black'>black</span> <s>gone</s> H<sub>2</sub>O</p>`,
    ),
  );
  assert.equal(
    md,
    [
      '# Tasting notes',
      '<span style="display:block;text-align:center">In the middle</span>',
      'Plain words that say how big most of it is, and <span style="color:#c00000">red ones</span>, <u>under</u>, ==marked==, <span style="background:#cfe3bd">green</span> and <span style="font-size:34px">big</span>.',
      '***Both*** black ~~gone~~ H<sub>2</sub>O',
    ].join('\n\n'),
  );
});

test('Word: a table with a merged cell, a page break and a quote', () => {
  const md = H.htmlToMarkdown(
    word(`<table class=MsoTableGrid><tr><td colspan=2><p class=MsoNormal>Both | sides</p></td></tr><tr><td><p class=MsoNormal><b>A</b></p><p class=MsoNormal>two</p></td><td><p class=MsoNormal>B</p></td></tr></table><p class=MsoNormal>After</p><span><br clear=all style='mso-special-character:line-break;page-break-before:always'></span><p class=MsoQuote>Said well.</p>`),
  );
  assert.equal(md, '| Both \\| sides |  |\n| --- | --- |\n| **A**<br>two | B |\n\nAfter\n\n<div style="page-break-after: always"></div>\n\n> Said well.');
});

test('Google Docs: the wrapper is not bold, the words that are bold are, lists nest, ticks tick', () => {
  const span = (words, css = '') => `<span style="font-size:11pt;font-family:Arial,sans-serif;color:#000000;background-color:transparent;font-weight:400;font-style:normal;text-decoration:none;${css}">${words}</span>`;
  const md = H.htmlToMarkdown(
    `<meta charset='utf-8'><b style="font-weight:normal;" id="docs-internal-guid-1f2e"><h2 dir="ltr"><span style="font-size:16pt;color:#434343;font-weight:400">Plan</span></h2><p dir="ltr" style="text-align:right">${span('Some ')}${span('bold', 'font-weight:700')}${span(' and ')}<a href="https://www.google.com/url?q=https%3A%2F%2Fexample.com%2Fa&sa=D" style="text-decoration:none">${span('a link', 'color:#1155cc;text-decoration:underline')}</a></p><ul><li aria-level="1">${span('One')}</li><ul><li aria-level="2">${span('Under one')}</li></ul><li role="checkbox" aria-checked="true">${span('Done')}</li></ul></b>`,
  );
  assert.equal(md, '## Plan\n\n<span style="display:block;text-align:right">Some **bold** and [a link](https://example.com/a)</span>\n\n- One\n    - Under one\n- [x] Done');
});

test('a web page keeps its shape and none of its paint, and nothing that runs', () => {
  const md = H.htmlToMarkdown(
    `<html><body><!--StartFragment--><h1 style="color:rgb(32,33,36);font-size:30px">Coffee</h1><p style="color:rgb(255,0,0);text-align:center">Warm <strong>and</strong> <a href="javascript:alert(1)">odd</a> <a href="https://example.com/x (1)">here</a><br>next line</p><ol start="3"><li>Three<ul><li>Inside</li></ul></li><li><p>Four</p><p>more</p></li></ol><blockquote><p>One</p><p>Two</p></blockquote><pre><code>a < b\n  c</code></pre><script>alert(1)</script><iframe src="https://x.example">no</iframe><img src=x onerror=alert(1)><hr><table><tr><td><p>Only one column</p></td></tr></table>`,
  );
  assert.equal(md, '# Coffee\n\nWarm **and** odd [here](<https://example.com/x (1)>)\nnext line\n\n3. Three\n    - Inside\n4. Four\n\nmore\n\n> One\n>\n> Two\n\n```\na < b\n  c\n```\n\n---\n\nOnly one column');
});

test('untidy HTML: tags left open, shut out of order, and plain words', () => {
  assert.equal(H.htmlToMarkdown('<ul><li>One<li>Two</ul><p>Three<p><b>Four<i>five</b></i> six'), '- One\n- Two\n\nThree\n\n**Four*five*** six');
  assert.equal(H.htmlToMarkdown('3 < 4 &amp; 5 &gt; 2&nbsp;&mdash; yes'), '3 < 4 & 5 > 2 — yes');
  assert.equal(H.htmlToMarkdown('<p>&nbsp;</p><p></p>'), '');
});

test('a tick-box said with a day and a time gets both, wherever they stand', () => {
  const ref = new Date(2026, 11, 27, 9, 0); // a Sunday
  const now = (line) => {
    const c = N.plainDateRewrite(line, ref);
    return c ? line.slice(0, c.from) + c.insert + line.slice(c.to) : line;
  };
  assert.equal(now('- [ ] Ring the plumber tomorrow at 3pm'), '- [ ] Ring the plumber 📅 2026-12-28 15:00');
  assert.equal(now('- [ ] Ring the plumber at 3pm tomorrow'), '- [ ] Ring the plumber 📅 2026-12-28 15:00');
  assert.equal(now('- [ ] Ring the plumber tomorrow at 3'), '- [ ] Ring the plumber 📅 2026-12-28 15:00');
  assert.equal(now('- [ ] Ring the plumber tomorrow morning at 9.30am about the tap ^tap'), '- [ ] Ring the plumber about the tap 📅 2026-12-28 09:30 ^tap');
  assert.equal(now('- [ ] Tuesday 10:15 dentist, bring the form — Priya'), '- [ ] dentist, bring the form — Priya 📅 2026-12-29 10:15');
  assert.equal(now('- [ ] Lunch with Sam on 4 January at noon.'), '- [ ] Lunch with Sam 📅 2027-01-04 12:00');
  assert.equal(now('- [ ] Post it by Friday'), '- [ ] Post it 📅 2027-01-01');
  for (const same of ['- [ ] Set the alarm for 3pm', '- [ ] Watch the 3:10 to Yuma', '- [ ] Order 12 at 3 each', '- [x] Rang them tomorrow at 3pm', '- [ ] Ring 📅 2026-12-28 15:00', 'Ring the plumber tomorrow at 3pm']) assert.equal(now(same), same);
  const c = N.taskChips('- [ ] Ring the plumber tomorrow at 3pm', ref);
  assert.deepEqual([c.words, c.owner, c.due, c.time, c.dueWords], ['Ring the plumber', null, '2026-12-28', '15:00', 'Tomorrow at 3 pm']);
});
