// SPDX-License-Identifier: AGPL-3.0-or-later
// What a figure says, apart from how it is drawn: one small shape for charts, plans, grids and diagrams alike. A figure is
// written in a note as plain text a person can read and change (text.ts), and drawn in any style (draw.ts). Pure.

export const FIGURE_KINDS = [
  { id: 'numbers', name: 'Key numbers', shelf: 'numbers', line: 'The few figures that matter, large, with what they are' },
  { id: 'bars', name: 'Bars', shelf: 'numbers', line: 'Things compared by size, the largest first' },
  { id: 'columns', name: 'Columns', shelf: 'numbers', line: 'A few periods or groups side by side' },
  { id: 'stacked', name: 'Stacked', shelf: 'numbers', line: 'Totals, and what each is made of' },
  { id: 'share', name: 'Shares', shelf: 'numbers', line: 'How a whole divides up, out of a hundred' },
  { id: 'line', name: 'Line', shelf: 'numbers', line: 'How something moved over time' },
  { id: 'area', name: 'Area', shelf: 'numbers', line: 'One amount over time, filled in' },
  { id: 'slope', name: 'Before and after', shelf: 'numbers', line: 'What rose and what fell between two points' },
  { id: 'gap', name: 'Gap', shelf: 'numbers', line: 'The distance between two values, row by row' },
  { id: 'variance', name: 'Against plan', shelf: 'numbers', line: 'Actual against plan, and the difference' },
  { id: 'waterfall', name: 'Waterfall', shelf: 'numbers', line: 'How a start became an end, step by step' },
  { id: 'pareto', name: 'Pareto', shelf: 'numbers', line: 'The few causes behind most of it' },
  { id: 'spread', name: 'Spread', shelf: 'numbers', line: 'How often each amount comes up' },
  { id: 'scatter', name: 'Scatter', shelf: 'numbers', line: 'Whether two measures move together' },
  { id: 'heat', name: 'Heat map', shelf: 'numbers', line: 'Two lists crossed, the strong cells darker' },
  { id: 'target', name: 'Against target', shelf: 'numbers', line: 'Each measure on its own scale, with its target' },
  { id: 'tiles', name: 'Tiles', shelf: 'numbers', line: 'Many parts of a whole, sized by amount' },
  { id: 'funnel', name: 'Funnel', shelf: 'numbers', line: 'How many are left after each stage' },
  { id: 'small', name: 'Small multiples', shelf: 'numbers', line: 'The same small chart for each thing, on one scale' },
  { id: 'scorecard', name: 'Scorecard', shelf: 'numbers', line: 'Measures with their target, state and direction' },
  { id: 'gantt', name: 'Schedule', shelf: 'plans', line: 'Work on a calendar, with milestones and how far it is' },
  { id: 'timeline', name: 'Timeline', shelf: 'plans', line: 'What happened, or will, and when' },
  { id: 'roadmap', name: 'Roadmap', shelf: 'plans', line: 'What comes now, next and later' },
  { id: 'board', name: 'Board', shelf: 'plans', line: 'Work in columns by where it stands' },
  { id: 'steps', name: 'Steps', shelf: 'plans', line: 'A method, in order' },
  { id: 'risks', name: 'Risk matrix', shelf: 'plans', line: 'Risks by likelihood and impact, with the register' },
  { id: 'raci', name: 'Who does what', shelf: 'plans', line: 'Responsible, accountable, consulted, informed' },
  { id: 'decision', name: 'Decision matrix', shelf: 'plans', line: 'Options scored against what matters' },
  { id: 'compare', name: 'Comparison', shelf: 'plans', line: 'Options side by side, feature by feature' },
  { id: 'quadrant', name: 'Quadrant', shelf: 'plans', line: 'Things placed on two scales' },
  { id: 'flow', name: 'Flow chart', shelf: 'systems', line: 'A process with its choices' },
  { id: 'lanes', name: 'Swimlanes', shelf: 'systems', line: 'A process, and who does each part' },
  { id: 'network', name: 'Architecture', shelf: 'systems', line: 'Systems in their zones, and what talks to what' },
  { id: 'sequence', name: 'Sequence', shelf: 'systems', line: 'Who says what to whom, in order' },
  { id: 'layers', name: 'Layers', shelf: 'systems', line: 'What a system stands on, top to bottom' },
  { id: 'tree', name: 'Tree', shelf: 'systems', line: 'What belongs under what' },
  { id: 'cycle', name: 'Cycle', shelf: 'systems', line: 'A round that comes back to its start' },
  { id: 'sankey', name: 'Flows by size', shelf: 'systems', line: 'Where an amount goes, as wide as it is' },
  { id: 'rack', name: 'Rack', shelf: 'systems', line: 'What sits where in a cabinet' },
] as const;

export type FigureKind = (typeof FIGURE_KINDS)[number]['id'];
export type FigureShelf = (typeof FIGURE_KINDS)[number]['shelf'];
export const FIGURE_SHELVES: readonly { id: FigureShelf; name: string }[] = [
  { id: 'numbers', name: 'Numbers' },
  { id: 'plans', name: 'Plans and choices' },
  { id: 'systems', name: 'Systems and steps' },
];
export const isFigureKind = (v: unknown): v is FigureKind => FIGURE_KINDS.some((k) => k.id === v);
export const figureKind = (id: FigureKind) => FIGURE_KINDS.find((k) => k.id === id)!;

