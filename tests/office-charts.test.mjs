// node --test tests/office-charts.test.mjs — a chart inside a Word, Excel or PowerPoint file is drawn from the figures the
// file keeps with it, in its own colours, where it stands on the page, and a broken one never stops the file from opening.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import JSZip from 'jszip';
import { load } from './desk-load.mjs';

const { officePreview } = await load('src/main/office-preview.ts');
const NS = 'xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const rels = (...all) => `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${all.map(([id, type, to]) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${to}"/>`).join('')}</Relationships>`;
const cache = (kind, all) => `<c:${kind}Ref><c:f>x</c:f><c:${kind}Cache><c:ptCount val="${all.length}"/>${all.map((v, i) => (v === null ? '' : `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`)).join('')}</c:${kind}Cache></c:${kind}Ref>`;
const ser = (name, cats, vals, more = '') => `<c:ser><c:tx>${cache('str', [name])}</c:tx>${more}<c:cat>${cache('str', cats)}</c:cat><c:val>${cache('num', vals)}</c:val></c:ser>`;
const says = '<c:dLbls><c:showVal val="1"/></c:dLbls>';
const axes = '<c:catAx><c:axId val="1"/><c:delete val="0"/></c:catAx><c:valAx><c:axId val="2"/><c:majorGridlines/><c:delete val="0"/></c:valAx>';
const space = (plot, more = '') => `<?xml version="1.0"?><c:chartSpace ${NS}><c:chart>${more}<c:plotArea>${plot}</c:plotArea></c:chart></c:chartSpace>`;
const bars = (kind = 'col', group = 'clustered', body = '') => `<c:barChart><c:barDir val="${kind}"/><c:grouping val="${group}"/>${body}<c:axId val="1"/><c:axId val="2"/></c:barChart>${axes}`;
const ink = (v) => `<c:spPr><a:solidFill><a:srgbClr val="${v}"/></a:solidFill></c:spPr>`;
const SHOPS = ['Harbour Street', 'Mill Lane', 'The arcade'];

async function word(chart) {
  const z = new JSZip();
  z.file('word/document.xml', `<w:document xmlns:w="w" xmlns:wp="wp" ${NS}><w:body><w:p><w:r><w:t>Before</w:t></w:r></w:p><w:p><w:r><w:drawing><wp:inline><wp:extent cx="5080000" cy="2540000"/><wp:docPr id="1" name="Chart"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart r:id="r1"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p></w:body></w:document>`);
  z.file('word/_rels/document.xml.rels', rels(['r1', 'chart', 'charts/chart1.xml']));
  if (chart !== null) z.file('word/charts/chart1.xml', chart);
  const d = await officePreview(await z.generateAsync({ type: 'nodebuffer' }), 'docx');
  const bits = d.sections[0].blocks.flatMap((b) => b.bits);
  const pic = bits.find((b) => b.pic);
  const svg = pic && Buffer.from(d.pics[pic.pic].bytes).toString();
  if (svg) assert.doesNotMatch(svg, /NaN|Infinity|undefined|<script|<[^>]*onload/, svg.slice(0, 400));
  return { d, bits, pic, svg };
}
const texts = (svg) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);

test('a chart in a Word file is drawn at its size, in its colour, with its names and figures', async () => {
  const { pic, svg, d } = await word(space(bars('bar', 'clustered', ser('Kilos', SHOPS, [14, 9, 6], ink('2F6F62') + says))));
  assert.deepEqual([pic.w, pic.h], [400, 200]);
  assert.equal(d.pics[pic.pic].type, 'image/svg+xml');
  assert.equal([...svg.matchAll(/<rect [^>]*fill="#2f6f62"/g)].length, 3);
  for (const t of [...SHOPS, '14', '9', '6']) assert.ok(texts(svg).includes(t), t);
  assert.equal(pic.alt, 'A chart. Kilos: Harbour Street 14, Mill Lane 9, The arcade 6', 'what it says is there for someone who can’t see it');
});

