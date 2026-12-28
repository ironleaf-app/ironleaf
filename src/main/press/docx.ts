// SPDX-License-Identifier: AGPL-3.0-or-later
// A design as a Word document somebody can go on writing in. Every look is a real style (Title, the headings, lists,
// captions, table text), so changing a style changes the document; headings are numbered by Word; the contents and the page
// numbers are Word's own and are right when it opens; tables say their head again on every page; the plain charts are
// Word's, with their numbers behind them, and every other figure is a drawing that stays sharp at any size.
//
// The words come from the same story and the same choices as the PDF (src/shared/press), set on white with a printer's
// colours: a page in Word is for writing on.

import {
  AlignmentType, BorderStyle, Document, ExternalHyperlink, Footer, Header, HeadingLevel, HeightRule, ImageRun, LevelFormat, LineRuleType, Packer, PageBorderDisplay, PageBorderOffsetFrom, PageBreak, PageNumber, Paragraph,
  SequentialIdentifier, ShadingType, Table, TableCell, TableLayoutType, TableOfContents, TableRow, TabStopType, TextRun, VerticalAlignTable, WidthType, type IBorderOptions, type IParagraphOptions, type IParagraphStyleOptions, type ParagraphChild,
} from 'docx';
import { ChartRun, type ChartFont } from 'docx/charts';
import { estimatePageNumbersWith } from 'docx/layout';
import { latexToMath, Math as Equation } from 'docx/math';
import { drawFigure } from '../../shared/figure/draw';
import { inkSvg, type Drawing, type Ink, type Run } from '../../shared/figure/ink';
import { mix, type Skin } from '../../shared/figure/skin';
import type { FigureSpec } from '../../shared/figure/spec';
import { dressed, kindOf, planOf, styleOf, type MakeExtra, type Recipe, type Story, type TableBlock } from '../../shared/press';
import { Setter } from '../../shared/press/set';
import { dayIn, wordsOf } from '../../shared/press/story';
import { faceName, formatOf, groundPng, type OfficeExtra } from './pptx';

export interface WordIn {
  story: Story;
  recipe: Recipe;
  extra?: MakeExtra;
}
export interface WordExtra extends OfficeExtra {
  /** A drawing as a picture, for a program that can't show the drawing itself. */
  raster?(svg: string, w: number, h: number): Promise<Buffer | null>;
}

const hex = (c: string) => c.replace('#', '').toUpperCase();
/** Points as twips, half-points and pixels. */
const tw = (v: number) => Math.round(v * 20);
const hp = (v: number) => Math.round(v * 2);
const px = (v: number) => Math.max(1, Math.round((v * 96) / 72));
const none: IBorderOptions = { style: BorderStyle.NONE, size: 0, color: 'auto' };
const rule = (c: string, w = 0.75, space = 0): IBorderOptions => ({ style: BorderStyle.SINGLE, size: Math.max(2, Math.round(w * 8)), color: hex(c), space });
const BOX = 'Segoe UI Symbol';

/** Hatching drawn line by line: Word shows a pattern as nothing. */
function plainInk(ink: readonly Ink[], skin: Skin): Ink[] {
  return ink.flatMap((i): Ink[] => {
    if (i.k === 'shape' && i.hatch) return [{ ...i, hatch: undefined, fill: mix(i.fill ?? skin.paper, i.hatch, 0.28) }];
    if (i.k !== 'box' || !i.hatch) return [i];
    const lines: Ink[] = [];
    const step = 4 * Math.SQRT2;
    for (let d = step / 2; d < i.w + i.h; d += step) {
      const a: [number, number] = d <= i.h ? [i.x, i.y + i.h - d] : [i.x + d - i.h, i.y];
      const b: [number, number] = d <= i.w ? [i.x + d, i.y + i.h] : [i.x + i.w, i.y + i.h - (d - i.w)];
      lines.push({ k: 'line', pts: [a, b], stroke: i.hatch, sw: 0.7 });
    }
    return [{ ...i, hatch: undefined, stroke: undefined, fill: i.fill ?? skin.paper }, ...lines, { ...i, hatch: undefined, fill: undefined }];
  });
}
const svgOf = (d: Drawing, skin: Skin, id: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${px(d.w)}" height="${px(d.h)}" viewBox="0 0 ${d.w.toFixed(1)} ${d.h.toFixed(1)}">${inkSvg(plainInk(d.ink, skin), skin, id)}</svg>`;

/** A picture's own size, from its bytes. */
export function sizeOf(b: Buffer): { w: number; h: number } | null {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b.length > 10 && b.toString('latin1', 0, 3) === 'GIF') return { w: b.readUInt16LE(6), h: b.readUInt16LE(8) };
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length; ) {
      if (b[i] !== 0xff) return null;
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  return null;
}