export interface FigureRow {
  label: string;
  values: (number | null)[];
  /** Each value as the note wrote it. */
  said?: string[];
  group?: string;
  note?: string;
}
export type NodeShape = 'box' | 'round' | 'choice' | 'store' | 'outside';
export interface FigureNode {
  id: string;
  label: string;
  sub?: string;
  group?: string;
  shape?: NodeShape;
}
export interface FigureLink {
  from: string;
  to: string;
  label?: string;
  dash?: boolean;
  value?: number;
}
export interface FigureItem {
  label: string;
  /** Days since 1970, or nothing when it has no date. */
  start?: number;
  end?: number;
  /** When, as it was written. */
  when?: string;
  group?: string;
  who?: string;
  note?: string;
  /** How far it is, 0 to 1. */
  done?: number;
  state?: 'good' | 'warn' | 'bad' | 'done';
  /** The place on two scales, 1 to `scale` (risks), or 0 to 1 (a quadrant). */
  x?: number;
  y?: number;
  value?: string;
}

export interface FigureSpec {
  /** Where it stands in a design, once one is planned. Never written into a note. */
  id?: string;
  kind: FigureKind;
  title?: string;
  /** The measure, its unit and what it covers. */
  sub?: string;
  source?: string;
  unit?: string;
  series?: string[];
  rows?: FigureRow[];
  /** The rows or series the title is about. */
  mark?: string[];
  columns?: string[];
  cells?: { label: string; cells: string[]; weight?: number }[];
  nodes?: FigureNode[];
  links?: FigureLink[];
  groups?: string[];
  items?: FigureItem[];
  /** The scale of a risk matrix. */
  scale?: number;
  /** Left, right, bottom and top of a quadrant. */
  axes?: [string, string, string, string];
  /** Today, in days since 1970, for a schedule. */
  today?: number;
  /** The rows keep the order they were written in. */
  keep?: boolean;
}

/** A number said briefly: 1,240 · 12.8k · 1.31m, with its unit where it belongs. */
export function tell(v: number, unit = '', o: { plus?: boolean; long?: boolean } = {}): string {
  const money = /^(?:[A-Z]{0,3}[$€£¥₹])$/.test(unit);
  const a = Math.abs(v);
  const cut = (n: number) => (n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1).replace(/\.0$/, '') : n.toFixed(2).replace(/\.?0+$/, ''));
  const body = !o.long && a >= 1e9 ? `${cut(a / 1e9)}b` : !o.long && a >= 1e6 ? `${cut(a / 1e6)}m` : !o.long && a >= 1e4 ? `${cut(a / 1e3)}k` : a >= 1000 ? Math.round(a).toLocaleString('en-AU') : Number.isInteger(a) ? String(a) : cut(a);
  const sign = v < 0 ? '\u2212' : o.plus && v > 0 ? '+' : '';
  return `${sign}${money ? unit : ''}${body}${money || !unit ? '' : /^(?:%|[kKmMbB]|°[CF]?)$/.test(unit) ? unit : `\u00a0${unit}`}`;
}

/** Round steps for a scale: at most `most` of them, taking in both ends. */
export function ticksOf(low: number, high: number, most = 5): number[] {
  if (!(high > low)) return [low, low + 1];
  const raw = (high - low) / most;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => (high - low) / s <= most + 0.001) ?? 10 * mag;
  const out: number[] = [];
  for (let t = Math.floor(low / step + 1e-9) * step; t < high + step * 0.999; t += step) out.push(Math.abs(t) < step / 1e6 ? 0 : Number(t.toPrecision(12)));
  return out;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const DAY = 86_400_000;
export const dayAt = (d: number) => new Date(d * DAY);
export const sayDay = (d: number, year = false): string => `${dayAt(d).getUTCDate()} ${MONTHS[dayAt(d).getUTCMonth()]}${year ? ` ${dayAt(d).getUTCFullYear()}` : ''}`;
/** The most each drawing holds and still reads. A table with more in it stays a table unless somebody asks. */
export const MOST = {
  numbers: 8, bars: 40, columns: 24, stacked: 24, share: 14, slope: 9, gap: 30, variance: 30, waterfall: 16, pareto: 12, scatter: 80, heat: 40, target: 20, tiles: 16, funnel: 8,
  small: 12, scorecard: 30, gantt: 60, timeline: 40, steps: 12, risks: 40, raci: 60, decision: 60, compare: 60, quadrant: 20, network: 40, flow: 40, lanes: 30, sequence: 9, layers: 9, tree: 48, cycle: 8,
} as const satisfies Partial<Record<FigureKind, number>>;
/** By date, when everything has one; as written when something hasn't. */
export const inTime = <T extends { start?: number }>(items: readonly T[]): T[] => (items.every((i) => i.start !== undefined) ? items.toSorted((a, b) => a.start! - b.start!) : [...items]);
export const sayMonth = (d: number, year = false): string => `${MONTHS[dayAt(d).getUTCMonth()]}${year ? ` ${dayAt(d).getUTCFullYear()}` : ''}`;
