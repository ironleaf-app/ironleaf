// SPDX-License-Identifier: AGPL-3.0-or-later
// A design as a workbook somebody can work in. The first sheet says what it is about: the title, the numbers that matter,
// the charts, and a linked list of what follows. Then every table has a sheet of its own as a real table: numbers that are
// numbers in the format they were written in, days that are days, totals that are formulas, states that keep their colour
// when they are changed and are picked from a list, a head that stays in sight and says itself again on every printed page.
// Charts are the workbook's own and read the cells beside them, so a changed number changes the chart.
//
// ExcelJS writes the cells; it has no charts, so those are written here into the package it makes.

import ExcelJS from 'exceljs/dist/exceljs.min.js';
import type { Borders, Fill, Font, Worksheet } from 'exceljs';
import JSZip from 'jszip';
import { mix, type Skin } from '../../shared/figure/skin';
import { amount, stateOf } from '../../shared/figure/text';
import type { FigureSpec } from '../../shared/figure/spec';
import { dressed, kindOf, planOf, styleOf, type MakeExtra, type Recipe, type Story, type TableBlock } from '../../shared/press';
import { dayIn, wordsOf, type Run } from '../../shared/press/story';
import { colLetter, hf, linkTo, MAX_CELL, planTotal, readValue, sheetName, sheetRef, shownLike, TOTAL_ROW, uniqueName, type CellValue } from './cells';
import { sizeOf } from './docx';
import { faceName, type OfficeExtra } from './pptx';

export interface BookIn {
  story: Story;
  recipe: Recipe;
  extra?: MakeExtra;
}

const argb = (c: string) => ({ argb: `FF${c.replace('#', '').toUpperCase()}` });
const solid = (c: string): Fill => ({ type: 'pattern', pattern: 'solid', fgColor: argb(c) });
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');

// ── Charts, written by hand ──────────────────────────────────────────────────────────────────────────────────────────

interface Reach {
  /** The sheet the numbers are on, its label column and its number columns, first row to last. */
  sheet: string;
  label: number;
  cols: { c: number; name: string }[];
  from: number;
  to: number;
  head: number;
  cats: string[];
  /** The labels are days: their numbers, and how a day is written. */
  days?: { at: number[]; fmt: string };
  values: (number | null)[][];
  fmt: string;
}
interface ChartAt {
  kind: 'bars' | 'columns' | 'stacked' | 'line' | 'area' | 'share';
  title: string;
  reach: Reach;
  mark?: string[];
  /** Zero-based column and row of its corners. */
  at: { c0: number; r0: number; c1: number; r1: number };
  /** Stops short of its last column, so two side by side do not touch. */
  short?: boolean;
}

