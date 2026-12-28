// SPDX-License-Identifier: AGPL-3.0-or-later
// A design as a PowerPoint file somebody can go on working in. Nothing in it is a picture of a page: headlines are real
// titles, words are text boxes, tables are tables, the plain charts are PowerPoint's own with their numbers behind them, and
// every other figure is shapes, grouped so it moves as one. The paper and the frame are in the slide master, and the colours
// are the theme's, so changing the theme changes the deck.
//
// pptxgenjs makes the package, the charts and the notes; the shapes are written here.

import { deflateSync } from 'node:zlib';
import JSZip from 'jszip';
import PptxGenJS from 'pptxgenjs';
import { firstLine, type GroundInk, type Ink, type Pt, type RichInk, type Run, type TableInk, type WordsInk } from '../../shared/figure/ink';
import type { Skin } from '../../shared/figure/skin';
import { mix } from '../../shared/figure/skin';
import { widthOf } from '../../shared/figure/measure';
import { tell, type FigureSpec } from '../../shared/figure/spec';
import type { Made, Page } from '../../shared/press';

export interface OfficeExtra {
  author?: string;
  /** Each picture's bytes, by the address the page uses. */
  pictures?: ReadonlyMap<string, { data: Buffer; type: 'png' | 'jpeg' | 'gif' }>;
}

