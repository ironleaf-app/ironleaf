// SPDX-License-Identifier: AGPL-3.0-or-later
// Setting type: words with their own marks broken into lines, and every kind of block made into pieces a page can take,
// each knowing how high it is and where it may be cut. The page is finished by whoever places them (flow.ts, sheets.ts,
// slides.ts). Pure.

import { drawFigure, tally } from '../figure/draw';
import { Sheet, type Drawing, type FaceRole, type RichInk, type RichLine, type Run } from '../figure/ink';
import { widthOf } from '../figure/measure';
import { mix, type Skin } from '../figure/skin';
import type { FigureSpec } from '../figure/spec';
import { level, stateOf } from '../figure/text';
import { wordsOf, type Block, type FigureBlock, type Item, type TableBlock } from './story';
import type { Style } from './styles';

/** Runs broken into lines no wider than `room`. */
export function setRuns(runs: readonly Run[], room: number, size: number, skin: Skin, face: FaceRole = 'body', bold = false): RichLine[] {
  interface Bit { run: Run; t: string; w: number }
  const wide = (r: Run, t: string) => widthOf(t, (r.up ? 0.68 : r.m ? 0.9 : 1) * size * 1.015, skin.faces[r.m ? 'mono' : face].key, bold || !!r.b);
  const words: { bits: Bit[]; w: number; gap: Run | null; br?: boolean }[] = [];
  let word: Bit[] = [];
  const end = (gap: Run | null, br = false) => {
    if (word.length || br) words.push({ bits: word, w: word.reduce((a, b) => a + b.w, 0), gap, br });
    else if (words.length && gap) words.at(-1)!.gap = gap;
    word = [];
  };
  for (const r of runs) {
    for (const part of r.t.split(/(\s+)/)) {
      if (!part) continue;
      if (/^\s+$/.test(part)) end(r, part.includes('\n'));
      else word.push({ run: r, t: part, w: wide(r, part) });
    }
  }
  end(null);
  // A word wider than the line is cut where it can be.
  const cut = words.flatMap((w) => {
    if (w.w <= room) return [w];
    const out: typeof words = [];
    let bits: Bit[] = [];
    let at = 0;
    for (const b of w.bits) {
      let t = '';
      for (const ch of b.t) {
        const next = wide(b.run, t + ch);
        if (at + next > room && (t || bits.length)) {
          if (t) bits.push({ run: b.run, t, w: wide(b.run, t) });
          out.push({ bits, w: bits.reduce((a, x) => a + x.w, 0), gap: null, br: true });
          bits = [];
          at = 0;
          t = '';
        }
        t += ch;
      }
      if (t) {
        const bw = wide(b.run, t);
        bits.push({ run: b.run, t, w: bw });
        at += bw;
      }
    }
    if (bits.length) out.push({ bits, w: bits.reduce((a, x) => a + x.w, 0), gap: w.gap, br: w.br });
    return out;
  });
  const lines: RichLine[] = [];
  const fill = (limit: number): RichLine[] => {
    const all: RichLine[] = [];
    let line: RichLine = { runs: [], w: 0 };
    let gap: Run | null = null;
    const put = (r: Run, t: string, w: number) => {
      const last = line.runs.at(-1);
      if (last && (['b', 'i', 'm', 's', 'hl', 'up', 'a', 'fill'] as const).every((k) => last[k] === r[k])) {
        last.t += t;
        last.w += w;
      } else line.runs.push({ ...r, t, x: line.w, w });
      line.w += w;
    };
    for (const w of cut) {
      const space = gap && line.w ? wide(gap, ' ') : 0;
      if (line.w && line.w + space + w.w > limit) {
        all.push(line);
        line = { runs: [], w: 0 };
      } else if (space) {
        // A space takes the look of the words before it, so a link or a code word ends where it ends.
        const lastRun = line.runs.at(-1)!;
        const same = w.bits[0] && (['b', 'i', 'm', 's', 'hl', 'up', 'a'] as const).every((k) => lastRun[k] === w.bits[0].run[k]);
        put(same ? lastRun : { t: '' }, ' ', space);
      }
      for (const b of w.bits) put(b.run, b.t, b.w);
      gap = w.gap;
      if (w.br) {
        all.push({ ...line, end: w.gap ? 'line' : 'cut' });
        line = { runs: [], w: 0 };
        gap = null;
      }
    }
    if (line.runs.length || !all.length) all.push(line);
    return all;
  };
  lines.push(...fill(room));
  // Two to four lines are made even: never one long line and a stray word under it.
  const short = lines.at(-1)!.w;
  if (lines.length > 1 && lines.length < 5 && !cut.some((w) => w.br) && (face !== 'body' || bold || size > 11.5 * skin.scale ? short < room * 0.6 : short < room * 0.1)) {
    let [lo, hi] = [room * 0.5, room];
    for (let i = 0; i < 7; i++) {
      const mid = (lo + hi) / 2;
      if (fill(mid).length <= lines.length) hi = mid;
      else lo = mid;
    }
    return fill(face === 'body' && size <= 11.5 * skin.scale ? Math.max(hi, room * 0.93) : hi);
  }
  return lines;
}

