// SPDX-License-Identifier: AGPL-3.0-or-later
// A story as slides: one thing on each, a headline that says it, and everything else the note says kept in the speaker's
// notes. No two in a row are laid out alike when there is another way. Pure.

import { Sheet } from '../figure/ink';
import { wrap } from '../figure/measure';
import { mix } from '../figure/skin';
import { finish } from './flow';
import { cells, putLogo, roomOf, type Around } from './frame';
import type { MakeExtra, Page } from './made';
import { partWords, type Plan, type Planned } from './plan';
import { sayFigure } from './say';
import { Setter, type Piece } from './set';
import { firstWords } from './sheets';
import { plainRun, type Block, type Run, type Story, type TableBlock } from './story';
import { bandInk } from './styles';

interface Point { lead: Run[]; rest: Run[]; n?: string; tick?: boolean }

/** A line that stands by itself starts with a capital. */
const FEW = ['', '', 'Two', 'Three', 'Four'];
/** Stands on the first slide until they are counted. */
const COUNT = '\u2026';
const capped = (runs: Run[]): Run[] => (runs[0] && !runs[0].m && /^[a-z][a-z]*\s/.test(runs[0].t) ? [{ ...runs[0], t: runs[0].t[0].toUpperCase() + runs[0].t.slice(1) }, ...runs.slice(1)] : runs);

/** A part with small headings of its own comes down to those, each with what it says first. */
function underHeads(p: Planned): { points: Point[]; under?: Run[] } | null {
  const points: Point[] = [];
  let under: Run[] | undefined;
  let head: Run[] | null = null;
  let mine: Block[] = [];
  const close = () => {
    const text = mine.find((b) => b.k === 'text');
    const list = mine.find((b) => b.k === 'list');
    const says = text?.k === 'text' ? firstWords(text.runs, 2) : list?.k === 'list' ? list.items.filter((i) => !i.deep).slice(0, 4).flatMap((i, n) => [...(n ? [{ t: '. ' }] : []), ...i.runs]) : null;
    if (head && says?.length) points.push({ lead: head, rest: says });
    else if (!head && text?.k === 'text') under = firstWords(text.runs, 1);
    mine = [];
  };
  for (const b of p.blocks) {
    if (b.k === 'head') {
      close();
      head = b.runs;
    } else mine.push(b);
  }
  // A list before the first of them has to be told as it is.
  if (p.blocks.findIndex((b) => b.k === 'list') > -1 && p.blocks.findIndex((b) => b.k === 'list') < p.blocks.findIndex((b) => b.k === 'head')) return null;
  close();
  return points.length > 1 ? { points, under } : null;
}

/** The points a part comes down to: its lists as written, its paragraphs by their first sentence. */
export function pointsOf(p: Planned, most: number): { points: Point[]; over: boolean; named?: boolean; under?: Run[] } {
  if (p.points?.length) return { points: p.points.slice(0, most).map((t) => ({ lead: plainRun(t), rest: [] })), over: false };
  const byName = underHeads(p);
  if (byName) return { points: byName.points.slice(0, most), over: byName.points.length > most, named: true, under: byName.under };
  const all: Point[] = [];
  for (const b of p.blocks) {
    if (b.k === 'text') all.push({ lead: firstWords(b.runs, 1), rest: [] });
    else if (b.k === 'list') {
      for (const i of b.items) {
        if (i.deep) continue;
        // "Bold name: what it is" is a name and its line.
        const bold = i.runs[0]?.b && i.runs.length > 1;
        const colon = !bold && i.runs.length === 1 ? /^(.{3,42}?):\s+(.+)$/.exec(i.runs[0].t) : null;
        const lead = bold ? [{ ...i.runs[0], b: false, t: i.runs[0].t.replace(/[:.]\s*$/, '') }] : colon ? plainRun(colon[1]) : i.runs;
        const rest = bold ? i.runs.slice(1).map((r, k) => (k ? r : { ...r, t: r.t.replace(/^\s*(?:[:.\u2013\u2014-]\s*)?/, '') })) : colon ? plainRun(colon[2]) : [];
        all.push({ lead, rest: capped(rest), ...(i.n ? { n: i.n } : {}), ...(i.tick !== undefined ? { tick: i.tick } : {}) });
      }
    } else if (b.k === 'callout') all.push({ lead: b.title ? plainRun(b.title) : firstWords(b.paras[0] ?? [], 1), rest: b.title ? (b.paras[0] ?? []) : [] });
  }
  return { points: all.slice(0, most), over: all.length > most };
}

