// SPDX-License-Identifier: AGPL-3.0-or-later
// What a figure is drawn with: a short list of plain marks (boxes, lines, shapes, words) on a sheet of a known size, in
// points. One drawing, many places: an SVG for a page and for Word, and PowerPoint's own shapes and text boxes, each still
// the person's to move and edit (src/main/press/pptx.ts). Pure.

import { widthOf, wrap } from './measure';
import type { Skin } from './skin';
import type { FigureSpec } from './spec';

export type Pt = readonly [x: number, y: number];
export type FaceRole = 'head' | 'body' | 'label' | 'mono';

export interface BoxInk { k: 'box'; x: number; y: number; w: number; h: number; r?: number; fill?: string; stroke?: string; sw?: number; dash?: boolean; hatch?: string }
export interface LineInk { k: 'line'; pts: Pt[]; stroke: string; sw: number; dash?: boolean; head?: 'end' | 'both'; round?: number }
export interface ShapeInk { k: 'shape'; pts: Pt[]; fill?: string; stroke?: string; sw?: number; dash?: boolean; hatch?: string }
export interface OvalInk { k: 'oval'; cx: number; cy: number; rx: number; ry: number; fill?: string; stroke?: string; sw?: number }
export interface WordsInk { k: 'words'; x: number; y: number; w: number; h: number; lines: string[]; size: number; lead: number; face: FaceRole; bold: boolean; fill: string; align: 'left' | 'center' | 'right'; at: 'top' | 'middle' | 'bottom' }
/** A stretch of words that look alike. */
export interface Run { t: string; b?: boolean; i?: boolean; m?: boolean; s?: boolean; hl?: boolean; up?: 'sup' | 'sub'; a?: string; fill?: string }
export interface RichLine { runs: (Run & { x: number; w: number })[]; w: number; /** Why it ended where it did, when not for want of room: somebody ended it there, or a long word was cut. */ end?: 'line' | 'cut' }
/** Words with their own marks (bold, a link, code), already broken into lines. */
export interface RichInk { k: 'rich'; x: number; y: number; w: number; lines: RichLine[]; size: number; lead: number; face: FaceRole; fill: string; align: 'left' | 'center' | 'right'; /** What it is, for whoever reads the page without seeing it. */ tag?: 'h1' | 'h2' | 'h3' | 'p' | 'li' | 'td' }
export interface PictureInk { k: 'picture'; x: number; y: number; w: number; h: number; src: string; alt: string }
/** Something only a browser can set (a formula), in its box. */
export interface HtmlInk { k: 'html'; x: number; y: number; w: number; h: number; html: string; size: number; fill: string; words: string }
/** Squares, dots or lines behind everything, the way drawing paper has them. */
export interface GroundInk { k: 'ground'; x: number; y: number; w: number; h: number; kind: 'grid' | 'dots' | 'ruled'; step: number; every: number; fine: string; strong: string }
/** The next `n` marks are one figure: the page shows the marks; PowerPoint and Word take the figure itself. */
export interface FigureInk { k: 'figure'; x: number; y: number; w: number; h: number; n: number; spec: FigureSpec; alt: string }
export interface GridCell { runs: Run[]; align: 'left' | 'center' | 'right'; dot?: string }
/** The next `n` marks are one table. */
export interface TableInk { k: 'table'; of?: string; x: number; y: number; w: number; h: number; n: number; cols: number[]; rows: { h: number; kind: 'head' | 'row' | 'total'; cells: GridCell[] }[]; size: number; pad: number; band?: string }
export type Ink = FigureInk | TableInk | GroundInk | BoxInk | LineInk | ShapeInk | OvalInk | WordsInk | RichInk | PictureInk | HtmlInk;

export interface Drawing {
  w: number;
  h: number;
  ink: Ink[];
  /** The figure said in words, for whoever can't see it. */
  alt: string;
  /** The smallest its words came out, in points. */
  least: number;
  /** Words that would not fit where they belong, however small. */
  tight: string[];
}