/** Part of a page: how high it is, and how to draw it. */
export interface Piece {
  h: number;
  /** Clear space above it, unless it starts a page. */
  gap: number;
  /** Never the last thing on a page: it belongs to what follows. */
  keep?: boolean;
  /** The same set across the whole page, for a piece made for a column. */
  across?: () => Piece;
  /** The least of it worth starting at the foot of a page. */
  least?: number;
  /** As wide as the page, whatever the columns. */
  span?: boolean;
  draw(s: Sheet, x: number, y: number): void;
  split?(room: number): [Piece, Piece] | null;
  /** Told when it is placed: for the contents, and for what is on which page. */
  part?: string;
  mark?: { level: number; text: string };
  /** What it is a piece of, for pressing on it. */
  of?: string;
}

export interface Sizes { body: number; small: number; h2: number; h3: number; h4: number; table: number; lead: number }

export class Setter {
  readonly at: Sizes;
  figure = 0;
  table = 0;
  /** Things that would not go in, and why. */
  wrong: string[] = [];
  least = 99;
  constructor(readonly skin: Skin, readonly style: Style, o: Partial<Sizes> = {}) {
    // A monospaced page is wider for the same words, and a light serif is smaller for its size.
    const k = style.body === 'jetbrains' ? 0.86 : style.body === 'newsreader' ? 1.09 : style.body === 'serif' ? 1.02 : 1;
    this.at = { body: 10 * k, small: 7.8 * k, h2: 17 * style.big, h3: 12.5, h4: 10.4, table: 8.7 * k, lead: 1.46, ...o };
  }
  private s(size: number): number {
    return size * this.skin.scale;
  }
  /** Words as one block that can be cut between lines, never leaving one line alone. */
  words(runs: readonly Run[], w: number, o: { size?: number; face?: FaceRole; bold?: boolean; fill?: string; lead?: number; gap?: number; align?: RichInk['align']; tag?: RichInk['tag']; keep?: boolean; dx?: number; cut?: boolean } = {}): Piece {
    const size = this.s(o.size ?? this.at.body);
    const lead = o.lead ?? this.at.lead;
    const face = o.face ?? 'body';
    const make = (lines: RichLine[], gap: number): Piece => {
      const h = lines.length * size * lead;
      return {
        h,
        gap,
        keep: o.keep,
        least: Math.min(lines.length, 2) * size * lead,
        draw: (s, x, y) => {
          this.least = Math.min(this.least, size / this.skin.scale);
          s.ink.push({ k: 'rich', x: x + (o.dx ?? 0), y, w, lines: o.bold ? lines.map((l) => ({ ...l, runs: l.runs.map((r) => ({ ...r, b: true })) })) : lines, size, lead, face, fill: o.fill ?? this.skin.ink, align: o.align ?? 'left', tag: o.tag ?? 'p' });
        },
        split: o.cut === false || lines.length < 4 ? undefined : (room) => {
          let n = Math.floor((room + 0.01) / (size * lead));
          if (lines.length - n < 2) n = lines.length - 2;
          return n < 2 ? null : [make(lines.slice(0, n), gap), make(lines.slice(n), 0)];
        },
      };
    };
    return make(setRuns(runs, w, size, this.skin, face, o.bold), o.gap ?? this.s(this.at.body * 0.72));
  }
  /** Pieces one under another as a single one that is never cut. */
  stack(pieces: Piece[], o: { gap?: number; pad?: [number, number]; behind?(s: Sheet, x: number, y: number, h: number): void } = {}): Piece {
    const [px, py] = o.pad ?? [0, 0];
    const h = pieces.reduce((a, p, i) => a + p.h + (i ? p.gap : 0), 0) + py * 2;
    return {
      h,
      gap: o.gap ?? this.s(10),
      draw: (s, x, y) => {
        o.behind?.(s, x, y, h);
        let at = y + py;
        pieces.forEach((p, i) => {
          at += i ? p.gap : 0;
          p.draw(s, x + px, at);
          at += p.h;
        });
      },
    };
  }

