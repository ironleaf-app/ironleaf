// node --test tests/office-read.test.mjs — a Word, Excel or PowerPoint file read as it is laid out, for the pages that
// show one: its paper, looks, tables, slides and figures, and never a mark of ours in its words.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import JSZip from 'jszip';
import { load } from './desk-load.mjs';
import { book, deck, folder, letter } from './made-files.mjs';

const { officePreview } = await load('src/main/office-preview.ts');
const F = await load('src/main/office/figures.ts');
const { emfToSvg } = await load('src/main/office/emf.ts');
const { docxToMarkdown } = await load('src/main/word-import.ts');
const N = await load('src/renderer/src/lib/fileNames.ts');
const said = (blocks) => blocks.map((b) => (b.kind === 'p' ? b.bits.map((x) => x.text ?? (x.tab ? '\t' : '')).join('') : b.rows.map((r) => r.cells.map((c) => said(c.blocks)).join('|')).join('/'))).join('\n');

test('a Word file: its paper, headings, bullets, colours, table and page numbers', async () => {
  const d = await officePreview(await letter(3), 'docx');
  assert.equal(d.kind, 'word');
  const [s] = d.sections;
  assert.ok(s.paper.w > 500 && s.paper.h > s.paper.w && s.paper.left > 20, JSON.stringify(s.paper));
  assert.match(said(s.head), /Harbour Bakery/);
  assert.ok(s.foot.flatMap((p) => p.bits).some((b) => b.count === 'pages'), 'how many pages is counted, not printed');
  const p = s.blocks.filter((b) => b.kind === 'p');
  assert.equal(p[0].level, 1);
  assert.equal(p[1].marker.text, '•');
  assert.ok(p[1].bits[0].look.bold && !p[1].bits[1].look?.bold, 'bold is a look, never stars');
  assert.equal(p[2].align, 'center');
  assert.deepEqual([p[2].bits[0].look.colour.toLowerCase(), p[2].bits[0].look.size], ['#b3261e', 14]);
  const t = s.blocks.find((b) => b.kind === 't');
  assert.equal(said([t]), 'What|When/Floor|Tuesday');
  assert.ok(t.rows[0].head, 'its heading row comes again on the next page');
  assert.ok(!JSON.stringify(d.sections).includes('**'));
});

test('a deck: each slide with its ground, words, shapes and what to say', async () => {
  const d = await officePreview(await deck(3), 'pptx');
  assert.deepEqual([d.kind, Math.round(d.w), Math.round(d.h), d.slides.length], ['slides', 960, 540, 3]);
  assert.equal(d.slides[0].fill.toLowerCase(), '#14213d');
  const words = d.slides[0].items.find((i) => i.words && said(i.words.paras).includes('A second shop'));
  assert.deepEqual([Math.round(words.x), words.words.paras[0].bits[0].look.size, words.words.paras[0].bits[0].look.colour.toLowerCase()], [72, 40, '#ffffff']);
  assert.ok(d.slides[1].items.some((i) => i.fill?.toLowerCase() === '#e09f3e' && i.shape?.kind === 'rect'));
  assert.match(d.slides[2].notes, /Say this about part 3/);
});

test('a workbook: every figure as Excel writes it, merged cells, colours and the frozen row', async () => {
  const d = await officePreview(await book(), 'xlsx');
  assert.deepEqual([d.kind, d.sheets.map((s) => s.name), d.sheets[0].frozen], ['sheets', ['Costs', 'Later'], 1]);
  const at = (r, c) => d.sheets[0].rows.find((x) => x.r === r)?.cells.find((x) => x.c === c);
  const [first] = d.sheets[0].rows.map((r) => r.r);
  assert.deepEqual([1, 2, 3].map((c) => at(first + 1, c + (at(first, 0) ? 0 : 1)).text), ['$18,400.50', '6 Feb 2027', '62%']);
  const loss = d.sheets[0].rows.flatMap((r) => r.cells).find((c) => c.text === '-$2,300.00');
  assert.ok(loss?.colour, 'a loss in its red');
  assert.equal(d.sheets[0].rows.flatMap((r) => r.cells).find((c) => c.text.startsWith('Paid')).across, 3);
  assert.equal(d.looks[d.sheets[0].rows.flatMap((r) => r.cells).find((c) => c.text === 'Ovens').s].fill.toLowerCase(), '#dcead6');
});

