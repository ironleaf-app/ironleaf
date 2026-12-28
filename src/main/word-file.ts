// SPDX-License-Identifier: AGPL-3.0-or-later
// A note written out as a Word file (9.0), from what src/shared/word-file.ts holds: real Word styles, lists, tables and
// headings, so it is a document to go on writing in, on the note's own paper with its page numbers. Nothing is fetched:
// pictures come as their own bytes.

import {
  AlignmentType, BorderStyle, Document, ExternalHyperlink, Footer, Header, HeadingLevel, HorizontalPositionAlign, HorizontalPositionRelativeFrom, ImageRun, LevelFormat, LineRuleType, Packer, PageNumber, PageOrientation, Paragraph,
  ShadingType, Table, TableCell, TableLayoutType, TableRow, TabStopType, TextRun, TextWrappingSide, TextWrappingType, UnderlineType, VerticalPositionRelativeFrom, WidthType, type ILevelsOptions, type ParagraphChild,
} from 'docx';
import { latexToMath, Math as Equation } from 'docx/math';
import { fontTableXml } from './design-export/docx';
import { pagePieces, paperBox, type Paper } from '../shared/paper';
import type { WordBlock, WordFile, WordPara, WordRun, WordTable } from '../shared/word-file';

/** Twips in a pixel, 96 to the inch. */
const TW = 15;
const tw = (px: number) => Math.round(px * TW);
/** Word counts letters in half points. */
const half = (px: number) => Math.max(2, Math.round(px * 1.5));
const hex = (v: unknown, otherwise: string): string => (typeof v === 'string' && /^[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : otherwise);
/** Word refuses a file with a control character in it. */
const clean = (v: unknown): string => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '');
const ALIGN = { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED } as const;
const HEADS = { h1: HeadingLevel.HEADING_1, h2: HeadingLevel.HEADING_2, h3: HeadingLevel.HEADING_3, h4: HeadingLevel.HEADING_4, h5: HeadingLevel.HEADING_5, h6: HeadingLevel.HEADING_6 } as const;
const STEP = 400;
const none = { style: BorderStyle.NONE, size: 0, color: 'auto' } as const;
const SYMBOLS = 'Segoe UI Symbol';
const MOST_BLOCKS = 40_000;

class Writer {
  constructor(readonly f: WordFile, readonly width: number) {}
  /** Each numbered list in turn, so every one counts from its own first number. */
  readonly lists = new Map<number, number>();

  run(r: WordRun, base: Partial<{ size: number; color: string; font: string }> = {}): ParagraphChild | null {
    if (r.maths) {
      try {
        return new Equation({ children: latexToMath(clean(r.maths)) });
      } catch {
        return new TextRun({ text: clean(r.maths), font: this.f.mono });
      }
    }
    if (r.picture) return this.picture(r.picture);
    if (r.br) return new TextRun({ break: 1 });
    const text = clean(r.text);
    if (!text) return null;
    const made = new TextRun({
      text,
      bold: r.bold || undefined,
      italics: r.italic || undefined,
      underline: r.under || r.link ? { type: UnderlineType.SINGLE } : undefined,
      strike: r.strike || undefined,
      color: r.link ? hex(r.color, hex(this.f.accent, '1F4E79')) : r.color ? hex(r.color, '000000') : base.color,
      shading: r.fill ? { type: ShadingType.CLEAR, color: 'auto', fill: hex(r.fill, 'FFF3B0') } : undefined,
      size: r.size ? half(r.size) : base.size,
      font: r.font ? clean(r.font) : base.font,
      superScript: r.sup || undefined,
      subScript: r.sub || undefined,
    });
    return r.link && /^(?:https?:|mailto:|tel:)/i.test(r.link) ? new ExternalHyperlink({ link: r.link, children: [made] }) : made;
  }