  list(items: Item[], w: number): Piece[] {
    const { skin } = this;
    const size = this.at.body;
    const step = this.s(size * 1.5);
    return items.map((it, i) => {
      const numbers = items.some((x) => x.n && x.deep === it.deep);
      // As wide as the widest number of the list, in whatever face it is set.
      const wide = numbers ? Math.max(step, ...items.filter((x) => x.n && x.deep === it.deep).map((x) => widthOf(x.n!, this.s(size), skin.faces.body.key, true) + this.s(5))) : step;
      const dx = it.deep * step + (it.tick !== undefined ? step * 1.05 : wide);
      const p = this.words(it.runs, w - dx, { gap: this.s(i ? size * 0.34 : size * 0.6), tag: 'li' });
      const y0 = this.s(size) * this.at.lead;
      const lead = (s: Sheet, x: number, y: number) => {
        const bx = x + it.deep * step;
        if (it.tick !== undefined) {
          const b = this.s(size * 0.82);
          s.box(bx, y + (y0 - b) / 2, b, b, { stroke: it.tick ? skin.accent : skin.muted, sw: skin.sw, fill: it.tick ? skin.accent : undefined, r: skin.r ? 1 : 0 });
          if (it.tick) s.line([[bx + b * 0.22, y + y0 / 2], [bx + b * 0.42, y + y0 / 2 + b * 0.22], [bx + b * 0.8, y + y0 / 2 - b * 0.24]], { stroke: skin.onAccent, sw: skin.sw * 1.5 });
        } else if (it.n) s.ink.push({ k: 'rich', x: bx, y, w: wide - this.s(4), lines: setRuns([{ t: it.n }], wide, this.s(size), skin, 'body', true).map((l) => ({ ...l, runs: l.runs.map((r) => ({ ...r, b: true })) })), size: this.s(size), lead: this.at.lead, face: 'body', fill: skin.accent, align: 'left', tag: 'li' });
        else if (it.deep) s.line([[bx + this.s(2), y + y0 / 2], [bx + this.s(6), y + y0 / 2]], { stroke: skin.muted, sw: skin.sw });
        else s.box(bx + this.s(1.5), y + y0 / 2 - this.s(1.7), this.s(3.4), this.s(3.4), { fill: skin.accent });
      };
      return this.led(p, dx, lead);
    });
  }
  /** A piece moved in, with something before its first line. */
  private led(p: Piece, dx: number, lead: (s: Sheet, x: number, y: number) => void): Piece {
    return {
      ...p,
      draw: (s, x, y) => {
        lead(s, x, y);
        p.draw(s, x + dx, y);
      },
      split: p.split && ((room) => {
        const c = p.split!(room);
        return c && [this.led(c[0], dx, lead), this.led(c[1], dx, () => {})];
      }),
    };
  }

