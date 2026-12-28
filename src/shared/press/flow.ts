// SPDX-License-Identifier: AGPL-3.0-or-later
// Pages that run on: a report, a plan, minutes, a design. The parts are set as pieces and placed down the page, with a
// heading never left at the foot, a table's head said again, columns ended level, and wide figures given the whole width.
// Pure.

import { Sheet } from '../figure/ink';
import { wrap } from '../figure/measure';
import { mix } from '../figure/skin';
import { drawFigure } from '../figure/draw';
import type { FigureKind } from '../figure/spec';
import { around, cells, putLogo, roomOf, under, type Around } from './frame';
import type { MakeExtra, Page } from './made';
import type { Plan, Planned } from './plan';
import { Setter, type Piece } from './set';
import { plainRun, wordsOf, type Block, type Story } from './story';
import { bandInk } from './styles';

/** Figures that read well in half a page. */
const NARROW = new Set<FigureKind>(['bars', 'columns', 'share', 'line', 'area', 'slope', 'pareto', 'spread', 'funnel', 'target', 'waterfall', 'cycle', 'numbers', 'stacked', 'rack', 'scatter']);

interface Placed { piece: Piece; x: number; y: number }

export function flowPages(set: Setter, story: Story, plan: Plan, a: Around, extra: MakeExtra, contents = true, covered = true): Page[] {
  const { skin, style } = set;
  const { kind, recipe } = a;
  const room = roomOf(style, kind);
  const W = kind.w - room.l - room.r;
  const bottom = kind.h - room.b;
  const cols = kind.cols ?? (style.two && !style.side ? 2 : 1);
  // A page with one column gives its margin to the names of the parts, so the lines stay short enough to read.
  const side = cols === 1 && !!style.side;
  const gutter = cols > 1 ? 20 : 18;
  const colW = cols > 1 ? (W - gutter * (cols - 1)) / cols : side ? W * 0.72 - gutter : W;
  const textX = side ? W * 0.28 + gutter : 0;
  const textW = cols > 1 ? colW : side ? W - textX : Math.min(W, 470);
  const most = (bottom - room.t) * (kind.w > kind.h ? 0.8 : 0.66);

  const pages: { sheet: Sheet; parts: string[]; name: string; bare?: boolean }[] = [];
  let y = 0;
  /** Where a part's name in the margin ends: nothing wide starts above it. */
  let clear = 0;
  const heads: { level: number; text: string; page: number; no: string }[] = [];
  const figures: { text: string; page: number }[] = [];
  const page = () => pages.at(-1)!;
  const turn = (name = '', bare = false) => {
    pages.push({ sheet: new Sheet(kind.w, kind.h, skin), parts: [], name, bare });
    y = room.t;
    clear = 0;
  };
  const place = (p: Piece, x: number, at: number) => {
    p.draw(page().sheet, x, at);
    if (p.part && !page().parts.includes(p.part)) page().parts.push(p.part);
    if (p.mark) heads.push({ ...p.mark, page: pages.length, no: '' });
  };

  /** Down one column, turning the page when it must. */
  const run = (pieces: Piece[], x: number) => {
    const queue = [...pieces];
    while (queue.length) {
      const p = queue.shift()!;
      const top = y <= room.t + 0.5;
      const gap = top ? 0 : p.gap;
      // A name in the margin may be longer than the words beside it: the next one waits for it to end.
      const start = p.span || (side && p.mark?.level === 1) ? Math.max(y + gap, clear && !top ? clear + (p.span ? 6 : 14) : 0) : y + gap;
      // What must come with it: everything up to the first piece that can stand last.
      let need = p.keep ? p.h : Math.min(p.h, p.split ? (p.least ?? p.h) : p.h);
      for (let i = 0; p.keep && i < queue.length; i++) {
        const q = queue[i];
        need += q.gap + (q.keep ? q.h : q.split ? Math.min(q.h, q.least ?? q.h) : q.h);
        if (!q.keep) break;
      }
      if (start + need > bottom + 0.5 && !top) {
        turn();
        queue.unshift(p);
        continue;
      }
      if (start + p.h > bottom + 0.5 && p.split) {
        const cut = p.split(bottom - start);
        if (cut && cut[0].h <= bottom - start + 0.5) {
          place({ ...cut[0], part: p.part, mark: p.mark }, x + (p.span ? -textX : 0), start);
          turn();
          queue.unshift({ ...cut[1], part: p.part, span: p.span });
          continue;
        }
        if (!top) {
          turn();
          queue.unshift(p);
          continue;
        }
      }
      place(p, x + (p.span ? -textX : 0), start);
      y = start + p.h;
    }
  };

  /** Into columns no deeper than `deep`: where each piece goes, and what is over. On a `whole` page a piece that is too
   *  deep is placed all the same: there is nowhere deeper for it to go. */
  const fill = (pieces: Piece[], deep: number, whole = false): { at: (Placed & { h: number })[]; rest: Piece[]; used: number; torn: boolean } => {
    const at: (Placed & { h: number })[] = [];
    // A heading alone at the foot of a column, its words over the page.
    let torn = false;
    const queue = [...pieces];
    let used = 0;
    for (let c = 0; c < cols && queue.length; c++) {
      let yy = 0;
      const x = c * (colW + gutter);
      while (queue.length) {
        const p = queue[0];
        const start = yy ? yy + p.gap : 0;
        let need = p.keep ? p.h : Math.min(p.h, p.split ? (p.least ?? p.h) : p.h);
        for (let i = 1; p.keep && i < queue.length; i++) {
          need += queue[i].gap + (queue[i].keep ? queue[i].h : Math.min(queue[i].h, queue[i].least ?? queue[i].h));
          if (!queue[i].keep) break;
        }
        if (start + need > deep + 0.5 && (yy || !whole)) break;
        if (p.keep && need > deep + 0.5) torn = true;
        if (start + p.h > deep + 0.5 && p.split) {
          const cut = p.split(deep - start);
          if (cut && cut[0].h <= deep - start + 0.5) {
            at.push({ piece: { ...cut[0], part: p.part, mark: p.mark }, x, y: start, h: cut[0].h });
            used = Math.max(used, start + cut[0].h);
            queue[0] = { ...cut[1], part: p.part };
            break;
          }
          if (yy || !whole) break;
        }
        at.push({ piece: p, x, y: start, h: p.h });
        yy = start + p.h;
        used = Math.max(used, yy);
        queue.shift();
      }
    }
    return { at, rest: queue, used, torn };
  };
  const columns = (pieces: Piece[]) => {
    let rest = pieces;
    while (rest.length) {
      const top = y <= room.t + 0.5;
      const start = y + (top ? 0 : rest[0].gap);
      const deep = bottom - start;
      let got = fill(rest, deep, top);
      if (!got.at.length && !top) {
        turn();
        continue;
      }
      if (!got.rest.length) {
        // Everything goes in: the columns are ended level.
        let [lo, hi] = [0, Math.min(deep, got.used)];
        for (let i = 0; i < 9; i++) {
          const mid = (lo + hi) / 2;
          const t = fill(rest, mid);
          if (t.rest.length || t.torn || t.used > mid + 0.6) lo = mid;
          else hi = mid;
        }
        const level = fill(rest, hi);
        if (!level.rest.length && !level.torn) got = level;
      } else if (deep < 90 && !top) {
        turn();
        continue;
      }
      for (const p of got.at) place(p.piece, room.l + p.x, start + p.y);
      if (cols > 1 && style.start !== 'plain' && got.at.some((p) => p.x > 0)) for (let c = 1; c < cols; c++) page().sheet.line([[room.l + c * (colW + gutter) - gutter / 2, start], [room.l + c * (colW + gutter) - gutter / 2, start + got.used]], { stroke: skin.hair, sw: skin.sw * 0.8 });
      y = start + got.used;
      rest = got.rest;
      if (rest.length) turn();
    }
  };

  // ── A part's name ──────────────────────────────────────────────────────────────────────────────────────────────────
  let section = 0;
  const opening = (p: Planned, first: Block | undefined, across = false): Piece[] => {
    const was = section;
    const got = openingAt(p, first, across);
    const now = section;
    // The same again at the full width, for when it turns out to stand alone there.
    return cols > 1 && !across ? got.map((x, i) => ({ ...x, across: () => { section = was; const all = openingAt(p, first, true); section = now; return all[i] ?? x; } })) : got;
  };
  const openingAt = (p: Planned, first: Block | undefined, across: boolean): Piece[] => {
    const lineW = across ? W : colW;
    if (!p.title) return [];
    const no = style.start === 'number' && p.id !== 'short' ? String(++section) : '';
    const mark = { level: 1, text: p.title };
    if (cols > 1) {
      if (style.start === 'bar') {
        const t = set.words(plainRun(p.title), lineW - 12, { size: 10.5, face: 'label', bold: true, lead: 1.25, fill: skin.paper, cut: false, tag: 'h2' });
        const h = t.h + 7;
        return [{ h, gap: 14, keep: true, mark, draw: (s, x, yy) => { s.box(x, yy, lineW, h, { fill: skin.ink }); t.draw(s, x + 6, yy + 3.5); } }];
      }
      const t = set.words([...(no ? [{ t: `${no}  `, fill: skin.accent }] : []), { t: p.title }], lineW, { size: 13.5 * style.big, face: 'head', bold: style.heavy, lead: 1.16, cut: false, tag: 'h2' });
      return [{ h: t.h + (style.start === 'rule' ? 7 : 0), gap: 18, keep: true, mark, draw: (s, x, yy) => { if (style.start === 'rule') s.line([[x, yy], [x + lineW, yy]], { stroke: skin.ink, sw: skin.sw * 1.4 }); t.draw(s, x, yy + (style.start === 'rule' ? 7 : 0)); } }];
    }
    if (side) {
      const wide = !first || !['text', 'list', 'quote', 'callout', 'head'].includes(first.k);
      const t = set.words(plainRun(p.title), wide ? W : W * 0.28 - 6, { size: wide ? set.at.h2 * 0.86 : set.at.h2 * 0.72, face: 'head', bold: style.heavy, lead: 1.14, cut: false, tag: 'h2' });
      return [{ h: wide ? t.h + 9 : 9, gap: 26, keep: true, mark, draw: (s, x, yy) => { s.line([[x - textX, yy], [x - textX + W, yy]], { stroke: skin.ink, sw: skin.sw * 1.6 }); t.draw(s, x - textX, yy + 8); clear = wide ? 0 : yy + 9 + t.h; } }];
    }
    const size = set.at.h2;
    if (style.start === 'tab') {
      const t = set.words(plainRun(p.title), W - size * 1.1, { size, face: 'head', bold: style.heavy, lead: 1.16, cut: false, tag: 'h2' });
      return [{ h: t.h + 3, gap: 26, keep: true, mark, draw: (s, x, yy) => { s.box(x, yy + size * 0.32, size * 0.52, size * 0.52, { fill: skin.accent }); t.draw(s, x + size * 0.95, yy); } }];
    }
    const indent = no ? size * (no.length > 1 ? 1.75 : 1.25) : 0;
    const t = set.words(plainRun(p.title), W - indent, { size, face: 'head', bold: style.heavy, lead: 1.16, cut: false, tag: 'h2' });
    const rule = style.start === 'rule' || style.start === 'number';
    return [{ h: t.h + (rule ? 9 : 0) + 2, gap: 27, keep: true, mark, draw: (s, x, yy) => {
      if (rule) s.line([[x, yy], [x + W, yy]], { stroke: style.start === 'rule' ? skin.ink : skin.line, sw: skin.sw * (style.start === 'rule' ? 1.4 : 1) });
      if (no) set.words([{ t: no }], indent, { size, face: 'head', bold: style.heavy, lead: 1.16, fill: skin.accent, cut: false }).draw(s, x, yy + 9);
      t.draw(s, x + indent, yy + (rule ? 9 : 0));
    } }];
  };

  const partPieces = (p: Planned): Piece[] => {
    let sub = 0;
    const spans = p.blocks.map((b) => {
      const wideTable = b.k === 'table' && (cols === 1 || b.actions || b.head.length > 3 || b.rows.some((r) => r.some((c) => wordsOf(c).length > 70)));
      const wideFigure = b.k === 'figure' && (cols === 1 || !NARROW.has(b.spec.kind) || (b.spec.series?.length ?? 1) > 3 || (b.spec.kind === 'columns' && (b.spec.rows?.length ?? 0) > 6));
      return wideTable || wideFigure || (b.k === 'code' && cols === 1) || (b.k === 'picture' && cols === 1);
    });
    if (cols > 1) {
      // A few lines between two wide things read better across the page than cut in two.
      for (let i = 0; i < spans.length; ) {
        if (spans[i]) {
          i++;
          continue;
        }
        let j = i;
        while (j < spans.length && !spans[j]) j++;
        const some = p.blocks.slice(i, j);
        const deep = some.every((b) => b.k !== 'figure' && b.k !== 'table') ? some.flatMap((b) => set.block(b, colW, { most })).reduce((t, x) => t + x.h + x.gap, 0) : 999;
        if (deep < 120) spans.fill(true, i, j);
        i = j;
      }
    }
    // Beside a margin, the name of something wide starts where it does.
    if (side) for (let i = 0; i + 1 < spans.length; i++) if (p.blocks[i].k === 'head' && spans[i + 1]) spans[i] = true;
    // What is done already stays with the table of what is not.
    p.blocks.forEach((b, i) => {
      const before = p.blocks[i - 1];
      if ((side || cols > 1) && b.k === 'list' && b.items.length < 5 && b.items.every((x) => x.tick) && before?.k === 'table' && before.actions) spans[i] = true;
    });
    const out = opening(p, p.blocks[0], !!spans[0]);
    p.blocks.forEach((b, i) => {
      const span = spans[i];
      const w = span && cols > 1 && ['text', 'list', 'head'].includes(b.k) ? Math.min(W, 470) : span || (b.k === 'callout' && cols === 1 && !side) ? W : textW;
      const lead = p.role === 'summary' && cols === 1 && b.k === 'text' && i < 3;
      let got: Piece[];
      if (b.k === 'figure') {
        const says = b.says ?? '';
        got = [set.drawing(b.spec, w, { title: says, most })];
        figures.push({ text: says, page: 0 });
        const n = figures.length - 1;
        const draw = got[0].draw;
        got[0].draw = (s, x, yy) => {
          figures[n].page = pages.length;
          draw(s, x, yy);
        };
        if (cols > 1 && !span) {
          const no = set.figure;
          got[0].across = () => {
            // The same figure, so the same number.
            const now = set.figure;
            set.figure = no - 1;
            const full = set.drawing(b.spec, W, { title: says, most });
            set.figure = now;
            return { ...full, draw: (s, x, yy) => { figures[n].page = pages.length; full.draw(s, x, yy); } };
          };
        }
      } else if (lead) got = [set.words(b.runs, w, { size: set.at.body * 1.16, lead: 1.44, gap: i ? 8 : 6 })];
      else if (b.k === 'head' && style.start === 'number' && b.level === 3 && p.title && cols === 1) got = [set.words([{ t: `${section}.${++sub}  `, fill: skin.accent }, ...b.runs], w, { size: set.at.h3, face: 'head', bold: style.heavy, lead: 1.25, gap: 15, keep: true, cut: false, tag: 'h3' })];
      else got = set.block(b, w, { most, shapes: extra.shapes });
      out.push(...got.map((x) => ({ ...x, span: span && (cols > 1 || side), of: b.id })));
    });
    return out.map((x) => ({ ...x, part: p.id }));
  };

  // ── How it opens ───────────────────────────────────────────────────────────────────────────────────────────────────
  const facts = (): [string, string][] => [
    ...(recipe.forWhom ? [['For', recipe.forWhom] as [string, string]] : []),
    ...(recipe.by || extra.brandName ? [['By', recipe.by || extra.brandName!] as [string, string]] : []),
    ...(recipe.day0 || (extra.today && !story.sub.some((x) => x.includes(extra.today!))) ? [['Date', recipe.day0 ?? extra.today!] as [string, string]] : []),
    ...(recipe.version ? [['Version', recipe.version] as [string, string]] : []),
    ...(recipe.number ? [['Number', recipe.number] as [string, string]] : []),
    ...(story.confidential ? [['Shared', 'In confidence'] as [string, string]] : []),
  ];
  const logo = (s: Sheet, x: number, yy: number, high: number, right = false, dark = skin.dark): number => {
    return putLogo(s, extra, { x, y: yy, high, most: 150, right, dark });
  };
  const bigTitle = (w: number, size: number, lines: number) => {
    let at = size;
    const key = skin.faces.head.key;
    while (at > 20 && wrap(plan.title, w, at * 1.02, key, style.heavy).length > lines) at -= 1;
    return at;
  };
  // The one that says most at a glance: a system before a schedule, a schedule before a chart.
  const GRAND: FigureKind[] = ['network', 'lanes', 'sankey', 'layers', 'sequence', 'flow', 'gantt', 'tree', 'roadmap', 'timeline', 'heat', 'line', 'area', 'waterfall', 'stacked', 'variance', 'risks', 'columns', 'bars', 'share'];
  const lead = plan.parts.flatMap((p) => p.blocks).filter((b): b is Extract<Block, { k: 'figure' }> & { says?: string } => b.k === 'figure' && GRAND.includes(b.spec.kind)).toSorted((p, q) => GRAND.indexOf(p.spec.kind) - GRAND.indexOf(q.spec.kind))[0];

  let onCover = false;
  const cover = () => {
    onCover = story.numbers.length > 0 && (style.cover === 'numbers' || style.cover === 'stack');
    turn('Cover', true);
    const s = page().sheet;
    const { w, h } = kind;
    const meta = [...story.sub.map((x) => ['', x] as [string, string]).slice(0, 3)];
    const said = facts();
    if (style.cover === 'drawing') {
      const [l, r, t] = style.frame === 'zones' ? [30, 26, 26] : [24, 24, 24];
      const x = room.l;
      const cw = w - room.l - room.r;
      logo(s, w - room.r, t + 22, 26, true);
      s.words(a.label, x, t + 24, cw * 0.6, 14, { size: 9.5, bold: true, fill: skin.accent });
      const size = bigTitle(cw, 38 * style.big, 4);
      let yy = t + (extra.logo ? 60 : 46);
      const tp = set.words(plainRun(plan.title), cw, { size, face: 'head', bold: style.heavy, lead: 1.06, cut: false, tag: 'h1' });
      tp.draw(s, x, yy);
      yy += tp.h + 12;
      if (plan.dek) {
        const d = set.words(plainRun(plan.dek), Math.min(cw, 430), { size: 12.5, lead: 1.42, cut: false });
        d.draw(s, x, yy);
        yy += d.h + 6;
      }
      for (const [, v] of meta) yy += s.words(v, x, yy + 6, cw, 14, { size: 9, fill: skin.muted, lines: 1 }) + 4;
      yy += 24;
      // The document's own drawing on its cover: the thing itself, not an ornament.
      const foot = h - room.b - 12;
      if (lead && foot - yy > 150) {
        const boxH = foot - yy;
        const inner = cw - 36;
        let d = drawFigure({ ...lead.spec, title: undefined, sub: undefined, source: undefined }, skin, inner);
        let k = 1;
        if (d.h > boxH - 58) {
          k = Math.max(0.62, (boxH - 58) / d.h);
          d = drawFigure({ ...lead.spec, title: undefined, sub: undefined, source: undefined }, { ...skin, scale: skin.scale * k }, inner, boxH - 58);
        }
        // A small drawing on a large cover is drawn larger, not left at the top of an empty page.
        const free = boxH - 58 - (story.numbers.length ? 96 : 0);
        if (k === 1 && d.h < free * 0.7) {
          const up = Math.min(1.32, free / d.h);
          const more = drawFigure({ ...lead.spec, title: undefined, sub: undefined, source: undefined }, { ...skin, scale: skin.scale * up }, inner, Math.min(free, d.h * 1.9));
          if (more.h <= free && more.h > d.h) d = more;
        }
        if (d.h <= boxH - 40) {
          const need = Math.min(boxH, d.h + 62);
          s.box(x, yy, cw, need, { stroke: skin.ink, sw: skin.sw, fill: mix(skin.paper, skin.ink, skin.dark ? 0.03 : 0) });
          s.line([[x, yy + 24], [x + cw, yy + 24]], { stroke: skin.ink, sw: skin.sw * 0.7 });
          s.words(lead.says || plan.parts.find((p) => p.blocks.includes(lead))?.title || '', x + 10, yy + 5, cw - 20, 15, { size: 8.6, bold: true, lines: 1, at: 'middle' });
          s.lay(d, x + 18, yy + 24 + (need - 24 - d.h) / 2);
          yy += need + 26;
          if (foot - yy > 70 && !kind.contents) index(s, x, yy, cw, foot);
          else if (foot - yy > 90 && story.numbers.length) {
            const n = set.numbers(story.numbers.slice(0, 4), cw);
            n.draw(s, x, Math.max(yy, foot - n.h));
            onCover = true;
          }
        }
      } else if (plan.parts.length > 2) index(s, x, yy, cw, foot);
      if (style.frame !== 'zones') cells(s, l, h - 24 - 34, w - l - r, 34, [{ label: 'Title', value: plan.title, share: 4, big: true }, { label: 'Document', value: a.label, share: 2 }, ...said.map(([k2, v]) => ({ label: k2, value: v, share: 1.5 }))]);
      return;
    }
    if (style.cover === 'band') {
      const deep = h * 0.56;
      const on = bandInk(skin, skin.accent);
      s.box(0, 0, w, deep, { fill: skin.accent });
      logo(s, room.l, 48, 32, false, true);
      s.words(a.label, w - room.r - 200, 52, 200, 16, { size: 10, fill: on, align: 'right' });
      const size = bigTitle(W, 46 * style.big, 5);
      const tp = set.words(plainRun(plan.title), W, { size, face: 'head', bold: style.heavy, lead: 1.04, fill: on, cut: false, tag: 'h1' });
      tp.draw(s, room.l, deep - tp.h - 36);
      let yy = deep + 34;
      if (plan.dek) {
        const d = set.words(plainRun(plan.dek), W * 0.82, { size: 14, lead: 1.42, cut: false });
        d.draw(s, room.l, yy);
        yy += d.h + 20;
      }
      low(s, room.l, W, h - room.b, [...said], meta, yy);
      return;
    }
    if (style.cover === 'split') {
      const bw = w * 0.3;
      const on = bandInk(skin, skin.accent);
      s.box(0, 0, bw, h, { fill: skin.accent });
      logo(s, 32, 48, 30, false, true);
      s.words(a.label, 32, h * 0.5, bw - 50, 40, { size: 13, bold: true, fill: on });
      let my = h - 58;
      for (const [k, v] of [...said].reverse()) {
        my -= 30;
        s.words(k, 32, my, bw - 48, 11, { size: 7.6, fill: on });
        s.words(v, 32, my + 10, bw - 48, 14, { size: 9.6, bold: true, fill: on, lines: 1 });
      }
      const x = bw + 36;
      const cw = w - x - 40;
      const size = bigTitle(cw, 42 * style.big, 7);
      const tp = set.words(plainRun(plan.title), cw, { size, face: 'head', bold: true, lead: 1, cut: false, tag: 'h1' });
      tp.draw(s, x, 46);
      if (plan.dek) {
        const d = set.words(plainRun(plan.dek), cw, { size: 13, lead: 1.42, cut: false });
        d.draw(s, x, Math.max(h * 0.5, 46 + tp.h + 34));
      }
      let yy = h - 58 - meta.length * 14;
      for (const [, v] of meta) yy += Math.max(14, s.words(v, x, yy, cw, 13, { size: 9.4, fill: skin.muted, lines: 1 }));
      return;
    }
    if (style.cover === 'numbers') {
      logo(s, room.l, 52, 32);
      s.words(a.label, w - room.r - 220, 56, 220, 16, { size: 10, fill: skin.muted, align: 'right' });
      const size = bigTitle(W, 52, 4);
      const tp = set.words(plainRun(plan.title), W, { size, face: 'head', bold: style.heavy, lead: 1.04, cut: false, tag: 'h1' });
      tp.draw(s, room.l, 122);
      let yy = 122 + tp.h + 18;
      if (plan.dek) {
        const d = set.words(plainRun(plan.dek), W * 0.8, { size: 13.5, lead: 1.42, cut: false });
        d.draw(s, room.l, yy);
        yy += d.h + 20;
      }
      const deep = h - yy - 120;
      s.box(0, h - Math.min(deep, h * 0.46), w, Math.min(deep, h * 0.46), { fill: skin.accent });
      const top = h - Math.min(deep, h * 0.46);
      const on = bandInk(skin, skin.accent);
      const nums = story.numbers.slice(0, 4);
      if (nums.length) {
        const per = nums.length > 2 ? 2 : nums.length;
        const cw = (W - 30 * (per - 1)) / per;
        nums.forEach((n, i) => {
          const cx = room.l + (i % per) * (cw + 30);
          const cy = top + 32 + Math.floor(i / per) * 104;
          s.words(n.value, cx, cy, cw, 60, { size: 54, min: 24, face: 'head', fill: on, lines: 1, lead: 1.05 });
          s.words(n.label, cx, cy + 60, cw, 26, { size: 10, fill: on, lines: 2 });
        });
      }
      low(s, room.l, W, h - 40, said, meta, h - 120, on);
      return;
    }
    // Stack: the words, a rule, and what a reader looks for at the foot.
    logo(s, room.l, 56, 34);
    s.words(a.label, extra.logo ? w - room.r - 220 : room.l, 62, 220, 16, { size: 10.5, bold: true, fill: skin.accent, align: extra.logo ? 'right' : 'left' });
    const size = bigTitle(W, 44 * style.big, 6);
    const tp = set.words(plainRun(plan.title), W, { size, face: 'head', bold: style.heavy, lead: 1.05, cut: false, tag: 'h1' });
    const ty = h * 0.24;
    s.line([[room.l, ty - 18], [w - room.r, ty - 18]], { stroke: skin.ink, sw: skin.sw * 2 });
    tp.draw(s, room.l, ty);
    let yy = ty + tp.h + 20;
    if (plan.dek) {
      const d = set.words(plainRun(plan.dek), W * 0.84, { size: 14, lead: 1.44, cut: false });
      d.draw(s, room.l, yy);
      yy += d.h + 26;
    }
    if (story.numbers.length && yy < h - 260) {
      const n = set.numbers(story.numbers.slice(0, 4), W);
      n.draw(s, room.l, Math.max(yy, h * 0.62));
      yy = Math.max(yy, h * 0.62) + n.h;
    }
    low(s, room.l, W, h - room.b, said, meta, yy);
  };
  /** Who, when and which, along the foot of a cover. */
  const low = (s: Sheet, x: number, w: number, foot: number, said: [string, string][], meta: [string, string][], above: number, on?: string) => {
    const all = [...meta.map(([, v]) => ['', v] as [string, string]), ...said];
    if (!all.length) return;
    const per = Math.min(4, Math.max(2, all.length));
    const rows = Math.ceil(all.length / per);
    const top = foot - rows * 34;
    if (top < above) return;
    if (!on) s.line([[x, top - 8], [x + w, top - 8]], { stroke: skin.line, sw: skin.sw });
    all.forEach(([k, v], i) => {
      const cw = w / per - 12;
      const cx = x + (i % per) * (w / per);
      const cy = top + Math.floor(i / per) * 34;
      if (k) s.words(k, cx, cy, cw, 10, { size: 7.6, fill: on ?? skin.muted, lines: 1 });
      s.words(v, cx, cy + (k ? 10 : 0), cw, 24, { size: 9.4, bold: !!k, fill: on ?? skin.ink, lines: 2 });
    });
  };
  /** The parts by name, where a page needs one and nothing else fills it. */
  const index = (s: Sheet, x: number, yy: number, w: number, foot: number) => {
    let at = yy;
    plan.parts.filter((p) => p.title).slice(0, Math.floor((foot - yy) / 22)).forEach((p, i) => {
      s.line([[x, at], [x + w, at]], { stroke: skin.line, sw: skin.sw * 0.7 });
      s.words(String(i + 1), x, at + 5, 26, 14, { size: 9, bold: true, fill: skin.accent });
      s.words(p.title, x + 28, at + 5, w - 28, 14, { size: 9.6, lines: 1 });
      at += 22;
    });
  };

  const masthead = () => {
    const s = page().sheet;
    const name = extra.brandName || a.label;
    const size = Math.min(46, 46 * (W / Math.max(W, s.wide(name, 46, { face: 'head', bold: true }))));
    s.words(name, room.l, y, W, size * 1.1, { size, min: 16, face: 'head', bold: true, align: 'center', lines: 1 });
    y += size * 1.14;
    s.line([[room.l, y], [room.l + W, y]], { sw: skin.sw * 2.4 });
    const row = [recipe.number ? `Number ${recipe.number}` : a.label, recipe.day0 ?? extra.today ?? '', story.sub[0] ?? ''];
    row.forEach((v, i) => s.words(v, room.l + (i * W) / 3, y + 4, W / 3, 12, { size: 8, align: (['left', 'center', 'right'] as const)[i], fill: skin.muted, lines: 1 }));
    y += 19;
    s.line([[room.l, y], [room.l + W, y]], { sw: skin.sw });
    y += 14;
  };
  const opener = () => {
    turn(plan.title);
    const s = page().sheet;
    const x = room.l;
    if (style.cover === 'masthead') masthead();
    const band = style.cover === 'band';
    const on = band ? bandInk(skin, skin.accent) : skin.ink;
    const size = bigTitle(W, (cols > 1 ? 27 : 29) * Math.min(1.25, style.big), 3);
    const tp = set.words(plainRun(plan.title), W, { size, face: 'head', bold: style.heavy, lead: 1.08, cut: false, fill: on, tag: 'h1' });
    const dp = plan.dek ? set.words(plainRun(plan.dek), Math.min(W, 460), { size: 12, lead: 1.42, cut: false, fill: on }) : null;
    if (style.cover !== 'masthead') {
      const under = extra.logo ? 26 : 16;
      const high = (band ? 46 : y) + under + tp.h + (dp ? dp.h + 8 : 0) + 20;
      if (band) {
        s.box(0, 0, kind.w, high + 4, { fill: skin.accent });
        y = 46;
      }
      logo(s, kind.w - room.r, y - 6, 24, true, band || skin.dark);
      s.words(a.label, x, y - 2, W * 0.6, 13, { size: 9.4, bold: true, fill: band ? on : skin.accent });
      y += under;
    }
    tp.draw(s, x, y);
    y += tp.h + 8;
    if (dp) {
      dp.draw(s, x, y);
      y += dp.h + 8;
    }
    y += band ? 20 : 2;
    const said = [...story.sub.map((v) => ['', v] as [string, string]), ...facts().filter(([k]) => k !== 'By' || recipe.by)];
    if (said.length && style.cover !== 'masthead') {
      // The edge of the band is its top line already.
      if (!band) s.line([[x, y], [x + W, y]], { stroke: skin.line, sw: skin.sw });
      const per = Math.min(4, Math.max(2, said.length));
      said.slice(0, 8).forEach(([k, v], i) => {
        const cx = x + (i % per) * (W / per);
        const cy = y + 6 + Math.floor(i / per) * 22;
        s.words(k ? `${k}: ${v}` : v, cx, cy, W / per - 10, 20, { size: 8.6, fill: k ? skin.ink : skin.muted, lines: 2 });
      });
      y += 6 + Math.ceil(Math.min(8, said.length) / per) * 22;
      s.line([[x, y], [x + W, y]], { stroke: skin.line, sw: skin.sw });
    }
    if (story.people.length && (kind.id === 'minutes' || kind.strip)) {
      y += 8;
      for (const p of story.people) {
        const t = set.words([{ t: `${p.label}  `, b: true }, { t: p.names.join(', ') }], W, { size: 9, face: 'label', lead: 1.4, cut: false });
        t.draw(s, x, y);
        y += t.h + 3;
      }
    }
    if (story.numbers.length) {
      const n = set.numbers(story.numbers.slice(0, 6), W);
      y += 14;
      n.draw(s, x, y);
      y += n.h;
    }
    y += 4;
  };

  // ── The whole of it ────────────────────────────────────────────────────────────────────────────────────────────────
  let contentsAt = -1;
  if (kind.cover && covered) {
    cover();
    if (contents && kind.contents && plan.parts.filter((p) => p.title).length > 3) {
      turn('Contents');
      contentsAt = pages.length - 1;
    }
    turn();
    if (story.numbers.length && !onCover) {
      const n = set.numbers(story.numbers.slice(0, 6), W);
      n.draw(page().sheet, room.l, y);
      y += n.h + 4;
    }
  } else opener();

  const signed = kind.sign?.length ? kind.sign : null;
  // In columns, one part runs on from the next, as they do in a newspaper: only what is wide starts across the page again.
  let some: Piece[] = [];
  let wide: Piece[] = [];
  const settle = () => {
    if (wide.length) run(wide, room.l);
    // One drawing by itself gets the width of the page, not a column beside an empty one.
    if (some.length && some.filter((x) => !x.keep).length === 1 && some.at(-1)!.across) run(some.map((x) => (x.across ? { ...x, ...x.across(), across: undefined, span: true } : { ...x, span: true })), room.l);
    else if (some.length) columns(some);
    some = [];
    wide = [];
  };
  const box = (h: number, gap: number): Piece => ({ h, gap, span: side, draw: (s, x, yy) => cells(s, x, yy, W, h, signed!.map((label) => ({ label, value: '', share: label === 'Date' ? 1 : 2 }))) });
  for (const [i, p] of plan.parts.entries()) {
    const pieces = partPieces(p);
    if (cols === 1) {
      // Somewhere to sign never stands alone on a page: the last thing said comes with it.
      if (signed && i === plan.parts.length - 1 && pieces.length) {
        const whole = pieces.reduce((t, x) => t + x.h + x.gap, 0) < (bottom - room.t) * 0.42;
        const held = whole ? pieces.splice(0) : [pieces.pop()!];
        pieces.push(...held.map((x) => ({ ...x, keep: true })), { ...box(54, 30), part: p.id });
      }
      run(pieces, room.l + textX);
    }
    else {
      // The heading goes with what follows it, across the page or in a column.
      for (const x of pieces) {
        if (x.span) {
          const held: Piece[] = [];
          while (some.length && some.at(-1)!.keep) held.unshift(some.pop()!);
          if (some.length) settle();
          wide.push(...held, held.length ? { ...x, gap: 9 } : x);
        } else {
          if (wide.length) settle();
          some.push(x);
        }
      }
    }
  }
  settle();
  if (signed && (cols > 1 || !plan.parts.length)) {
    const tight = y + 30 + 54 > bottom;
    run([box(tight ? 42 : 54, tight ? 12 : 30)], room.l + textX);
  }
  if (plan.data.length) {
    const all: Piece[] = [];
    const t = set.words(plainRun('The numbers behind the figures'), W, { size: set.at.h2, face: 'head', bold: style.heavy, lead: 1.16, cut: false, tag: 'h2' });
    all.push({ ...t, gap: 30, keep: true, span: side, mark: { level: 1, text: 'The numbers behind the figures' } });
    for (const d of plan.data) all.push({ ...set.tableOf(d.table, W, { caption: set.caption('Table', d.title, W), gap: 20 }), span: side });
    run(all, room.l + textX);
  }

  if (contentsAt >= 0) {
    const s = pages[contentsAt].sheet;
    let yy = room.t + 6;
    const t = set.words(plainRun('Contents'), W, { size: 26 * Math.min(1.2, style.big), face: 'head', bold: style.heavy, lead: 1.1, cut: false, tag: 'h2' });
    t.draw(s, room.l, yy);
    yy += t.h + 18;
    const numbered = style.start === 'number';
    let n = 0;
    const shown = heads.filter((h) => h.level === 1);
    const step = Math.min(27, (kind.h * 0.6) / Math.max(1, shown.length));
    for (const h of shown) {
      s.line([[room.l, yy], [room.l + W, yy]], { stroke: skin.line, sw: skin.sw * 0.7 });
      if (numbered && h.text !== 'In short') s.words(String(++n), room.l, yy, 30, step, { size: 11, bold: true, fill: skin.accent, at: 'middle' });
      s.words(h.text, room.l + (numbered ? 32 : 0), yy, W - (numbered ? 32 : 0) - 50, step, { size: 11, at: 'middle', lines: 1, min: 8 });
      s.words(String(h.page), room.l + W - 44, yy, 44, step, { size: 11, at: 'middle', align: 'right' });
      yy += step;
    }
    s.line([[room.l, yy], [room.l + W, yy]], { stroke: skin.line, sw: skin.sw * 0.7 });
    const some = figures.filter((f) => f.page && f.text);
    if (some.length > 1 && yy < bottom - 60 - some.length * 14) {
      yy += 26;
      s.words('Figures', room.l, yy, W, 16, { size: 11, bold: true });
      yy += 20;
      figures.forEach((f, i) => {
        if (!f.page || !f.text || yy > bottom - 14) return;
        s.words(`Figure ${i + 1}`, room.l, yy, 60, 13, { size: 8.8, fill: skin.accent, bold: true });
        s.words(f.text, room.l + 62, yy, W - 120, 13, { size: 8.8, lines: 1, min: 6.5 });
        s.words(String(f.page), room.l + W - 44, yy, 44, 13, { size: 8.8, align: 'right' });
        yy += 14.5;
      });
    }
  }
  return finish(pages, a, skin);
}
/** Whether a page of contents is worth its page: there has to be more than a few to find your way in. */
export const wantsContents = (pages: readonly Page[]): boolean => pages.length > 6;

/** Paper beneath, head and foot around, now that the count is known. */
export function finish(pages: { sheet: Sheet; parts: string[]; name: string; bare?: boolean; notes?: string }[], a: Around, skin: Sheet['skin']): Page[] {
  return pages.map((p, i) => {
    const s = new Sheet(p.sheet.w, p.sheet.h, skin);
    under(s, a);
    s.lay({ ink: p.sheet.ink, tight: [], least: 99 }, 0, 0);
    around(s, a, i + 1, pages.length, p.bare);
    return { w: s.w, h: s.h, ink: s.ink, parts: p.parts, name: p.name || (i ? `Page ${i + 1}` : a.title), ...(p.notes ? { notes: p.notes } : {}) };
  });
}