const EMU = 12700;
const e = (pt: number) => Math.round(pt * EMU);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const hex = (c: string) => c.replace('#', '').toUpperCase();
/** A typeface's name, off the front of its CSS list. */
export const faceName = (css: string) => /^\s*['"]?([^'",]+)/.exec(css)?.[1].trim() ?? 'Arial';

/** The theme's own names for the style's colours, so a deck recolours as one. */
function themed(skin: Skin): (c: string) => string {
  const names = new Map<string, string>();
  skin.series.slice(0, 6).forEach((c, i) => names.set(hex(c), `accent${i + 1}`));
  names.set(hex(skin.accent), 'accent1');
  names.set(hex(skin.soft), 'bg2');
  names.set(hex(skin.muted), 'tx2');
  names.set(hex(skin.paper), 'bg1');
  names.set(hex(skin.ink), 'tx1');
  return (c) => (names.has(hex(c)) ? `<a:schemeClr val="${names.get(hex(c))}"/>` : `<a:srgbClr val="${hex(c)}"/>`);
}

/** Writes marks as PowerPoint shapes. */
class Shapes {
  private id: number;
  readonly links: string[] = [];
  readonly out: string[] = [];
  private readonly colour: (c: string) => string;
  constructor(readonly skin: Skin, from: number) {
    this.id = from;
    this.colour = themed(skin);
  }
  private solid(c: string): string {
    return `<a:solidFill>${this.colour(c)}</a:solidFill>`;
  }
  private fill(i: { fill?: string; hatch?: string }): string {
    if (i.hatch) return `<a:pattFill prst="wdUpDiag"><a:fgClr>${this.colour(i.hatch)}</a:fgClr><a:bgClr>${this.colour(i.fill ?? this.skin.paper)}</a:bgClr></a:pattFill>`;
    return i.fill ? this.solid(i.fill) : '<a:noFill/>';
  }
  private edge(i: { stroke?: string; sw?: number; dash?: boolean; head?: 'end' | 'both' }): string {
    if (!i.stroke) return '<a:ln><a:noFill/></a:ln>';
    const head = '<a:headEnd type="triangle" w="med" len="med"/>';
    return `<a:ln w="${e(i.sw ?? this.skin.sw)}">${this.solid(i.stroke)}${i.dash ? '<a:prstDash val="dash"/>' : ''}<a:miter lim="800000"/>${i.head === 'both' ? head : ''}${i.head ? head.replace('headEnd', 'tailEnd') : ''}</a:ln>`;
  }
  private xfrm(x: number, y: number, w: number, h: number): string {
    return `<a:xfrm><a:off x="${e(x)}" y="${e(y)}"/><a:ext cx="${Math.max(0, e(w))}" cy="${Math.max(0, e(h))}"/></a:xfrm>`;
  }
  private open(name: string, o: { box?: boolean; ph?: string; alt?: string } = {}): string {
    const id = this.id++;
    return `<p:nvSpPr><p:cNvPr id="${id}" name="${esc(name)}"${o.alt ? ` descr="${esc(o.alt)}"` : ''}/><p:cNvSpPr${o.box ? ' txBox="1"' : ''}/><p:nvPr>${o.ph ?? ''}</p:nvPr></p:nvSpPr>`;
  }
  private rpr(size: number, o: { bold?: boolean; italic?: boolean; strike?: boolean; under?: boolean; up?: 'sup' | 'sub'; colour: string; face: string; mark?: string; link?: string }): string {
    return `<a:rPr lang="en-AU" sz="${Math.max(100, Math.round(size * 100))}"${o.bold ? ' b="1"' : ' b="0"'}${o.italic ? ' i="1"' : ''}${o.under ? ' u="sng"' : ''}${o.strike ? ' strike="sngStrike"' : ''}${o.up ? ` baseline="${o.up === 'sup' ? 30000 : -25000}"` : ''} dirty="0">${this.solid(o.colour)}${o.mark ? `<a:highlight><a:srgbClr val="${hex(o.mark)}"/></a:highlight>` : ''}<a:latin typeface="${esc(o.face)}"/><a:cs typeface="${esc(o.face)}"/>${o.link ? `<a:hlinkClick r:id="${o.link}"/>` : ''}</a:rPr>`;
  }
  private run(r: Run, size: number, face: string, colour: string, bold = false): string {
    const { skin } = this;
    let link: string | undefined;
    if (r.a && /^(?:https?:|mailto:)/i.test(r.a)) {
      link = `rIdL${this.links.length + 1}`;
      this.links.push(r.a);
    }
    return `<a:r>${this.rpr(r.m ? size * 0.92 : size, { bold: bold || r.b, italic: r.i, strike: r.s, up: r.up, colour: r.fill ?? colour, face: r.m ? faceName(skin.faces.mono.css) : face, ...(r.hl ? { mark: skin.mark } : {}), ...(link ? { link, under: true } : {}) })}<a:t>${esc(r.t)}</a:t></a:r>`;
  }
  /** The runs of broken lines put back into the sentences they came from, so the words flow again when they are edited. */
  private flowing(i: RichInk): string {
    const face = faceName(this.skin.faces[i.face].css);
    const code = i.face === 'mono';
    let s = '';
    i.lines.forEach((l, k) => {
      s += l.runs.map((r) => this.run(r, i.size, face, i.fill)).join('');
      if (k === i.lines.length - 1) return;
      if (code || l.end === 'line') s += '<a:br/>';
      else if (l.end !== 'cut') s += this.run({ t: ' ' }, i.size, face, i.fill);
    });
    return s;
  }
  private para(inner: string, align: 'left' | 'center' | 'right', lead: number): string {
    return `<a:p><a:pPr algn="${align === 'center' ? 'ctr' : align === 'right' ? 'r' : 'l'}" marL="0" indent="0"><a:lnSpc><a:spcPts val="${Math.round(lead * 100)}"/></a:lnSpc><a:spcBef><a:spcPts val="0"/></a:spcBef><a:buNone/></a:pPr>${inner}</a:p>`;
  }
  private words(i: WordsInk): string {
    const f = this.skin.faces[i.face];
    return i.lines.map((l, k) => `${k ? '<a:br/>' : ''}<a:r>${this.rpr(i.size, { bold: i.bold, colour: i.fill, face: faceName(f.css) })}<a:t>${esc(l)}</a:t></a:r>`).join('');
  }
  private body(anchor: 't' | 'ctr' | 'b', wrap = true, inner = ''): string {
    return `<p:txBody><a:bodyPr wrap="${wrap ? 'square' : 'none'}" lIns="0" tIns="0" rIns="0" bIns="0" anchor="${anchor}"><a:noAutofit/></a:bodyPr><a:lstStyle/>${inner}</p:txBody>`;
  }
  private path(pts: Pt[], close: boolean): { x: number; y: number; w: number; h: number; geom: string } {
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    const [w, h] = [Math.max(...xs) - x, Math.max(...ys) - y];
    const at = (p: Pt) => `<a:pt x="${e(p[0] - x)}" y="${e(p[1] - y)}"/>`;
    return { x, y, w, h, geom: `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="${e(w)}" h="${e(h)}"${close ? '' : ' fill="none"'}><a:moveTo>${at(pts[0])}</a:moveTo>${pts.slice(1).map((p) => `<a:lnTo>${at(p)}</a:lnTo>`).join('')}${close ? '<a:close/>' : ''}</a:path></a:pathLst></a:custGeom>` };
  }

  /** One mark. A box may take the words that stand in it, so they move together. */
  mark(i: Ink, inside?: WordsInk): string {
    switch (i.k) {
      case 'box': {
        const round = i.r ? Math.min(0.5, i.r / Math.min(i.w, i.h)) : 0;
        const geom = round ? `<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${Math.round(round * 100000)}"/></a:avLst></a:prstGeom>` : '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>';
        const text = inside ? this.body('ctr', false, this.para(this.words(inside), 'center', inside.size * inside.lead)) : this.body('ctr', true, '<a:p><a:endParaRPr lang="en-AU" sz="800"/></a:p>');
        return `<p:sp>${this.open(inside ? inside.lines.join(' ').slice(0, 40) : 'Box')}<p:spPr>${this.xfrm(i.x, i.y, i.w, i.h)}${geom}${this.fill(i)}${this.edge(i)}</p:spPr>${text}</p:sp>`;
      }
      case 'oval':
        return `<p:sp>${this.open(inside ? inside.lines.join(' ') : 'Dot')}<p:spPr>${this.xfrm(i.cx - i.rx, i.cy - i.ry, i.rx * 2, i.ry * 2)}<a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom>${this.fill(i)}${this.edge(i)}</p:spPr>${inside ? this.body('ctr', false, this.para(this.words(inside), 'center', inside.size * inside.lead)) : this.body('ctr', true, '<a:p><a:endParaRPr lang="en-AU" sz="800"/></a:p>')}</p:sp>`;
      case 'shape': {
        const p = this.path(i.pts, true);
        return `<p:sp>${this.open(inside ? inside.lines.join(' ').slice(0, 40) : 'Shape')}<p:spPr>${this.xfrm(p.x, p.y, p.w, p.h)}${p.geom}${this.fill(i)}${this.edge(i)}</p:spPr>${inside ? this.body('ctr', false, this.para(this.words(inside), 'center', inside.size * inside.lead)) : this.body('ctr', true, '<a:p><a:endParaRPr lang="en-AU" sz="800"/></a:p>')}</p:sp>`;
      }
      case 'line': {
        if (i.pts.length === 2) {
          const [[x1, y1], [x2, y2]] = i.pts;
          const id = this.id++;
          return `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="${id}" name="Line"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr><a:xfrm${x2 < x1 ? ' flipH="1"' : ''}${y2 < y1 ? ' flipV="1"' : ''}><a:off x="${e(Math.min(x1, x2))}" y="${e(Math.min(y1, y2))}"/><a:ext cx="${e(Math.abs(x2 - x1))}" cy="${e(Math.abs(y2 - y1))}"/></a:xfrm><a:prstGeom prst="line"><a:avLst/></a:prstGeom>${this.edge(i)}</p:spPr></p:cxnSp>`;
        }
        const p = this.path(i.pts, false);
        return `<p:sp>${this.open('Line')}<p:spPr>${this.xfrm(p.x, p.y, p.w, p.h)}${p.geom}<a:noFill/>${this.edge(i)}</p:spPr>${this.body('ctr', true, '<a:p><a:endParaRPr lang="en-AU" sz="800"/></a:p>')}</p:sp>`;
      }
      case 'words': {
        // Set where its first line stands, a little wider than it needs: another machine's letters measure a touch differently.
        const high = i.lines.length * i.size * i.lead;
        const spare = i.w * 0.04 + 3;
        const x = i.align === 'center' ? i.x - spare / 2 : i.align === 'right' ? i.x - spare : i.x;
        return `<p:sp>${this.open(i.lines.join(' ').slice(0, 40) || 'Words', { box: true })}<p:spPr>${this.xfrm(x, firstLine(i), i.w + spare, high)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>${this.body('t', i.lines.length < 2, this.para(this.words(i), i.align, i.size * i.lead))}</p:sp>`;
      }
      case 'rich': {
        const high = i.lines.length * i.size * i.lead;
        const [x, wide] = this.across(i);
        const first = i.lines[0]?.runs.map((r) => r.t).join('').slice(0, 40) || 'Words';
        return `<p:sp>${this.open(first, { box: true })}<p:spPr>${this.xfrm(x, i.y, wide, high)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>${this.body('t', true, this.para(this.flowing(i), i.align, i.size * i.lead))}</p:sp>`;
      }
      case 'html':
        return `<p:sp>${this.open('Formula', { box: true })}<p:spPr>${this.xfrm(i.x, i.y, i.w, i.h)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>${this.body('ctr', true, this.para(`<a:r>${this.rpr(i.size, { italic: true, colour: i.fill, face: 'Cambria Math' })}<a:t>${esc(i.words)}</a:t></a:r>`, 'left', i.size * 1.3))}</p:sp>`;
      default:
        return '';
    }
  }
  /** Where words start and how wide their box is: lines made even stay even, with a little room for another machine's letters. */
  private across(i: RichInk): [x: number, w: number] {
    const longest = Math.max(0, ...i.lines.map((l) => l.w));
    const w = i.lines.length > 1 ? Math.min(i.w * 1.02 + 2, longest * 1.035 + 3) : i.w * 1.02 + 2;
    return [i.align === 'center' ? i.x + (i.w - w) / 2 : i.align === 'right' ? i.x + i.w - w : i.x, w];
  }
  private titleBox(i: RichInk): [number, number, number, number] {
    const [x, w] = this.across(i);
    return [x, i.y, w, Math.max(i.lines.length, 1) * i.size * i.lead];
  }
  /** The headline, in the slide's own title place. */
  title(i: RichInk): string {
    return `<p:sp>${this.open('Title', { ph: '<p:ph type="title"/>' })}<p:spPr>${this.xfrm(...this.titleBox(i))}</p:spPr>${this.body('t', true, this.para(this.flowing(i), i.align, i.size * i.lead))}</p:sp>`;
  }
  /** Marks one after another; a word standing in the middle of the box before it goes inside that box. */
  marks(ink: readonly Ink[]): string {
    const taken = new Map<Ink, WordsInk>();
    const gone = new Set<Ink>();
    ink.forEach((w, k) => {
      if (w.k !== 'words' || w.align !== 'center' || w.at !== 'middle') return;
      const [cx, cy] = [w.x + w.w / 2, w.y + w.h / 2];
      for (let j = k - 1; j >= 0 && j > k - 40; j--) {
        const b = ink[j];
        if (taken.has(b)) continue;
        const box = b.k === 'box' ? [b.x, b.y, b.w, b.h] : b.k === 'oval' ? [b.cx - b.rx, b.cy - b.ry, b.rx * 2, b.ry * 2] : null;
        if (!box || Math.abs(box[0] + box[2] / 2 - cx) > 1.2 || Math.abs(box[1] + box[3] / 2 - cy) > 1.2 || box[2] < w.w * 0.8 || box[2] > w.w * 1.8) continue;
        taken.set(b, w);
        gone.add(w);
        return;
      }
    });
    return ink.map((i) => (gone.has(i) ? '' : this.mark(i, taken.get(i)))).join('');
  }
  group(name: string, alt: string, x: number, y: number, w: number, h: number, inner: string): string {
    const box = `<a:off x="${e(x)}" y="${e(y)}"/><a:ext cx="${e(w)}" cy="${e(h)}"/>`;
    return `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${this.id++}" name="${esc(name)}" descr="${esc(alt)}"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm>${box}${box.replace('a:off', 'a:chOff').replace('a:ext', 'a:chExt')}</a:xfrm></p:grpSpPr>${inner}</p:grpSp>`;
  }
  table(t: TableInk): string {
    const { skin } = this;
    const face = faceName(skin.faces.label.css);
    const side = (tag: string, c: string | null, w = skin.sw) => (c ? `<a:${tag} w="${e(w)}" cap="flat" cmpd="sng" algn="ctr">${this.solid(c)}<a:prstDash val="solid"/></a:${tag}>` : `<a:${tag} w="0"><a:noFill/></a:${tag}>`);
    const rows = t.rows.map((r, k) => {
      const head = r.kind === 'head';
      const next = t.rows[k + 1];
      const cells = r.cells.map((c) => {
        const colour = head && t.band && t.band === skin.ink ? skin.paper : skin.ink;
        const dot = c.dot ? `<a:r>${this.rpr(t.size, { colour: c.dot, face })}<a:t>\u25cf </a:t></a:r>` : '';
        const inner = dot + c.runs.map((x) => this.run(x, t.size, face, colour, r.kind !== 'row')).join('');
        const up = Math.max(0, (r.h - t.size * 1.32) / 2 - 0.2);
        const pad = Math.min(up, t.size * 0.46);
        return `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:pPr algn="${c.align === 'center' ? 'ctr' : c.align === 'right' ? 'r' : 'l'}"><a:lnSpc><a:spcPts val="${Math.round(t.size * 132)}"/></a:lnSpc><a:buNone/></a:pPr>${inner}${inner ? '' : `<a:endParaRPr lang="en-AU" sz="${Math.round(t.size * 100)}"/>`}</a:p></a:txBody><a:tcPr marL="${e(t.pad)}" marR="${e(t.pad)}" marT="${e(pad)}" marB="${e(pad)}" anchor="${head ? 'b' : 't'}">${side('lnL', null)}${side('lnR', null)}${side('lnT', head || r.kind === 'total' ? skin.ink : null, skin.sw * 1.2)}${side('lnB', head || r.kind === 'total' || next?.kind === 'total' ? skin.ink : skin.hair, head ? skin.sw * 1.2 : skin.sw * 0.8)}${head && t.band ? this.solid(t.band) : '<a:noFill/>'}</a:tcPr></a:tc>`;
      });
      return `<a:tr h="${e(r.h)}">${cells.join('')}</a:tr>`;
    });
    return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${this.id++}" name="Table"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${e(t.x)}" y="${e(t.y)}"/><a:ext cx="${e(t.w)}" cy="${e(t.h)}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1"${t.rows.at(-1)?.kind === 'total' ? ' lastRow="1"' : ''}/><a:tblGrid>${t.cols.map((w) => `<a:gridCol w="${e(w)}"/>`).join('')}</a:tblGrid>${rows.join('')}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
  }
}

// ── The paper: squares, dots or lines, as one small picture in the master ────────────────────────────────────────────────

/** The paper with its squares, drawn dot by dot: no window needed, and a few kilobytes. */
export function groundPng(g: GroundInk, paper: string, w: number, h: number, k = 2): Buffer {
  const [W, H] = [Math.round(w * k), Math.round(h * k)];
  const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const [p, fine, strong] = [rgb(paper), rgb(g.fine), rgb(g.strong)];
  const raw = Buffer.alloc((W * 3 + 1) * H);
  // Which columns and rows are a line, and which kind.
  const lines = (n: number) => {
    const out = new Uint8Array(n);
    for (let i = 1; ; i++) {
      const at = Math.round(i * g.step * k) - 1;
      if (at >= n) return out;
      out[at] = g.kind === 'grid' && g.every > 1 && i % g.every === 0 ? 2 : 1;
    }
  };
  const [cx, cy] = [lines(W), lines(H)];
  const near = (n: number) => {
    const s = g.step * k;
    const m = (n + 0.5) % s;
    return Math.abs(m - s / 2);
  };
  for (let y = 0, at = 0; y < H; y++) {
    raw[at++] = 0;
    const dy = g.kind === 'dots' ? near(y) : 0;
    for (let x = 0; x < W; x++) {
      const line = g.kind === 'grid' ? Math.max(cx[x], cy[y]) : g.kind === 'ruled' ? cy[y] : dy < 1.2 && near(x) < 1.2 ? 2 : 0;
      const c = line === 2 ? strong : line ? fine : p;
      raw[at++] = c[0];
      raw[at++] = c[1];
      raw[at++] = c[2];
    }
  }
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Buffer) => {
    let c = 0xffffffff;
    for (const v of b) c = table[(c ^ v) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(W, 0);
  head.writeUInt32BE(H, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// ── Charts ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The figures PowerPoint has a chart of its own for, with the numbers behind it to change. */
export const NATIVE = new Set<FigureSpec['kind']>(['bars', 'columns', 'stacked', 'line', 'area']);

/** How Office writes a number with this unit. */
export function formatOf(unit: string, values: number[]): string {
  const deep = Math.min(2, Math.max(0, ...values.map((v) => (String(Math.round(v * 100) / 100).split('.')[1] ?? '').length)));
  const plain = `#,##0${deep ? `.${'0'.repeat(deep)}` : ''}`;
  if (/^(?:[A-Z]{0,3}[$€£¥₹])$/.test(unit)) return `"${unit}"${plain}`;
  if (!unit) return plain;
  return `${plain}"${/^(?:%|[kKmMbB]|°[CF]?)$/.test(unit) ? '' : ' '}${unit.replace(/"/g, '')}"`;
}

function chartOf(slide: PptxGenJS.Slide, f: FigureSpec, skin: Skin, at: { x: number; y: number; w: number; h: number }, alt: string, name: string): boolean {
  let rows = (f.rows ?? []).filter((r) => r.values.some((v) => v !== null));
  if (!rows.length) return false;
  if (f.kind === 'bars' && !f.keep) rows = [...rows].sort((a, b) => (b.values[0] ?? 0) - (a.values[0] ?? 0));
  const many = Math.max(...rows.map((r) => r.values.length));
  const values = rows.flatMap((r) => r.values.filter((v): v is number => v !== null));
  if (many > 1 && many > skin.series.length) return false;
  const data = Array.from({ length: many }, (_, i) => ({ name: f.series?.[i] || f.sub || (many > 1 ? `Series ${i + 1}` : 'Amount'), labels: rows.map((r) => r.label), values: rows.map((r) => r.values[i] ?? 0) }));
  const quiet = mix(skin.muted, skin.paper, 0.45);
  const colours = many > 1 ? skin.series.slice(0, many) : f.mark?.length && (f.kind === 'bars' || f.kind === 'columns') ? rows.map((r) => (f.mark!.includes(r.label) ? skin.series[0] : quiet)) : [skin.series[0]];
  const face = faceName(skin.faces.label.css);
  const size = Math.round(8.5 * skin.scale);
  const across = f.kind === 'bars';
  const lines = f.kind === 'line' || f.kind === 'area';
  const said = !lines && !(f.kind === 'stacked' && rows.length > 8) && rows.length <= 24;
  // Numbers wider than the bars they stand on would sit on the next one along: drawn by hand instead, where they are placed.
  if (said && f.kind === 'columns') {
    const bar = (at.w * 0.96) / (rows.length * (many + 0.6));
    const widest = Math.max(...values.map((v) => widthOf(tell(v, f.unit), size, skin.faces.label.key, true)));
    // Whoever opens it may not have the letters it was set in: a little room for wider ones.
    if (widest * 1.18 > (many > 1 ? bar : bar * 1.5)) return false;
  }
  slide.addChart(lines ? (f.kind === 'line' ? 'line' : 'area') : 'bar', data, {
    x: at.x / 72,
    y: at.y / 72,
    w: at.w / 72,
    h: at.h / 72,
    objectName: name,
    altText: alt,
    ...(lines ? { lineSize: 2.25, lineDataSymbol: rows.length < 14 ? 'circle' : 'none', lineDataSymbolSize: 6 } : { barDir: across ? 'bar' : 'col', barGapWidthPct: across ? 55 : 60, barGrouping: f.kind === 'stacked' ? 'stacked' : 'clustered' }),
    chartColors: colours.map(hex),
    ...(f.kind === 'area' ? { chartColorsOpacity: 45 } : {}),
    catAxisLabelFontFace: face,
    catAxisLabelFontSize: size,
    catAxisLabelColor: hex(skin.ink),
    catAxisOrientation: across ? 'maxMin' : 'minMax',
    catAxisLineShow: true,
    catGridLine: { style: 'none' },
    valAxisLabelFontFace: face,
    valAxisLabelFontSize: size,
    valAxisLabelColor: hex(skin.muted),
    valAxisLabelFormatCode: formatOf(f.unit ?? '', values),
    valAxisHidden: said,
    valAxisLineShow: false,
    valGridLine: said ? { style: 'none' } : { color: hex(skin.hair), size: 0.5, style: 'solid' },
    ...(Math.min(...values) >= 0 && !lines ? { valAxisMinVal: 0 } : {}),
    showValue: said,
    dataLabelFontFace: face,
    dataLabelFontSize: size,
    dataLabelFontBold: true,
    dataLabelColor: hex(f.kind === 'stacked' ? skin.paper : skin.ink),
    dataLabelFormatCode: formatOf(f.unit ?? '', values),
    dataLabelPosition: f.kind === 'stacked' ? 'ctr' : 'outEnd',
    showLegend: many > 1,
    legendPos: 't',
    legendFontFace: face,
    legendFontSize: size,
    legendColor: hex(skin.ink),
    showTitle: false,
  } as PptxGenJS.IChartOpts);
  return true;
}

// ── The deck ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const same = (a: Ink, b: Ink) => JSON.stringify(a) === JSON.stringify(b);

/** A page's marks with each figure's and each table's own marks kept together. */
function blocksOf(ink: readonly Ink[]): (Ink | { k: 'held'; of: Extract<Ink, { k: 'figure' | 'table' }>; ink: Ink[] })[] {
  const out: ReturnType<typeof blocksOf> = [];
  for (let i = 0; i < ink.length; i++) {
    const x = ink[i];
    if (x.k === 'figure' || x.k === 'table') {
      out.push({ k: 'held', of: x, ink: ink.slice(i + 1, i + 1 + x.n) });
      i += x.n;
    } else out.push(x);
  }
  return out;
}

export async function deckOf(m: Made, o: OfficeExtra = {}): Promise<Buffer> {
  if (!m.pages.length) throw new Error('There is nothing on this design to save.');
  const { skin } = m;
  const [w, h] = [m.pages[0].w, m.pages[0].h];
  const pptx = new PptxGenJS();
  pptx.defineLayout({ name: 'IRONLEAF', width: w / 72, height: h / 72 });
  pptx.layout = 'IRONLEAF';
  pptx.title = m.title;
  pptx.author = o.author || 'Ironleaf';
  pptx.company = o.author || '';
  pptx.subject = m.kind.label;
  const headFace = faceName(skin.faces.head.css);
  pptx.theme = { headFontFace: headFace, bodyFontFace: faceName(skin.faces.body.css) };
  const picture = (g: GroundInk | undefined) => (g ? { data: `image/png;base64,${groundPng(g, skin.paper, w, h).toString('base64')}` } : { color: hex(skin.paper) });
  const h1 = (p: Page) => p.ink.find((i): i is RichInk => i.k === 'rich' && i.tag === 'h1');
  const slidesOf = [...new Set(m.pages.map((_, i) => (i ? 1 : 0)))];
  // What every page but the first has alike is the master's: the paper, the frame, its letters and numbers.
  const shared = (pages: Page[]): Ink[] => {
    const first = pages[0]?.ink ?? [];
    let n = 0;
    while (n < first.length && !['rich', 'figure', 'table'].includes(first[n].k) && pages.every((p) => p.ink[n] && same(p.ink[n], first[n]))) n++;
    return first.slice(0, pages.length > 1 ? n : Math.min(n, 2));
  };
  const masters = slidesOf.map((which) => {
    const pages = which ? m.pages.slice(1) : m.pages.slice(0, 1);
    const ink = shared(pages);
    const ground = ink.find((i): i is GroundInk => i.k === 'ground') ?? pages[0].ink.find((i): i is GroundInk => i.k === 'ground');
    const t = pages.map(h1).find(Boolean);
    const name = which ? 'Page' : m.pages.length > 1 ? 'Opening' : m.kind.label;
    pptx.defineSlideMaster({
      title: name,
      background: picture(ground),
      objects: [{ placeholder: { options: { name: 'title', type: 'title', x: (t?.x ?? 52) / 72, y: (t?.y ?? 40) / 72, w: (t?.w ?? w - 104) / 72, h: ((t?.size ?? 28) * 2.4) / 72, margin: 0, align: 'left', valign: 'top', fontFace: headFace, fontSize: Math.round(t?.size ?? 28), color: hex(skin.ink), bold: skin.faces.head.bold > 500 }, text: 'Headline' } }],
    });
    // The paper is the background now, not a box somebody can drag.
    return { name, count: ink.length, ink: ink.filter((i, k) => i.k !== 'ground' && !(k === 0 && i.k === 'box' && i.w >= w - 1)) };
  });
  const xml: string[] = [];
  const links: string[][] = [];
  m.pages.forEach((p, k) => {
    const master = masters[k && masters.length > 1 ? 1 : 0];
    const slide = pptx.addSlide({ masterName: master.name });
    const s = new Shapes(skin, 1000);
    const parts: string[] = [];
    let titled = false;
    let figures = 0;
    const loose: Ink[] = [];
    const flush = () => {
      if (loose.length) parts.push(s.marks(loose.splice(0)));
    };
    for (const b of blocksOf(p.ink.slice(master.count).filter((i) => i.k !== 'ground'))) {
      if (b.k === 'held') {
        flush();
        if (b.of.k === 'table') {
          parts.push(s.table(b.of));
          continue;
        }
        const { spec, alt, x, y } = b.of;
        figures++;
        if (NATIVE.has(spec.kind) && chartOf(slide, spec, skin, b.of, alt, `Chart ${figures}`)) continue;
        parts.push(s.group(`Figure ${figures}`, alt, x, y, b.of.w, b.of.h, s.marks(b.ink)));
      } else if (b.k === 'rich' && b.tag === 'h1' && !titled) {
        flush();
        titled = true;
        parts.push(s.title(b));
      } else if (b.k === 'picture') {
        flush();
        const f = o.pictures?.get(b.src);
        if (f) slide.addImage({ data: `image/${f.type};base64,${f.data.toString('base64')}`, x: b.x / 72, y: b.y / 72, w: b.w / 72, h: b.h / 72, altText: b.alt || 'Picture', sizing: { type: 'contain', w: b.w / 72, h: b.h / 72 } });
      } else if (b.k === 'box' && k === 0 && !loose.length && !parts.length && b.w >= w - 1 && b.h >= h - 1 && b.fill === skin.paper) continue;
      else loose.push(b);
    }
    flush();
    if (p.notes) slide.addNotes(p.notes);
    xml.push(parts.join(''));
    links.push(s.links);
  });
  const zip = await JSZip.loadAsync(Buffer.from((await pptx.write({ outputType: 'nodebuffer' })) as Buffer));
  // The shapes go under whatever charts and pictures the slide already holds.
  const put = async (name: string, inner: string, tidy: (s: string) => string = (s) => s) => {
    const file = zip.file(name);
    if (!file) return;
    zip.file(name, tidy(await file.async('string')).replace(/(<p:spTree>[\s\S]*?(?:<p:grpSpPr\/>|<\/p:grpSpPr>))/, (all) => all + inner));
  };
  for (let k = 0; k < m.pages.length; k++) {
    // An empty title place left by the library, when the page's own went in above.
    await put(`ppt/slides/slide${k + 1}.xml`, xml[k], (s) => s.replace(/<p:sp>(?:(?!<\/p:sp>)[\s\S])*?<p:ph[^>]*type="title"(?:(?!<\/p:sp>)[\s\S])*?<\/p:sp>/g, ''));
    if (links[k].length) {
      const rels = `ppt/slides/_rels/slide${k + 1}.xml.rels`;
      const was = await zip.file(rels)!.async('string');
      zip.file(rels, was.replace('</Relationships>', `${links[k].map((u, i) => `<Relationship Id="rIdL${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${esc(u)}" TargetMode="External"/>`).join('')}</Relationships>`));
    }
  }
  for (const mm of masters) {
    const s = new Shapes(skin, 2000);
    // The library writes its own plain layout first where it has one: ours are found by name.
    for (const name of Object.keys(zip.files).filter((f) => /^ppt\/slideLayouts\/slideLayout\d+\.xml$/.test(f))) {
      const was = await zip.file(name)!.async('string');
      if (new RegExp(`<p:cSld name="${mm.name}"`).test(was)) await put(name, s.marks(mm.ink), (x) => x.replace(/ hasCustomPrompt="1"/g, '').replace(/\n\t*/g, ' '));
    }
  }
  for (const name of Object.keys(zip.files).filter((f) => /^ppt\/charts\/chart\d+\.xml$/.test(f))) {
    zip.file(name, (await zip.file(name)!.async('string')).replace(/<c:majorTickMark val="out"\/>/g, '<c:majorTickMark val="none"/>'));
  }
  // The style's colours as the theme's.
  for (const name of Object.keys(zip.files).filter((f) => /^ppt\/theme\/theme\d+\.xml$/.test(f))) {
    const c = (tag: string, v: string) => `<a:${tag}><a:srgbClr val="${hex(v)}"/></a:${tag}>`;
    const scheme = `<a:clrScheme name="${esc(m.style.name)}">${c('dk1', skin.ink)}${c('lt1', skin.paper)}${c('dk2', skin.muted)}${c('lt2', skin.soft)}${Array.from({ length: 6 }, (_, i) => c(`accent${i + 1}`, i ? (skin.series[i] ?? skin.muted) : skin.accent)).join('')}${c('hlink', skin.accent)}${c('folHlink', skin.muted)}</a:clrScheme>`;
    zip.file(name, (await zip.file(name)!.async('string')).replace(/<a:clrScheme[\s\S]*?<\/a:clrScheme>/, scheme));
  }
  // The library lists a master for every slide and writes one.
  const types = await zip.file('[Content_Types].xml')!.async('string');
  zip.file('[Content_Types].xml', types.replace(/<Override\b[^>]*PartName="\/([^"]+)"[^>]*\/>/g, (all, part: string) => (zip.file(part) ? all : '')));
  // Folder entries of their own upset some cloud services.
  for (const name of Object.keys(zip.files)) if (zip.files[name].dir) delete zip.files[name];
  return Buffer.from(await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
}