  /** How wide each column wants to be: by its longest word and by all of its words, the room shared between. */
  columns(t: TableBlock, w: number, size: number, pad: number): number[] {
    const { skin } = this;
    const px = this.s(size);
    const cols = t.head.length;
    const all = [t.head, ...t.rows];
    const wide = (s: string, bold = false) => widthOf(s, px * 1.03, skin.faces.label.key, bold);
    const least = Array.from({ length: cols }, (_, i) => Math.min(w * 0.4, Math.max(...all.map((r, k) => { const t2 = wordsOf(r[i] ?? []); return t2.length < 15 ? wide(t2, !k) : Math.max(0, ...t2.split(/\s+/).map((x) => wide(x, !k))); })) + pad * 2));
    const want = Array.from({ length: cols }, (_, i) => {
      const each = all.map((r, k) => wide(wordsOf(r[i] ?? []), !k)).sort((a, b) => a - b);
      return Math.min(w * 0.62, Math.max(each.at(-1)! * 0.35, each[Math.floor(each.length * 0.8)] ?? 0) + pad * 2);
    });
    const sum = want.reduce((a, b) => a + b, 0);
    if (sum <= w) {
      // Numbers keep to their own width; the words take what is over.
      const words = want.map((x, i) => (t.align[i] === 'right' ? x * 0.25 : x));
      const share = words.reduce((a, b) => a + b, 0) || 1;
      return want.map((x, i) => x + ((w - sum) * words[i]) / share);
    }
    const low = least.reduce((a, b) => a + b, 0);
    if (low >= w) return least.map((x) => (x * w) / low);
    const over = want.map((x, i) => Math.max(0, x - least[i]));
    const total = over.reduce((a, b) => a + b, 0) || 1;
    return least.map((x, i) => x + ((w - low) * over[i]) / total);
  }

