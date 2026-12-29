// SPDX-License-Identifier: AGPL-3.0-or-later
// One page that holds the whole thing: a one-pager, a poster, a dashboard, a drawing sheet. The parts are set as modules in
// columns, as large as they can be and still all go in; what is long is shortened before anything is left off, and what is
// left off is said. Pure.

import { Sheet } from '../figure/ink';
import { wrap } from '../figure/measure';
import { mix } from '../figure/skin';
import type { FigureKind } from '../figure/spec';
import { finish } from './flow';
import { cells, putLogo, roomOf, type Around } from './frame';
import type { DocKind } from './kinds';
import type { MakeExtra, Page } from './made';
import type { Plan, Planned } from './plan';
import { Setter, type Piece } from './set';
import { plainRun, wordsOf, type Block, type Item, type Run, type Story } from './story';
import { bandInk, type Style } from './styles';

/** Figures that need more than one column to be read. */
const WIDE = new Set<FigureKind>(['gantt', 'network', 'lanes', 'timeline', 'roadmap', 'board', 'raci', 'compare', 'sequence', 'sankey', 'decision', 'scorecard', 'small', 'heat', 'tree']);

/** The first sentences of some words, their marks kept. */
export function firstWords(runs: readonly Run[], sentences: number): Run[] {
  const all = runs.map((r) => r.t).join('');
  let end = 0;
  for (let i = 0; i < sentences; i++) {
    const m = /^[\s\S]*?[.!?](?=\s|$)/.exec(all.slice(end));
    if (!m) return [...runs];
    end += m[0].length;
  }
  const out: Run[] = [];
  let at = 0;
  for (const r of runs) {
    if (at >= end) break;
    out.push({ ...r, t: r.t.slice(0, end - at) });
    at += r.t.length;
  }
  return out;
}

interface Module { key: string; part: string; name: string; wide: boolean; figure: boolean; weight: number; cut: boolean; make(set: Setter, w: number, most: number): Piece[] }

const GRAND = new Set<FigureKind>(['network', 'gantt', 'sankey', 'line', 'bars', 'columns', 'share', 'heat', 'layers']);
/** How much a sheet would lose without it. A dashboard is for its figures; anything else is first for what was decided,
 *  what it comes down to and what happens next. */
function worth(kind: DocKind, p: Planned, b: Block | null): number {
  const board = kind.id === 'dashboard';
  if (p.role === 'appendix') return 0;
  if (b?.k === 'figure') {
    const f = b.spec.kind;
    if (['steps', 'cycle', 'compare', 'raci'].includes(f)) return board ? 5 : 4;
    if (kind.id === 'poster') return GRAND.has(f) ? 8.5 : 6;
    return (board ? 9 : p.role === 'risks' || p.role === 'plan' ? 7 : 6) + (['network', 'gantt', 'variance', 'risks', 'line', 'scorecard', 'waterfall'].includes(f) ? 0.5 : 0);
  }
  if (p.role === 'summary' || p.role === 'decision') return board ? 6 : 9;
  if (p.role === 'next') return board || kind.id === 'poster' ? 5 : 8;
  if (b?.k === 'table') return 3;
  return board ? 1 : 2.5;
}