  picture(p: NonNullable<WordRun['picture']>): ParagraphChild | null {
    const m = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(p.data);
    if (!m || !(p.w > 0 && p.h > 0)) return p.alt ? new TextRun({ text: `[${clean(p.alt)}]`, italics: true }) : null;
    const fit = Math.min(1, this.width / TW / p.w);
    return new ImageRun({
      type: m[1] === 'png' ? 'png' : 'jpg',
      data: Buffer.from(m[2], 'base64'),
      transformation: { width: Math.max(1, Math.round(p.w * fit)), height: Math.max(1, Math.round(p.h * fit)) },
      altText: { name: clean(p.alt) || 'Picture', description: clean(p.alt), title: clean(p.alt) },
      ...(p.beside
        ? {
            floating: {
              horizontalPosition: { relative: HorizontalPositionRelativeFrom.COLUMN, align: p.beside === 'left' ? HorizontalPositionAlign.LEFT : HorizontalPositionAlign.RIGHT },
              verticalPosition: { relative: VerticalPositionRelativeFrom.PARAGRAPH, offset: 0 },
              wrap: { type: TextWrappingType.SQUARE, side: TextWrappingSide.BOTH_SIDES },
              margins: { top: 60000, bottom: 60000, left: p.beside === 'left' ? 0 : 150000, right: p.beside === 'left' ? 150000 : 0 },
            },
          }
        : {}),
    });
  }

  para(p: WordPara, inTable: boolean): Paragraph {
    const head = p.style && p.style in HEADS ? HEADS[p.style as keyof typeof HEADS] : undefined;
    const runs = p.runs.map((r) => this.run(r)).filter((x): x is ParagraphChild => !!x);
    const level = Math.min(8, Math.max(0, p.list?.level ?? 0));
    let numbering;
    if (p.list && !p.tick) {
      if (p.list.ordered && !this.lists.has(p.list.id)) this.lists.set(p.list.id, Math.max(0, Math.floor(p.list.from)));
      numbering = p.list.ordered ? { reference: `count-${this.lists.get(p.list.id) ?? 1}`, level, instance: p.list.id } : { reference: 'points', level };
    }
    const under = (p.indent ?? 0) * STEP;
    const tick = p.tick ? STEP * (level + 1) : 0;
    const panel = p.shade || p.bar;
    return new Paragraph({
      heading: head,
      style: p.style === 'title' ? 'Title' : p.style === 'quote' ? 'Quote' : p.style === 'code' ? 'Code' : p.style === 'caption' ? 'Caption' : undefined,
      alignment: p.align ? ALIGN[p.align] : undefined,
      numbering,
      pageBreakBefore: p.fresh || undefined,
      keepNext: p.keep || undefined,
      indent: tick ? { left: tick, hanging: 340 } : panel ? { left: under + 200, right: 120 } : under && !p.list ? { left: under } : undefined,
      tabStops: tick ? [{ type: TabStopType.LEFT, position: tick }] : undefined,
      shading: p.shade ? { type: ShadingType.CLEAR, color: 'auto', fill: hex(p.shade, 'F4F4F2') } : undefined,
      border: p.bar ? { left: { style: BorderStyle.SINGLE, size: 18, space: 8, color: hex(p.bar, '9A9A9A') } } : undefined,
      spacing: { ...(p.lead ? { line: Math.round(p.lead * 240), lineRule: LineRuleType.AUTO } : {}), ...(inTable || p.close ? { before: 0, after: inTable ? 0 : 40 } : {}) },
      children: p.tick ? [new TextRun({ text: p.tick === 'done' ? '\u2612' : '\u2610', font: SYMBOLS }), new TextRun({ text: '\t' }), ...runs] : runs,
    });
  }