  /** A table: its head said again on every page it runs to. */
  tableOf(t: TableBlock, w: number, o: { size?: number; gap?: number; caption?: Piece | null } = {}): Piece {
    const { skin, style } = this;
    let size = o.size ?? this.at.table;
    const cols = t.head.length;
    // Many columns: a little smaller before the words are broken up.
    if (cols > 5) size *= cols > 8 ? 0.82 : 0.92;
    const pad = this.s(cols > 6 ? 3.5 : 5);
    const widths = this.columns(t, w, size, pad);
    const at = widths.map((_, i) => widths.slice(0, i).reduce((a, b) => a + b, 0));
    const lead = 1.32;
    const vpad = this.s(size * 0.46);
    const px = this.s(size);
    const row = (cells: Run[][], head: boolean, last: boolean) => {
      const lines = cells.map((c, i) => setRuns(c, widths[i] - pad * 2 - (this.stated(c, t, i) ? this.s(8) : 0), px, skin, 'label', head || last));
      return { lines, h: Math.max(...lines.map((l) => l.length), 1) * px * lead + vpad * 2, cells };
    };
    const headRow = row(t.head, true, false);
    const rows = t.rows.map((r, i) => row(r, false, !!t.totals && i === t.rows.length - 1));
    const bar = style.start === 'bar' || style.boxed;
    const drawRow = (s: Sheet, r: ReturnType<typeof row>, x: number, y: number, k: 'head' | 'row' | 'total') => {
      if (k === 'head') {
        if (style.start === 'bar') s.box(x, y, w, r.h, { fill: skin.ink });
        else if (bar) s.box(x, y, w, r.h, { fill: skin.soft });
        s.line([[x, y + r.h], [x + w, y + r.h]], { stroke: skin.ink, sw: skin.sw * 1.2 });
        if (!bar) s.line([[x, y], [x + w, y]], { stroke: skin.ink, sw: skin.sw * 1.2 });
      } else s.line([[x, y + r.h], [x + w, y + r.h]], { stroke: k === 'total' ? skin.ink : skin.hair, sw: skin.sw * (k === 'total' ? 1.2 : 0.8) });
      if (k === 'total') s.line([[x, y], [x + w, y]], { stroke: skin.ink, sw: skin.sw });
      r.lines.forEach((lines, i) => {
        if (!lines.some((l) => l.runs.length)) return;
        const state = k === 'row' ? this.stated(r.cells[i], t, i) : null;
        const dx = state ? this.s(8) : 0;
        if (state) s.oval(x + at[i] + pad + this.s(2.6), y + vpad + (px * lead) / 2, this.s(2.6), this.s(2.6), { fill: skin[state] });
        s.ink.push({ k: 'rich', x: x + at[i] + pad + dx, y: y + vpad, w: widths[i] - pad * 2 - dx, lines: k === 'row' ? lines : lines.map((l) => ({ ...l, runs: l.runs.map((q) => ({ ...q, b: true })) })), size: px, lead, face: 'label', fill: k === 'head' && style.start === 'bar' ? skin.paper : skin.ink, align: t.align[i], tag: 'td' });
      });
      this.least = Math.min(this.least, size);
    };
    const make = (from: number, to: number, gap: number, caption: Piece | null): Piece => {
      const part = rows.slice(from, to);
      const top = caption ? caption.h + this.s(5) : 0;
      const h = top + headRow.h + part.reduce((a, r) => a + r.h, 0);
      return {
        h,
        gap,
        least: top + headRow.h + part.slice(0, 3).reduce((a, r) => a + r.h, 0),
        draw: (s, x, y) => {
          caption?.draw(s, x, y);
          let yy = y + top;
          const sort = (i: number) => (t.totals && from + i === rows.length - 1 ? ('total' as const) : ('row' as const));
          const cellsOf = (r: ReturnType<typeof row>, k: 'head' | 'row' | 'total') => ({ h: r.h, kind: k, cells: r.cells.map((c, i) => { const st = k === 'row' ? this.stated(c, t, i) : null; return { runs: c, align: t.align[i] ?? 'left', ...(st ? { dot: skin[st] } : {}) }; }) });
          const at0 = s.ink.length;
          s.ink.push({ k: 'table', ...(t.id ? { of: t.id } : {}), x, y: yy, w, h: h - top, n: 0, cols: widths, rows: [cellsOf(headRow, 'head'), ...part.map((r, i) => cellsOf(r, sort(i)))], size: px, pad, ...(style.start === 'bar' ? { band: skin.ink } : bar ? { band: skin.soft } : {}) });
          drawRow(s, headRow, x, yy, 'head');
          yy += headRow.h;
          part.forEach((r, i) => {
            drawRow(s, r, x, yy, sort(i));
            yy += r.h;
          });
          const mark = s.ink[at0];
          if (mark.k === 'table') mark.n = s.ink.length - at0 - 1;
        },
        split: part.length < 7 ? undefined : (room) => {
          let sum = top + headRow.h;
          let n = 0;
          while (n < part.length && sum + part[n].h <= room) sum += part[n++].h;
          if (part.length - n < 3) n = part.length - 3;
          return n < 3 ? null : [make(from, from + n, gap, caption), make(from + n, to, 0, null)];
        },
      };
    };
    return make(0, rows.length, o.gap ?? this.s(12), o.caption ?? null);
  }
  /** A cell that says how something stands gets its dot. */
  stated(c: Run[], t: TableBlock, i: number): 'good' | 'warn' | 'bad' | null {
    if (!/^(?:status|state|rag|health|on track|progress|risk|rating)\b/i.test(wordsOf(t.head[i] ?? []))) return null;
    const s = wordsOf(c);
    const v = s.length < 24 ? stateOf(s) : null;
    return v === 'good' || v === 'warn' || v === 'bad' ? v : null;
  }