type How = 0 | 1 | 2;
/** The parts as modules, each at one of three lengths: as written, the first sentences, the points alone. */
function modulesOf(plan: Plan, kind: DocKind, at: How | ((part: string) => How), skipped: ReadonlySet<string>): Module[] {
  const out: Module[] = [];
  for (const p of plan.parts) {
    const how = typeof at === 'number' ? at : at(p.id);
    let words: Block[] = [];
    let cut = false;
    let title = p.title;
    let n = 0;
    const key = () => `${p.id}/${n++}`;
    const add = (m: Omit<Module, 'key' | 'part' | 'name'>) => {
      const k = key();
      if (!skipped.has(k)) out.push({ key: k, part: p.id, name: p.title, ...m });
      else return;
      title = '';
    };
    const flush = () => {
      if (!words.length) return;
      // A small heading whose words were left off goes with them.
      const blocks = words.filter((b, i) => b.k !== 'head' || (words[i + 1] && words[i + 1].k !== 'head'));
      if (blocks.length < words.length) cut = true;
      words = [];
      if (!blocks.length) return;
      const heading = title;
      const pressing = blocks.some((b) => b.k === 'callout');
      add({ wide: false, figure: false, weight: Math.max(worth(kind, p, null), pressing ? 5 : 0), cut, make: (set, w, most) => [...titled(set, heading, w), ...blocks.flatMap((b) => set.block(b, w, { most }))] });
      cut = false;
    };
    const points = how ? p.points : undefined;
    if (points?.length) {
      words.push({ k: 'list', items: points.slice(0, how === 2 ? 3 : 5).map((t): Item => ({ runs: plainRun(t), deep: 0 })) });
      cut = p.blocks.some((b) => b.k === 'text' || b.k === 'list');
    }
    p.blocks.forEach((b, i) => {
      // A small heading belongs to the figure or table under it.
      const above = p.blocks[i - 1];
      const own = above?.k === 'head' ? wordsOf(above.runs) : '';
      if (b.k === 'figure') {
        flush();
        const heading = own || title;
        const says = b.says && b.says !== heading ? b.says : '';
        add({ wide: WIDE.has(b.spec.kind), figure: true, weight: worth(kind, p, b), cut: false, make: (set, w, most) => [...titled(set, heading, w), ...(says ? [set.words(plainRun(says), w, { size: set.at.table * 1.04, face: 'label', bold: true, lead: 1.3, gap: 7 * set.skin.scale, cut: false, fill: heading ? set.skin.muted : set.skin.ink })] : []), set.drawing(b.spec, w, { most, bare: true, gap: 8 * set.skin.scale })] });
      } else if (b.k === 'table') {
        flush();
        const heading = own || title;
        const keep = how === 0 ? b.rows.length : how === 1 ? 10 : 6;
        const rows = b.rows.slice(0, keep);
        // Sentences beside other columns want the page's width: in one column they stand a word or two wide.
        const wordy = b.head.length > 2 && b.rows.some((r) => r.some((c) => wordsOf(c).length > 48));
        add({ wide: b.head.length > 4 || wordy, figure: false, weight: worth(kind, p, b), cut: rows.length < b.rows.length, make: (set, w) => [...titled(set, heading, w), set.tableOf({ ...b, rows, totals: b.totals && rows.length === b.rows.length }, w, { gap: 8 * set.skin.scale })] });
      } else if (points?.length && (b.k === 'text' || b.k === 'list' || b.k === 'head')) return;
      else if (b.k === 'head') {
        const next = p.blocks[i + 1];
        if (next && next.k !== 'figure' && next.k !== 'table') words.push(b);
      } else if (b.k === 'text') {
        // Words about a figure just shown say less than the figure does.
        const after = i > 0 && ['figure', 'table'].includes(above?.k ?? '') && how > 0;
        const runs = how ? firstWords(b.runs, how === 1 ? 2 : 1) : b.runs;
        cut ||= wordsOf(runs).length < wordsOf(b.runs).length || after;
        if (!after && (how < 2 || !words.length)) words.push({ k: 'text', runs });
        else cut = true;
      } else if (b.k === 'list') {
        const most = how === 0 ? b.items.length : how === 1 ? 6 : 4;
        cut ||= b.items.length > most;
        words.push({ k: 'list', items: b.items.filter((x) => !how || !x.deep).slice(0, most).map((x) => (how ? { ...x, runs: firstWords(x.runs, 1) } : x)) });
      } else if (b.k === 'code' && how) cut = true;
      else words.push(b);
    });
    flush();
  }
  return out;
}

function titled(set: Setter, title: string, w: number): Piece[] {
  if (!title) return [];
  const { skin, style } = set;
  const size = set.at.h3 * 1.06;
  const s = (v: number) => v * skin.scale;
  if (style.start === 'bar') {
    const t = set.words(plainRun(title), w - s(12), { size: size * 0.86, face: 'label', bold: true, lead: 1.22, fill: skin.paper, cut: false, tag: 'h2' });
    return [{ h: t.h + s(7), gap: 0, draw: (sh, x, y) => { sh.box(x, y, w, t.h + s(7), { fill: skin.ink }); t.draw(sh, x + s(6), y + s(3.5)); } }];
  }
  const tab = style.start === 'tab' ? s(size * 0.85) : 0;
  const t = set.words(plainRun(title), w - tab, { size, face: 'head', bold: style.heavy, lead: 1.18, cut: false, tag: 'h2' });
  const ruled = style.start !== 'plain' && style.start !== 'tab';
  return [{ h: t.h + (ruled ? s(6) : 0), gap: 0, draw: (sh, x, y) => {
    if (ruled) sh.line([[x, y], [x + w, y]], { stroke: skin.ink, sw: skin.sw * 1.4 });
    if (tab) sh.box(x, y + s(size * 0.36), s(size * 0.48), s(size * 0.48), { fill: skin.accent });
    t.draw(sh, x + tab, y + (ruled ? s(6) : 0));
  } }];
}