  table(t: WordTable, width: number): Table | null {
    const rows = t.rows.filter((r) => r.cells.length);
    const cols = Math.min(63, Math.max(t.widths.length, ...rows.map((r) => r.cells.reduce((n, c) => n + (c.span ?? 1), 0))));
    if (!rows.length || !cols) return null;
    const share = Array.from({ length: cols }, (_, i) => Math.max(20, t.widths[i] || 80));
    const all = share.reduce((a, b) => a + b, 0);
    // As wide as it stands in the note, and never wider than the words.
    const whole = t.bare ? width : Math.min(width, tw(all));
    const widths = share.map((s) => Math.floor((s / all) * whole));
    const edge = t.bare ? none : { style: BorderStyle.SINGLE, size: 4, color: hex(this.f.rule, 'D0CCC0') };
    return new Table({
      width: { size: widths.reduce((a, b) => a + b, 0), type: WidthType.DXA },
      columnWidths: widths,
      layout: TableLayoutType.FIXED,
      borders: { top: edge, bottom: edge, left: edge, right: edge, insideHorizontal: edge, insideVertical: edge },
      rows: rows.map((r) => {
        let at = 0;
        const cells = r.cells.slice(0, cols).map((c) => {
          const span = Math.max(1, Math.min(cols - at, c.span ?? 1));
          const wide = widths.slice(at, at + span).reduce((a, b) => a + b, 0);
          at += span;
          const inside = this.blocks(c.blocks, wide - 200, !t.bare);
          return new TableCell({
            width: { size: wide, type: WidthType.DXA },
            columnSpan: span > 1 ? span : undefined,
            shading: c.fill ? { type: ShadingType.CLEAR, color: 'auto', fill: hex(c.fill, 'FFFFFF') } : undefined,
            margins: { top: 70, bottom: 70, left: 110, right: 110 },
            // A cell must end in a paragraph.
            children: inside.length && inside.at(-1) instanceof Paragraph ? inside : [...inside, new Paragraph({ spacing: { before: 0, after: 0 }, children: [] })],
          });
        });
        while (at < cols) cells.push(new TableCell({ width: { size: widths[at++], type: WidthType.DXA }, children: [new Paragraph({ children: [] })] }));
        return new TableRow({ tableHeader: r.head || undefined, cantSplit: true, children: cells });
      }),
    });
  }

  blocks(list: readonly WordBlock[], width: number, inTable = false): (Paragraph | Table)[] {
    const out: (Paragraph | Table)[] = [];
    for (const b of list.slice(0, MOST_BLOCKS)) {
      if (b.kind === 'rule') out.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, space: 1, color: hex(this.f.rule, 'D0CCC0') } }, spacing: { before: 0, after: 160 }, children: [] }));
      else if (b.kind === 'table') {
        const made = this.table(b, width);
        // Two tables with nothing between them become one in Word.
        if (made) out.push(made, new Paragraph({ spacing: { before: 0, after: 100, line: 120, lineRule: LineRuleType.EXACT }, children: [] }));
      } else out.push(this.para(b, inTable));
    }
    return out;
  }
}

function edgeLine(words: readonly [string, string, string], f: WordFile, width: number): Paragraph {
  const facts = { title: clean(f.title), date: clean(f.date) };
  const piece = (w: string) => pagePieces(clean(w), facts).map((x) => new TextRun(typeof x === 'string' ? { text: x } : { children: [x.of === 'page' ? PageNumber.CURRENT : PageNumber.TOTAL_PAGES] }));
  return new Paragraph({
    style: 'Header',
    tabStops: [{ type: TabStopType.CENTER, position: Math.round(width / 2) }, { type: TabStopType.RIGHT, position: width }],
    children: [...piece(words[0]), new TextRun({ text: '\t' }), ...piece(words[1]), new TextRun({ text: '\t' }), ...piece(words[2])],
  });
}

const steps = (ordered: boolean, from = 1): ILevelsOptions[] =>
  Array.from({ length: 9 }, (_, level) => ({
    level,
    format: ordered ? [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN][level % 3] : LevelFormat.BULLET,
    text: ordered ? `%${level + 1}.` : ['\u2022', '\u25E6', '\u25AA'][level % 3],
    alignment: AlignmentType.LEFT,
    start: level ? 1 : from,
    style: { paragraph: { indent: { left: STEP * (level + 1), hanging: 300 } } },
  }));