  caption(kind: 'Figure' | 'Table', title: string, w: number, source?: string): Piece {
    const n = kind === 'Figure' ? ++this.figure : ++this.table;
    const runs: Run[] = [{ t: `${kind} ${n}${title ? '.' : ''}`, b: true, fill: this.skin.accent }, ...(title ? [{ t: ` ${title}`, b: true }] : [])];
    const lines = [this.words(runs, w, { size: this.at.table * 1.04, face: 'label', lead: 1.35, gap: 0, cut: false })];
    if (source) lines.push(this.words([{ t: source }], w, { size: this.at.small, face: 'label', fill: this.skin.muted, lead: 1.3, gap: this.s(1), cut: false }));
    return this.stack(lines);
  }
  /** A figure at the width it is given, under what it says. */
  drawing(spec: FigureSpec, w: number, o: { title?: string; h?: number; most?: number; bare?: boolean; gap?: number; scale?: number } = {}): Piece {
    const skin = o.scale ? { ...this.skin, scale: this.skin.scale * o.scale } : this.skin;
    let d: Drawing = drawFigure({ ...spec, title: undefined, sub: undefined, source: undefined }, skin, w, o.h);
    // Taller than there is room for: drawn again to the height, and as a last thing made smaller as a whole.
    if (o.most && d.h > o.most) d = drawFigure({ ...spec, title: undefined, sub: undefined, source: undefined }, skin, w, o.most);
    let k = 1;
    if (o.most && d.h > o.most * 1.01) {
      k = Math.max(0.72, o.most / d.h);
      d = drawFigure({ ...spec, title: undefined, sub: undefined, source: undefined }, { ...skin, scale: skin.scale * k }, w);
    }
    // As high as what is on it, whatever it was asked for.
    const deep = Math.max(0, ...d.ink.map((i) => (i.k === 'box' ? i.y + i.h : i.k === 'words' ? i.y + (i.at === 'top' ? i.lines.length * i.size * i.lead : i.h) : i.k === 'oval' ? i.cy + i.ry : i.k === 'line' || i.k === 'shape' ? Math.max(...i.pts.map((p) => p[1])) : 0)));
    if (deep > d.h + 1) d = { ...d, h: deep };
    const cap = o.bare ? null : this.caption('Figure', o.title ?? spec.title ?? '', w, [spec.sub, spec.source ? `Source: ${spec.source}` : ''].filter(Boolean).join('. '));
    const top = cap ? cap.h + this.s(8) : 0;
    this.least = Math.min(this.least, d.least);
    if (d.tight.length) this.wrong.push(`Words that don’t fit in the ${spec.kind}: ${d.tight[0].slice(0, 40)}`);
    return {
      h: top + d.h,
      gap: o.gap ?? this.s(16),
      draw: (s, x, y) => {
        cap?.draw(s, x, y);
        s.lay(d, x, y + top, spec);
      },
    };
  }

