// SPDX-License-Identifier: AGPL-3.0-or-later
// Every figure by its name, drawn. A figure that hasn't got what it needs to be drawn says so instead of coming out empty.

import * as charts from './charts';
import { Sheet, type Drawing } from './ink';
import * as plans from './plans';
import type { Skin } from './skin';
import { MOST, type FigureKind, type FigureSpec } from './spec';
import * as systems from './systems';

const DRAW: Record<FigureKind, charts.Draw> = {
  numbers: plans.numbers, bars: charts.bars, columns: charts.columns, stacked: charts.stacked, share: charts.share, line: charts.line, area: charts.area, slope: charts.slope,
  gap: charts.gap, variance: charts.variance, waterfall: charts.waterfall, pareto: charts.pareto, spread: charts.spread, scatter: charts.scatter, heat: charts.heat, target: charts.target,
  tiles: charts.tiles, funnel: charts.funnel, small: charts.small, scorecard: plans.scorecard, gantt: plans.gantt, timeline: plans.timeline, roadmap: plans.roadmap, board: plans.board,
  steps: plans.steps, risks: plans.risks, raci: plans.raci, decision: plans.decision, compare: plans.compare, quadrant: plans.quadrant, flow: systems.flow, lanes: systems.lanes,
  network: systems.network, sequence: systems.sequence, layers: systems.layers, tree: systems.tree, cycle: systems.cycle, sankey: systems.sankey, rack: systems.rack,
};

/** What a figure is still missing, in plain words, or nothing when it can be drawn. */
export function missing(f: FigureSpec): string | null {
  const values = (f.rows ?? []).filter((r) => r.values.some((v) => typeof v === 'number'));
  const items = f.items ?? [];
  switch (f.kind) {
    case 'bars': case 'columns': case 'stacked': case 'share': case 'pareto': case 'tiles': case 'funnel': case 'waterfall': case 'spread':
      return values.length > 1 ? null : 'It needs two rows or more, each with a name and a number.';
    case 'line': case 'area': case 'small':
      return values.length > 2 ? null : 'It needs three points or more, each with a name and a number.';
    case 'heat':
      return values.length > 1 && (f.series?.length ?? 0) > 1 ? null : 'It needs two rows and two columns of numbers or more.';
    case 'slope': case 'gap': case 'variance': case 'scatter': case 'target':
      return values.filter((r) => typeof r.values[0] === 'number' && typeof r.values[1] === 'number').length > (f.kind === 'scatter' ? 2 : 0) ? null : 'Each row needs two numbers.';
    case 'gantt':
      return items.filter((i) => i.start !== undefined).length > 1 ? null : 'It needs two pieces of work or more with a start date.';
    case 'risks':
      return items.some((i) => i.x && i.y) ? null : 'Each risk needs how likely it is and how much it would hurt.';
    case 'quadrant':
      return items.filter((i) => i.x !== undefined && i.y !== undefined).length > 1 ? null : 'Each thing needs its place across and up.';
    case 'rack':
      return items.some((i) => i.x) ? null : 'Each thing needs the unit it sits in.';
    case 'numbers':
      return items.some((i) => i.value) ? null : 'It needs a number and what it is.';
    case 'timeline': case 'steps': case 'scorecard':
      return items.length > 1 ? null : 'It needs two entries or more.';
    case 'roadmap': case 'board':
      return items.length > 0 && (f.columns?.length ?? 0) > 1 ? null : 'It needs two columns or more, with something in them.';
    case 'raci': case 'decision': case 'compare':
      return (f.cells?.length ?? 0) > 0 && (f.columns?.length ?? 0) > 1 ? null : 'It needs a table with two columns to compare or more.';
    case 'cycle':
      return items.length + (f.nodes?.length ?? 0) > 2 ? null : 'It needs three steps or more.';
    case 'layers':
      return (f.nodes?.length ?? 0) > 1 ? null : 'It needs two layers or more, each with what is in it.';
    case 'sankey':
      return (f.links ?? []).filter((l) => (l.value ?? 0) > 0).length > 1 ? null : 'Each line needs where it goes from, where to and how much.';
    default:
      return (f.nodes?.length ?? 0) > 1 && (f.links?.length ?? 0) > 0 ? null : 'It needs two things or more, and what joins them.';
  }
}

/** What a figure was given and what of it can be drawn: things without the number or the date it is drawn from are left
 *  off, and so is what comes after the most it holds. */
export function tally(f: FigureSpec): { given: number; drawn: number; without: string[] } {
  const has = (v: number | null | undefined) => typeof v === 'number';
  const rows = f.rows ?? [];
  const items = f.items ?? [];
  const of = <T extends { label: string }>(all: readonly T[], can: (x: T) => boolean) => {
    const most = (MOST as Partial<Record<FigureKind, number>>)[f.kind] ?? Infinity;
    const good = all.filter(can);
    return { given: all.length, drawn: Math.min(most, good.length), without: all.filter((x) => !can(x)).map((x) => x.label).filter(Boolean) };
  };
  switch (f.kind) {
    case 'slope': case 'gap': case 'variance': case 'target': case 'scatter':
      return of(rows, (r) => has(r.values[0]) && has(r.values[1]));
    case 'tiles':
      return of(rows, (r) => (r.values[0] ?? 0) > 0);
    case 'gantt':
      return of(items, (i) => i.start !== undefined);
    case 'risks':
      return of(items, (i) => !!i.x && !!i.y);
    case 'quadrant':
      return of(items, (i) => i.x !== undefined && i.y !== undefined);
    case 'roadmap': case 'board':
      return of(items, (i) => (f.columns ?? []).slice(0, 6).includes(i.when ?? i.value ?? ''));
    case 'bars': case 'columns': case 'stacked': case 'share': case 'waterfall': case 'pareto': case 'heat': case 'funnel':
      return of(rows, () => true);
    case 'raci': case 'decision': case 'compare':
      return of((f.cells ?? []).map(() => ({ label: '' })), () => true);
    case 'network': case 'flow': case 'lanes': case 'tree': case 'sequence':
      return of(f.nodes ?? [], () => true);
    default:
      return of(items, () => true);
  }
}
/** Whether a table would lose something by being drawn as this: too much for it, or a good part of it without a place. */
export const loses = (f: FigureSpec): boolean => {
  const t = tally(f);
  return t.drawn < (t.given - t.without.length) || t.without.length > t.given * 0.25;
};
const andOf = (all: string[]) => (all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : all[0]);

/** A figure drawn in a style, `w` wide and as high as it needs, or made to fill `h`. What it can't show is said under it. */
export function drawFigure(f: FigureSpec, s: Skin, w: number, h?: number): Drawing {
  const t = tally(f);
  if (t.drawn >= t.given) return DRAW[f.kind](f, s, w, h);
  const all = t.given - t.drawn === t.without.length;
  const said = all && t.without.length < 4 ? `Not on the drawing: ${andOf(t.without)}.` : `${t.drawn} of ${t.given} are on the drawing.`;
  const size = 7;
  const foot = new Sheet(w, 10, s).tall(said, w, size) + s.scale * 7;
  const d = DRAW[f.kind](f, s, w, h && Math.max(s.scale * 40, h - foot));
  const c = new Sheet(w, d.h + foot, s);
  c.lay(d, 0, 0);
  c.words(said, 0, d.h + s.scale * 5, w, foot, { size, fill: s.muted });
  return c.done(`${d.alt} ${said}`);
}
