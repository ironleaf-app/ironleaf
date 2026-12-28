// A note as a Word file (9.0): real headings, lists, tables and page numbers, and nothing that stops Word opening it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import JSZip from 'jszip';
import { load } from './desk-load.mjs';

const W = await load('src/main/word-file.ts');
const S = await load('src/shared/word-file.ts');
const P = await load('src/shared/paper.ts');
const DOT = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const heads = Object.fromEntries(['title', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'].map((k) => [k, { font: 'Georgia', size: 22, color: '101010' }]));
const file = (blocks, paper = {}) => ({ title: 'Winter menu', date: '27 December 2026', paper: { ...P.plainPaper('a4'), ...paper }, font: 'Cambria', mono: 'Consolas', size: 17, ink: '1b1d23', rule: 'd0ccc0', accent: '235b45', lead: 1.36, heads, blocks });
const parts = async (f) => {
  const zip = await JSZip.loadAsync(await W.wordFile(f));
  const out = {};
  for (const n of Object.keys(zip.files)) if (/\.xml$/.test(n)) out[n.replace(/^word\//, '')] = await zip.file(n).async('string');
  return out;
};

test('words carry their looks, and a control character never reaches the file', async () => {
  const x = await parts(file([{ kind: 'p', style: 'h2', runs: [{ text: 'What changes' }] }, { kind: 'p', align: 'center', runs: [{ text: 'not yet\u0001 signed', color: 'b3261e', fill: 'f5e08a', bold: true, under: true, size: 20 }, { br: true }, { text: 'off & <away>' }] }]));
  const d = x['document.xml'];
  assert.match(d, /<w:pStyle w:val="Heading2"\/>/);
  assert.match(d, /not yet signed/);
  for (const has of ['w:val="B3261E"', 'w:fill="F5E08A"', '<w:b/>', '<w:u w:val="single"', '<w:sz w:val="30"/>', '<w:jc w:val="center"/>', '<w:br/>', 'off &amp; &lt;away&gt;']) assert.ok(d.includes(has), has);
});
test('each numbered list counts from its own first number, and a tick-box is not a bullet', async () => {
  const li = (id, from, text, more = {}) => ({ kind: 'p', runs: [{ text }], list: { id, level: 0, ordered: true, from }, ...more });
  const x = await parts(file([li(1, 1, 'one'), li(1, 1, 'two'), li(2, 4, 'four'), { kind: 'p', runs: [{ text: 'done' }], tick: 'done', list: { id: 3, level: 0, ordered: false, from: 1 } }]));
  assert.equal([...x['document.xml'].matchAll(/<w:numId w:val="(\d+)"\/>/g)].map((m) => m[1]).filter((v, i, a) => a.indexOf(v) === i).length, 2);
  assert.match(x['numbering.xml'], /<w:start w:val="4"\/>/);
  assert.match(x['document.xml'], /\u2612/);
  assert.equal([...x['document.xml'].matchAll(/<w:numPr>/g)].length, 3);
});
test('a table keeps its widths, colours and headings on every page', async () => {
  const cell = (text, more = {}) => ({ blocks: [{ kind: 'p', runs: [{ text }] }], ...more });
  const d = (await parts(file([{ kind: 'table', widths: [300, 100], rows: [{ head: true, cells: [cell('Dish'), cell('Price')] }, { head: false, cells: [cell('Soup', { fill: 'dcead6' })] }] }])))['document.xml'];
  assert.match(d, /<w:gridCol w:w="4500"\/><w:gridCol w:w="1500"\/>/);
  assert.match(d, /<w:tblHeader\/>/);
  assert.match(d, /w:fill="DCEAD6"/);
  assert.equal([...d.matchAll(/<w:tc>/g)].length, 4, 'a short row is filled out');
});
test('the paper, its margins, and page numbers Word counts itself', async () => {
  const x = await parts(file([{ kind: 'p', runs: [{ text: 'x' }], fresh: true }], { sideways: true, bottom: ['', 'Page {page} of {pages}', '{title}'], plainFirst: true }));
  assert.match(x['document.xml'], /<w:pgSz w:w="16845" w:h="11910" w:orient="landscape"\/>/);
  assert.match(x['document.xml'], /<w:titlePg\/>/);
  assert.match(x['document.xml'], /<w:pageBreakBefore\/>/);
  const foot = Object.entries(x).filter(([k]) => /^footer/.test(k)).map(([, v]) => v).join('');
  assert.ok(/PAGE/.test(foot) && /NUMPAGES/.test(foot) && /Winter menu/.test(foot));
});
test('pictures come as their own bytes; anything else is only its words, and no address is fetched', async () => {
  const x = await parts(file([{ kind: 'p', runs: [{ picture: { data: `data:image/png;base64,${DOT}`, w: 4000, h: 2000, alt: 'A dot' } }, { picture: { data: 'https://example.com/x.png', w: 10, h: 10, alt: 'Far away' } }, { text: 'here', link: 'https://example.com' }, { text: 'no', link: 'file:///etc/passwd' }] }]));
  const d = x['document.xml'];
  assert.match(d, /\[Far away\]/);
  const [, wide] = /<wp:extent cx="(\d+)"/.exec(d);
  assert.ok(Number(wide) <= 606 * 9525 + 9525, 'no wider than the words');
  assert.equal([...d.matchAll(/<w:hyperlink /g)].length, 1);
});
test('fonts only Ironleaf has become the nearest one Word has', () => {
  assert.deepEqual(["'Source Serif', Georgia, serif", "'Besley', Rockwell", '"Comic Sans MS"', 'Georgia', 'bad<font>'].map(S.fontForWord), ['Cambria', 'Georgia', 'Comic Sans MS', 'Georgia', 'Calibri']);
  assert.ok(!W.isWordFile({ blocks: [] }) && !W.isWordFile(null) && W.isWordFile(file([])));
});