  callout(b: Extract<Block, { k: 'callout' }>, w: number): Piece {
    const { skin, style } = this;
    const pad = this.s(11);
    const colour = b.tone === 'note' ? skin.accent : skin[b.tone];
    const inner = w - pad * 2;
    const parts: Piece[] = [];
    if (b.title) parts.push(this.words([{ t: b.title }], inner, { bold: true, size: this.at.h4, face: 'label', fill: colour, lead: 1.3, gap: 0, cut: false }));
    b.paras.forEach((p, i) => parts.push(this.words(p, inner, { gap: this.s(i || b.title ? 4 : 0), cut: false })));
    return this.stack(parts, { gap: this.s(13), pad: [pad, pad * 0.9], behind: (s, x, y, h) => s.box(x, y, w, h, skin.fill === 'solid' ? { fill: mix(skin.paper, colour, skin.dark ? 0.2 : 0.09), r: style.r } : { fill: skin.paper, stroke: colour, sw: skin.sw, r: style.r }) });
  }
  quote(b: Extract<Block, { k: 'quote' }>, w: number): Piece {
    const inset = this.s(14);
    const size = b.paras.length === 1 && wordsOf(b.paras[0]).length < 220 ? this.at.body * 1.32 : this.at.body * 1.06;
    const parts = b.paras.map((p, i) => this.words(p, w - inset * 2, { size, face: 'head', lead: 1.36, gap: this.s(i ? 5 : 0), cut: false, fill: this.skin.ink }));
    if (b.cite) parts.push(this.words([{ t: b.cite }], w - inset * 2, { size: this.at.small * 1.1, face: 'label', fill: this.skin.muted, gap: this.s(5), cut: false }));
    return this.stack(parts, { gap: this.s(15), pad: [inset, this.s(3)] });
  }
  code(text: string, w: number): Piece {
    const { skin, style } = this;
    const size = Math.min(8.4, this.at.table);
    const pad = this.s(9);
    const px = this.s(size);
    const lines = text.split('\n').flatMap((l) => {
      const most = Math.max(10, Math.floor((w - pad * 2) / (px * 0.61)));
      if (l.length <= most) return [l];
      const out: string[] = [];
      for (let i = 0; i < l.length; i += most) out.push(l.slice(i, i + most));
      return out;
    });
    const lead = 1.42;
    const make = (part: string[], gap: number): Piece => ({
      h: part.length * px * lead + pad * 2,
      gap,
      least: Math.min(part.length, 3) * px * lead + pad * 2,
      draw: (s, x, y) => {
        s.box(x, y, w, part.length * px * lead + pad * 2, skin.fill === 'solid' ? { fill: skin.soft, r: style.r } : { fill: skin.paper, stroke: skin.line, sw: skin.sw });
        s.ink.push({ k: 'rich', x: x + pad, y: y + pad, w: w - pad * 2, lines: part.map((t) => ({ runs: t ? [{ t, x: 0, w: t.length * px * 0.6 }] : [], w: t.length * px * 0.6 })), size: px, lead, face: 'mono', fill: skin.ink, align: 'left', tag: 'p' });
      },
      split: part.length < 6 ? undefined : (room) => {
        const n = Math.min(part.length - 3, Math.floor((room - pad * 2) / (px * lead)));
        return n < 3 ? null : [make(part.slice(0, n), gap), make(part.slice(n), this.s(4))];
      },
    });
    return make(lines, this.s(11));
  }
  maths(b: Extract<Block, { k: 'maths' }>, w: number): Piece {
    const size = this.s(this.at.body * 1.25);
    const rows = 1 + (b.tex.match(/\\\\/g)?.length ?? 0);
    const h = size * (/\\(?:frac|sum|int|prod|begin|sqrt|lim)/.test(b.tex) ? 2.9 : 1.9) * Math.max(1, rows * 0.8);
    return { h, gap: this.s(10), draw: (s, x, y) => s.ink.push({ k: 'html', x, y, w, h, html: b.html, size, fill: this.skin.ink, words: b.tex }) };
  }
  picture(b: Extract<Block, { k: 'picture' }>, w: number, most: number, shape = 1.5): Piece {
    // Its real shape is told when it is known; a caption is only what somebody wrote.
    const pw = Math.min(w, b.w ? b.w * 0.75 * this.skin.scale : w);
    const h = Math.min(most, pw / shape);
    const real = Math.min(pw, h * shape);
    const said = /\s/.test(b.alt) && !/\.(?:png|jpe?g|gif|webp|svg|avif|bmp)$/i.test(b.alt) ? this.words([{ t: b.alt }], w, { size: this.at.small * 1.08, face: 'label', fill: this.skin.muted, lead: 1.3, gap: 0, cut: false }) : null;
    return {
      h: h + (said ? said.h + this.s(5) : 0),
      gap: this.s(14),
      draw: (s, x, y) => {
        s.ink.push({ k: 'picture', x, y, w: real, h, src: b.src, alt: b.alt });
        said?.draw(s, x, y + h + this.s(5));
      },
    };
  }
  /** Key numbers across a width: as large as they can be and still sit in one row, or two. */
  numbers(items: { value: string; label: string; note?: string }[], w: number, o: { gap?: number; size?: number } = {}): Piece {
    const { skin, style } = this;
    const n = items.length;
    const per = n <= 4 ? n : n <= 6 && w > this.s(620) ? n : Math.ceil(n / 2);
    const gap = this.s(16);
    const cw = (w - gap * (per - 1)) / per;
    const inset = style.boxed ? this.s(9) : 0;
    let size = o.size ?? 27 * Math.min(1.2, style.big);
    const wide = (v: string) => widthOf(v, this.s(size) * 1.02, skin.faces.head.key, style.heavy);
    while (size > 11 && Math.max(...items.map((i) => wide(i.value))) > cw - inset * 2) size -= 0.5;
    const cells = items.map((it) => {
      const parts = [this.words([{ t: it.value }], cw - inset * 2, { size, face: 'head', bold: style.heavy, lead: 1.1, gap: 0, cut: false, fill: skin.accent }), this.words([{ t: it.label }], cw - inset * 2, { size: this.at.small * 1.1, face: 'label', lead: 1.3, gap: this.s(3), cut: false })];
      if (it.note) parts.push(this.words([{ t: it.note }], cw - inset * 2, { size: this.at.small, face: 'label', fill: skin.muted, lead: 1.3, gap: this.s(2), cut: false }));
      return this.stack(parts);
    });
    const rows = Array.from({ length: Math.ceil(n / per) }, (_, r) => Math.max(...cells.slice(r * per, r * per + per).map((c) => c.h)) + this.s(9) + inset);
    const h = rows.reduce((a, b) => a + b, 0) + (rows.length - 1) * this.s(10);
    return {
      h,
      gap: o.gap ?? this.s(14),
      draw: (s, x, y) => cells.forEach((c, i) => {
        const r = Math.floor(i / per);
        const cx = x + (i % per) * (cw + gap);
        const cy = y + rows.slice(0, r).reduce((a, b) => a + b + this.s(10), 0);
        if (style.boxed) s.box(cx, cy, cw, rows[r], skin.fill === 'solid' ? { fill: skin.soft, r: style.r } : { fill: skin.paper, stroke: skin.line, sw: skin.sw });
        else s.line([[cx, cy], [cx + cw, cy]], { stroke: i ? skin.line : skin.accent, sw: skin.sw * (i ? 1 : 2) });
        c.draw(s, cx + inset, cy + this.s(8));
      }),
    };
  }