function chartXml(ch: ChartAt, skin: Skin, face: string, head: string): string {
  const { reach: r } = ch;
  const hex = (c: string) => c.replace('#', '').toUpperCase();
  const fill = (c: string) => `<a:solidFill><a:srgbClr val="${hex(c)}"/></a:solidFill>`;
  const text = (size: number, color: string, bold = false, font = face) => `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${size * 100}" b="${bold ? 1 : 0}">${fill(color)}<a:latin typeface="${esc(font)}"/><a:cs typeface="${esc(font)}"/></a:defRPr></a:pPr><a:endParaRPr lang="en-AU"/></a:p></c:txPr>`;
  const ref = (c: number, a: number, b: number) => `${esc(sheetRef(r.sheet))}!$${colLetter(c)}$${a}:$${colLetter(c)}$${b}`;
  const lines = ch.kind === 'line' || ch.kind === 'area';
  const many = r.cols.length;
  const said = !lines && r.cats.length <= 16 && many <= 2;
  const quiet = mix(skin.muted, '#ffffff', 0.45);
  const cat = r.days ? `<c:cat><c:numRef><c:f>${ref(r.label, r.from, r.to)}</c:f><c:numCache><c:formatCode>${esc(r.days.fmt)}</c:formatCode><c:ptCount val="${r.cats.length}"/>${r.days.at.map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`).join('')}</c:numCache></c:numRef></c:cat>` : `<c:cat><c:strRef><c:f>${ref(r.label, r.from, r.to)}</c:f><c:strCache><c:ptCount val="${r.cats.length}"/>${r.cats.map((t, i) => `<c:pt idx="${i}"><c:v>${esc(t)}</c:v></c:pt>`).join('')}</c:strCache></c:strRef></c:cat>`;
  const labels = (pos: string, color: string) => `<c:dLbls><c:numFmt formatCode="${esc(r.fmt)}" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${text(9, color, true)}${pos ? `<c:dLblPos val="${pos}"/>` : ''}<c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>`;
  const ser = r.cols.map((s, i) => {
    const colour = many > 1 && /\b(?:plan|planned|budget|target|forecast|before|last year)\b/i.test(s.name) ? quiet : skin.series[i % skin.series.length];
    const points = ch.kind === 'share' ? r.cats.map((_, k) => `<c:dPt><c:idx val="${k}"/><c:invertIfNegative val="0"/><c:bubble3D val="0"/><c:spPr>${fill(skin.series[k % skin.series.length])}</c:spPr></c:dPt>`).join('') : many === 1 && !lines && ch.mark?.length ? r.cats.map((t, k) => (ch.mark!.includes(t) ? '' : `<c:dPt><c:idx val="${k}"/><c:invertIfNegative val="0"/><c:bubble3D val="0"/><c:spPr>${fill(quiet)}</c:spPr></c:dPt>`)).join('') : '';
    const look = ch.kind === 'line' ? `<c:spPr><a:ln w="28575" cap="rnd">${fill(colour)}<a:round/></a:ln></c:spPr><c:marker><c:symbol val="${r.cats.length < 14 ? 'circle' : 'none'}"/>${r.cats.length < 14 ? `<c:size val="6"/><c:spPr>${fill(colour)}<a:ln><a:noFill/></a:ln></c:spPr>` : ''}</c:marker>` : `<c:spPr>${fill(colour)}</c:spPr>${ch.kind === 'area' ? '' : '<c:invertIfNegative val="0"/>'}`;
    return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx><c:strRef><c:f>${esc(sheetRef(r.sheet))}!$${colLetter(s.c)}$${r.head}</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>${esc(s.name)}</c:v></c:pt></c:strCache></c:strRef></c:tx>${look}${points}${said ? labels(ch.kind === 'stacked' ? 'ctr' : 'outEnd', ch.kind === 'stacked' ? '#ffffff' : skin.ink) : ''}${cat}<c:val><c:numRef><c:f>${ref(s.c, r.from, r.to)}</c:f><c:numCache><c:formatCode>${esc(r.fmt)}</c:formatCode><c:ptCount val="${r.cats.length}"/>${r.values.map((v, k) => (v[i] === null || v[i] === undefined ? '' : `<c:pt idx="${k}"><c:v>${v[i]}</c:v></c:pt>`)).join('')}</c:numCache></c:numRef></c:val>${ch.kind === 'line' ? '<c:smooth val="0"/>' : ''}</c:ser>`;
  }).join('');
  const across = ch.kind === 'bars' || ch.kind === 'share';
  const grouping = ch.kind === 'stacked' ? 'stacked' : lines ? 'standard' : 'clustered';
  const low = Math.min(...r.values.flat().filter((v): v is number => v !== null));
  const plot = ch.kind === 'line' ? `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${ser}<c:marker val="1"/><c:axId val="101"/><c:axId val="102"/></c:lineChart>` : ch.kind === 'area' ? `<c:areaChart><c:grouping val="standard"/><c:varyColors val="0"/>${ser}<c:axId val="101"/><c:axId val="102"/></c:areaChart>` : `<c:barChart><c:barDir val="${across ? 'bar' : 'col'}"/><c:grouping val="${grouping}"/><c:varyColors val="0"/>${ser}<c:gapWidth val="${across ? 45 : 60}"/>${ch.kind === 'stacked' ? '<c:overlap val="100"/>' : many > 1 ? '<c:overlap val="-4"/>' : ''}<c:axId val="101"/><c:axId val="102"/></c:barChart>`;
  const catAx = `<c:catAx><c:axId val="101"/><c:scaling><c:orientation val="${across ? 'maxMin' : 'minMax'}"/></c:scaling><c:delete val="0"/><c:axPos val="${across ? 'l' : 'b'}"/><c:numFmt formatCode="${esc(r.days?.fmt ?? 'General')}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/><c:spPr><a:ln w="9525">${fill(skin.ink)}</a:ln></c:spPr>${text(9, skin.ink)}<c:crossAx val="102"/><c:crosses val="autoZero"/><c:auto val="0"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="1"/></c:catAx>`;
  const valAx = `<c:valAx><c:axId val="102"/><c:scaling><c:orientation val="minMax"/>${low >= 0 && !lines ? '<c:min val="0"/>' : ''}</c:scaling><c:delete val="${said ? 1 : 0}"/><c:axPos val="${across ? 't' : 'l'}"/>${said ? '' : `<c:majorGridlines><c:spPr><a:ln w="6350">${fill(skin.hair)}</a:ln></c:spPr></c:majorGridlines>`}<c:numFmt formatCode="${esc(r.fmt)}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${text(9, skin.muted)}<c:crossAx val="101"/><c:crosses val="autoZero"/><c:crossBetween val="${ch.kind === 'area' ? 'midCat' : 'between'}"/></c:valAx>`;
  const title = `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr algn="l"><a:defRPr sz="1100" b="1">${fill(skin.ink)}<a:latin typeface="${esc(head)}"/></a:defRPr></a:pPr><a:r><a:rPr lang="en-AU" sz="1100" b="1">${fill(skin.ink)}<a:latin typeface="${esc(head)}"/></a:rPr><a:t>${esc(ch.title)}</a:t></a:r></a:p></c:rich></c:tx><c:layout><c:manualLayout><c:xMode val="edge"/><c:yMode val="edge"/><c:x val="0.02"/><c:y val="0.03"/></c:manualLayout></c:layout><c:overlay val="0"/></c:title>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:date1904 val="0"/><c:roundedCorners val="0"/><c:chart>${title}<c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>${plot}${catAx}${valAx}<c:spPr><a:noFill/></c:spPr></c:plotArea>${many > 1 ? `<c:legend><c:legendPos val="t"/><c:overlay val="0"/>${text(9, skin.ink)}</c:legend>` : ''}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="9525">${fill(skin.hair)}</a:ln></c:spPr></c:chartSpace>`;
}

