// node --test tests/sums-drawn.test.mjs — working numbers off the editor: the drawn page shows the number and never its
// note, other comments stay what they were, a graph is drawn with nothing in it that can run, copies and web pages have
// plain numbers, and the side that writes files touches only a number that is still the one that was seen.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { shared } from './sums-kit.mjs';
import { ROOM } from './room.mjs';

let S;
before(async () => {
  S = await shared('sums', 'snippet', 'markdown', 'site-publish', '../renderer/src/lib/markdownRender', '../main/parts/sums');
});

test('a drawn page shows the number and keeps its note out of sight', () => {
  const html = S.renderMarkdown('The van is **$18,500**<!-- van -->, twice is $37,000<!-- = van * 2 --> and 5 <!-- not one --> and `4<!-- code -->`.\n', { from: 'A/Van.md' });
  assert.match(html, /<strong><span class="x-sums-n" data-kind="number" data-note="van" data-from="A\/Van\.md">\$18,500<\/span><\/strong>, twice/);
  assert.match(html, /data-kind="answer" data-note="= van \* 2"[^>]*>\$37,000<\/span>/);
  assert.equal(html.match(/x-sums-n"/g).length, 2);
  assert.match(html, /4&lt;!-- code --&gt;/);
});

test('in a table, a list, a heading and a task', () => {
  const html = S.renderMarkdown('## For $640<!-- marquee -->\n\n- [ ] Pay 5<!-- five --> #x\n\n| a |\n| --- |\n| **$4**<!-- t = sum above --> |\n');
  assert.equal(html.match(/x-sums-n"/g).length, 3);
  assert.ok(!html.includes('&lt;!--'));
  assert.deepEqual(S.extractHeadings('## For $640<!-- marquee --> or less\n'), ['For $640 or less']);
});

test('nothing in a note can run, and an endless line is drawn in good time', () => {
  const bad = S.renderMarkdown('5<!-- = "><img src=x onerror=alert(1)> -->\n\n```graph\ny = "><img src=x onerror=alert(1)>\n<script>alert(1)</script> = 0\na = 1"><b>\n```\n');
  assert.ok(!/<img|<script|<b>/.test(bad), bad);
  for (const line of ['1<!-- '.repeat(8000), '1<!-- a -->'.repeat(4400), `${'9'.repeat(48000)}<!-- a -->`, `${'<!-- '.repeat(9600)}-->`]) {
    const t = performance.now();
    S.renderMarkdown(line);
    S.renderSiteBody(line);
    S.extractHeadings(`# ${line}`);
    assert.ok(performance.now() - t < 2500 * ROOM, `${line.slice(0, 14)} took ${(performance.now() - t).toFixed(0)} ms`);
  }
});

test('a graph is there without anything to press: its curves, its points and its answers', () => {
  const html = S.renderMarkdown('```graph\ny = x^2 - 4\ny = x\n```\n\n```graph\nx^2 - 5x + 6 = 0\n```\n');
  assert.equal(html.match(/<path class="x-sums-curve"/g).length, 5, 'two curves and their keys, and the one that is solved');
  assert.match(html, /x = 2 or x = 3/);
  assert.match(html, /role="img" aria-label="Graph of y = x\^2 - 4 and y = x/);
});

test('a web page has plain numbers', () => {
  const html = S.renderSiteBody('The van is **$18,500**<!-- van -->, half is $9,250<!-- = van / 2 -->.\n');
  assert.match(html, /<strong>\$18,500<\/strong>, half is \$9,250\./);
});

function side(notes) {
  const index = {
    generation: () => made,
    allMeta: () => Object.keys(notes).map((path) => ({ path })),
    content: (p) => notes[p],
    get: (p) => (p in notes ? { path: p, title: p.replace('.md', '') } : undefined),
    resolve: (t) => (`${t}.md` in notes ? `${t}.md` : null),
  };
  let made = 1;
  const on = new Map();
  const wrote = [];
  S.registerSums((channel, fn) => on.set(channel, fn), { root: () => '/made-up', index, write: async (p, text) => { wrote.push(p); notes[p] = text; made++; } });
  return { ask: (channel, ...args) => on.get(channel)(...args), wrote, touch: () => made++ };
}

test('notes that lean on one another are found, near and far, and no others', () => {
  const s = side({ 'Van.md': 'It is $5<!-- van -->', 'Budget.md': '$10<!-- both = [[Van]].van * 2 -->', 'Board.md': '$20<!-- = [[Budget]].both * 2 -->', 'Other.md': '$1<!-- one -->', 'Plain.md': 'No numbers' });
  assert.deepEqual(s.ask('sums:near', 'Van.md', []).map((x) => x.path).sort(), ['Board.md', 'Budget.md', 'Van.md']);
  assert.deepEqual(s.ask('sums:named').map((n) => n.name).sort(), ['both', 'one', 'van']);
});

test('a closed note is written once, line endings kept, and put back only where it is as it was left', async () => {
  const was = 'Half: **$10**<!-- half = [[Van]].van / 2 -->\r\nand 7<!-- days -->\r\n';
  const notes = { 'Van.md': '$20<!-- van -->', 'Budget.md': was };
  const s = side(notes);
  const r = await s.ask('sums:write', [{ path: 'Budget.md', numbers: [{ i: 0, was: { text: '$10' }, now: { text: '$15' } }] }]);
  assert.deepEqual([r.done, r.left, s.wrote], [['Budget.md'], [], ['Budget.md']]);
  assert.equal(notes['Budget.md'], was.replace('$10', '$15'));
  assert.equal((await s.ask('sums:back', r.id)).done.length, 1);
  assert.equal(notes['Budget.md'], was);

  const again = await s.ask('sums:write', [{ path: 'Budget.md', numbers: [{ i: 0, was: { text: '$10' }, now: { text: '$15' } }] }]);
  notes['Budget.md'] = notes['Budget.md'].replace('$15', '$99');
  s.touch();
  const back = await s.ask('sums:back', again.id);
  assert.equal(back.done.length, 0);
  assert.match(back.left[0].why, /changed since/);
  assert.match(notes['Budget.md'], /\$99/);
});

test('what the window sends is only ever numbers', async () => {
  const notes = { 'A.md': '$20<!-- van -->' };
  const s = side(notes);
  const sent = (text, note) => s.ask('sums:write', [{ path: 'A.md', numbers: [{ i: 0, was: { text: '$20' }, now: { text, ...(note && { note }) } }] }]);
  for (const x of ['# Gone\n', '', '$5 and more', '5<!-- x -->']) await sent(x);
  await sent('$5', 'van --> <script>');
  await s.ask('sums:write', 'nonsense');
  await s.ask('sums:write', [null, { path: 3 }, { path: 'A.md', numbers: 'x' }]);
  assert.deepEqual([notes['A.md'], s.wrote], ['$20<!-- van -->', []]);
});
