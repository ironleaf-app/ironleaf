// SPDX-License-Identifier: AGPL-3.0-or-later
// A figure as it is written in a note: a fenced block a person can read, change and take to any other app.
//
//   ```figure gantt
//   title: Everyone has moved before the lease ends
//   source: Programme plan
//
//   | Work | Start | End | Who |
//   | --- | --- | --- | --- |
//   | Fit out the new floor | 2027-02-01 | 2027-03-12 | Priya |
//   ```
//
// Numbers and plans are a table. Systems are lines: `Firewall -> Core switch: 10 Gbps`, and `Edge: Firewall, VPN` for what
// stands in which zone. The same words read back the same, and a table that is already in a note is read by the same rules.

import { isoDay } from '../timeline';
import { LOW_BEST } from './words';
import { DAY, FIGURE_KINDS, isFigureKind, type FigureItem, type FigureKind, type FigureLink, type FigureNode, type FigureRow, type FigureSpec, type NodeShape } from './spec';

export const FIGURE_LANG = 'figure';

export interface Grid {
  head: string[];
  rows: string[][];
}

/** Words without the marks around them: what a figure can say. */
export const plainWords = (s: string): string =>
  String(s ?? '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[\[([^\]|]*\|)?([^\]]+)\]\]/g, '$2')
    .replace(/\[([^\]]+)\]\((?:[^()]|\([^)]*\))*\)/g, '$1')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/(\*\*|__|~~|==)(.+?)\1/g, '$2')
    .replace(/(^|[\s(])[*_](\S(?:.*?\S)?)[*_](?=[\s).,;:!?]|$)/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\\([|*_`#[\]])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

/** The cells of one line of a table. */
export function cellsOf(line: string): string[] {
  const t = line.trim().replace(/^\|/, '').replace(/(?<!\\)\|\s*$/, '');
  return t.split(/(?<!\\)\|/).map((c) => c.trim());
}
const RULE = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;
/** The table that starts at a line, and the line after it. */
export function gridAt(lines: readonly string[], at: number): { grid: Grid; next: number } | null {
  if (!lines[at]?.includes('|') || !RULE.test(lines[at + 1] ?? '') || !lines[at + 1].includes('-')) return null;
  const head = cellsOf(lines[at]).map(plainWords);
  if (head.length < 2 || cellsOf(lines[at + 1]).length !== head.length) return null;
  const rows: string[][] = [];
  let i = at + 2;
  while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
    const cells = cellsOf(lines[i]).map(plainWords);
    rows.push(head.map((_, k) => cells[k] ?? ''));
    i++;
  }
  return { grid: { head, rows }, next: i };
}

// ── Numbers and days as people write them ────────────────────────────────────────────────────────────────────────────

const SCALE: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, mil: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9 };
/** A cell that is a number, with its unit: "$1.3m", "45%", "1,240 t", "(120)", "\u22123.5". */
export function amount(text: string): { v: number; unit: string } | null {
  const t = text.trim().replace(/^(?:about|approx\.?|around|~|\u2248|c\.)\s*/i, '');
  const m = /^(\()?\s*([-+\u2212\u2013])?\s*([A-Z]{0,3}[$\u20ac\u00a3\u00a5\u20b9])?\s*([-+\u2212\u2013])?\s*(\d{1,3}(?:[, \u00a0]\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)\s*(k|m|mil|bn|b|thousand|million|billion)?(?![a-z])\s*(%|[a-z\u00b0\u00b5/][a-z0-9\u00b2\u00b3\u00b0/. ]{0,11})?\s*(\))?$/i.exec(t);
  if (!m) return null;
  const v = Number(m[5].replace(/[, \u00a0]/g, '')) * (m[6] ? SCALE[m[6].toLowerCase()] : 1) * ((m[1] && m[8]) || /[-\u2212\u2013]/.test(m[2] ?? '') || /[-\u2212\u2013]/.test(m[4] ?? '') ? -1 : 1);
  if (!Number.isFinite(v) || /^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|^(?:am|pm|st|nd|rd|th|of|to|or|and|in|at|on)\b/i.test(m[7] ?? '')) return null;
  return { v, unit: (m[3] ?? m[7] ?? '').trim() };
}

const MON: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };
const month = (s: string) => MON[s.slice(0, 4).toLowerCase()] ?? MON[s.slice(0, 3).toLowerCase()];
const at = (y: number, m: number, d: number) => Date.UTC(y, m, d) / DAY;
export interface When {
  from: number;
  to: number;
  /** Counted from the start of the work, not from a calendar. */
  rel?: 'day' | 'week' | 'month';
  /** The year was not said. */
  loose?: boolean;
}
const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
/** A day, a month, a quarter or a year as it is written, from its first day to its last. */
export function whenIs(text: string, year?: number): When | null {
  const t = text.trim().replace(/^(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+/i, '').replace(/[T ]\d{1,2}:\d{2}.*$/, '').replace(/(\d)(?:st|nd|rd|th)\b/i, '$1');
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  const day = (y: number, mo: number, d: number, loose = false): When | null => (mo >= 0 && mo < 12 && d > 0 && d < 32 ? { from: at(y, mo, d), to: at(y, mo, d), ...(loose ? { loose } : {}) } : null);
  if (m) return day(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  m = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4}|\d{2})$/.exec(t);
  if (m) return day(Number(m[3].length === 2 ? `20${m[3]}` : m[3]), Number(m[2]) - 1, Number(m[1]));
  const y0 = year ?? 0;
  m = new RegExp(`^(\\d{1,2})[ -]${MONTH_RE}(?:[ ,-]+(\\d{4}|'?\\d{2}))?$`, 'i').exec(t);
  if (m) return day(m[3] ? Number(m[3].length < 4 ? `20${m[3].replace("'", '')}` : m[3]) : y0, month(m[2]), Number(m[1]), !m[3]);
  m = new RegExp(`^${MONTH_RE}\\s+(\\d{1,2})(?:,?\\s+(\\d{4}))?$`, 'i').exec(t);
  if (m) return day(m[3] ? Number(m[3]) : y0, month(m[1]), Number(m[2]), !m[3]);
  m = new RegExp(`^(?:early |mid |late )?${MONTH_RE}(?:[ ,'-]+(\\d{4}|\\d{2}))?$`, 'i').exec(t) ?? null;
  if (m) {
    const y = m[2] ? Number(m[2].length === 2 ? `20${m[2]}` : m[2]) : y0;
    return { from: at(y, month(m[1]), 1), to: at(y, month(m[1]) + 1, 1) - 1, ...(m[2] ? {} : { loose: true }) };
  }
  m = /^(\d{4})-(\d{2})$/.exec(t);
  if (m && Number(m[2]) > 0 && Number(m[2]) < 13) return { from: at(Number(m[1]), Number(m[2]) - 1, 1), to: at(Number(m[1]), Number(m[2]), 1) - 1 };
  m = /^(?:q([1-4])[ ,/-]*(\d{4})?|(\d{4})[ -]?q([1-4]))$/i.exec(t);
  if (m) {
    const [q, y] = [Number(m[1] ?? m[4]) - 1, Number(m[2] ?? m[3] ?? y0)];
    return { from: at(y, q * 3, 1), to: at(y, q * 3 + 3, 1) - 1, ...(m[2] ?? m[3] ? {} : { loose: true }) };
  }
  m = /^((?:19|20)\d{2})$/.exec(t);
  if (m) return { from: at(Number(m[1]), 0, 1), to: at(Number(m[1]) + 1, 0, 1) - 1 };
  m = /^(day|week|month|wk|w|d|m)\s*(\d{1,3})$/i.exec(t);
  if (m) {
    const rel = /^w/i.test(m[1]) ? 'week' : /^d/i.test(m[1]) ? 'day' : 'month';
    const n = rel === 'week' ? 7 : rel === 'day' ? 1 : 30;
    return { from: (Number(m[2]) - 1) * n, to: Number(m[2]) * n - 1, rel };
  }
  return null;
}
/** Two days in one cell: "3 Feb to 14 Mar 2027". */
export function spanIs(text: string, year?: number): When | null {
  const one = whenIs(text, year);
  if (one) return one;
  const parts = text.split(/\s*(?:\bto\b|\u2013|\u2014|\u2192|->|\buntil\b)\s*|\s+-\s+/).filter(Boolean);
  if (parts.length !== 2) return null;
  const b = whenIs(parts[1], year);
  if (!b) return null;
  // "3 to 14 March 2027": the first borrows what it leaves out from the second.
  const rest = parts[1].replace(/^\d{1,2}\s*/, '');
  const a = whenIs(parts[0], b.loose ? year : new Date(b.to * DAY).getUTCFullYear()) ?? whenIs(`${parts[0]} ${rest}`, year) ?? whenIs(`${rest.replace(/\d+.*$/, '')}${parts[0]}`, year);
  return a && a.from <= b.to ? { ...b, from: a.from } : null;
}

/** 1 to 5 from a word or a number: "High", "3", "4/5", "Almost certain". */
export function level(text: string): number | null {
  const t = text.trim().toLowerCase();
  const n = /^(\d)(?:\s*\/\s*\d+)?$/.exec(t)?.[1] ?? /^(\d)\b/.exec(t)?.[1] ?? /\((\d)\)$/.exec(t)?.[1];
  if (n) return Math.min(5, Math.max(1, Number(n)));
  if (/very (?:low|unlikely)|rare|negligible|insignificant|minimal|trivial/.test(t)) return 1;
  if (/very high|almost certain|severe|critical|extreme|catastroph/.test(t)) return 5;
  if (/unlikely|\blow\b|minor/.test(t)) return 2;
  if (/\bhigh\b|likely|major|serious|significant/.test(t)) return 4;
  if (/medium|moderate|possible|\bmed\b/.test(t)) return 3;
  return null;
}

/** Where something stands, from the word for it. */
export function stateOf(text: string): FigureItem['state'] | undefined {
  const t = text.trim().toLowerCase();
  if (!t) return undefined;
  if (/^(?:done|complete|completed|closed|finished|delivered|resolved|100%|✓|✅|☑)/.test(t)) return 'done';
  if (/\b(?:off track|red|late|overdue|blocked|missed|failing|failed|breach(?:ed)?|critical|not met|below|behind|stopped|at stake|down)\b|🔴|❌/.test(t)) return 'bad';
  if (/\b(?:at risk|amber|yellow|watch|slipping|warning|partial(?:ly)?|delayed|pending|waiting|on hold|close|degraded|due soon)\b|🟡|🟠|⚠/.test(t)) return 'warn';
  if (/\b(?:on track|green|good|ok|okay|met|healthy|live|active|achieved|above|ahead|passing|running|in progress|started|under way|up)\b|🟢/.test(t)) return 'good';
  return undefined;
}

// ── A table, read as a figure ────────────────────────────────────────────────────────────────────────────────────────

const col = (g: Grid, re: RegExp, not: number[] = []) => g.head.findIndex((h, i) => re.test(h) && !not.includes(i));
const NAME = /^(?:task|work|item|name|activity|milestone|what|action|description|deliverable|phase|stage|title|risk|measure|metric|kpi|step|event|option|feature|criteria|criterion|component|device|service|system|area|subject|topic|area of work|job|area\/task)\b/i;
const WHO = /^(?:who|owner|lead|assignee|assigned|responsible|by|person|contact|team)\b/i;
const NOTE = /^(?:note|notes|detail|details|comment|comments|description|why|how|mitigation|response|outcome|result|treatment|control|controls|reason|summary|purpose|role|spec|model)\b/i;
const GROUP = /^(?:group|part|phase|stage|workstream|stream|section|area|theme|category|track|epic|lane|zone|layer|tier|region|type)\b/i;
const nameCol = (g: Grid, not: number[] = []) => {
  // Sentences are said about a thing; they aren't its name.
  const long = (k: number) => g.rows.reduce((a, r) => a + (r[k]?.length ?? 0), 0) > g.rows.length * 52;
  const i = g.head.findIndex((h, k) => NAME.test(h) && !not.includes(k) && !long(k));
  if (i >= 0) return i;
  // Failing a name for it, the first column that is words.
  const words = (k: number) => !not.includes(k) && g.rows.filter((r) => r[k] && !amount(r[k]) && !whenIs(r[k], 2000)).length >= g.rows.length * 0.6;
  const w = g.head.findIndex((_, k) => words(k) && !long(k));
  return w >= 0 ? w : Math.max(0, g.head.findIndex((_, k) => words(k)));
};

/** The columns that are numbers all the way down, with their unit. */
export const NAMES_IT = /^(?:v-?lans?|vlan ids?|ids?|(?:\w+ )?id|no\.?|nr\.?|#|(?:\w+ )?(?:code|ref|reference|extension|postcode|zip)|refs?\.?|ports?|tcp|udp|asn|as number|phones?|mobiles?|tel\.?|telephone|versions?|serial|serial (?:no\.?|number)|account(?: (?:no\.?|number))?|rooms?|racks?|units? (?:no\.?|number)|slots?|years?|invoice(?: (?:no\.?|number))?|order (?:no\.?|number)|ticket|step)$/i;
export function numberCols(g: Grid): { i: number; unit: string }[] {
  const out: { i: number; unit: string }[] = [];
  g.head.forEach((h, i) => {
    // A number that names something (a VLAN, a port, a phone number) measures nothing: it is not drawn or added up.
    if (NAMES_IT.test(h.trim())) return;
    const cells = g.rows.map((r) => r[i]).filter((c) => c && !/^(?:-|\u2013|\u2014|n\/a|na|nil|tbc|tbd)$/i.test(c));
    if (cells.length < Math.max(1, g.rows.length * 0.6)) return;
    const all = cells.map(amount);
    if (all.some((a) => !a)) return;
    const units = new Map<string, number>();
    for (const a of all) units.set(a!.unit, (units.get(a!.unit) ?? 0) + 1);
    // One unit all the way down, or none: a column of mixed measures keeps each as it was written.
    const unit = (units.size === 1 ? [...units.keys()][0] : '') || /\(([^()]{1,8})\)\s*$/.exec(g.head[i])?.[1] || (/^%|percent|\bshare\b/i.test(g.head[i]) && all.every((a) => Math.abs(a!.v) <= 100) ? '%' : '');
    out.push({ i, unit });
  });
  return out;
}
/** A row that adds the others up is not one of them. */
export const isTotal = (label: string): boolean => /^(?:grand |sub-?)?totals?\b|^sum\b|^overall\b|^all\b$/i.test(label.trim());
export const isTimeLabel = (s: string): boolean => !!whenIs(s, 2000) || /^(?:fy|ye|h[12]|week|wk|day|month|sprint|round)\s*'?\d{1,4}/i.test(s.trim()) || /^\d{1,2}:\d{2}$/.test(s.trim());

const YEAR_NOW = () => new Date().getUTCFullYear();
/** The year days without one belong to: the one the table says elsewhere, else this one. */
function yearIn(g: Grid): number {
  const y = g.rows.flat().concat(g.head).map((c) => /\b(20\d{2})\b/.exec(c)?.[1]).find(Boolean);
  return y ? Number(y) : YEAR_NOW();
}
/** Days that run past the end of a year they never said. */
function rolled(items: FigureItem[], loose: boolean[]): void {
  let last = -Infinity;
  items.forEach((i, k) => {
    if (!loose[k] || i.start === undefined) {
      last = i.start ?? last;
      return;
    }
    while (i.start! < last - 200) {
      i.start! += 365;
      if (i.end !== undefined) i.end += 365;
    }
    if (i.end !== undefined && i.end < i.start!) i.end += 365;
    last = i.start!;
  });
}

function rowsOf(g: Grid, cols: { i: number; unit: string }[], name: number, totals = false): FigureRow[] {
  const group = g.head.findIndex((h, i) => i !== name && !cols.some((c) => c.i === i) && GROUP.test(h));
  return g.rows
    .filter((r) => r[name] && (totals || !isTotal(r[name])))
    .map((r) => ({ label: r[name], values: cols.map((c) => amount(r[c.i])?.v ?? null), said: cols.map((c) => r[c.i]), ...(group >= 0 && r[group] ? { group: r[group] } : {}) }))
    .filter((r) => r.values.some((v) => v !== null));
}

/** A table read as one kind of figure. What it can't find it leaves out; `missing` (draw.ts) says if that is too much. */
export function fromGrid(kind: FigureKind, g: Grid): FigureSpec {
  const f: FigureSpec = { kind };
  const year = yearIn(g);
  const who = col(g, WHO);
  switch (kind) {
    case 'gantt': case 'timeline': {
      const start = col(g, /^(?:start|from|begin|begins|kick-?off|starts|start date)\b/i);
      const end = col(g, /^(?:end|finish|to|until|ends|due|complete by|target|end date|finish date|deadline)\b/i);
      let when = start >= 0 ? start : col(g, /^(?:when|date|dates|month|quarter|time|period|week|year|day|due|deadline)\b/i);
      if (when < 0) when = g.head.findIndex((_, i) => g.rows.filter((r) => spanIs(r[i], year)).length >= g.rows.length * 0.6);
      const long = col(g, /^(?:duration|length|days|weeks|months|takes|effort)\b/i);
      const name = nameCol(g, [start, end, when, long, who].filter((i) => i >= 0));
      const done = col(g, /^(?:done|progress|complete|% complete|percent|completion|status|state|%)\b/i, [end]);
      const group = g.head.findIndex((h, i) => GROUP.test(h) && ![name, start, end, when, long, who, done].includes(i));
      const note = g.head.findIndex((h, i) => NOTE.test(h) && ![name, start, end, when, long, who, done, group].includes(i));
      const rest = note >= 0 ? note : kind === 'timeline' ? g.head.findIndex((_, i) => ![name, start, end, when, long, who, done, group].includes(i)) : -1;
      const loose: boolean[] = [];
      let rel: When['rel'];
      f.items = g.rows.filter((r) => r[name]).map((r) => {
        const a = when >= 0 ? spanIs(r[when], year) : null;
        const b = end >= 0 && end !== when ? whenIs(r[end], year) : null;
        rel ??= a?.rel;
        loose.push(!!(a?.loose || b?.loose));
        const n = long >= 0 ? amount(r[long]) : null;
        const days = n ? n.v * (/week|wk/i.test(`${n.unit} ${g.head[long]}`) ? 7 : /month/i.test(`${n.unit} ${g.head[long]}`) ? 30 : 1) : 0;
        const pc = done >= 0 ? amount(r[done]) : null;
        const state = done >= 0 && !pc ? stateOf(r[done]) : undefined;
        const item: FigureItem = { label: r[name] };
        if (a) item.start = a.from;
        const last = b ? b.to : a && days ? a.from + days - 1 : a && a.to > a.from ? a.to : undefined;
        if (last !== undefined && a && last > a.from) item.end = last;
        if (a || (when >= 0 && r[when])) item.when = when >= 0 ? (end >= 0 && r[end] && end !== when && kind === 'timeline' ? `${r[when]} to ${r[end]}` : r[when]) : undefined;
        if (who >= 0 && r[who]) item.who = r[who];
        if (pc) item.done = Math.min(1, Math.max(0, pc.v / (pc.v > 1 || pc.unit === '%' ? 100 : 1)));
        if (state) {
          item.state = state === 'good' ? undefined : state;
          if (state === 'done') item.done = 1;
        }
        if (group >= 0 && r[group]) item.group = r[group];
        const more = [rest >= 0 && rest !== name ? r[rest] : '', kind === 'timeline' && who >= 0 ? r[who] : ''].filter(Boolean).join(', ');
        if (more && (kind === 'timeline' || rest === note)) item.note = more;
        return item;
      });
      rolled(f.items, loose);
      if (rel) f.unit = rel;
      if (kind === 'gantt') {
        const now = Math.floor(Date.now() / DAY);
        if (!rel) f.today = now;
      }
      return f;
    }
    case 'risks': {
      const l = col(g, /^(?:likelihood|probability|chance|likely|l)\b/i);
      const i = col(g, /^(?:impact|consequence|severity|effect|i)\b/i, [l]);
      const name = nameCol(g, [l, i, who].filter((k) => k >= 0));
      const reply = col(g, /^(?:what we (?:do|will do|.ll do)|response|mitigation|treatment|control|action|plan|answer|how we handle it)\b/i, [name, l, i, who].filter((k) => k >= 0));
      const note = reply >= 0 ? reply : col(g, NOTE, [name, l, i, who].filter((k) => k >= 0));
      f.items = g.rows.filter((r) => r[name]).map((r) => ({ label: r[name], x: level(r[l] ?? '') ?? undefined, y: level(r[i] ?? '') ?? undefined, ...(who >= 0 && r[who] ? { who: r[who] } : {}), ...(note >= 0 && r[note] ? { note: r[note] } : who >= 0 && r[who] ? { note: r[who] } : {}) }));
      return f;
    }
    case 'raci': case 'compare': {
      f.columns = g.head.slice(1);
      f.cells = g.rows.map((r) => ({ label: r[0], cells: r.slice(1) }));
      return f;
    }
    case 'decision': {
      const w = col(g, /^(?:weight|weighting|importance|how much)\b/i);
      const keep = g.head.map((_, i) => i).filter((i) => i > 0 && i !== w);
      f.columns = keep.map((i) => g.head[i]);
      f.cells = g.rows.filter((r) => r[0] && !/^(?:weighted|total|score|average|overall)\b/i.test(r[0])).map((r) => {
        const a = w >= 0 ? amount(r[w]) : null;
        return { label: r[0], cells: keep.map((i) => r[i]), ...(a ? { weight: a.unit === '%' || a.v > 10 ? a.v / 100 : a.v } : {}) };
      });
      return f;
    }
    case 'scorecard': {
      const now = col(g, /^(?:now|actual|current|value|result|latest|this|today|score|achieved)\b/i);
      const aim = col(g, /^(?:target|goal|plan|sla|aim|threshold|limit|budget|agreed)\b/i, [now]);
      const st = col(g, /^(?:status|state|rag|on track|health|met)\b/i, [now, aim]);
      const name = nameCol(g, [now, aim, st].filter((k) => k >= 0));
      const note = col(g, /^(?:note|notes|comment|trend|change|why|detail)\b/i, [name, now, aim, st]);
      f.columns = [now >= 0 ? g.head[now] : 'Now', aim >= 0 ? g.head[aim] : 'Target'];
      f.items = g.rows.filter((r) => r[name]).map((r) => {
        const [a, b] = [now >= 0 ? amount(r[now]) : null, aim >= 0 ? amount(r[aim].replace(/^[<>\u2264\u2265=\s]+|^(?:under|over|at least|at most|below|above)\s+/i, '')) : null];
        const lowBest = aim >= 0 && (/^\s*(?:<|\u2264|under|at most|below)/i.test(r[aim]) || LOW_BEST.test(r[name]));
        const state = st >= 0 ? (stateOf(r[st]) ?? (YES.test(r[st]) ? 'good' : NO.test(r[st]) ? 'bad' : undefined)) : a && b ? ((lowBest ? a.v <= b.v : a.v >= b.v) ? 'good' : (lowBest ? a.v <= b.v * 1.1 : a.v >= b.v * 0.9) ? 'warn' : 'bad') : undefined;
        return { label: r[name], value: now >= 0 ? r[now] : '', when: aim >= 0 ? r[aim] : '', ...(state ? { state: state === 'done' ? 'good' : state } : {}), ...(note >= 0 && r[note] ? { note: r[note] } : {}) };
      });
      return f;
    }
    case 'numbers': {
      const v = g.head.findIndex((_, i) => g.rows.every((r) => /\d/.test(r[i])));
      const name = nameCol(g, [v]);
      const note = g.head.findIndex((_, i) => i !== v && i !== name);
      f.items = g.rows.map((r) => ({ label: r[name === v ? 1 - v : name], value: r[Math.max(0, v)], ...(note >= 0 && r[note] ? { note: r[note] } : {}) }));
      return f;
    }
    case 'board': case 'roadmap': {
      const st = kind === 'board' ? col(g, /^(?:status|state|column|stage|where)\b/i) : col(g, /^(?:when|quarter|horizon|release|period|phase|time|month|version)\b/i);
      const name = nameCol(g, [st, who].filter((k) => k >= 0));
      const group = g.head.findIndex((h, i) => GROUP.test(h) && ![st, name, who].includes(i));
      const note = col(g, NOTE, [st, name, who, group]);
      f.columns = [...new Set(g.rows.map((r) => r[Math.max(0, st)]).filter(Boolean))];
      f.items = g.rows.filter((r) => r[name]).map((r) => ({ label: r[name], when: r[Math.max(0, st)], ...(who >= 0 && r[who] ? { who: r[who] } : {}), ...(group >= 0 && r[group] && kind === 'roadmap' ? { group: r[group] } : {}), ...(note >= 0 && r[note] ? { note: r[note] } : {}) }));
      return f;
    }
    case 'steps': case 'cycle': {
      const n = col(g, /^(?:#|no|number|step)\b|^#$/i);
      const numbered = n >= 0 && g.rows.every((r) => /^\d+\.?$/.test(r[n]));
      const name = nameCol(g, numbered ? [n] : []);
      const note = g.head.findIndex((_, i) => i !== name && !(numbered && i === n));
      f.items = g.rows.filter((r) => r[name]).map((r) => ({ label: r[name], ...(note >= 0 && r[note] ? { note: r[note] } : {}) }));
      return f;
    }
    case 'quadrant': {
      const n = numberCols(g).slice(0, 2);
      const name = nameCol(g, n.map((c) => c.i));
      const lv = n.length > 1 ? n.map((c) => c.i) : g.head.map((_, i) => i).filter((i) => i !== name && g.rows.every((r) => level(r[i]) !== null)).slice(0, 2);
      const val = (r: string[], k: number) => (n.length > 1 ? amount(r[lv[k]])?.v : level(r[lv[k]])) ?? 0;
      if (lv.length < 2) return f;
      const range = [0, 1].map((k) => {
        const all = g.rows.map((r) => val(r, k));
        const [a, b] = [Math.min(...all), Math.max(...all)];
        return b <= 5 && a >= 0 ? [0.5, 5.5] : b <= 10 && a >= 0 ? [0, 10] : [a - (b - a) * 0.12, b + (b - a) * 0.12];
      });
      f.items = g.rows.filter((r) => r[name]).map((r) => ({ label: r[name], x: (val(r, 0) - range[0][0]) / (range[0][1] - range[0][0] || 1), y: (val(r, 1) - range[1][0]) / (range[1][1] - range[1][0] || 1) }));
      const [xn, yn] = [g.head[lv[0]], g.head[lv[1]]];
      f.axes = [`Low ${xn.toLowerCase()}`, `High ${xn.toLowerCase()}`, `Low ${yn.toLowerCase()}`, `High ${yn.toLowerCase()}`];
      return f;
    }
    case 'rack': {
      const u = col(g, /^(?:u|unit|units|position|slot|ru|rack unit)\b/i);
      const size = col(g, /^(?:size|height|takes|u size)\b/i, [u]);
      const name = nameCol(g, [u, size].filter((k) => k >= 0));
      const group = g.head.findIndex((h, i) => GROUP.test(h) && ![u, size, name].includes(i));
      const note = g.head.findIndex((_, i) => ![u, size, name, group].includes(i));
      f.items = g.rows.filter((r) => r[name]).map((r) => {
        const m = /(\d+)\s*(?:-|\u2013|to)\s*U?(\d+)/i.exec(r[u] ?? '');
        const [a, b] = m ? [Math.min(Number(m[1]), Number(m[2])), Math.max(Number(m[1]), Number(m[2]))] : [Number(/\d+/.exec(r[u] ?? '')?.[0] ?? 0), 0];
        return { label: r[name], x: a || undefined, y: b ? b - a + 1 : Number(/\d+/.exec(size >= 0 ? r[size] : '')?.[0] ?? 1), ...(group >= 0 && r[group] ? { group: r[group] } : {}), ...(note >= 0 && r[note] ? { note: r[note] } : {}) };
      });
      const top = Math.max(0, ...f.items.map((i) => (i.x ?? 0) + (i.y ?? 1) - 1));
      f.scale = [12, 18, 24, 42, 48].find((k) => k >= top) ?? top;
      return f;
    }
    case 'flow': case 'network': case 'sequence': case 'sankey': case 'lanes': case 'tree': {
      const a = col(g, /^(?:from|source|client|origin|parent|caller|under|reports to|manager)\b/i);
      const b = col(g, /^(?:to|destination|target|server|child|dest|called|name|person)\b/i, [a]);
      if (a < 0 || b < 0) return f;
      const v = numberCols(g).find((c) => c.i !== a && c.i !== b);
      const labels = g.head.map((_, i) => i).filter((i) => i !== a && i !== b && !/^(?:#|no|step|order|id)\b|^#$/i.test(g.head[i]));
      const names = new Map<string, FigureNode>();
      const id = (s: string) => {
        const n = nodeFrom(s);
        if (!names.has(n.id)) names.set(n.id, n);
        return n.id;
      };
      f.links = g.rows.filter((r) => r[a] && r[b]).map((r) => ({ from: id(r[a]), to: id(r[b]), ...(kind === 'sankey' && v ? { value: amount(r[v.i])?.v ?? 0 } : {}), ...(kind !== 'sankey' && labels.length ? { label: labels.map((i) => r[i]).filter(Boolean).slice(0, 2).join(' ') || undefined } : {}) }));
      f.nodes = [...names.values()];
      if (v && kind === 'sankey') f.unit = v.unit;
      return f;
    }
    case 'layers': {
      f.groups = g.rows.map((r) => r[0]);
      f.nodes = g.rows.flatMap((r, i) => r.slice(1).join(', ').split(/\s*[,;]\s*/).filter(Boolean).map((label, k) => ({ id: `${i}.${k}`, label, group: r[0] })));
      return f;
    }
    default: {
      let cols = numberCols(g);
      const name = nameCol(g, cols.map((c) => c.i));
      cols = cols.filter((c) => c.i !== name);
      if (kind === 'variance' || kind === 'target') {
        // Only columns of numbers are asked: "Budget line" names the lines, it isn't the budget.
        const pick = (re: RegExp, not = -1) => cols.find((c) => re.test(g.head[c.i]) && c.i !== not);
        const a = pick(/^(?:actual|spent|now|current|result|achieved|used|value)\b/i);
        const b = pick(/^(?:plan|planned|budget|target|goal|sla|aim|forecast|expected|estimate|last year|previous)\b/i, a?.i);
        if (a && b) cols = [a, b];
        else if (b) cols = [cols.find((c) => c.i !== b.i) ?? b, b];
      } else if (['bars', 'pareto', 'funnel', 'tiles', 'waterfall', 'spread'].includes(kind)) cols = cols.slice(0, 1);
      else if (['slope', 'gap'].includes(kind)) cols = cols.slice(0, 2);
      else if (kind === 'scatter') cols = cols.slice(0, 3);
      else if (cols.length > 1 && !['heat', 'small', 'share'].includes(kind)) {
        // Only what is measured alike shares a scale.
        const same = cols.filter((c) => c.unit === cols[0].unit);
        cols = same.slice(0, 6);
      }
      f.rows = rowsOf(g, cols, name, kind === 'waterfall');
      if (kind === 'variance' || kind === 'target') f.columns = [g.head[name]];
      f.series = cols.map((c) => g.head[c.i].replace(/\s*\([^()]{1,8}\)\s*$/, ''));
      if (cols.length === 1 && !['line', 'area', 'columns'].includes(kind)) f.series = undefined;
      if (kind === 'line' || kind === 'area' || kind === 'columns') if (cols.length === 1) f.series = undefined;
      const units = [...new Set(cols.map((c) => c.unit))];
      if (units.length === 1 && units[0]) f.unit = units[0];
      if (f.rows.length && f.rows.every((r) => isTimeLabel(r.label) || GRADED.test(r.label))) f.keep = true;
      return f;
    }
  }
}
const GRADED = /^(?:under|over|<|>|\d+\s*(?:-|\u2013|to)\s*\d+|very |low|medium|high|small|large|extra)/i;
const YES = /^(?:yes|y|true|met|✓|✔|✅|☑)$/i;
const NO = /^(?:no|n|false|missed|✗|✘|❌)$/i;

// ── Lines, read as a system ──────────────────────────────────────────────────────────────────────────────────────────

/** One thing as it is written: "Firewall (100F)", "Approved?", "[(Orders)]". */
export function nodeFrom(text: string): FigureNode {
  let t = plainWords(text).trim();
  let shape: NodeShape | undefined;
  const wrap = (re: RegExp, s: NodeShape) => {
    const m = re.exec(t);
    if (m) {
      t = m[1].trim();
      shape = s;
    }
  };
  wrap(/^\[\((.+)\)\]$/, 'store');
  wrap(/^\(\((.+)\)\)$/, 'round');
  wrap(/^\{(.+)\}$/, 'choice');
  wrap(/^<(.+)>$/, 'outside');
  const m = /^(.{2,}?)\s*\(([^()]{1,48})\)$/.exec(t);
  const label = (m ? m[1] : t).trim();
  shape ??= /\?$/.test(label) ? 'choice' : /^(?:start|begin|end|finish|done|stop)$/i.test(label) ? 'round' : /\b(?:database|db|sql|postgres(?:ql)?|mysql|mongo(?:db)?|redis|storage|store|warehouse|lake|queue|cache|bucket|vault|archive|backup)\b/i.test(label) ? 'store' : /^(?:internet|the internet|isp|customer|customers|public|vendor|supplier|third party|partner|external .*|wan|cloud provider)$/i.test(label) ? 'outside' : undefined;
  return { id: label.toLowerCase(), label, ...(m ? { sub: m[2].trim() } : {}), ...(shape ? { shape } : {}) };
}

const ARROW = /\s*(<-->|<->|-->|->|=>|==>|\u2192|\.\.>|-\.->|~>)\s*/;
/** Whether a line joins one thing to another. */
export const isJoin = (line: string): boolean => ARROW.test(line) && !/^\s*(?:\||```|#|>)/.test(line);

function fromLines(kind: FigureKind, lines: string[]): FigureSpec {
  const f: FigureSpec = { kind, nodes: [], links: [], groups: [] };
  const names = new Map<string, FigureNode>();
  const add = (text: string, group?: string): string => {
    const n = nodeFrom(text);
    const old = names.get(n.id);
    if (!old) names.set(n.id, { ...n, ...(group ? { group } : {}) });
    else {
      if (n.sub) old.sub ??= n.sub;
      if (group) old.group ??= group;
      if (n.shape) old.shape ??= n.shape;
    }
    return n.id;
  };
  const stack: { deep: number; id: string }[] = [];
  let group: string | undefined;
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) continue;
    const zone = /^\s*\[([^\]()]+)\]\s*$/.exec(line);
    if (zone) {
      group = zone[1].trim();
      f.groups!.push(group);
      continue;
    }
    if (ARROW.test(line)) {
      const body = line.trim().replace(/^[-*+]\s+(?=\S)/, '');
      const parts = body.split(new RegExp(ARROW.source, 'g'));
      // Its words come after the last thing: "A -> B: over HTTPS".
      const last = /^(.+?)\s*:\s+(.+)$/.exec(parts.at(-1)!);
      let label: string | undefined;
      if (last) {
        parts[parts.length - 1] = last[1];
        label = plainWords(last[2]);
      }
      for (let i = 0; i + 2 < parts.length; i += 2) {
        const [a, arrow, b] = [add(parts[i], group), parts[i + 1], add(parts[i + 2], group)];
        const link: FigureLink = { from: a, to: b, ...(/-->|\.\.|-\.-|~/.test(arrow) && arrow !== '<-->' ? { dash: true } : {}) };
        const l = i + 4 >= parts.length ? label : undefined;
        if (l) {
          const v = kind === 'sankey' ? amount(l) : null;
          if (v) {
            link.value = v.v;
            f.unit ??= v.unit || undefined;
          } else link.label = l;
        }
        f.links!.push(link);
      }
      continue;
    }
    const item = /^(\s*)(?:[-*+]|\d+[.)])\s+(.+)$/.exec(line);
    if (item) {
      const deep = item[1].replace(/\t/g, '    ').length;
      const text = item[2].replace(/^\[[ xX]\]\s*/, '');
      if (kind === 'layers' && deep > 0 && stack.length) {
        add(text, names.get(stack[0].id)?.label ?? stack[0].id);
        continue;
      }
      while (stack.length && stack.at(-1)!.deep >= deep) stack.pop();
      const said = /^(.{2,60}?):\s+(.+)$/.exec(plainWords(text));
      const n = nodeFrom(said && kind === 'tree' ? said[1] : text);
      // The same name in two places is two things.
      const id = names.has(n.id) && kind === 'tree' ? `${n.id}~${names.size}` : n.id;
      names.set(id, { ...n, id, ...(said && kind === 'tree' ? { sub: said[2] } : {}) });
      if (stack.length) f.links!.push({ from: stack.at(-1)!.id, to: id });
      stack.push({ deep, id });
      continue;
    }
    const of = /^(.{1,60}?):\s+(.+)$/.exec(plainWords(line));
    if (of) {
      f.groups!.push(of[1].trim());
      for (const m of of[2].split(/\s*[,;]\s*(?![^(]*\))/).filter(Boolean)) add(m, of[1].trim());
      continue;
    }
    add(line.trim(), group);
  }
  f.nodes = [...names.values()];
  if (!f.groups!.length) delete f.groups;
  if (kind === 'steps' || kind === 'cycle') {
    f.items = f.nodes.map((n) => ({ label: n.label, ...(n.sub ? { note: n.sub } : {}) }));
  }
  return f;
}

// ── The block itself ─────────────────────────────────────────────────────────────────────────────────────────────────

const HEAD = /^(kind|title|sub|source|unit|mark|today|axes|scale|corners)\s*:\s*(.*)$/i;

/** A figure block read: the kind from the words after ```figure (or its own `kind:` line), then what it says. */
export function readFigure(source: string, info = ''): FigureSpec | null {
  const lines = source.replace(/\r/g, '').split('\n');
  const head: Record<string, string> = {};
  let i = 0;
  for (; i < lines.length; i++) {
    const m = HEAD.exec(lines[i].trim());
    if (m) head[m[1].toLowerCase()] = m[2].trim();
    else if (lines[i].trim()) break;
  }
  const said = (info.trim().split(/\s+/)[0] || head.kind || '').toLowerCase();
  const named = FIGURE_KINDS.find((k) => k.name.toLowerCase() === (head.kind ?? info.trim()).toLowerCase())?.id;
  const kind = isFigureKind(said) ? said : named;
  if (!kind) return null;
  const rest = lines.slice(i);
  const g = rest.findIndex((_, k) => gridAt(rest, k));
  const f = g >= 0 ? fromGrid(kind, gridAt(rest, g)!.grid) : fromLines(kind, rest);
  if (g > 0 && kind === 'network') {
    // A table of what talks to what, under lines that say what stands where.
    const zones = fromLines(kind, rest.slice(0, g));
    if (zones.groups) {
      f.groups = zones.groups;
      f.nodes = [...(zones.nodes ?? []), ...(f.nodes ?? []).filter((n) => !zones.nodes!.some((z) => z.id === n.id))];
    }
  }
  if (head.title) f.title = head.title;
  if (head.sub) f.sub = head.sub;
  if (head.source) f.source = head.source;
  if (head.unit) f.unit = head.unit;
  if (head.mark) f.mark = head.mark.split(/\s*[,;]\s*/).filter(Boolean);
  if (head.scale && Number(head.scale)) f.scale = Number(head.scale);
  if (head.today) {
    if (/^(?:no|none|off)$/i.test(head.today)) delete f.today;
    else f.today = whenIs(head.today)?.from ?? f.today;
  }
  if (head.axes) {
    const a = head.axes.split(/\s*[,;]\s*/);
    if (a.length === 4) f.axes = a as FigureSpec['axes'];
  }
  if (head.corners) f.groups = head.corners.split(/\s*[,;]\s*/);
  return f;
}

const cell = (s: string | undefined) => (s ?? '').replace(/\s*\n\s*/g, ' ').replace(/(?<!\\)\|/g, '\\|');
const table = (head: string[], rows: (string | undefined)[][]) => {
  const keep = head.map((_, i) => rows.some((r) => r[i]) || i === 0);
  const line = (r: (string | undefined)[]) => `| ${r.filter((_, i) => keep[i]).map(cell).join(' | ')} |`;
  return [line(head), line(head.map(() => '---')), ...rows.map(line)].join('\n');
};
const iso = (d: number | undefined) => (d === undefined ? '' : isoDay(d));

/** A figure written out as its block. What it reads back as draws the same. */
export function writeFigure(f: FigureSpec): string {
  const head = [f.title ? `title: ${f.title}` : '', f.sub ? `sub: ${f.sub}` : '', f.unit && !['gantt', 'timeline'].includes(f.kind) ? `unit: ${f.unit}` : '', f.mark?.length ? `mark: ${f.mark.join(', ')}` : '', f.kind === 'quadrant' && f.axes && !/^low /i.test(f.axes[0]) ? `axes: ${f.axes.join(', ')}` : '', f.kind === 'quadrant' && f.groups?.length === 4 ? `corners: ${f.groups.join(', ')}` : '', f.scale && f.kind === 'risks' ? `scale: ${f.scale}` : '', f.kind === 'gantt' && f.today !== undefined && f.today !== Math.floor(Date.now() / DAY) ? `today: ${iso(f.today)}` : '', f.axes && f.kind === 'quadrant' ? `axes: ${f.axes.join(', ')}` : '', f.kind === 'quadrant' && f.groups ? `corners: ${f.groups.join(', ')}` : '', f.source ? `source: ${f.source}` : ''].filter(Boolean);
  const say = (n: FigureNode) => `${n.label}${n.sub ? ` (${n.sub})` : ''}`;
  const names = new Map((f.nodes ?? []).map((n) => [n.id, n]));
  let body = '';
  switch (f.kind) {
    case 'gantt':
      body = table(['Work', 'Start', 'End', 'Who', 'Part', 'Done'], (f.items ?? []).map((i) => [i.label, f.unit ? i.when : iso(i.start), f.unit ? '' : iso(i.end), i.who, i.group, i.done !== undefined ? `${Math.round(i.done * 100)}%` : '']));
      break;
    case 'timeline':
      body = table(['When', 'What', 'Notes'], (f.items ?? []).map((i) => [i.when ?? iso(i.start), i.label, i.note]));
      break;
    case 'risks':
      body = table(['Risk', 'Likelihood', 'Impact', 'Response'], (f.items ?? []).map((i) => [i.label, String(i.x ?? ''), String(i.y ?? ''), i.note]));
      break;
    case 'raci': case 'compare':
      body = table([f.kind === 'raci' ? 'Work' : 'What', ...(f.columns ?? [])], (f.cells ?? []).map((r) => [r.label, ...r.cells]));
      break;
    case 'decision':
      body = table(['What matters', 'Weight', ...(f.columns ?? [])], (f.cells ?? []).map((r) => [r.label, r.weight === undefined ? '' : r.weight <= 1 ? `${Math.round(r.weight * 100)}%` : String(r.weight), ...r.cells]));
      break;
    case 'scorecard':
      body = table(['Measure', f.columns?.[0] ?? 'Now', f.columns?.[1] ?? 'Target', 'Status', 'Notes'], (f.items ?? []).map((i) => [i.label, i.value, i.when, i.state === 'bad' ? 'Off track' : i.state === 'warn' ? 'At risk' : i.state ? 'On track' : '', i.note]));
      break;
    case 'numbers':
      body = table(['Number', 'What it is', 'Notes'], (f.items ?? []).map((i) => [i.value, i.label, i.note]));
      break;
    case 'board': case 'roadmap':
      body = table(['What', f.kind === 'board' ? 'Status' : 'When', 'Who', 'Part', 'Notes'], (f.items ?? []).map((i) => [i.label, i.when ?? i.value, i.who, i.group, i.note]));
      break;
    case 'steps': case 'cycle':
      body = f.items?.length ? table(['Step', 'Notes'], f.items.map((i) => [i.label, i.note])) : (f.nodes ?? []).map((n) => `- ${say(n)}`).join('\n');
      break;
    case 'quadrant':
      body = table(['What', (f.axes?.[1] ?? 'Across').replace(/^high /i, ''), (f.axes?.[3] ?? 'Up').replace(/^high /i, '')], (f.items ?? []).map((i) => [i.label, String(Math.round((i.x ?? 0) * 100) / 10), String(Math.round((i.y ?? 0) * 100) / 10)]));
      break;
    case 'rack':
      body = table(['Unit', 'Device', 'Type', 'Notes'], (f.items ?? []).map((i) => [`${i.x}${(i.y ?? 1) > 1 ? `-${i.x! + i.y! - 1}` : ''}`, i.label, i.group, i.note]));
      break;
    case 'tree': {
      const kids = (id: string) => (f.links ?? []).filter((l) => l.from === id).map((l) => l.to);
      const under = new Set((f.links ?? []).map((l) => l.to));
      const out: string[] = [];
      const walk = (id: string, deep: number) => {
        const n = names.get(id);
        if (!n || out.length > 400) return;
        out.push(`${'  '.repeat(deep)}- ${say(n)}`);
        for (const k of kids(id)) walk(k, deep + 1);
      };
      for (const n of f.nodes ?? []) if (!under.has(n.id)) walk(n.id, 0);
      body = out.join('\n');
      break;
    }
    case 'flow': case 'network': case 'sequence': case 'lanes': case 'sankey': case 'layers': {
      const zones = (f.groups ?? [...new Set((f.nodes ?? []).map((n) => n.group).filter((g): g is string => !!g))]).map((g) => `${g}: ${(f.nodes ?? []).filter((n) => n.group === g).map(say).join(', ')}`);
      const joins = (f.links ?? []).map((l) => `${names.get(l.from)?.label ?? l.from} ${l.dash ? '-->' : '->'} ${names.get(l.to)?.label ?? l.to}${l.value !== undefined ? `: ${l.value}` : l.label ? `: ${l.label}` : ''}`);
      const alone = zones.length ? [] : (f.nodes ?? []).filter((n) => n.sub || !(f.links ?? []).some((l) => l.from === n.id || l.to === n.id)).map(say);
      body = [...zones, ...alone, ...(zones.length || alone.length ? [''] : []), ...joins].join('\n').trim();
      break;
    }
    default:
      body = table([f.columns?.length === 1 ? f.columns[0] : f.rows?.every((r) => isTimeLabel(r.label)) ? 'When' : 'What', ...(f.series?.length ? f.series : (f.rows?.[0]?.values ?? [0]).map((_, i) => (i ? `Amount ${i + 1}` : 'Amount')))], (f.rows ?? []).map((r) => [r.label, ...r.values.map((v, i) => r.said?.[i] || (v === null ? '' : String(v)))]));
  }
  return `\`\`\`${FIGURE_LANG} ${f.kind}\n${head.length ? `${head.join('\n')}\n\n` : ''}${body}\n\`\`\``;
}