const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const relsOf = (body: string) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${body}</Relationships>`;

/** The charts put into the package: a drawing for each sheet that has some (its own when it has a picture already). */
async function withCharts(book: Buffer, charts: Map<number, ChartAt[]>, skin: Skin, face: string, head: string): Promise<Buffer> {
  const zip = await JSZip.loadAsync(book);
  const read = async (p: string) => (await zip.file(p)?.async('string')) ?? '';
  let types = await read('[Content_Types].xml');
  let n = 0;
  for (const [sheet, all] of charts) {
    const path = `xl/worksheets/sheet${sheet}.xml`;
    const relPath = `xl/worksheets/_rels/sheet${sheet}.xml.rels`;
    let xml = await read(path);
    let rels = (await read(relPath)) || relsOf('');
    if (!xml) continue;
    const own = /Target="\.\.\/drawings\/(drawing\d+)\.xml"/.exec(rels)?.[1];
    const name = own ?? `drawing${900 + sheet}`;
    let drawing = own ? await read(`xl/drawings/${own}.xml`) : '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"></xdr:wsDr>';
    let drawRels = (own && (await read(`xl/drawings/_rels/${own}.xml.rels`))) || relsOf('');
    for (const ch of all) {
      n++;
      const id = `rIdC${n}`;
      zip.file(`xl/charts/chart${n}.xml`, chartXml(ch, skin, face, head));
      types = types.replace('</Types>', `<Override PartName="/xl/charts/chart${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/></Types>`);
      drawRels = drawRels.replace('</Relationships>', `<Relationship Id="${id}" Type="${REL}/chart" Target="../charts/chart${n}.xml"/></Relationships>`);
      const { c0, r0, c1, r1 } = ch.at;
      const corner = (tag: string, c: number, r: number, off = 0) => `<xdr:${tag}><xdr:col>${c}</xdr:col><xdr:colOff>${off}</xdr:colOff><xdr:row>${r}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:${tag}>`;
      drawing = drawing.replace('</xdr:wsDr>', `<xdr:twoCellAnchor editAs="oneCell">${corner('from', c0, r0)}${ch.short ? corner('to', c1 - 1, r1, 620000) : corner('to', c1, r1)}<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${500 + n}" name="Chart ${n}" descr="${esc(ch.title)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="${REL}" r:id="${id}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor></xdr:wsDr>`);
    }
    zip.file(`xl/drawings/${name}.xml`, drawing);
    zip.file(`xl/drawings/_rels/${name}.xml.rels`, drawRels);
    if (!own) {
      types = types.replace('</Types>', `<Override PartName="/xl/drawings/${name}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>`);
      rels = rels.replace('</Relationships>', `<Relationship Id="rIdDraw" Type="${REL}/drawing" Target="../drawings/${name}.xml"/></Relationships>`);
      zip.file(relPath, rels);
      if (!/xmlns:r=/.test(xml.slice(0, 1200))) xml = xml.replace('<worksheet ', `<worksheet xmlns:r="${REL}" `);
      const spot = ['<legacyDrawing', '<tableParts', '<extLst', '</worksheet>'].map((t) => xml.indexOf(t)).filter((i) => i > 0);
      const at = Math.min(...spot);
      xml = `${xml.slice(0, at)}<drawing r:id="rIdDraw"/>${xml.slice(at)}`;
      zip.file(path, xml);
    }
  }
  zip.file('[Content_Types].xml', types);
  for (const f of Object.keys(zip.files)) if (zip.files[f].dir) delete zip.files[f];
  return Buffer.from(await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
}