test('bars stand from nought, as long as their figures, and go under it when they are less', async () => {
  const { svg } = await word(space(bars('col', 'clustered', ser('Change', SHOPS, [10, -5, null], ink('112233')))));
  const b = [...svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="#112233"/g)].map((m) => m.slice(1).map(Number));
  assert.equal(b.length, 2, 'a gap is a gap');
  assert.ok(Math.abs(b[0][3] / b[1][3] - 2) < 0.02, 'twice the figure is twice as long');
  assert.ok(Math.abs(b[0][1] + b[0][3] - b[1][1]) < 0.05, 'they meet at nought');
});

test('bars one on another add up, and parts of a whole fill the page', async () => {
  const both = ser('A', SHOPS, [1, 2, 3], ink('aa0000')) + ser('B', SHOPS, [3, 2, 1], ink('00aa00'));
  const each = async (group) => { const { svg } = await word(space(bars('col', group, both))); const of = (c) => [...svg.matchAll(new RegExp(`<rect x="([\\d.]+)" y="([\\d.]+)" width="[\\d.]+" height="([\\d.]+)" fill="${c}"`, 'g'))].map((m) => m.slice(1).map(Number)); return [of('#aa0000'), of('#00aa00'), texts(svg)]; };
  const [a, b] = await each('stacked');
  for (const i of [0, 1, 2]) (assert.equal(a[i][0], b[i][0]), assert.ok(Math.abs(b[i][1] + b[i][2] - a[i][1]) < 0.05, 'the second stands on the first'));
  const [, , said] = await each('percentStacked');
  assert.ok(said.includes('100%') && !said.includes('120%'), said.join(' '));
});