export interface WordsAt {
  size?: number;
  /** The smallest it may be set to fit. */
  min?: number;
  face?: FaceRole;
  bold?: boolean;
  fill?: string;
  align?: WordsInk['align'];
  at?: WordsInk['at'];
  /** The most lines. */
  lines?: number;
  lead?: number;
}

export function moved(i: Ink, dx: number, dy: number): Ink {
  if (i.k === 'line' || i.k === 'shape') return { ...i, pts: i.pts.map(([x, y]) => [x + dx, y + dy] as const) };
  if (i.k === 'oval') return { ...i, cx: i.cx + dx, cy: i.cy + dy };
  return { ...i, x: i.x + dx, y: i.y + dy };
}

/** A sheet a figure is drawn on. */
export class Sheet {
  ink: Ink[] = [];
  tight: string[] = [];
  least = 99;
  constructor(readonly w: number, readonly h: number, readonly skin: Skin) {}

  /** The figure's own type size, scaled for where it will be read. */
  pt(size: number): number {
    return size * this.skin.scale;
  }
  wide(words: string, size = 8, o: { face?: FaceRole; bold?: boolean } = {}): number {
    const bold = o.bold ?? false;
    return widthOf(this.said(words, o.face ?? 'label'), this.pt(size), this.skin.faces[o.face ?? 'label'].key, bold) * 1.02 + 0.5;
  }
  /** As the style sets small words: some set their labels in capitals. */
  private said(words: string, face: FaceRole): string {
    return face === 'mono' && this.skin.caps ? words.toUpperCase() : words;
  }
  /** Everything another sheet holds, laid at a place on this one. */
  lay(d: { ink: Ink[]; tight: string[]; least: number; w?: number; h?: number; alt?: string }, dx: number, dy: number, spec?: FigureSpec): void {
    if (spec) this.ink.push({ k: 'figure', x: dx, y: dy, w: d.w ?? 0, h: d.h ?? 0, n: d.ink.length, spec, alt: d.alt ?? '' });
    for (const i of d.ink) this.ink.push(moved(i, dx, dy));
    this.tight.push(...d.tight);
    this.least = Math.min(this.least, d.least);
  }
  box(x: number, y: number, w: number, h: number, o: Omit<BoxInk, 'k' | 'x' | 'y' | 'w' | 'h'> = {}): void {
    if (w > 0.05 && h > 0.05) this.ink.push({ k: 'box', x, y, w, h, ...o });
  }
  line(pts: Pt[], o: Partial<Omit<LineInk, 'k' | 'pts'>> = {}): void {
    if (pts.length > 1) this.ink.push({ k: 'line', pts, stroke: this.skin.ink, sw: this.skin.sw, ...o });
  }
  shape(pts: Pt[], o: Omit<ShapeInk, 'k' | 'pts'> = {}): void {
    this.ink.push({ k: 'shape', pts, ...o });
  }
  oval(cx: number, cy: number, rx: number, ry = rx, o: Omit<OvalInk, 'k' | 'cx' | 'cy' | 'rx' | 'ry'> = {}): void {
    this.ink.push({ k: 'oval', cx, cy, rx, ry, ...o });
  }
  /** Words set to fit their box: broken into lines, and made smaller when that is what it takes. Says how high they are. */
  words(text: string, x: number, y: number, w: number, h: number, o: WordsAt = {}): number {
    const face = o.face ?? 'label';
    const said = this.said(String(text ?? '').trim(), face);
    if (!said || w <= 0) return 0;
    const bold = o.bold ?? false;
    const lead = o.lead ?? 1.22;
    const key = this.skin.faces[face].key;
    const most = this.pt(o.size ?? 8);
    const least = Math.min(most, this.pt(o.min ?? Math.max(6, (o.size ?? 8) * 0.76)));
    let size = most;
    let lines: string[] = [];
    for (;;) {
      lines = wrap(said, w - 0.2, size * 1.02, key, bold);
      const whole = lines.length * size * lead <= h + size * 0.35 && (!o.lines || lines.length <= o.lines) && !(size > least && lines.some((l) => !/[\s/_.@-]/.test(l) && lines.length > 1 && said.split(/\s+/).some((v) => v.length > l.length && v.startsWith(l))));
      if (whole || size <= least) break;
      size = Math.max(least, size - 0.25);
    }
    if (lines.length * size * lead > h + size * 0.6) this.tight.push(said);
    this.least = Math.min(this.least, size / this.skin.scale);
    this.ink.push({ k: 'words', x, y, w, h, lines, size, lead, face, bold, fill: o.fill ?? this.skin.ink, align: o.align ?? 'left', at: o.at ?? 'top' });
    return lines.length * size * lead;
  }
  /** How high words would be, set in a width. */
  tall(text: string, w: number, size = 8, o: { face?: FaceRole; bold?: boolean; lead?: number } = {}): number {
    const face = o.face ?? 'label';
    return wrap(this.said(String(text ?? ''), face), w - 0.2, this.pt(size) * 1.02, this.skin.faces[face].key, o.bold ?? false).length * this.pt(size) * (o.lead ?? 1.22);
  }
  done(alt: string): Drawing {
    return { w: this.w, h: this.h, ink: this.ink, alt, least: this.least, tight: this.tight };
  }
}