interface Laid { at: { m: number; piece: Piece[]; x: number; y: number; w: number; h: number; col: number; span: number }[]; tops: number[]; high: number }

export function sheetPages(style: Style, base: Setter['skin'], story: Story, plan: Plan, a: Around, extra: MakeExtra): { pages: Page[]; left: string[]; least: number; wrong: string[] } {
  const { kind, recipe } = a;
  const room = roomOf(style, kind);
  const W = kind.w - room.l - room.r;
  const cols = kind.cols ?? 2;
  const drawing = style.frame === 'zones' && kind.w > 700 && kind.h > 700 && kind.id !== 'poster';
  const gutter = 22 * base.scale;
  const colW = (W - gutter * (cols - 1)) / cols;
  const wideOf = (n: number) => colW * n + gutter * (n - 1);
  const head = new Sheet(kind.w, kind.h, base);
  let top = 0;

  // ── Its head ───────────────────────────────────────────────────────────────────────────────────────────────────────
  {
    const set = new Setter(base, style);
    const band = style.cover === 'band' || style.cover === 'split';
    const on = band ? bandInk(base, base.accent) : base.ink;
    const poster = kind.id === 'poster';
    const wide = poster ? W : W * (W > 700 ? 0.66 : 1);
    let size = (poster ? 58 : W > 700 ? 34 : 30) * Math.min(1.3, style.big);
    while (size > 16 && wrap(plan.title, wide, size * 1.02, base.faces.head.key, style.heavy).length > (poster ? 4 : 2)) size -= 1;
    const y0 = band ? 34 : room.t;
    const tp = set.words(plainRun(plan.title), wide, { size: size / base.scale, face: 'head', bold: style.heavy, lead: 1.05, cut: false, fill: on, tag: 'h1' });
    const dp = plan.dek ? set.words(plainRun(plan.dek), poster ? W * 0.86 : W > 700 ? W * 0.62 : W, { size: poster ? 12.5 : 11.5, lead: 1.4, cut: false, fill: on }) : null;
    let y = y0;
    const label = [a.label, story.sub[0]].filter(Boolean).join(', ');
    // Under the line that says what it is; under the logo too where the title could reach it.
    const under = (extra.logo && (poster || W <= 700) ? 30 : 16) * base.scale;
    const apart = poster ? 16 : 8;
    const high = tp.h + (dp ? dp.h + 2 + apart : 0) + under;
    if (band) head.box(0, 0, kind.w, y0 + high + 26, { fill: base.accent });
    head.words(label, room.l, y, W * 0.6, 14 * base.scale, { size: 9.4, bold: true, fill: band ? on : base.accent, lines: 1 });
    putLogo(head, extra, { x: kind.w - room.r, y, high: 24 * base.scale, most: 130 * base.scale, right: true, dark: band || base.dark });
    y += under;
    tp.draw(head, room.l, y);
    y += tp.h + apart;
    if (dp) {
      dp.draw(head, room.l, y);
      y += dp.h + 6;
    }
    y += band ? 36 : 10;
    if (story.numbers.length) {
      const n = set.numbers(story.numbers.slice(0, W > 900 ? 6 : 4), W, { size: poster ? 34 : undefined });
      n.draw(head, room.l, y);
      y += n.h + 16 * base.scale;
    } else if (!band && style.start !== 'plain') {
      head.line([[room.l, y], [room.l + W, y]], { stroke: base.line, sw: base.sw });
      y += 14;
    }
    top = y;
  }
  const blockH = drawing ? 112 : 0;
  const foot = kind.h - room.b - (drawing ? 0 : 18);
  const avail = foot - top;

  // ── Its modules, as large as will go in ────────────────────────────────────────────────────────────────────────────
  const lay = (mods: Module[], k: number): Laid & { set: Setter } => {
    const set = new Setter({ ...base, scale: base.scale * k }, style);
    const tops = Array.from({ length: cols }, () => 0);
    const at: Laid['at'] = [];
    const gap = 20 * base.scale * Math.max(0.75, k);
    const made = mods.map((m) => {
      const span = m.wide && cols > 1 ? Math.min(cols, 2) : 1;
      const w = wideOf(span);
      const pieces = m.make(set, w, Math.min(avail * (kind.id === 'poster' ? 0.4 : 0.52), w * 0.95));
      return { span, w, pieces, h: pieces.reduce((s, p, j) => s + p.h + (j ? p.gap : 0), 0) };
    });
    const spot = (span: number) => {
      let [col, y] = [0, Infinity];
      for (let c = 0; c + span <= cols; c++) {
        const t = Math.max(...tops.slice(c, c + span));
        if (t < y - 0.5) [col, y] = [c, t];
      }
      return { col, y, hole: tops.slice(col, col + span).reduce((s, t) => s + y - t, 0) };
    };
    // The next in the note's order that leaves no hole; failing that, whatever narrow piece fills the one there is.
    const rest = mods.map((_, i) => i);
    while (rest.length) {
      let pick = rest.findIndex((i) => spot(made[i].span).hole < 34 * base.scale);
      const narrow = rest.findIndex((i) => made[i].span === 1);
      if (pick < 0 || (narrow >= 0 && narrow > pick && made[rest[pick]].span > 1 && Math.max(...tops) - Math.min(...tops) > 34 * base.scale)) pick = narrow >= 0 ? narrow : pick;
      if (pick < 0) pick = rest.reduce((m, i, j) => (spot(made[i].span).hole < spot(made[rest[m]].span).hole ? j : m), 0);
      const i = rest.splice(pick, 1)[0];
      const { span, w, pieces, h } = made[i];
      const { col, y } = spot(span);
      at.push({ m: i, piece: pieces, x: col, y, w, h, col, span });
      for (let c = col; c < col + span; c++) tops[c] = y + h + gap;
    }
    return { at, tops: tops.map((t) => Math.max(0, t - gap)), high: Math.max(0, ...tops.map((t, c) => t - gap + (blockH && c === cols - 1 ? blockH + 14 : 0))), set };
  };
  const skipped = new Set<string>();
  let best: { mods: Module[]; laid: ReturnType<typeof lay>; how: How } | null = null;
  /** As large as these go in, between two sizes. */
  const largest = (mods: Module[], lo: number): ReturnType<typeof lay> => {
    let hi = 1.4;
    for (let i = 0; i < 7; i++) {
      const mid = (lo + hi) / 2;
      if (lay(mods, mid).high <= avail) lo = mid;
      else hi = mid;
    }
    return lay(mods, lo);
  };
  for (let tries = 0; tries < 40 && !best; tries++) {
    for (const how of kind.id === 'poster' ? ([2] as const) : tries ? ([1, 2] as const) : ([0, 1, 2] as const)) {
      const mods = modulesOf(plan, kind, how, skipped);
      const least = [0.94, 0.9, 0.86][how];
      if (lay(mods, least).high > avail) continue;
      best = { mods, laid: largest(mods, least), how };
      break;
    }
    if (best) break;
    // Still too much: what it would miss the least is left off, the last of them first.
    const now = modulesOf(plan, kind, 1, skipped);
    if (now.length < 2) break;
    const least = Math.min(...now.map((m) => m.weight));
    skipped.add(now.findLast((m) => m.weight === least)!.key);
  }
  if (!best) {
    const mods = modulesOf(plan, kind, 2, skipped);
    best = { mods, laid: lay(mods, 0.7), how: 2 };
  }
  if (kind.id !== 'poster' && (best.how || skipped.size)) {
    // One length for every part leaves room under some: what was left off goes back first, then whole words, a part at a
    // time, wherever there is a space that takes them at an ordinary size.
    const levels = new Map(plan.parts.map((p) => [p.id, best!.how]));
    const of = (p: string): How => levels.get(p) ?? 0;
    const size = Math.min(1, best.laid.set.skin.scale / base.scale);
    let mods = best.mods;
    const fits = () => {
      const next = modulesOf(plan, kind, of, skipped);
      if (lay(next, size).high > avail) return false;
      mods = next;
      return true;
    };
    for (const k of [...skipped].reverse()) {
      skipped.delete(k);
      if (!fits()) skipped.add(k);
    }
    for (let again = 0; again < 2; again++) {
      for (const p of plan.parts) {
        const was = of(p.id);
        if (!was || !mods.some((m) => m.part === p.id && m.cut)) continue;
        levels.set(p.id, (was - 1) as How);
        if (!fits()) levels.set(p.id, was);
      }
    }
    if (mods !== best.mods) best = { mods, laid: largest(mods, size), how: best.how };
  }
  const { mods, laid } = best;
  const s = new Sheet(kind.w, kind.h, base);
  s.lay({ ink: head.ink, tight: [], least: 99 }, 0, 0);
  // What is over in a column goes between its modules, a little to each.
  const inCol = (c: number) => laid.at.filter((x) => x.col <= c && x.col + x.span > c);
  const spare = Math.min(...Array.from({ length: cols }, (_, c) => (avail - laid.tops[c] - (blockH && c === cols - 1 ? blockH + 14 : 0)) / Math.max(1, inCol(c).length - 1)));
  const each = Math.max(0, Math.min(26 * base.scale, spare));
  const ranks: number[] = [];
  const rank = laid.at.map((x, i) => {
    let n = 0;
    for (let j = 0; j < i; j++) if (laid.at[j].col < x.col + x.span && laid.at[j].col + laid.at[j].span > x.col) n = Math.max(n, 1 + (ranks[j] ?? 0));
    ranks[i] = n;
    return n;
  });
  laid.at.forEach((x, i) => {
    let y = top + x.y + rank[i] * each;
    x.piece.forEach((p, j) => {
      y += j ? p.gap : 0;
      p.draw(s, room.l + x.x * (colW + gutter), y);
      y += p.h;
    });
  });
  if (cols > 1 && style.start !== 'plain' && style.start !== 'bar') {
    // A hairline between columns, broken where something crosses.
    for (let c = 1; c < cols; c++) {
      const x = room.l + c * (colW + gutter) - gutter / 2;
      const over = laid.at.map((m, i) => ({ m, i })).filter(({ m }) => m.col < c && m.col + m.span > c).map(({ m, i }) => [top + m.y + rank[i] * each - 8, top + m.y + rank[i] * each + m.h + 8]).sort((p, q) => p[0] - q[0]);
      let y = top;
      for (const [f, t] of [...over, [foot - (blockH && c === cols - 1 ? blockH + 14 : 0), foot]]) {
        if (f - y > 24) s.line([[x, y], [x, f]], { stroke: mix(base.hair, base.line, 0.3), sw: base.sw * 0.8 });
        y = Math.max(y, t);
      }
    }
  }
  if (blockH) titleBlock(s, a, extra, plan.title, room.l + (cols - 1) * (colW + gutter), foot - blockH, colW + room.r - 10 * 2.83465, blockH + room.b - 10 * 2.83465, story);
  const left = plan.parts.flatMap((p) => {
    const here = mods.filter((m) => m.part === p.id);
    const gone = [...skipped].some((k) => k.startsWith(`${p.id}/`));
    const name = p.title || 'the opening words';
    if (!p.blocks.length) return [];
    return !here.length ? [name] : gone || here.some((m) => m.cut) ? [`some of ${name}`] : [];
  });
  void recipe;
  return { pages: finish([{ sheet: s, parts: [...new Set(mods.map((m) => m.part))], name: plan.title }], a, base), left, least: laid.set.least * (laid.set.skin.scale / base.scale) * base.scale, wrong: laid.set.wrong };
}

/** The block in the corner of a drawing: what it is, whose, which and when. */
function titleBlock(s: Sheet, a: Around, extra: MakeExtra, title: string, x: number, y: number, w: number, h: number, story: Story): void {
  const { recipe } = a;
  const { skin } = s;
  const day = recipe.day0 ?? extra.today ?? '';
  s.box(x, y, w, h, { fill: skin.paper, stroke: skin.ink, sw: skin.sw * 1.6 });
  const r1 = h * 0.42;
  cells(s, x, y, w, r1, [{ label: 'Title', value: title, share: 1, big: true }]);
  const row = (h - r1) / 2;
  cells(s, x, y + r1, w, row, [
    { label: 'Document type', value: a.label, share: 1.5 },
    { label: 'Drawing number', value: recipe.number ?? '', share: 1.2 },
    { label: 'Version', value: recipe.version ?? 'A', share: 0.7 },
    { label: 'Sheet', value: '1 of 1', share: 0.7 },
  ]);
  cells(s, x, y + r1 + row, w, row, [
    { label: 'Made by', value: recipe.by || extra.brandName || '', share: 1.5 },
    { label: 'Approved by', value: '', share: 1.2 },
    { label: 'Date', value: day, share: 1.4 },
  ]);
  void story;
}