test('lines, areas, pies, rings and dots each have a drawing, and a legend names them', async () => {
  const legend = '<c:legend><c:legendPos val="b"/></c:legend>';
  const wrap = (plot) => `<?xml version="1.0"?><c:chartSpace ${NS}><c:chart><c:title><c:tx><c:rich><a:p><a:r><a:t>Kilos a week</a:t></a:r></a:p></c:rich></c:tx></c:title><c:plotArea>${plot}</c:plotArea>${legend}</c:chart></c:chartSpace>`;
  const two = ser('Coffee', SHOPS, [4, null, 6]) + ser('Bread', SHOPS, [2, 3, 1]);
  const ids = '<c:axId val="1"/><c:axId val="2"/>';
  for (const [plot, want] of [[`<c:lineChart>${two}${ids}</c:lineChart>${axes}`, 'Bread'], [`<c:areaChart><c:grouping val="stacked"/>${two}${ids}</c:areaChart>${axes}`, 'Bread'], [`<c:pieChart>${ser('Coffee', SHOPS, [4, 5, 6])}</c:pieChart>`, 'Mill Lane'], [`<c:doughnutChart>${ser('Coffee', SHOPS, [4, 5, 6])}<c:holeSize val="60"/></c:doughnutChart>`, 'Mill Lane'], [`<c:radarChart>${two}${ids}</c:radarChart>${axes}`, 'Coffee'], [`<c:scatterChart><c:scatterStyle val="lineMarker"/><c:ser><c:tx>${cache('str', ['Walks'])}</c:tx><c:xVal>${cache('num', [1, 2, 4])}</c:xVal><c:yVal>${cache('num', [3, 1, 2])}</c:yVal></c:ser><c:axId val="3"/><c:axId val="2"/></c:scatterChart><c:valAx><c:axId val="3"/></c:valAx><c:valAx><c:axId val="2"/></c:valAx>`, 'Walks']]) {
    const { svg } = await word(wrap(plot));
    assert.ok(svg, plot.slice(0, 20));
    assert.ok(texts(svg).includes('Kilos a week') && texts(svg).includes(want), `${plot.slice(0, 20)}: ${texts(svg).join(' ')}`);
    assert.match(svg, /<path d="M[\d.-]+ [\d.-]+[LAC]/, plot.slice(0, 20));
  }
});

test('a broken chart, an empty one or one that is not there is said in words, and the rest of the file still opens', async () => {
  for (const chart of [null, '<c:chartSpace', space(''), space(bars('col', 'clustered', ser('None', SHOPS, [null, null, null])))]) {
    const { pic, bits } = await word(chart);
    assert.ok(!pic);
    assert.equal(bits[0].text, 'Before');
    assert.match(bits.at(-1).text, /^\(A chart/);
  }
  const wild = space(bars('col', 'clustered', ser('&lt;script&gt;alert(1)&lt;/script&gt;', ['&quot; onload=&quot;x', 'b', 'c'], ['1e308', '-1e308', '5'], says)).replace('<c:delete val="0"/></c:valAx>', '<c:scaling><c:min val="9"/><c:max val="2"/></c:scaling></c:valAx>'), '<c:title/>');
  const { svg } = await word(wild.replace(/<c:cat>.*?<c:ptCount val="3"\/>/, (m) => m.replace('"3"', '"999999999"')));
  assert.ok(svg.length < 2_000_000);
});

test('in a workbook a chart stands on its cells, and the sheet goes on far enough to show the whole of it', async () => {
  const z = new JSZip();
  z.file('xl/workbook.xml', `<workbook ${NS}><sheets><sheet name="Spend" sheetId="1" r:id="r1"/><sheet name="Just a chart" sheetId="2" r:id="r2"/></sheets></workbook>`);
  z.file('xl/_rels/workbook.xml.rels', rels(['r1', 'worksheet', 'worksheets/sheet1.xml'], ['r2', 'chartsheet', 'chartsheets/sheet1.xml']));
  z.file('xl/worksheets/sheet1.xml', `<worksheet ${NS}><sheetData><row r="1"><c r="A1"><v>5</v></c></row></sheetData><drawing r:id="r1"/></worksheet>`);
  z.file('xl/chartsheets/sheet1.xml', `<chartsheet ${NS}><drawing r:id="r1"/></chartsheet>`);
  for (const [p, d] of [['worksheets', 'drawing1'], ['chartsheets', 'drawing2']]) (z.file(`xl/${p}/_rels/sheet1.xml.rels`, rels(['r1', 'drawing', `../drawings/${d}.xml`])), z.file(`xl/drawings/_rels/${d}.xml.rels`, rels(['r9', 'chart', '../charts/chart1.xml'])));
  const at = (n, c, r) => `<xdr:${n}><xdr:col>${c}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${r}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:${n}>`;
  const frame = '<xdr:graphicFrame><xdr:nvGraphicFramePr><xdr:cNvPr id="2" name="Chart 1" descr="Spend by month"/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="chart"><c:chart r:id="r9"/></a:graphicData></a:graphic></xdr:graphicFrame>';
  z.file('xl/drawings/drawing1.xml', `<xdr:wsDr ${NS}><xdr:twoCellAnchor>${at('from', 2, 3)}${at('to', 7, 18)}${frame}</xdr:twoCellAnchor></xdr:wsDr>`);
  z.file('xl/drawings/drawing2.xml', `<xdr:wsDr ${NS}><xdr:absoluteAnchor><xdr:pos x="0" y="0"/><xdr:ext cx="9144000" cy="5486400"/>${frame}</xdr:absoluteAnchor></xdr:wsDr>`);
  z.file('xl/charts/chart1.xml', space(bars('col', 'clustered', ser('Spend', SHOPS, [1, 2, 3]))));
  const d = await officePreview(await z.generateAsync({ type: 'nodebuffer' }), 'xlsx');
  const [spend, alone] = d.sheets;
  const [p] = spend.pics;
  assert.deepEqual([p.c, p.r, Math.round(p.h), p.alt], [2, 3, 225, 'Spend by month']);
  assert.ok(p.w > 200 && p.w < 300, String(p.w));
  assert.ok(spend.cols.length >= 7 && spend.rows.at(-1).r >= 17, `${spend.cols.length} columns, ${spend.rows.length} rows`);
  assert.equal(alone.name, 'Just a chart');
  assert.deepEqual([Math.round(alone.pics[0].w), Math.round(alone.pics[0].h), alone.lines], [720, 432, false]);
  assert.match(Buffer.from(d.pics[p.pic].bytes).toString(), /Harbour/);
});