// ── As SVG ───────────────────────────────────────────────────────────────────────────────────────────────────────────

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n = (v: number) => String(Math.round(v * 100) / 100);

/** The two sides of an arrow's head at the end of a line. */
export function headAt(from: Pt, to: Pt, size: number): Pt[] {
  const a = Math.atan2(to[1] - from[1], to[0] - from[0]);
  const side = (s: number): Pt => [to[0] - size * Math.cos(a - s * 0.42), to[1] - size * Math.sin(a - s * 0.42)];
  return [to, side(1), side(-1)];
}
/** A line with its corners rounded off. */
function rounded(pts: Pt[], r: number): string {
  let d = `M${n(pts[0][0])} ${n(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [p, q, s] = [pts[i - 1], pts[i], pts[i + 1]];
    const [a, b] = [Math.hypot(q[0] - p[0], q[1] - p[1]), Math.hypot(s[0] - q[0], s[1] - q[1])];
    const k = Math.min(r, a / 2, b / 2);
    if (k < 0.4) {
      d += `L${n(q[0])} ${n(q[1])}`;
      continue;
    }
    d += `L${n(q[0] - ((q[0] - p[0]) / a) * k)} ${n(q[1] - ((q[1] - p[1]) / a) * k)}Q${n(q[0])} ${n(q[1])} ${n(q[0] + ((s[0] - q[0]) / b) * k)} ${n(q[1] + ((s[1] - q[1]) / b) * k)}`;
  }
  const end = pts.at(-1)!;
  return `${d}L${n(end[0])} ${n(end[1])}`;
}

/** Where the first line of words stands in its box: the top of its letters' own line. */
export const firstLine = (t: WordsInk): number => {
  const high = t.lines.length * t.size * t.lead;
  return t.at === 'middle' ? t.y + (t.h - high) / 2 : t.at === 'bottom' ? t.y + t.h - high : t.y;
};

/** How the letters are set wherever a drawing is shown: the way they were measured. */
export const SET = 'font-optical-sizing:none;font-variant-numeric:lining-nums';

/** Marks as SVG, with the hatchings they need. `id` keeps those apart from another figure's on the same page. */
export function inkSvg(ink: readonly Ink[], skin: Skin, id = 'f'): string {
  const hatches = new Map<string, string>();
  const grounds: string[] = [];
  const paint = (fill?: string, hatch?: string) => {
    if (!hatch) return fill ? `fill="${fill}"` : 'fill="none"';
    const key = `${hatch}|${fill ?? ''}`;
    if (!hatches.has(key)) hatches.set(key, `${id}h${hatches.size}`);
    return `fill="url(#${hatches.get(key)})"`;
  };
  const edge = (i: { stroke?: string; sw?: number; dash?: boolean }) => (i.stroke ? ` stroke="${i.stroke}" stroke-width="${n(i.sw ?? skin.sw)}"${i.dash ? ` stroke-dasharray="${n((i.sw ?? skin.sw) * 3.2)} ${n((i.sw ?? skin.sw) * 2.4)}"` : ''}` : '');
  const body = ink.map((i) => {
    switch (i.k) {
      case 'figure':
      case 'table':
        return '';
      case 'box':
        return `<rect x="${n(i.x)}" y="${n(i.y)}" width="${n(i.w)}" height="${n(i.h)}"${i.r ? ` rx="${n(Math.min(i.r, i.w / 2, i.h / 2))}"` : ''} ${paint(i.fill, i.hatch)}${edge(i)}/>`;
      case 'oval':
        return `<ellipse cx="${n(i.cx)}" cy="${n(i.cy)}" rx="${n(i.rx)}" ry="${n(i.ry)}" ${paint(i.fill)}${edge(i)}/>`;
      case 'shape':
        return `<polygon points="${i.pts.map((p) => `${n(p[0])},${n(p[1])}`).join(' ')}" ${paint(i.fill, i.hatch)}${edge(i)} stroke-linejoin="round"/>`;
      case 'line': {
        const size = Math.max(4.2, i.sw * 4.4);
        const pts = [...i.pts];
        let heads = '';
        const tip = (from: Pt, to: Pt): Pt => {
          const l = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
          return [to[0] - ((to[0] - from[0]) / l) * size * 0.7, to[1] - ((to[1] - from[1]) / l) * size * 0.7];
        };
        const headPath = (p: Pt[]) => `<polygon points="${p.map((q) => `${n(q[0])},${n(q[1])}`).join(' ')}" fill="${i.stroke}"/>`;
        if (i.head) {
          const [a, b] = [pts.at(-2)!, pts.at(-1)!];
          heads += headPath(headAt(a, b, size));
          pts[pts.length - 1] = tip(a, b);
          if (i.head === 'both') {
            heads += headPath(headAt(i.pts[1], i.pts[0], size));
            pts[0] = tip(i.pts[1], i.pts[0]);
          }
        }
        return `<path d="${rounded(pts, i.round ?? 0)}" fill="none"${edge(i)} stroke-linejoin="round"/>${heads}`;
      }
      case 'words': {
        const f = skin.faces[i.face];
        const x = i.align === 'center' ? i.x + i.w / 2 : i.align === 'right' ? i.x + i.w : i.x;
        const top = firstLine(i);
        const spans = i.lines.map((l, k) => `<tspan x="${n(x)}" y="${n(top + i.size * (i.lead / 2 + 0.34) + k * i.size * i.lead)}">${esc(l)}</tspan>`).join('');
        return `<text font-family="${esc(f.css)}" font-size="${n(i.size)}"${i.bold ? ` font-weight="${f.bold}"` : ''} fill="${i.fill}"${i.align === 'center' ? ' text-anchor="middle"' : i.align === 'right' ? ' text-anchor="end"' : ''}>${spans}</text>`;
      }
      case 'rich':
        return i.lines
          .map((l, k) => {
            const base = i.y + i.size * (i.lead / 2 + 0.34) + k * i.size * i.lead;
            const x0 = i.align === 'center' ? i.x + (i.w - l.w) / 2 : i.align === 'right' ? i.x + i.w - l.w : i.x;
            const under = l.runs.filter((r) => r.hl || r.m).map((r) => `<rect x="${n(x0 + r.x - 1)}" y="${n(base - i.size * 0.86)}" width="${n(r.w + 2)}" height="${n(i.size * 1.14)}" fill="${r.hl ? skin.mark : skin.soft}"/>`).join('');
            const spans = l.runs
              .map((r) => {
                const f = skin.faces[r.m ? 'mono' : i.face];
                const size = r.up ? i.size * 0.68 : r.m ? i.size * 0.9 : i.size;
                const span = `<tspan x="${n(x0 + r.x)}" y="${n(base + (r.up === 'sup' ? -i.size * 0.34 : r.up === 'sub' ? i.size * 0.14 : 0))}"${r.m ? ` font-family="${esc(f.css)}"` : ''}${size !== i.size ? ` font-size="${n(size)}"` : ''}${r.b ? ` font-weight="${f.bold}"` : ''}${r.i ? ' font-style="italic"' : ''}${r.s ? ' text-decoration="line-through"' : ''}${r.a || r.fill ? ` fill="${r.fill ?? skin.accent}"` : ''}>${esc(r.t)}</tspan>`;
                return r.a ? `<a href="${esc(r.a)}">${span}</a>` : span;
              })
              .join('');
            return `${under}<text xml:space="preserve" font-family="${esc(skin.faces[i.face].css)}" font-size="${n(i.size)}" fill="${i.fill}">${spans}</text>`;
          })
          .join('');
      case 'ground': {
        const id2 = `${id}g`;
        const big = i.step * i.every;
        const cell = i.kind === 'dots' ? `<circle cx="${n(i.step / 2)}" cy="${n(i.step / 2)}" r="0.55" fill="${i.strong}"/>` : i.kind === 'ruled' ? `<path d="M0 ${n(i.step)}H${n(i.step)}" stroke="${i.fine}" stroke-width="0.5"/>` : `<path d="M${n(i.step)} 0V${n(i.step)}H0" fill="none" stroke="${i.fine}" stroke-width="0.35"/>`;
        grounds.push(`<pattern id="${id2}a" x="${n(i.x)}" y="${n(i.y)}" width="${n(i.step)}" height="${n(i.step)}" patternUnits="userSpaceOnUse">${cell}</pattern>`);
        const over = i.kind === 'grid' && i.every > 1;
        if (over) grounds.push(`<pattern id="${id2}b" x="${n(i.x)}" y="${n(i.y)}" width="${n(big)}" height="${n(big)}" patternUnits="userSpaceOnUse"><path d="M${n(big)} 0V${n(big)}H0" fill="none" stroke="${i.strong}" stroke-width="0.6"/></pattern>`);
        const box = (ref: string) => `<rect x="${n(i.x)}" y="${n(i.y)}" width="${n(i.w)}" height="${n(i.h)}" fill="url(#${ref})"/>`;
        return box(`${id2}a`) + (over ? box(`${id2}b`) : '');
      }
      case 'picture':
        return `<image href="${esc(i.src)}" x="${n(i.x)}" y="${n(i.y)}" width="${n(i.w)}" height="${n(i.h)}" preserveAspectRatio="xMidYMid meet"><title>${esc(i.alt)}</title></image>`;
      case 'html':
        return `<foreignObject x="${n(i.x)}" y="${n(i.y)}" width="${n(i.w)}" height="${n(i.h)}"><div xmlns="http://www.w3.org/1999/xhtml" style="font-size:${n(i.size)}px;color:${i.fill};height:100%;display:flex;align-items:center">${i.html}</div></foreignObject>`;
    }
  });
  const defs = [...hatches].map(([key, hid]) => {
    const [line, ground] = key.split('|');
    return `<pattern id="${hid}" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">${ground ? `<rect width="4" height="4" fill="${ground}"/>` : ''}<path d="M0 0V4" stroke="${line}" stroke-width="1.1"/></pattern>`;
  });
  return `${defs.length || grounds.length ? `<defs>${defs.join('')}${grounds.join('')}</defs>` : ''}${body.join('')}`;
}

/** The drawing as one SVG. */
export function toSvg(d: Drawing, skin: Skin, o: { id?: string; width?: string; height?: string; cls?: string } = {}): string {
  return `<svg xmlns="http://www.w3.org/2000/svg"${o.cls ? ` class="${o.cls}"` : ''} viewBox="0 0 ${n(d.w)} ${n(d.h)}" width="${o.width ?? `${n(d.w)}pt`}" height="${o.height ?? `${n(d.h)}pt`}" style="${SET}" role="img" aria-label="${esc(d.alt)}">${inkSvg(d.ink, skin, o.id)}</svg>`;
}