test('figures in the forms people give them', () => {
  const said = (n, form) => F.figured(n, form).text ?? F.figured(n, form);
  for (const [n, form, want] of [[1234.5, '#,##0.00', '1,234.50'], [0.256, '0.0%', '25.6%'], [5, '# "days"', '5 days'], [46059, 'dd/mm/yyyy', '06/02/2026'], [0.5, 'h:mm AM/PM', '12:00 PM'], [-3, '0;(0)', '(3)'], [1500000, '0.0,,"m"', '1.5m']]) assert.equal(said(n, form), want, form);
});

test('a compressed folder says what is in it, and a broken file says so plainly', async () => {
  const d = await officePreview(await folder(), 'zip');
  assert.deepEqual([d.kind, d.files.map((f) => f.name).sort()], ['zip', ['plans/floor.txt', 'readme.txt']]);
  await assert.rejects(async () => officePreview(Buffer.from('not a file at all'), 'docx'));
  const z = new JSZip();
  z.file('hello.txt', 'x');
  await assert.rejects(async () => officePreview(await z.generateAsync({ type: 'nodebuffer' }), 'docx'));
});

test('a drawn logo is drawn; one that holds writing is left alone, and a cut one never throws', () => {
  const rec = (type, ...ints) => { const b = Buffer.alloc(8 + ints.length * 4); b.writeUInt32LE(type, 0); b.writeUInt32LE(b.length, 4); ints.forEach((v, i) => b.writeInt32LE(v, 8 + i * 4)); return b; };
  const head = Buffer.alloc(88);
  [[0, 1], [4, 88], [32, 2540], [36, 1270], [40, 0x464d4520], [72, 1000], [76, 500], [80, 254], [84, 127]].forEach(([at, v]) => head.writeUInt32LE(v, at));
  const logo = Buffer.concat([head, rec(39, 1, 0, 0x2e10c8, 0), rec(37, 1), rec(43, 10, 10, 60, 40), rec(14, 0, 0, 20)]);
  const svg = emfToSvg(logo);
  assert.match(svg, /viewBox="0 0 100\.00 50\.00"/);
  assert.match(svg, /fill="#c8102e"/);
  assert.equal(emfToSvg(Buffer.concat([head, rec(84, 0, 0, 0, 0), rec(14)])), undefined);
  assert.doesNotThrow(() => emfToSvg(logo.subarray(0, 100)));
  assert.equal(emfToSvg(Buffer.from('x')), undefined);
});

test('a Word file made a note keeps the space after a bold name outside its marks, and one word is one word', async () => {
  const doc = await JSZip.loadAsync(await letter(0));
  const xml = await doc.file('word/document.xml').async('string');
  const run = (t, b) => `<w:r>${b ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${t}</w:t></w:r>`;
  doc.file('word/document.xml', xml.replace(/<w:body>[\s\S]*?(?=<w:sectPr)/, `<w:body><w:p>${run('Ov', 1)}${run('ens: ', 1)}${run('two')}${run(' ', 1)}${run('new')}</w:p>`));
  const got = await docxToMarkdown(await doc.generateAsync({ type: 'nodebuffer' }), 'Files');
  assert.match(got.text ?? got.markdown ?? JSON.stringify(got), /\*\*Ovens:\*\* two new/);
});

test('a file’s name as it is read', () => {
  assert.equal(N.saidName('Second_Shop_Update_v2.docx'), 'Second Shop Update v2');
  assert.equal(N.saidName('Costs_2027-02-06.xlsx'), 'Costs 6 Feb 2027');
  assert.equal(N.saidName('2027-02-06.png'), '6 Feb 2027');
  assert.equal(N.breakable('Second_Shop_Update'), 'Second Shop Update');
  assert.equal(N.breakable('floor-plan.final'), 'floor-\u200bplan.\u200bfinal');
});