  /** Any block, as pieces for a column this wide. */
  block(b: Block, w: number, o: { wide?: number; most?: number; title?: string; shapes?: ReadonlyMap<string, number> } = {}): Piece[] {
    const { skin } = this;
    switch (b.k) {
      case 'text':
        return [this.words(b.runs, w)];
      case 'head':
        return [this.words(b.runs, w, { size: b.level === 3 ? this.at.h3 : this.at.h4, face: b.level === 3 ? 'head' : 'label', bold: b.level === 4 || this.style.heavy, lead: 1.25, gap: this.s(b.level === 3 ? 15 : 11), keep: true, cut: false, tag: 'h3', fill: b.level === 3 ? skin.ink : skin.accent })];
      case 'list':
        return this.list(b.items, w);
      case 'table':
        return [this.tableOf(b, w)];
      case 'figure':
        return [this.drawing(b.spec, w, { title: o.title, most: o.most })];
      case 'quote':
        return [this.quote(b, w)];
      case 'callout':
        return [this.callout(b, w)];
      case 'code':
        return [this.code(b.text, w)];
      case 'maths':
        return [this.maths(b, w)];
      case 'picture':
        return [this.picture(b, w, o.most ?? 420, o.shapes?.get(b.src))];
    }
  }
}

/** Whether a figure prints everything its table says. */
export function saysAll(f: FigureBlock, written: string): boolean {
  if (!f.table) return true;
  const t = tally(f.spec);
  if (t.drawn < t.given) return false;
  const flat = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const said = flat(written);
  return f.table.rows.every((r) => r.every((c) => !wordsOf(c) || (f.spec.kind === 'risks' && level(wordsOf(c)) !== null) || said.includes(flat(wordsOf(c)))));
}