// ── The workbook ─────────────────────────────────────────────────────────────────────────────────────────────────────

interface Source {
  name: string;
  title: string;
  says: string;
  table: TableBlock;
  spec?: FigureSpec;
}
/** What a chart in the workbook shows, whatever it was in the document. */
const AS: Partial<Record<FigureSpec['kind'], ChartAt['kind']>> = { bars: 'bars', columns: 'columns', stacked: 'stacked', line: 'line', area: 'area', share: 'share', variance: 'bars', gap: 'bars', slope: 'columns', pareto: 'bars', funnel: 'bars', target: 'bars', small: 'line' };
const HEAD = 4;
const FIRST = 2;

/** The figure's numbers, found again in the table's own cells. */
function reachOf(spec: FigureSpec, t: TableBlock, sheet: string): Reach | null {
  const rows = t.totals ? t.rows.slice(0, -1) : t.rows;
  const words = rows.map((r) => r.map((c) => wordsOf(c).trim()));
  const labels = new Map((spec.rows ?? []).map((r) => [r.label.trim(), r]));
  const cols = t.head.length;
  let label = -1;
  for (let c = 0; c < cols && label < 0; c++) if (words.length && words.every((r) => labels.has(r[c] ?? ''))) label = c;
  if (label < 0 || words.length < 2 || words.length > 60) return null;
  const many = Math.max(0, ...(spec.rows ?? []).map((r) => r.values.length));
  const found: Reach['cols'] = [];
  for (let i = 0; i < many && i < 6; i++) {
    const c = Array.from({ length: cols }, (_, k) => k).find((k) => k !== label && !found.some((f) => f.c === k + FIRST) && words.every((r) => {
      const want = labels.get(r[label])!.values[i];
      const v = readValue(r[k] ?? '');
      if (want === null || want === undefined) return !v;
      return !!v && v.kind !== 'date' && Math.abs((amount(r[k])?.v ?? NaN) - want) < 1e-6;
    }));
    if (c === undefined) return null;
    found.push({ c: c + FIRST, name: wordsOf(t.head[c]).trim() || spec.series?.[i] || 'Amount' });
  }
  if (!found.length) return null;
  const first = readValue(words[0][found[0].c - FIRST] ?? '');
  const named = words.map((r) => readValue(r[label]));
  // Excel counts days from the last day of 1899.
  const days = named.every((v) => v?.kind === 'date') ? { at: named.map((v) => Math.round((v!.value as Date).getTime() / 86400000) + 25569), fmt: named[0]!.fmt } : undefined;
  return { sheet, label: label + FIRST, cols: found, from: HEAD + 1, to: HEAD + words.length, head: HEAD, cats: words.map((r) => r[label]), ...(days ? { days } : {}), values: words.map((r) => found.map((f) => { const v = readValue(r[f.c - FIRST] ?? ''); return v && v.kind !== 'date' ? (v.value as number) : null; })), fmt: first?.fmt ?? '#,##0' };
}

const linkIn = (runs: readonly Run[]) => runs.find((r) => r.a && /^(?:https?:|mailto:)/i.test(r.a))?.a;