export async function wordOf({ story, recipe, extra: given = {} }: WordIn, o: WordExtra = {}): Promise<Buffer> {
  const own = dayIn(story);
  const extra = { ...given, today: own || given.today };
  const kind = kindOf(recipe.kind);
  const style = styleOf(recipe.style);
  const skin = dressed(style, { accent: recipe.brand ? extra.accent : null, day: true, office: true });
  // White paper: a tint behind every page prints badly and hides in Word anyway.
  const white = !style.day;
  const plan = planOf(story, kind, recipe);
  const face = { head: faceName(skin.faces.head.css), body: faceName(skin.faces.body.css), label: faceName(skin.faces.label.css), mono: faceName(skin.faces.mono.css) };
  const [w, h] = [595.28, 841.89];
  const frame = !!style.frame;
  const M = { l: 62, r: 62, t: 74, b: frame ? 84 : 70 };
  const W = w - M.l - M.r;
  const set = new Setter({ ...skin, paper: white ? '#ffffff' : skin.paper }, style);
  const drawn = { ...skin, paper: '#ffffff' };
  const numbered = style.start === 'number';
  const ink = hex(skin.ink);
  const accent = hex(skin.accent);
  const muted = hex(skin.muted);

  // ── Styles ─────────────────────────────────────────────────────────────────────────────────────────────────────────
  const line = (v: number) => ({ line: Math.round(v * 240), lineRule: LineRuleType.AUTO });
  /** Word wants a paragraph after every table: a hair high. */
  const hairs = new Set<unknown>();
  const underTable = (held = false) => {
    const p = new Paragraph({ style: 'TableText', ...(held ? { keepNext: true } : {}), spacing: { before: 0, after: tw(10), line: tw(1), lineRule: LineRuleType.EXACT }, children: [] });
    hairs.add(p);
    return p;
  };
  const heavy = style.heavy;
  const h2 = 17 * Math.min(style.big, 1.15);
  const top = style.start === 'rule' || style.start === 'number' ? { border: { top: rule(style.start === 'rule' ? skin.ink : skin.line, style.start === 'rule' ? 1.4 : 0.8, 7) } } : {};
  const bar = style.start === 'bar' ? { shading: { type: ShadingType.CLEAR, color: 'auto', fill: ink } } : {};
  const styles: IParagraphStyleOptions[] = [
    { id: 'Normal', name: 'Normal', quickFormat: true, run: { font: face.body, size: hp(10.5), color: ink }, paragraph: { spacing: { before: 0, after: tw(7.5), ...line(1.24) } } },
    { id: 'Title', name: 'Title', basedOn: 'Normal', next: 'Subtitle', quickFormat: true, run: { font: face.head, size: hp(kind.cover ? 36 * Math.min(style.big, 1.15) : 26 * Math.min(style.big, 1.1)), bold: heavy, color: ink }, paragraph: { spacing: { before: 0, after: tw(8), ...line(1.02) }, keepNext: true } },
    { id: 'Subtitle', name: 'Subtitle', basedOn: 'Normal', quickFormat: true, run: { size: hp(kind.cover ? 13 : 12), color: ink }, paragraph: { spacing: { before: 0, after: tw(12), ...line(1.24) } } },
    { id: 'Heading1', name: 'heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: face.head, size: hp(style.start === 'bar' ? 12.5 : h2), bold: heavy || style.start === 'bar', color: style.start === 'bar' ? 'FFFFFF' : ink }, paragraph: { spacing: { before: tw(24), after: tw(7), ...line(1.08) }, keepNext: true, keepLines: true, outlineLevel: 0, ...top, ...bar } },
    { id: 'Heading2', name: 'heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: face.head, size: hp(12.5), bold: true, color: ink }, paragraph: { spacing: { before: tw(14), after: tw(4), ...line(1.12) }, keepNext: true, keepLines: true, outlineLevel: 1 } },
    { id: 'Heading3', name: 'heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: face.head, size: hp(10.8), bold: true, color: muted }, paragraph: { spacing: { before: tw(10), after: tw(3), ...line(1.12) }, keepNext: true, keepLines: true, outlineLevel: 2 } },
    { id: 'Lead', name: 'Lead', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: hp(12) }, paragraph: { spacing: { after: tw(8), ...line(1.26) } } },
    { id: 'ListParagraph', name: 'List Paragraph', basedOn: 'Normal', quickFormat: true, paragraph: { spacing: { after: tw(3.5), ...line(1.22) }, contextualSpacing: false } },
    { id: 'Caption', name: 'caption', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: face.label, size: hp(9.5), bold: true, color: ink }, paragraph: { spacing: { before: tw(13), after: tw(5), ...line(1.1) }, keepNext: true, keepLines: true } },
    { id: 'Figure', name: 'Figure', basedOn: 'Normal', next: 'Normal', paragraph: { spacing: { before: 0, after: tw(13), line: 240, lineRule: LineRuleType.AUTO } } },
    { id: 'Quote', name: 'Quote', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: face.head, size: hp(13), color: ink }, paragraph: { spacing: { before: tw(8), after: tw(8), ...line(1.24) }, indent: { left: tw(16), right: tw(16) } } },
    { id: 'Code', name: 'Code', basedOn: 'Normal', quickFormat: true, run: { font: face.mono, size: hp(8.6) }, paragraph: { spacing: { before: 0, after: 0, ...line(1.12) }, keepLines: true, indent: { left: tw(8), right: tw(8) }, shading: { type: ShadingType.CLEAR, color: 'auto', fill: hex(mix('#ffffff', skin.ink, 0.05)) } } },
    { id: 'TableText', name: 'Table text', basedOn: 'Normal', quickFormat: true, run: { font: face.label, size: hp(9) }, paragraph: { spacing: { before: 0, after: 0, ...line(1.12) } } },
    { id: 'TableHead', name: 'Table head', basedOn: 'TableText', quickFormat: true, run: { bold: true, color: style.start === 'bar' ? 'FFFFFF' : ink }, paragraph: { keepNext: true } },
    { id: 'ContentsHeading', name: 'Contents heading', basedOn: 'Normal', next: 'Normal', run: { font: face.head, size: hp(22), bold: heavy, color: ink }, paragraph: { spacing: { before: 0, after: tw(12) }, keepNext: true } },
    { id: 'TOC1', name: 'toc 1', basedOn: 'Normal', next: 'Normal', run: { size: hp(11) }, paragraph: { spacing: { before: tw(5), after: tw(5) }, ...(numbered ? { leftTabStop: tw(24) } : {}), rightTabStop: tw(W) } },
    { id: 'TOC2', name: 'toc 2', basedOn: 'Normal', next: 'Normal', run: { size: hp(9.8), color: muted }, paragraph: { spacing: { before: tw(2), after: tw(2) }, indent: { left: tw(24) }, ...(numbered ? { leftTabStop: tw(54) } : {}), rightTabStop: tw(W) } },
    { id: 'Header', name: 'header', basedOn: 'Normal', run: { font: face.label, size: hp(8), color: muted }, paragraph: { spacing: { after: 0, line: 240 }, rightTabStop: tw(W) } },
    { id: 'Footer', name: 'footer', basedOn: 'Header' },
    { id: 'Label', name: 'Label', basedOn: 'Normal', run: { font: face.label, size: hp(10), bold: true, color: accent }, paragraph: { spacing: { after: tw(5) }, keepNext: true } },
  ];

  // ── Words ──────────────────────────────────────────────────────────────────────────────────────────────────────────
  const runs = (all: readonly Run[], base: { bold?: boolean; color?: string } = {}): ParagraphChild[] =>
    all.flatMap((r): ParagraphChild[] => {
      const parts = r.t.split('\n');
      const make = (t: string, br: boolean) => new TextRun({ text: t, ...(br ? { break: 1 } : {}), ...base, ...(r.b ? { bold: true } : {}), ...(r.i ? { italics: true } : {}), ...(r.s ? { strike: true } : {}), ...(r.m ? { font: face.mono, shading: { type: ShadingType.CLEAR, color: 'auto', fill: hex(mix('#ffffff', skin.ink, 0.06)) } } : {}), ...(r.hl ? { shading: { type: ShadingType.CLEAR, color: 'auto', fill: hex(skin.mark) } } : {}), ...(r.up === 'sup' ? { superScript: true } : r.up === 'sub' ? { subScript: true } : {}), ...(r.fill ? { color: hex(r.fill) } : {}), ...(link ? { color: accent, underline: { color: accent } } : {}) });
      const link = r.a && /^(?:https?:|mailto:)/i.test(r.a) ? r.a : '';
      const made = parts.map((t, i) => make(t, i > 0));
      return link ? [new ExternalHyperlink({ link, children: made })] : made;
    });
  const para = (all: readonly Run[], as = 'Normal', more: Partial<IParagraphOptions> = {}) => new Paragraph({ style: as, children: runs(all), ...more } as IParagraphOptions);
  type Child = Paragraph | Table | TableOfContents;

  // ── Tables ─────────────────────────────────────────────────────────────────────────────────────────────────────────
  const pad = { marginUnitType: WidthType.DXA, top: tw(3.6), bottom: tw(3.6), left: tw(5), right: tw(5) };
  /** `held`: its foot stays on the page of whatever comes next. */
  const tableOf = (t: TableBlock, caption?: string, held = false): Child[] => {
    const cols = set.columns(t, W, 9, 5).map((c) => Math.max(tw(18), tw(c)));
    const sum = cols.reduce((a, b) => a + b, 0);
    cols[cols.length - 1] += tw(W) - sum;
    // A short table stays on one page.
    const whole = t.rows.length < 9;
    const row = (cells: Run[][], k: 'head' | 'row' | 'total', end = false) =>
      new TableRow({
        tableHeader: k === 'head',
        cantSplit: true,
        children: cells.map((c, i) => {
          const dot = k === 'row' ? set.stated(c, t, i) : null;
          return new TableCell({
            width: { size: cols[i], type: WidthType.DXA },
            margins: pad,
            verticalAlign: k === 'head' ? VerticalAlignTable.BOTTOM : VerticalAlignTable.TOP,
            borders: { left: none, right: none, top: k === 'row' ? none : rule(skin.ink, 1), bottom: k === 'row' ? rule(skin.hair, 0.6) : rule(skin.ink, 1) },
            ...(k === 'head' && style.start === 'bar' ? { shading: { type: ShadingType.CLEAR, color: 'auto', fill: ink } } : k === 'head' && style.boxed ? { shading: { type: ShadingType.CLEAR, color: 'auto', fill: hex(mix('#ffffff', skin.ink, 0.05)) } } : {}),
            children: [new Paragraph({ style: k === 'head' ? 'TableHead' : 'TableText', ...((whole && !end) || (end && held) ? { keepNext: true } : {}), alignment: t.align[i] === 'right' ? AlignmentType.RIGHT : t.align[i] === 'center' ? AlignmentType.CENTER : AlignmentType.LEFT, children: [...(dot ? [new TextRun({ text: '\u25cf ', color: hex(skin[dot]) })] : []), ...runs(c, k === 'total' ? { bold: true } : {})] })],
          });
        }),
      });
    return [
      ...(caption ? [new Paragraph({ style: 'Caption', children: [new TextRun({ text: 'Table ', color: accent }), new SequentialIdentifier('Table'), new TextRun({ text: `. ${caption}` })] })] : []),
      new Table({
        width: { size: tw(W), type: WidthType.DXA },
        columnWidths: cols,
        layout: TableLayoutType.FIXED,
        borders: { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none },
        rows: [row(t.head, 'head'), ...t.rows.map((r, i) => row(r, t.totals && i === t.rows.length - 1 ? 'total' : 'row', i === t.rows.length - 1))],
      }),
      underTable(held),
    ];
  };

  // ── Figures ────────────────────────────────────────────────────────────────────────────────────────────────────────
  const font: ChartFont = { name: face.label, size: 9, color: ink };
  const chartOf = (f: FigureSpec, alt: string): ChartRun | null => {
    let rows = (f.rows ?? []).filter((r) => r.values.some((v) => v !== null));
    if (f.kind === 'bars' && !f.keep) rows = [...rows].sort((a, b) => (b.values[0] ?? 0) - (a.values[0] ?? 0));
    const many = Math.max(0, ...rows.map((r) => r.values.length));
    if (!rows.length || many > skin.series.length || rows.length > 40) return null;
    const values = rows.flatMap((r) => r.values.filter((v): v is number => v !== null));
    const numberFormat = formatOf(f.unit ?? '', values);
    const lines = f.kind === 'line' || f.kind === 'area';
    const said = !lines && rows.length <= 24 && !(f.kind === 'stacked' && rows.length > 8);
    const quiet = hex(mix(skin.muted, '#ffffff', 0.45));
    const base = {
      categories: rows.map((r) => r.label),
      series: Array.from({ length: many }, (_, i) => ({ name: f.series?.[i] || (many > 1 ? `Series ${i + 1}` : f.sub || 'Amount'), values: rows.map((r) => r.values[i] ?? null), color: hex(skin.series[i]), ...(many === 1 && f.mark?.length && !lines ? { colors: rows.map((r) => (f.mark!.includes(r.label) ? hex(skin.series[0]) : quiet)) } : {}), ...(lines ? { line: { color: hex(skin.series[i]), width: 2 } } : {}) })),
      legend: many > 1 ? { position: 'top' as const, font } : (false as const),
      chartArea: { fill: 'FFFFFF', border: 'none' as const },
      transformation: { width: px(W), height: px(f.kind === 'bars' ? Math.min(420, 34 + rows.length * (many > 1 ? 13 * many + 10 : 24)) : 230) },
      altText: { name: 'Chart', description: alt },
      categoryAxis: { font, ...(f.kind === 'bars' ? { reverseOrder: true } : {}) },
      valueAxis: { font: { ...font, color: muted }, numberFormat, visible: !said, gridlines: !said, ...(Math.min(...values) >= 0 && !lines ? { minimum: 0 } : {}) },
      ...(said ? { dataLabels: { value: true, numberFormat, font: { ...font, bold: true, ...(f.kind === 'stacked' ? { color: 'FFFFFF' } : {}) } } } : {}),
    };
    try {
      return f.kind === 'line' ? new ChartRun({ type: 'line', markers: rows.length < 14, ...base }) : f.kind === 'area' ? new ChartRun({ type: 'area', ...base }) : f.kind === 'bars' ? new ChartRun({ type: 'bar', gapWidth: 55, ...base }) : new ChartRun({ type: 'column', gapWidth: 60, ...(f.kind === 'stacked' ? { grouping: 'stacked' as const } : {}), ...base });
    } catch {
      return null;
    }
  };
  let drawings = 0;
  const pictureOf = async (d: Drawing, wide = d.w): Promise<ImageRun> => {
    const svg = svgOf(d, drawn, `w${++drawings}`);
    const k = wide / d.w;
    const size = { width: px(d.w * k), height: px(d.h * k) };
    const png = (await o.raster?.(svg, px(d.w), px(d.h)).catch(() => null)) ?? groundPng({ k: 'ground', x: 0, y: 0, w: 2, h: 2, kind: 'ruled', step: 9, every: 1, fine: '#ffffff', strong: '#ffffff' }, '#ffffff', 2, 2, 1);
    return new ImageRun({ type: 'svg', data: Buffer.from(svg), fallback: { type: 'png', data: png }, transformation: size, altText: { name: `Figure ${drawings}`, description: d.alt, title: '' } });
  };
  const drawingOf = (spec: FigureSpec, room = W, most = 560): Drawing => {
    const bare = { ...spec, title: undefined, sub: undefined, source: undefined };
    let d = drawFigure(bare, drawn, room);
    if (d.h > most) d = drawFigure(bare, drawn, room, most);
    for (let k = 0.92; d.h > most * 1.02 && k > 0.6; k -= 0.08) d = drawFigure(bare, { ...drawn, scale: k }, room);
    return d;
  };
  const figureOf = async (spec: FigureSpec, says: string, held = false): Promise<Child[]> => {
    const d = drawingOf(spec);
    const chart = ['bars', 'columns', 'stacked', 'line', 'area'].includes(spec.kind) ? chartOf(spec, d.alt) : null;
    const under = [spec.sub, spec.source ? `Source: ${spec.source}` : ''].filter(Boolean).join('. ');
    return [
      new Paragraph({ style: 'Caption', children: [new TextRun({ text: 'Figure ', color: accent }), new SequentialIdentifier('Figure'), new TextRun({ text: says ? `. ${says}` : '' }), ...(under ? [new TextRun({ text: under, break: 1, bold: false, color: muted, size: hp(8.4) })] : [])] }),
      new Paragraph({ style: 'Figure', ...(held ? { keepNext: true } : {}), children: [chart ?? (await pictureOf(d))] }),
    ];
  };

  // ── The parts ──────────────────────────────────────────────────────────────────────────────────────────────────────
  let lists = 0;
  const body: Child[] = [];
  // Somewhere to sign never stands alone on a page: the last thing said comes with it.
  const lastSaid = kind.sign && !plan.data.length ? plan.parts.at(-1)?.blocks.at(-1) : undefined;
  for (const p of plan.parts) {
    if (p.title) body.push(new Paragraph({ heading: HeadingLevel.HEADING_1, ...(numbered && p.id !== 'short' ? { numbering: { reference: 'heads', level: 0 } } : {}), children: [new TextRun({ text: p.title })] }));
    let first = 0;
    for (const b of p.blocks) {
      const held = b === lastSaid ? { keepNext: true } : {};
      switch (b.k) {
        case 'text':
          body.push(para(b.runs, p.role === 'summary' && first++ < 3 ? 'Lead' : 'Normal', held));
          break;
        case 'head':
          body.push(new Paragraph({ heading: b.level === 3 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3, ...(numbered && b.level === 3 && p.title ? { numbering: { reference: 'heads', level: 1 } } : {}), children: runs(b.runs) }));
          break;
        case 'list': {
          const instance = ++lists;
          b.items.forEach((it, i) => {
            const level = Math.min(it.deep, 3);
            const after = i === b.items.length - 1 ? { spacing: { after: tw(9) }, ...held } : i > b.items.length - 5 ? held : {};
            if (it.tick !== undefined) body.push(new Paragraph({ style: 'ListParagraph', indent: { left: tw(18 * (level + 1)), hanging: tw(18) }, tabStops: [{ type: TabStopType.LEFT, position: tw(18 * (level + 1)) }], ...after, children: [new TextRun({ text: it.tick ? '\u2611' : '\u2610', font: BOX, color: accent }), new TextRun({ text: '\t' }), ...runs(it.runs)] }));
            else body.push(new Paragraph({ style: 'ListParagraph', numbering: { reference: it.n ? 'steps' : 'dots', level, instance }, ...after, children: runs(it.runs) }));
          });
          break;
        }
        case 'table':
          body.push(...tableOf(b, undefined, b === lastSaid));
          break;
        case 'figure':
          body.push(...(await figureOf(b.spec, b.says ?? '', b === lastSaid)));
          break;
        case 'quote':
          b.paras.forEach((q) => body.push(para(q, 'Quote')));
          if (b.cite) body.push(para([{ t: b.cite, fill: skin.muted }], 'Quote', { spacing: { before: 0, after: tw(10) }, run: { size: hp(9.5) } } as Partial<IParagraphOptions>));
          break;
        case 'callout': {
          const colour = b.tone === 'note' ? skin.accent : skin[b.tone];
          const solid = skin.fill === 'solid';
          const edge = solid ? rule(mix('#ffffff', colour, 0.1), 0.5, 8) : rule(colour, 0.9, 8);
          const look = { border: { top: edge, bottom: edge, left: edge, right: edge }, indent: { left: tw(9), right: tw(9) }, keepLines: true, ...(solid ? { shading: { type: ShadingType.CLEAR, color: 'auto', fill: hex(mix('#ffffff', colour, 0.1)) } } : {}) };
          const kids = [...(b.title ? [[{ t: b.title, b: true, fill: colour }] as Run[]] : []), ...b.paras];
          kids.forEach((q, i) => body.push(para(q, 'Normal', { ...look, keepNext: i < kids.length - 1 || b === lastSaid, spacing: { before: i ? 0 : tw(10), after: i < kids.length - 1 ? tw(3) : tw(14) } })));
          break;
        }
        case 'code': {
          const lines = b.text.split('\n');
          lines.forEach((t, i) => body.push(new Paragraph({ style: 'Code', ...(i === lines.length - 1 ? { spacing: { after: tw(11) } } : {}), children: [new TextRun({ text: t || ' ' })] })));
          break;
        }
        case 'maths':
          try {
            body.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: tw(6), after: tw(10) }, children: [new Equation({ children: [...latexToMath(b.tex)] })] }));
          } catch {
            body.push(para([{ t: b.tex, m: true }]));
          }
          break;
        case 'picture': {
          const f = o.pictures?.get(b.src);
          const s = f ? sizeOf(f.data) : null;
          if (!f || !s) {
            if (b.alt) body.push(para([{ t: b.alt, i: true, fill: skin.muted }]));
            break;
          }
          const wide = Math.min(W, b.w ? b.w * 0.75 : s.w * 0.75, (480 * s.w) / s.h);
          body.push(new Paragraph({ style: 'Figure', keepNext: !!b.alt, spacing: { before: tw(8), after: tw(b.alt ? 3 : 12) }, children: [new ImageRun({ type: f.type === 'jpeg' ? 'jpg' : f.type, data: f.data, transformation: { width: px(wide), height: px((wide * s.h) / s.w) }, altText: { name: b.alt || 'Picture', description: b.alt || '', title: '' } })] }));
          if (b.alt) body.push(para([{ t: b.alt, fill: skin.muted }], 'Caption', { keepNext: false, spacing: { before: 0, after: tw(12) } }));
          break;
        }
      }
    }
  }
  if (plan.data.length) {
    body.push(new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: 'The numbers behind the figures' })] }));
    for (const d of plan.data) body.push(...tableOf(d.table, d.title, !!kind.sign && d === plan.data.at(-1)));
  }
  if (kind.sign) {
    body.push(new Table({
      width: { size: tw(W), type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      rows: [new TableRow({ cantSplit: true, height: { value: tw(52), rule: HeightRule.ATLEAST }, children: kind.sign.map((s) => new TableCell({ margins: pad, borders: { top: rule(skin.ink, 1), bottom: rule(skin.ink, 1), left: rule(skin.ink, 1), right: rule(skin.ink, 1) }, children: [para([{ t: s, fill: skin.muted }], 'TableText')] })) })],
    }));
  }

  // ── How it opens ───────────────────────────────────────────────────────────────────────────────────────────────────
  const label = kind.label;
  const facts = ([['For', recipe.forWhom], ['By', recipe.by || extra.brandName], ['Date', recipe.day0 ?? (own ? '' : extra.today)], ['Version', recipe.version], ['Number', recipe.number]] as [string, string | undefined][]).filter((x): x is [string, string] => !!x[1]);
  const band = kind.cover && (style.cover === 'band' || style.cover === 'split');
  const onBand = band ? hex(skin.onAccent) : ink;
  const logoFile = extra.logo ? o.pictures?.get(band && extra.logo.dark ? extra.logo.dark : extra.logo.src) : undefined;
  const logoSize = logoFile ? sizeOf(logoFile.data) : null;
  // A logo with no version for dark ground is set on a white plate there.
  const plate = band && !!extra.logo && !extra.logo.dark;
  const mark = logoFile && logoSize ? new Paragraph({ spacing: { after: plate ? 0 : tw(20) }, children: [new ImageRun({ type: logoFile.type === 'jpeg' ? 'jpg' : logoFile.type, data: logoFile.data, transformation: { width: px(Math.min(140, (30 * logoSize.w) / logoSize.h)), height: px(Math.min(30, (140 * logoSize.h) / logoSize.w)) }, altText: { name: 'Logo', description: extra.brandName ? `${extra.brandName} logo` : 'Logo', title: '' } })] }) : null;
  const logo: (Paragraph | Table)[] = !mark || !logoSize ? [] : !plate ? [mark] : [new Table({
    width: { size: tw(Math.min(140, (30 * logoSize.w) / logoSize.h) + 20), type: WidthType.DXA },
    columnWidths: [tw(Math.min(140, (30 * logoSize.w) / logoSize.h) + 20)],
    layout: TableLayoutType.FIXED,
    rows: [new TableRow({ children: [new TableCell({ margins: { marginUnitType: WidthType.DXA, top: tw(7), bottom: tw(7), left: tw(10), right: tw(10) }, shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'FFFFFF' }, borders: { top: none, bottom: none, left: none, right: none }, children: [mark] })] })],
  }), new Paragraph({ spacing: { before: 0, after: tw(8) }, children: [] })];
  const cellsOf = (all: { label: string; value: string; share: number; big?: boolean }[], W = w - M.l - M.r, open = false) => {
    const sum = all.reduce((a, c) => a + c.share, 0);
    return new Table({
      width: { size: tw(W), type: WidthType.DXA },
      columnWidths: all.map((c) => tw((W * c.share) / sum)),
      layout: TableLayoutType.FIXED,
      rows: [new TableRow({ cantSplit: true, children: all.map((c) => new TableCell({ width: { size: tw((W * c.share) / sum), type: WidthType.DXA }, margins: { ...pad, top: tw(open ? 5 : 2.5), bottom: tw(2.5), ...(open ? { left: 0 } : {}) }, borders: open ? { top: rule(skin.ink, 0.8), bottom: none, left: none, right: none } : { top: rule(skin.ink, 0.8), bottom: rule(skin.ink, 0.8), left: rule(skin.ink, 0.8), right: rule(skin.ink, 0.8) }, children: [para([{ t: c.label, fill: skin.muted }], 'TableText', { run: { size: hp(6.5) } } as Partial<IParagraphOptions>), new Paragraph({ style: 'TableText', children: c.value === '#' ? [new TextRun({ children: [PageNumber.CURRENT] }), new TextRun({ text: ' of ' }), new TextRun({ children: [PageNumber.TOTAL_PAGES] })] : [new TextRun({ text: c.value, bold: c.big })] })] })) })],
    });
  };
  const numbers = (): Child[] => {
    const all = story.numbers.slice(0, 4);
    if (!all.length) return [];
    return [new Table({
      width: { size: tw(W), type: WidthType.DXA },
      columnWidths: all.map(() => tw(W / all.length)),
      layout: TableLayoutType.FIXED,
      rows: [new TableRow({ cantSplit: true, children: all.map((x) => new TableCell({ width: { size: tw(W / all.length), type: WidthType.DXA }, margins: { ...pad, top: tw(8), bottom: tw(6), left: 0 }, borders: { left: none, right: none, bottom: none, top: rule(skin.ink, 1) }, children: [new Paragraph({ spacing: { after: tw(1), line: 240 }, children: [new TextRun({ text: x.value, font: face.head, bold: true, size: hp(24), color: accent })] }), para([{ t: x.label }], 'TableText'), ...(x.note ? [para([{ t: x.note, fill: skin.muted }], 'TableText')] : [])] })) })],
    }), new Paragraph({ style: 'TableText', spacing: { after: tw(8) }, children: [] })];
  };
  const title = (color: string) => new Paragraph({ style: 'Title', children: [new TextRun({ text: plan.title, color })] });
  const sub = (color: string) => (plan.dek ? [new Paragraph({ style: 'Subtitle', children: [new TextRun({ text: plan.dek, color })] })] : []);
  const opening: Child[] = [];
  if (kind.cover) {
    const GRAND: FigureSpec['kind'][] = ['network', 'lanes', 'sankey', 'layers', 'flow', 'gantt', 'tree', 'roadmap', 'timeline'];
    const lead = plan.parts.flatMap((p) => p.blocks).flatMap((b) => (b.k === 'figure' && GRAND.includes(b.spec.kind) ? [b.spec] : [])).sort((a, b) => GRAND.indexOf(a.kind) - GRAND.indexOf(b.kind))[0];
    if (band) {
      opening.push(new Table({
        width: { size: tw(w), type: WidthType.DXA },
        columnWidths: [tw(w)],
        indent: { size: -tw(M.l), type: WidthType.DXA },
        layout: TableLayoutType.FIXED,
        rows: [new TableRow({ height: { value: tw(430), rule: HeightRule.ATLEAST }, children: [new TableCell({ width: { size: tw(w), type: WidthType.DXA }, margins: { marginUnitType: WidthType.DXA, top: tw(48), bottom: tw(34), left: tw(M.l), right: tw(M.r) }, verticalAlign: VerticalAlignTable.BOTTOM, shading: { type: ShadingType.CLEAR, color: 'auto', fill: accent }, borders: { top: none, bottom: none, left: none, right: none }, children: [...logo, new Paragraph({ style: 'Label', children: [new TextRun({ text: label, color: onBand })] }), title(onBand), ...sub(onBand)] })] })],
      }), new Paragraph({ spacing: { before: tw(14), after: tw(14) }, children: [] }), ...numbers());
    } else {
      opening.push(...logo, new Paragraph({ style: 'Label', spacing: { before: tw(style.cover === 'drawing' ? 6 : 120), after: tw(6) }, children: [new TextRun({ text: label })] }), title(ink), ...sub(ink));
      if (style.cover === 'drawing' && lead) opening.push(new Paragraph({ style: 'Figure', spacing: { before: tw(26), after: tw(26) }, children: [await pictureOf(drawingOf(lead, W, 330))] }));
      else opening.push(new Paragraph({ spacing: { after: tw(40) }, children: [] }));
      opening.push(...numbers());
    }
    if (facts.length) opening.push(cellsOf(facts.map(([l, v]) => ({ label: l, value: v, share: 1 })), W * Math.min(1, facts.length * 0.32), !frame));
    if (story.sub.length) opening.push(...story.sub.slice(0, 3).map((x, i) => para([{ t: x, fill: skin.muted }], 'TableText', { spacing: { before: tw(i ? 2 : 12), after: 0 } })));
  } else {
    opening.push(...logo, new Paragraph({ style: 'Label', children: [new TextRun({ text: label })] }), title(ink), ...sub(ink));
    const strip = [...story.sub.slice(0, 2), ...facts.map(([l, v]) => `${l}: ${v}`)].filter((x, i, a) => a.indexOf(x) === i);
    if (strip.length) opening.push(para([{ t: strip.join('   \u00b7   '), fill: skin.muted }], 'TableText', { spacing: { before: 0, after: tw(14) }, border: { bottom: rule(skin.ink, 1, 7) } }));
    if (kind.strip) for (const p of story.people) if (p.names.length) opening.push(para([{ t: `${p.label}: `, b: true }, { t: p.names.join(', ') }], 'TableText', { spacing: { after: tw(4) } }));
    opening.push(...numbers());
  }
  const pageBreak = () => new Paragraph({ children: [new PageBreak()] });
  const contents: Child[] = kind.contents && plan.parts.filter((p) => p.title).length > 2
    ? [new Paragraph({ style: 'ContentsHeading', children: [new TextRun({ text: 'Contents' })] }), new TableOfContents('Contents', { hyperlink: true, headingStyleRange: '1-2', tabLeader: 'none' }), pageBreak()]
    : [];

  // ── Around the page ────────────────────────────────────────────────────────────────────────────────────────────────
  const edge = frame ? rule(skin.ink, style.frame === 'zones' ? 1.2 : 0.8, 24) : null;
  const page = (cover: boolean) => ({
    page: {
      size: { width: tw(w), height: tw(h) },
      margin: { left: tw(M.l), right: tw(M.r), top: tw(cover ? (band ? 0 : 56) : M.t), bottom: tw(M.b), header: tw(36), footer: tw(frame ? 30 : 32) },
      ...(edge ? { borders: { pageBorders: { display: PageBorderDisplay.ALL_PAGES, offsetFrom: PageBorderOffsetFrom.PAGE }, pageBorderTop: edge, pageBorderBottom: edge, pageBorderLeft: edge, pageBorderRight: edge } } : {}),
    },
  });
  const running = new Header({ children: [new Paragraph({ style: 'Header', ...(style.start === 'plain' ? {} : { border: { bottom: rule(skin.hair, 0.5, 5) } }), children: [new TextRun({ text: plan.title }), new TextRun({ text: `\t${label}` })] })] });
  const foot = new Footer({
    children: style.frame === 'zones'
      ? [cellsOf([{ label: 'Title', value: plan.title, share: 4, big: true }, { label: 'Document', value: recipe.number ? `${label} ${recipe.number}` : label, share: 2 }, ...(recipe.day0 ?? extra.today ? [{ label: 'Date', value: (recipe.day0 ?? extra.today)!, share: 1.6 }] : []), { label: 'Sheet', value: '#', share: 1 }]), new Paragraph({ style: 'Footer', children: [] })]
      : [new Paragraph({ style: 'Footer', children: [new TextRun({ text: story.foot }), new TextRun({ children: ['\t', PageNumber.CURRENT, ' of ', PageNumber.TOTAL_PAGES] })] })],
  });
  const blank = { headers: { default: new Header({ children: [new Paragraph({ style: 'Header', children: [] })] }) }, footers: { default: new Footer({ children: [new Paragraph({ style: 'Footer', children: [] })] }) } };
  const level = (i: number, text: string, format: (typeof LevelFormat)[keyof typeof LevelFormat], colour: string) => ({ level: i, format, text, alignment: AlignmentType.LEFT, style: { run: { color: colour, bold: format !== LevelFormat.BULLET }, paragraph: { indent: { left: tw(18 * (i + 1)), hanging: tw(16) } } } });
  // A table that is the last thing there, and ends its page, would push that paragraph onto an empty one: there it takes no room.
  if (hairs.has(body.at(-1)!)) body[body.length - 1] = new Paragraph({ style: 'TableText', spacing: { before: 0, after: 0, line: tw(1), lineRule: LineRuleType.EXACT }, run: { vanish: true, size: 2 }, children: [] });
  const doc = new Document({
    title: plan.title,
    subject: label,
    creator: o.author || 'Ironleaf',
    description: plan.dek,
    pageNumbers: estimatePageNumbersWith({ guess: true }),
    styles: { default: { document: { run: { font: face.body, size: hp(10.5), color: ink, language: { value: 'en-AU' } } } }, paragraphStyles: styles },
    numbering: {
      config: [
        { reference: 'dots', levels: [0, 1, 2, 3].map((i) => level(i, i % 2 ? '\u2013' : '\u25aa', LevelFormat.BULLET, accent)) },
        { reference: 'steps', levels: [0, 1, 2, 3].map((i) => level(i, `%${i + 1}.`, i % 2 ? LevelFormat.LOWER_LETTER : LevelFormat.DECIMAL, accent)) },
        { reference: 'heads', levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1', alignment: AlignmentType.LEFT, style: { run: { color: accent }, paragraph: { indent: { left: tw(26), hanging: tw(26) } } } }, { level: 1, format: LevelFormat.DECIMAL, text: '%1.%2', alignment: AlignmentType.LEFT, style: { run: { color: accent }, paragraph: { indent: { left: tw(30), hanging: tw(30) } } } }] },
      ],
    },
    sections: kind.cover
      ? [{ properties: page(true), ...(band ? {} : blank), children: opening }, { properties: page(false), headers: { default: running }, footers: { default: foot }, children: [...contents, ...body] }]
      : [{ properties: { ...page(false), titlePage: true }, headers: { default: running, first: blank.headers.default }, footers: { default: foot, first: foot }, children: [...opening, ...body] }],
  });
  return Buffer.from(await Packer.toBuffer(doc));
}

export const wordsIn = (t: TableBlock): string => t.rows.map((r) => r.map(wordsOf).join(' ')).join('\n');