export async function wordFile(f: WordFile): Promise<Buffer> {
  const paper: Paper = f.paper;
  const box = paperBox(paper);
  const width = tw(box.w - 2 * box.x);
  const w = new Writer(f, width);
  const children = w.blocks(f.blocks, width);
  const lines = (edge: 'top' | 'bottom') => (paper[edge].some(Boolean) ? [edgeLine(paper[edge], f, width)] : [new Paragraph({ children: [] })]);
  const ink = hex(f.ink, '1B1D23');
  const heads = (['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const).map((k, i) => [k, i] as const);
  // One count for each number a list starts from; each list counts by itself.
  const froms = [...new Set([1, ...w.lists.values()])];
  const doc = new Document({
    title: clean(f.title),
    creator: '',
    lastModifiedBy: '',
    numbering: { config: [{ reference: 'points', levels: steps(false) }, ...froms.map((n) => ({ reference: `count-${n}`, levels: steps(true, n) }))] },
    styles: {
      default: {
        document: { run: { font: clean(f.font), size: half(f.size), color: ink }, paragraph: { spacing: { after: 160, line: Math.round(f.lead * 240), lineRule: LineRuleType.AUTO } } },
        title: { run: { font: clean(f.heads.title.font), size: half(f.heads.title.size), bold: true, color: hex(f.heads.title.color, ink) }, paragraph: { spacing: { after: 280, line: 280, lineRule: LineRuleType.AUTO } } },
        ...Object.fromEntries(heads.map(([k, i]) => [`heading${i + 1}`, { run: { font: clean(f.heads[k].font), size: half(f.heads[k].size), bold: true, italics: false, color: hex(f.heads[k].color, ink) }, paragraph: { keepNext: true, spacing: { before: i < 2 ? 320 : 240, after: 100, line: 290, lineRule: LineRuleType.AUTO } } }])),
      },
      paragraphStyles: [
        { id: 'Quote', name: 'Quote', basedOn: 'Normal', quickFormat: true, run: { italics: true }, paragraph: { indent: { left: 300 }, border: { left: { style: BorderStyle.SINGLE, size: 12, space: 10, color: hex(f.rule, 'D0CCC0') } } } },
        { id: 'Code', name: 'Code', basedOn: 'Normal', quickFormat: true, run: { font: clean(f.mono), size: half(f.size * 0.86) }, paragraph: { alignment: AlignmentType.LEFT, spacing: { line: 276, lineRule: LineRuleType.AUTO } } },
        { id: 'Caption', name: 'caption', basedOn: 'Normal', quickFormat: true, run: { size: half(f.size * 0.86), italics: true }, paragraph: { alignment: AlignmentType.CENTER } },
        { id: 'Header', name: 'header', basedOn: 'Normal', run: { size: 17 }, paragraph: { spacing: { before: 0, after: 0 } } },
      ],
    },
    sections: [
      {
        properties: {
          titlePage: paper.plainFirst || undefined,
          page: {
            // Word turns the paper itself for a page on its side.
            size: { width: tw(paper.sideways ? box.h : box.w), height: tw(paper.sideways ? box.w : box.h), orientation: paper.sideways ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT },
            margin: { top: tw(box.y), bottom: tw(box.y), left: tw(box.x), right: tw(box.x), header: tw(box.y / 2 - 8), footer: tw(box.y / 2 - 8) },
          },
        },
        headers: { default: new Header({ children: lines('top') }), ...(paper.plainFirst ? { first: new Header({ children: [new Paragraph({ children: [] })] }) } : {}) },
        footers: { default: new Footer({ children: lines('bottom') }), ...(paper.plainFirst ? { first: new Footer({ children: [new Paragraph({ children: [] })] }) } : {}) },
        children: children.length ? children : [new Paragraph({ children: [] })],
      },
    ],
  });
  // What kind of letters each font has, so a computer without it puts a like one in its place.
  return Packer.toBuffer(doc, false, [{ path: 'word/fontTable.xml', data: fontTableXml([...new Set([f.font, f.mono, ...Object.values(f.heads).map((h) => h.font), SYMBOLS].map(clean))]) }]);
}

/** What the window hands over, checked to be what it should be before a file is made of it. */
export function isWordFile(x: unknown): x is WordFile {
  const f = x as WordFile | null;
  return !!f && typeof f === 'object' && Array.isArray(f.blocks) && typeof f.title === 'string' && typeof f.font === 'string' && typeof f.size === 'number' && !!f.heads?.title && !!f.paper && Array.isArray(f.paper.top) && Array.isArray(f.paper.bottom);
}