/** The workbook. A story with no tables still has its opening sheet and its actions; one with nothing to put in cells is null. */
export async function bookOf({ story, recipe, extra = {} }: BookIn, o: OfficeExtra = {}): Promise<Buffer | null> {
  const style = styleOf(recipe.style);
  const skin = dressed(style, { accent: recipe.brand ? extra.accent : null, day: true, office: true });
  const plan = planOf(story, kindOf(recipe.kind), recipe);
  const face = faceName(skin.faces.label.css);
  const headFace = faceName(skin.faces.head.css);
  const bar = style.start === 'bar' || style.cover === 'band';
  const taken = new Set(['summary']);
  const sources: Source[] = [];
  for (const p of plan.parts) {
    let under = '';
    for (const b of p.blocks) {
      if (b.k === 'head') under = b.runs.map((r) => r.t).join('');
      const table = b.k === 'table' ? b : b.k === 'figure' ? b.table : undefined;
      if (!table || !table.rows.length) continue;
      const title = under || p.title || plan.title;
      sources.push({ name: uniqueName(sheetName(title, `Table ${sources.length + 1}`), taken), title, says: b.k === 'figure' ? b.says ?? '' : '', table, ...(b.k === 'figure' ? { spec: b.spec } : {}) });
    }
  }
  if (!sources.length && !story.numbers.length) return null;

  const wb = new ExcelJS.Workbook();
  wb.creator = o.author || extra.brandName || 'Ironleaf';
  wb.lastModifiedBy = wb.creator;
  wb.title = plan.title;
  wb.company = extra.brandName || '';
  wb.created = new Date();
  wb.modified = wb.created;
  // Excel works every formula out again on opening; what is stored beside each is the note's own total.
  wb.calcProperties = { fullCalcOnLoad: true };
  const font = (more: Partial<Font> = {}): Partial<Font> => ({ name: face, size: 10, color: argb(skin.ink), ...more });
  const foot = `&L&8${hf(plan.title)}&R&8&P of &N`;
  const charts = new Map<number, ChartAt[]>();
  const hair = { style: 'thin' as const, color: argb(skin.hair) };
  const strong = { style: 'medium' as const, color: argb(skin.ink) };

  const front = wb.addWorksheet('Summary', {
    properties: { tabColor: argb(skin.accent) },
    views: [{ showGridLines: false, activeCell: 'B2' }],
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: sources.length < 16 ? 1 : 0, margins: { left: 0.5, right: 0.5, top: 0.5, bottom: 0.6, header: 0.3, footer: 0.3 } },
    headerFooter: { oddFooter: foot },
  });
  const made: { source: Source; rows: number; totals: number; chart: ChartAt | null }[] = [];

  sources.forEach((src, si) => {
    const t = src.table;
    const cols = Math.max(t.head.length, ...t.rows.map((r) => r.length), 1);
    const words = t.rows.map((r) => Array.from({ length: cols }, (_, k) => wordsOf(r[k] ?? []).trim()));
    const values: (CellValue | null)[][] = words.map((r) => r.map((w) => (w && !w.includes('\n') ? readValue(w) : null)));
    const isTotal = words.map((r, i) => i > 0 && (TOTAL_ROW.test(r[0]) || (!!t.totals && i === words.length - 1)));
    const right = Array.from({ length: cols }, (_, k) => {
      const filled = words.filter((r, i) => !isTotal[i] && r[k]);
      // The first column names its rows, also when the names are months or order numbers.
      if (k === 0 && cols > 1 && words.every((_, i) => isTotal[i] || !values[i][0] || values[i][0]!.kind === 'date' || !values[i][0]!.fmt.includes(','))) return false;
      return filled.length > 0 && words.filter((r, i) => !isTotal[i] && r[k] && values[i][k]).length * 2 >= filled.length;
    });
    const widths = Array.from({ length: cols }, (_, k) => {
      const longest = Math.max((wordsOf(t.head[k] ?? []).length || 4) * 1.15 + 3, ...words.map((r, i) => (values[i][k]?.kind === 'date' ? Math.min(15, r[k].length) : Math.max(...r[k].split('\n').map((x) => x.length)))));
      return Math.max(k === 0 ? 12 : 10, Math.min(46, Math.ceil(longest * 1.12) + 3));
    });
    const wide = widths.reduce((a, b) => a + b, 0);
    const spec = src.spec;
    const kind = spec ? AS[spec.kind] : undefined;
    const reach = kind ? reachOf(spec!, t, src.name) : null;
    const beside = wide < 84;
    const ws = wb.addWorksheet(src.name, {
      views: [{ state: 'frozen', xSplit: cols > 6 ? FIRST : 0, ySplit: HEAD, showGridLines: false, activeCell: `B${HEAD + 1}` }],
      pageSetup: { paperSize: 9, orientation: wide > 90 || (reach && beside) ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: `${HEAD}:${HEAD}`, margins: { left: 0.5, right: 0.5, top: 0.6, bottom: 0.7, header: 0.3, footer: 0.3 } },
      headerFooter: { oddFooter: foot },
    });
    ws.getColumn(1).width = 2.5;
    widths.forEach((v, k) => (ws.getColumn(k + FIRST).width = v));
    const title = ws.getCell(1, FIRST);
    title.value = src.title;
    title.font = { name: headFace, size: 17, bold: style.heavy, color: argb(skin.ink) };
    title.alignment = { vertical: 'middle' };
    ws.getRow(1).height = 32;
    const back = ws.getCell(2, FIRST);
    back.value = { formula: linkTo('Summary', 'Summary'), result: 'Summary' };
    back.font = font({ size: 9, underline: true, color: argb(skin.accent) });
    if (src.says) {
      const says = ws.getCell(2, FIRST + 1);
      says.value = src.says;
      says.font = font({ size: 9.5, color: argb(skin.muted) });
    }
    ws.getRow(2).height = 16;
    ws.getRow(3).height = 7;
    const at = (i: number) => HEAD + 1 + i;
    const top = ws.getRow(HEAD);
    // A table's heads must each be there and differ, or Excel mends the file.
    const heads: string[] = [];
    for (let k = 0; k < cols; k++) {
      let name = wordsOf(t.head[k] ?? []).replace(/\s+/g, ' ').trim() || (k === 0 ? 'Item' : `Column ${k + 1}`);
      for (let n = 2; heads.some((x) => x.toLowerCase() === name.toLowerCase()); n++) name = `${name.replace(/ \d+$/, '')} ${n}`;
      heads.push(name);
    }
    top.height = 10 + 14 * Math.max(1, ...heads.map((h, k) => Math.ceil((h.length * 1.2 + 2) / (widths[k] - 3))));
    const data = isTotal.indexOf(true) < 0 ? words.length : isTotal.indexOf(true);
    const cellOf = (i: number, k: number) => {
      const v = values[i][k];
      if (v) return v.value;
      const w = words[i][k].slice(0, MAX_CELL);
      const link = linkIn(t.rows[i][k] ?? []);
      return w ? (link ? { text: w, hyperlink: link } : w) : null;
    };
    if (data > 0) {
      ws.addTable({
        name: `Table_${si + 1}`,
        displayName: `Table_${si + 1}`,
        ref: `B${HEAD}`,
        headerRow: true,
        totalsRow: false,
        style: { theme: null as unknown as 'TableStyleLight1', showRowStripes: false },
        columns: heads.map((name) => ({ name, filterButton: true })),
        rows: words.slice(0, data).map((r, i) => r.map((_, k) => cellOf(i, k) as string)),
      });
    } else heads.forEach((h, k) => (top.getCell(k + FIRST).value = h));
    for (let k = 0; k < cols; k++) {
      const c = top.getCell(k + FIRST);
      c.font = { name: face, size: 10, bold: true, color: argb(bar ? skin.onAccent : skin.ink) };
      if (bar) c.fill = solid(style.start === 'bar' ? skin.ink : skin.accent);
      else if (style.boxed) c.fill = solid(mix('#ffffff', skin.ink, 0.05));
      c.alignment = { vertical: 'middle', horizontal: right[k] ? 'right' : 'left', wrapText: true, indent: 1 };
      c.border = { top: strong, bottom: strong };
    }
    let totals = 0;
    const earlier: number[] = [];
    let start = 0;
    words.forEach((_, i) => {
      const row = ws.getRow(at(i));
      const total = isTotal[i];
      const deep = Array.from({ length: cols }, (_, k) => values[i][k] ? 1 : words[i][k].split('\n').reduce((a, x) => a + Math.max(1, Math.ceil((x.length * 1.08) / (widths[k] - 2))), 0));
      const tall = Math.max(1, ...deep);
      for (let k = 0; k < cols; k++) {
        const c = row.getCell(k + FIRST);
        const v = values[i][k];
        if (i >= data) c.value = cellOf(i, k) as string;
        if (v) c.numFmt = v.fmt;
        const link = !v && linkIn(t.rows[i][k] ?? []);
        c.font = font({ ...(total ? { bold: true } : {}), ...(link ? { underline: true, color: argb(skin.accent) } : {}), ...(k === 0 && !total && cols > 2 && !values[i][0] ? { bold: true } : {}) });
        c.alignment = { vertical: tall > 4 ? 'top' : 'middle', horizontal: right[k] && !(total && k === 0) ? 'right' : 'left', wrapText: deep[k] > 1, indent: 1 };
        const border: Partial<Borders> = total ? { top: strong, bottom: strong } : { bottom: hair };
        c.border = border;
        if (total && k > 0 && v && v.kind !== 'date') {
          const segment: number[] = [];
          for (let j = start; j < i; j++) if (!isTotal[j]) segment.push(at(j));
          const p = planTotal({ col: colLetter(k + FIRST), typed: v, segment, totals: earlier, valueAt: (n) => { const x = values[n - HEAD - 1]?.[k]; return x && x.kind !== 'date' ? (x.value as number) : null; } });
          if (p) {
            c.value = { formula: p.formula, result: v.value as number };
            totals++;
            if (!p.agrees) c.note = `The note said ${words[i][k]}; the rows above add up to ${shownLike(p.sum, v, words[i][k])}.`;
          }
        }
      }
      row.height = 6 + 13.5 * tall;
      if (total) {
        earlier.push(at(i));
        start = i + 1;
      }
    });
    // A column of states keeps its colours when a state is changed, and offers the states there are.
    for (let k = 0; k < cols; k++) {
      if (right[k]) continue;
      const seen = [...new Set(words.slice(0, data).map((r) => r[k]).filter(Boolean))];
      const states = seen.map((w) => ({ w, s: stateOf(w) })).filter((x) => x.s);
      if (!seen.length || seen.length > 8 || states.length < seen.length * 0.6 || seen.some((w) => w.length > 24)) continue;
      const ref = `${colLetter(k + FIRST)}${HEAD + 1}:${colLetter(k + FIRST)}${HEAD + data}`;
      const colour = (s: string) => (s === 'good' ? skin.good : s === 'warn' ? skin.warn : s === 'bad' ? skin.bad : skin.accent);
      ws.addConditionalFormatting({ ref, rules: states.map((x, n) => ({ type: 'expression', priority: n + 1, formulae: [`TRIM(${colLetter(k + FIRST)}${HEAD + 1})="${x.w.replace(/"/g, '""')}"`], style: { font: { bold: true, color: argb(colour(x.s!)) }, fill: { type: 'pattern', pattern: 'solid', bgColor: argb(mix('#ffffff', colour(x.s!), 0.1)) } } })) });
      const list = seen.join(',');
      if (seen.every((w) => !w.includes(',')) && list.length < 250) for (let i = 0; i < data; i++) ws.getCell(at(i), k + FIRST).dataValidation = { type: 'list', allowBlank: true, showErrorMessage: false, formulae: [`"${list.replace(/"/g, '""')}"`] };
    }
    let chart: ChartAt | null = null;
    if (reach && kind) {
      const deep = kind === 'bars' || kind === 'share' ? Math.min(26, 6 + reach.cats.length * (reach.cols.length > 1 ? 2 : 1.3)) : 15;
      const r0 = beside ? HEAD - 1 : at(words.length) + 1;
      const c0 = beside ? cols + FIRST : FIRST - 1;
      // About 62 characters across: on empty columns beside it, or under the table's own.
      let c1 = c0;
      for (let across = 0; across < 66 && c1 < c0 + 12; c1++) across += beside ? 9 : widths[c1 - 1] ?? 9;
      const rowsPer = beside ? Math.max(1, words.reduce((a, r) => a + (r.some((w, k) => w.length * 1.08 > widths[k] - 2) ? 2 : 1), 0) / words.length) : 1;
      chart = { kind, title: src.says || src.title, reach, mark: spec?.mark, at: { c0, r0, c1, r1: Math.ceil(r0 + deep / rowsPer) } };
      charts.set(si + 2, [chart]);
    }
    made.push({ source: src, rows: data, totals, chart });
  });

  fillFront(front, wb);
  function fillFront(ws: Worksheet, book: ExcelJS.Workbook): void {
    const LAST = 13;
    ws.getColumn(1).width = 2.5;
    for (let c = 2; c <= LAST; c++) ws.getColumn(c).width = 10.5;
    const across = LAST - 1;
    const put = (r: number, from: number, to: number, value: ExcelJS.CellValue, f: Partial<Font>, more: { h?: number; wrap?: boolean; v?: 'top' | 'middle' | 'bottom'; right?: boolean } = {}) => {
      if (to > from) ws.mergeCells(r, from, r, to);
      const c = ws.getCell(r, from);
      c.value = value;
      c.font = f;
      c.alignment = { vertical: more.v ?? 'middle', horizontal: more.right ? 'right' : 'left', wrapText: more.wrap ?? false };
      if (more.h) ws.getRow(r).height = more.h;
      return c;
    };
    // A logo with no version for dark ground stands on the paper: a workbook has no way to put a plate under it.
    const band = (style.cover === 'band' || style.cover === 'split') && !(extra.logo && !extra.logo.dark);
    const onIt = band ? skin.onAccent : skin.ink;
    const logoFile = extra.logo ? o.pictures?.get(band && extra.logo.dark ? extra.logo.dark : extra.logo.src) : undefined;
    const logoSize = logoFile && logoFile.type !== 'gif' ? sizeOf(logoFile.data) : null;
    const to = logoSize ? LAST - 3 : LAST;
    const topRows = 4;
    ws.getRow(1).height = 10;
    put(2, 2, to, [kindOf(recipe.kind).id === 'workbook' ? story.label || 'Workbook' : kindOf(recipe.kind).label, ...story.sub.slice(0, 2)].filter((x, i, a) => x && a.indexOf(x) === i).join('  \u00b7  '), font({ size: 9.5, bold: true, color: argb(band ? onIt : skin.accent) }), { h: 18 });
    const lines = Math.max(1, Math.ceil(plan.title.length / (logoSize ? 44 : 60)));
    put(3, 2, to, plan.title, { name: headFace, size: 24, bold: style.heavy, color: argb(onIt) }, { h: 34 * lines, wrap: true });
    put(4, 2, to, plan.dek || '', font({ size: 11, color: argb(onIt) }), { h: plan.dek ? 17 * Math.max(1, Math.ceil(plan.dek.length / 122)) + 6 : 8, wrap: true, v: 'top' });
    if (band) for (let r = 1; r <= topRows; r++) for (let c = 1; c <= LAST + 1; c++) ws.getCell(r, c).fill = solid(skin.accent);
    else if (!story.numbers.length) for (let c = 2; c <= LAST; c++) ws.getCell(topRows, c).border = { bottom: strong };
    if (band) ws.getColumn(LAST + 1).width = 2.5;
    if (logoFile && logoSize) {
      const h = Math.min(44, (170 * logoSize.h) / logoSize.w);
      const id = book.addImage({ buffer: logoFile.data as unknown as ExcelJS.Buffer, extension: logoFile.type === 'jpeg' ? 'jpeg' : 'png' });
      ws.addImage(id, { tl: { col: LAST - 2.2, row: 1.2 } as unknown as ExcelJS.Anchor, ext: { width: (h * logoSize.w) / logoSize.h, height: h }, editAs: 'oneCell' });
    }
    let r = topRows + 2;
    const numbers = story.numbers.slice(0, 6);
    if (numbers.length) {
      const span = Math.floor(across / Math.max(numbers.length, 3));
      numbers.forEach((x, i) => {
        const from = 2 + i * span;
        const end = from + span - 1;
        const v = readValue(x.value);
        const cell = put(r, from, end, v ? (v.value as number) : x.value, { name: headFace, size: 24, bold: true, color: argb(skin.accent) }, { h: 34 });
        if (v) cell.numFmt = v.fmt;
        put(r + 1, from, end, x.label, font({ bold: true }), { h: 16 });
        put(r + 2, from, end, x.note ?? '', font({ size: 9, color: argb(skin.muted) }), { h: 15 });
        for (let c = from; c < end || c === from; c++) ws.getCell(r, c).border = { top: strong };
      });
      r += 4;
    }
    const section = (name: string) => {
      const c = put(r, 2, LAST, name, { name: headFace, size: 13, bold: style.heavy, color: argb(skin.ink) }, { h: 24, v: 'bottom' });
      void c;
      for (let k = 2; k <= LAST; k++) ws.getCell(r, k).border = { bottom: { style: 'thin', color: argb(skin.ink) } };
      r++;
    };
    const shown = made.filter((m) => m.chart).slice(0, 4);
    if (shown.length) {
      ws.getRow(r).height = 6;
      r++;
      const each: ChartAt[] = [];
      const half = across / 2;
      const TALL = 14;
      shown.forEach((m, i) => {
        const alone = i === shown.length - 1 && i % 2 === 0;
        const c0 = 1 + (i % 2) * half;
        const r0 = r - 1 + Math.floor(i / 2) * (TALL + 1);
        each.push({ ...m.chart!, short: !alone && i % 2 === 0, at: { c0, r0, c1: c0 + (alone ? across : half), r1: r0 + TALL } });
      });
      charts.set(1, each);
      r += Math.ceil(shown.length / 2) * (TALL + 1) + 1;
    }
    if (made.length) {
      section('What is in here');
      for (const m of made) {
        const c = put(r, 2, 5, { formula: linkTo(m.source.name, m.source.title), result: m.source.title }, font({ bold: true, underline: true, color: argb(skin.accent) }), { h: 18 });
        void c;
        const says = m.source.says || `${m.rows} ${m.rows === 1 ? 'row' : 'rows'}${m.totals ? ', with totals' : ''}`;
        put(r, 6, LAST, says, font({ color: argb(skin.muted) }), says.length > 92 ? { wrap: true, h: 30 } : {});
        for (let k = 2; k <= LAST; k++) ws.getCell(r, k).border = { bottom: hair };
        r++;
      }
      r++;
    }
    const people = story.people.filter((p) => p.names.length);
    if (people.length) {
      section('People');
      for (const p of people) {
        put(r, 2, 4, p.label, font({ color: argb(skin.muted) }), { h: 17 });
        put(r, 5, LAST, p.names.join(', '), font());
        r++;
      }
      r++;
    }
    const by = [recipe.by || extra.brandName, recipe.day0 ?? (dayIn(story) ? '' : extra.today), story.foot].filter((x, i, a) => x && a.indexOf(x) === i).join('  \u00b7  ');
    if (by) put(r, 2, LAST, by, font({ size: 8.5, color: argb(skin.muted) }));
  }

  const out = Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer);
  return withCharts(out, charts, skin, face, headFace);
}