export function slidePages(set: Setter, story: Story, plan: Plan, a: Around, extra: MakeExtra): { pages: Page[]; left: string[] } {
  const { skin, style } = set;
  const { kind, recipe } = a;
  const room = roomOf(style, kind);
  const [w, h] = [kind.w, kind.h];
  const W = w - room.l - room.r;
  const foot = h - room.b;
  const pages: { sheet: Sheet; parts: string[]; name: string; bare?: boolean; notes?: string }[] = [];
  const slide = (name: string, part: string, notes = '', bare = false) => {
    const sheet = new Sheet(w, h, skin);
    pages.push({ sheet, parts: part ? [part] : [], name, bare, ...(notes ? { notes } : {}) });
    return sheet;
  };
  const px = (v: number) => v / skin.scale;
  /** The headline: at most two lines, as large as that allows. Says where the rest may start. */
  const headline = (s: Sheet, words: string, under?: readonly Run[]): number => {
    const wide = W;
    let size = 29 * Math.min(1.12, style.big);
    while (size > 20 && wrap(words, wide, size * 1.02, skin.faces.head.key, style.heavy).length > 2) size -= 0.5;
    const t = set.words(plainRun(words), wide, { size: px(size), face: 'head', bold: style.heavy, lead: 1.14, cut: false, tag: 'h1' });
    let y = room.t;
    if (style.start === 'rule' || style.start === 'bar') {
      s.line([[room.l, y - 6], [room.l + W, y - 6]], { stroke: skin.ink, sw: skin.sw * 1.6 });
      y += 6;
    }
    t.draw(s, room.l, y);
    y += t.h;
    if (under?.length) {
      const u = set.words(under, W * 0.88, { size: px(16.5), lead: 1.36, cut: false, fill: skin.muted });
      u.draw(s, room.l, y + 7);
      y += u.h + 9;
    }
    return y + 20;
  };
  const down = (s: Sheet, pieces: Piece[], x: number, y: number, deep: number, middle = false): number => {
    const high = pieces.reduce((t, p, i) => t + p.h + (i ? p.gap : 0), 0);
    let at = middle && high < deep ? y + (deep - high) / 2 : y;
    pieces.forEach((p, i) => {
      at += i ? p.gap : 0;
      p.draw(s, x, at);
      at += p.h;
    });
    return at;
  };
  /** The largest a set of points can be in a space, and still go in. */
  const fit = (make: (size: number) => Piece[], deep: number, from: number, to: number): Piece[] => {
    for (let size = from; size >= to; size -= 0.5) {
      const p = make(size / skin.scale);
      if (p.reduce((t, x, i) => t + x.h + (i ? x.gap : 0), 0) <= deep) return p;
    }
    return make(to / skin.scale);
  };

  // ── The first ──────────────────────────────────────────────────────────────────────────────────────────────────────
  {
    const s = slide(plan.title, '', [plan.dek, ...story.sub].filter(Boolean).join('\n'), true);
    const band = style.cover === 'band' || style.cover === 'numbers';
    const split = style.cover === 'split';
    const on = band ? bandInk(skin, skin.accent) : skin.ink;
    if (band) s.box(0, 0, w, h, { fill: skin.accent });
    if (split) s.box(0, 0, w * 0.26, h, { fill: skin.accent });
    const x = split ? w * 0.26 + 40 : room.l + (style.frame === 'zones' ? 6 : 0);
    const cw = split ? w - x - 50 : W * 0.86;
    let size = 54 * Math.min(1.2, style.big);
    while (size > 28 && wrap(plan.title, cw, size * 1.02, skin.faces.head.key, style.heavy).length > 3) size -= 1;
    const tp = set.words(plainRun(plan.title), cw, { size: px(size), face: 'head', bold: style.heavy, lead: 1.05, cut: false, fill: on, tag: 'h1' });
    const dp = plan.dek ? set.words(firstWords(plainRun(plan.dek), 2), Math.min(cw, 620), { size: px(18), lead: 1.4, cut: false, fill: on }) : null;
    const high = tp.h + (dp ? dp.h + 18 : 0);
    let y = band || split ? h * 0.46 - high / 2 : h * 0.44 - high / 2;
    tp.draw(s, x, y);
    y += tp.h + 18;
    dp?.draw(s, x, y);
    const meta = [a.label, ...story.sub.slice(0, 2), recipe.by || extra.brandName || '', recipe.day0 ?? ''].filter(Boolean);
    if (style.frame === 'zones') {
      cells(s, 30, h - 26 - 40, w - 56, 40, [{ label: 'Title', value: plan.title, share: 4, big: true }, { label: 'Document', value: a.label, share: 1.6 }, ...(recipe.by || extra.brandName ? [{ label: 'By', value: recipe.by || extra.brandName!, share: 1.6 }] : []), { label: 'Date', value: recipe.day0 ?? extra.today ?? '', share: 1.3 }, { label: 'Slides', value: COUNT, share: 0.8 }]);
    } else {
      const fy = h - 58;
      if (!band && !split) s.line([[room.l, fy - 14], [w - room.r, fy - 14]], { stroke: skin.ink, sw: skin.sw * 1.4 });
      s.words(meta.join('  \u00b7  '), x, fy, cw, 18, { size: px(13), fill: band ? on : skin.muted, lines: 1 });
    }
    putLogo(s, extra, { x: split ? 40 : x, y: 46, high: 34, most: 170, dark: band || !!split || skin.dark });
  }
  const named = plan.parts.filter((p) => p.title && p.id !== 'short');
  if (story.numbers.length > 1) {
    const s = slide('Key numbers', '', story.numbers.map((n) => `${n.label}: ${n.value}`).join('\n'));
    const few = FEW[story.numbers.length] ?? 'The';
    const y = headline(s, `${few} numbers to hold on to`);
    const n = set.numbers(story.numbers.slice(0, 6), W, { size: px(story.numbers.length < 4 ? 66 : 52) });
    n.draw(s, room.l, y + Math.max(0, (foot - y - n.h) * 0.36));
  }
  if (named.length > 4 && named.length < 13) {
    const s = slide('What is in this', '', '');
    const y = headline(s, 'What we’ll cover');
    const cols = named.length > 6 ? 2 : 1;
    const per = Math.ceil(named.length / cols);
    const cw = (W - 36 * (cols - 1)) / cols;
    const step = Math.min(per < 5 ? 66 : 54, (foot - y) / per);
    named.forEach((p, i) => {
      const x = room.l + Math.floor(i / per) * (cw + 36);
      const yy = y + (i % per) * step;
      s.line([[x, yy], [x + cw, yy]], { stroke: skin.line, sw: skin.sw });
      s.words(String(i + 1), x, yy, 34, step, { size: px(18), bold: true, fill: skin.accent, at: 'middle' });
      s.words(p.title, x + 40, yy, cw - 40, step, { size: px(18), at: 'middle', lines: 2, min: px(13) });
    });
  }

  // ── The parts ──────────────────────────────────────────────────────────────────────────────────────────────────────
  let turn = 0;
  const shape = (options: number): number => turn++ % options;
  const tableSlides = (t: TableBlock, title: string, part: Planned, notes: string, under?: readonly Run[]) => {
    const per = 9;
    for (let from = 0; from < t.rows.length; from += per) {
      const last = from + per >= t.rows.length;
      // Never a last slide with one row on it.
      const to = !last && t.rows.length - from - per < 2 ? t.rows.length : from + per;
      const s = slide(title, part.id, from ? '' : notes);
      const y = headline(s, from ? `${title} (continued)` : title, from ? undefined : under);
      // Few rows are set large enough to be read from the back.
      let size = 19 / skin.scale;
      const some = { ...t, rows: t.rows.slice(from, to), totals: t.totals && to >= t.rows.length };
      let p = set.tableOf(some, W, { size });
      while (p.h > foot - y && size > 9 / skin.scale) p = set.tableOf(some, W, { size: (size -= 0.5 / skin.scale) });
      if (p.h > foot - y && p.split) p = p.split(foot - y)?.[0] ?? p;
      p.draw(s, room.l, y);
      if (to >= t.rows.length) break;
    }
  };
  for (const p of plan.parts) {
    const notes = partWords(p);
    const figures = p.blocks.filter((b): b is Extract<Block, { k: 'figure' }> & { says?: string } => b.k === 'figure');
    const tables = p.blocks.filter((b): b is TableBlock => b.k === 'table');
    const pictures = p.blocks.filter((b): b is Extract<Block, { k: 'picture' }> => b.k === 'picture');
    const quotes = p.blocks.filter((b): b is Extract<Block, { k: 'quote' }> => b.k === 'quote');
    const { points, over, named, under } = pointsOf(p, 12);
    let told = false;
    // What a part opens with, said under its headline, when the rest of it is a list or a drawing.
    const first = p.blocks.find((b) => b.k !== 'head');
    const opens = named ? under : !p.points?.length && first?.k === 'text' ? firstWords(first.runs, 1) : undefined;
    const listed = named ? !!under : points.length > 2 && opens && p.blocks.filter((b) => b.k === 'text').length === 1;
    const rest = listed && !named ? points.slice(1) : points;
    figures.forEach((f, i) => {
      // What a chart shows makes the headline; a list of days or of work is headed by its own name. The part's own
      // heading is always on the slide.
      const found = f.says || sayFigure(f.spec);
      const plainly = !f.says && !!p.title && ['gantt', 'timeline', 'roadmap', 'board'].includes(f.spec.kind);
      const says = plainly ? p.title : found || p.title;
      const also = plainly ? found : says === p.title || says.toLowerCase().includes(p.title.toLowerCase()) ? '' : p.title;
      const s = slide(says, p.id, i ? '' : notes);
      const wide = ['gantt', 'network', 'lanes', 'timeline', 'sequence', 'raci', 'compare', 'roadmap', 'board', 'numbers', 'steps', 'heat', 'small', 'risks', 'decision', 'scorecard', 'tree', 'sankey', 'cycle', 'layers'].includes(f.spec.kind);
      const beside = i === 0 && points.length > 0 && points.length < 5 && !wide;
      const line = !beside && i === 0 && points.length && points.length < 3 ? points[0].lead : undefined;
      const y = headline(s, says, also ? [{ t: line ? `${also}. ` : also }, ...(line ?? [])] : line);
      const deep = foot - y;
      const fw = beside ? W * 0.63 : W;
      const own = ['numbers', 'steps', 'raci', 'compare', 'risks', 'decision', 'scorecard', 'board', 'roadmap', 'tree', 'timeline', 'gantt', 'network', 'lanes', 'flow', 'sequence', 'layers', 'cycle', 'heat', 'rack', 'variance'].includes(f.spec.kind);
      let d = set.drawing(f.spec, fw, { bare: true, h: own ? undefined : deep, most: deep });
      // Drawn as large as the slide allows: a room reads it, not a hand holding it.
      for (let k = 1.6; own && k > 1.04; k -= 0.1) {
        const big = set.drawing(f.spec, fw, { bare: true, scale: k });
        if (big.h > deep) continue;
        d = big;
        break;
      }
      const left = beside && shape(2) === 1;
      d.draw(s, room.l + (left ? W - fw : 0), y + Math.max(0, (deep - d.h) * 0.4));
      if (line) told = points.length < 2 || figures.length > 1 || points.length < 3;
      if (beside) {
        told = true;
        const cw = W - fw - 34;
        const x = room.l + (left ? 0 : fw + 34);
        const list = fit((size) => points.map((q) => set.words([...q.lead, ...(q.rest.length ? [{ t: '. ' }, ...q.rest] : [])], cw, { size, lead: 1.36, gap: 13, cut: false })), deep, 17, 11.5);
        s.line([[left ? x + cw + 17 : x - 17, y], [left ? x + cw + 17 : x - 17, foot]], { stroke: skin.line, sw: skin.sw });
        down(s, list, x, y, deep, true);
      }
    });
    // A line or two with a table goes above it.
    const lone = !figures.length && tables.length === 1 && points.length > 0 && points.length < 3;
    if (lone) told = true;
    if (points.length && !told) {
      const per = rest.some((q) => q.rest.length) ? 6 : 7;
      for (let from = 0; from < rest.length; from += per) {
        const some = rest.slice(from, from + per);
        const title = from ? `${p.title} (continued)` : p.title || plan.title;
        const s = slide(title, p.id, from || figures.length ? '' : notes);
        const y = headline(s, title, !from && listed ? opens : undefined);
        const deep = foot - y;
        const named2 = some.every((q) => q.rest.length) && some.length > 1;
        if (some.length === 1) {
          const t = fit((size) => [set.words(some[0].lead, W * 0.86, { size, face: 'head', lead: 1.24, cut: false }), ...(some[0].rest.length ? [set.words(some[0].rest, W * 0.7, { size: size * 0.55, gap: 16, cut: false })] : [])], deep, 38, 18);
          down(s, t, room.l, y, deep * 0.9, true);
        } else if (named2 && shape(3) !== 2) {
          // Cells: the name, then its line.
          const cols = some.length === 4 ? 2 : some.length < 4 ? some.length : 3;
          const rows = Math.ceil(some.length / cols);
          const gap = 18;
          const cw = (W - gap * (cols - 1)) / cols;
          const inset = style.boxed ? 16 : 0;
          const room2 = Math.min((deep - gap * (rows - 1)) / rows, rows === 1 ? 250 : 190);
          const cell = (q: Point, size: number) => [set.words(q.lead, cw - inset * 2, { size: size * 1.24, face: 'head', bold: style.heavy, lead: 1.18, gap: 0, cut: false }), set.words(q.rest, cw - inset * 2, { size, lead: 1.38, gap: 7, cut: false })];
          const high = (size: number) => Math.max(...some.map((q) => cell(q, size).reduce((t, x, i) => t + x.h + (i ? x.gap : 0), 0)));
          let size = (rows === 1 ? 20 : 17) / skin.scale;
          while (size > 10.5 / skin.scale && high(size) > room2 - inset * 2 - 12) size -= 0.4;
          // As deep as the fullest of them needs, so none is mostly empty.
          const ch = Math.min(room2, Math.max(high(size) + inset * 2 + 26, 110));
          some.forEach((q, i) => {
            const x = room.l + (i % cols) * (cw + gap);
            const yy = y + Math.floor(i / cols) * (ch + gap);
            if (style.boxed) s.box(x, yy, cw, ch, skin.fill === 'solid' ? { fill: skin.soft, r: style.r } : { fill: skin.paper, stroke: skin.line, sw: skin.sw });
            else s.line([[x, yy], [x + cw, yy]], { stroke: skin.ink, sw: skin.sw * 1.4 });
            down(s, cell(q, size), x + inset, yy + (inset || 12), ch);
          });
        } else {
          // Rows, each with its box to tick, its number when the order is the point, or a mark when it isn't.
          const numbered = some.some((q) => q.n);
          const two = some.length > 5 && !some.some((q) => q.rest.length);
          const cols = two ? 2 : 1;
          const per2 = Math.ceil(some.length / cols);
          const cw = (W - 40 * (cols - 1)) / cols;
          const nameW = named2 ? cw * 0.3 : cw;
          const step = Math.min(deep / per2, 96);
          const rowOf = (q: Point, size: number): Piece[] => (named2 ? [set.words(q.lead, nameW - 44, { size: size * 1.08, face: 'head', bold: style.heavy, lead: 1.2, cut: false }), set.words(q.rest, cw - nameW - 10, { size, lead: 1.36, cut: false })] : [set.words([...q.lead, ...(q.rest.length ? [{ t: ': ' }, ...q.rest] : [])], cw - 44, { size: size * 1.1, lead: 1.32, cut: false })]);
          let size = 18 / skin.scale;
          while (size > 10.5 / skin.scale && some.some((q) => Math.max(...rowOf(q, size).map((x) => x.h)) > step - 16)) size -= 0.4;
          some.forEach((q, i) => {
            const x = room.l + Math.floor(i / per2) * (cw + 40);
            const yy = y + (i % per2) * step;
            s.line([[x, yy], [x + cw, yy]], { stroke: i % per2 ? skin.line : skin.ink, sw: skin.sw * (i % per2 ? 1 : 1.4) });
            if (q.tick !== undefined) s.box(x + 2, yy + 13, 15, 15, { stroke: skin.accent, sw: skin.sw * 1.2, fill: q.tick ? skin.accent : undefined });
            else if (numbered) s.words((q.n ?? '').replace('.', ''), x, yy + 8, 34, 28, { size: size * 1.2, bold: true, fill: skin.accent, face: 'head' });
            else s.box(x + 2, yy + 10 + size * skin.scale * 0.42, 9, 9, { fill: skin.accent });
            const r = rowOf(q, size);
            r[0].draw(s, x + 38, yy + 10);
            r[1]?.draw(s, x + nameW + 4, yy + 11);
          });
        }
      }
    }
    for (const t of tables) tableSlides(t, p.title || plan.title, p, (figures.length || points.length) && !lone ? '' : notes, lone ? points[0].lead : undefined);
    for (const q of quotes) {
      const s = slide(p.title || 'In their words', p.id, notes);
      const all = q.paras.flatMap((r, i) => (i ? [{ t: ' ' }, ...r] : r));
      const t = fit((size) => [set.words(all, W * 0.84, { size, face: 'head', lead: 1.3, cut: false }), ...(q.cite ? [set.words(plainRun(q.cite), W * 0.8, { size: px(15), gap: 20, fill: skin.muted, cut: false })] : [])], foot - room.t - 20, 34, 16);
      down(s, t, room.l, room.t, foot - room.t, true);
    }
    for (const b of pictures) {
      const s = slide(p.title || b.alt || plan.title, p.id, '');
      const y = headline(s, p.title || plan.title);
      const d = set.picture(b, W, foot - y - 24, extra.shapes?.get(b.src));
      d.draw(s, room.l, y);
    }
    if (over && !figures.length) void 0;
  }
  const made = finish(pages, a, skin);
  // The count goes on the first once it is known.
  for (const i of made[0].ink) if (i.k === 'words' && i.lines[0] === COUNT) i.lines = [String(made.length)];
  void mix;
  return { pages: made, left: [] };
}
