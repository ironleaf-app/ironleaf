// A project's money as its own table has it: which section, which column is the plan, which is spent, and what that
// leaves. The amounts are read as the table itself reads them, so what this says and what the page shows are the same.

import { column, readTable, setTableCells, tableRowLines, type Table } from './layouts';
import type { Project } from './project-file';
import { plainText } from './plain-text';
import { amountOf } from './table-edit';

export interface MoneyLine {
  key: string;
  row: number;
  what: string;
  /** What the line is planned to cost, and what has gone on it; null where the table has no amount. */
  plan: number | null;
  spent: number | null;
}
export interface Money {
  heading: string;
  /** The table's own names for its columns. */
  columns: { plan: string; spent: string };
  lines: MoneyLine[];
  /** Lines with something written for an amount that isn't one ("about 3 grand"): in no sum here. */
  unread: string[];
  /** What there is to spend: the planned lines together, or the project's own `budget` when its table only has costs. */
  budget: number | null;
  sign: string;
}
export type MoneyPart = 'plan' | 'spent';

const PLAN = /^(budget(?:ed)?|plan(?:ned)?|allowed|allowance|estimate[ds]?|forecast)\b/i;
const SPENT = /^(spent|actual|paid|spend|used)\b/i;
const COST = /^(costs?|quote[ds]?|price|amount)\b/i;
const LEFT = /^(left|remaining|balance|difference|variance)\b/i;
const TOTAL = /^(total|totals|sum|all up|altogether)\b/i;
const MOST_LINES = 200;

const words = (cell: string) => plainText(cell).replace(/\s+/g, ' ').trim();
const amount = (cell: string | undefined) => (cell ? (amountOf(cell)?.n ?? null) : null);
const isTotal = (row: readonly string[]) => TOTAL.test(words(row[0] ?? ''));

/** The parts of a money table: null when a table isn't about money. */
function parts(t: Table | null): { plan: number; spent: number; left: number } | null {
  if (!t || t.head.length < 2) return null;
  const [plan, left, gone, cost] = [column(t, PLAN), column(t, LEFT), column(t, SPENT), column(t, COST)];
  // Beside a budget, what has been spent; with no budget in the table, what each line costs.
  const spent = plan >= 0 ? (gone >= 0 ? gone : cost) : cost >= 0 ? cost : gone;
  if (plan < 0 && spent < 0) return null;
  const has = (c: number) => c >= 0 && t.rows.some((r) => amount(r[c]) !== null);
  return has(plan) || has(spent) ? { plan, spent, left } : null;
}

const budgetProperty = (props: Record<string, unknown>): number | null => {
  const at = Object.entries(props).find(([k]) => /^budget$/i.test(k))?.[1];
  return typeof at === 'number' ? at : typeof at === 'string' ? amount(at) : null;
};

const sectionOf = (p: Project) =>
  p.extra
    .map((x) => ({ x, t: readTable(x.body) }))
    .filter(({ t }) => parts(t))
    .sort((a, b) => Number(/budget|money|cost|spend/i.test(b.x.heading)) - Number(/budget|money|cost|spend/i.test(a.x.heading)))[0];

export function readMoney(p: Project, props: Record<string, unknown> = {}): Money | null {
  const found = sectionOf(p);
  if (!found?.t) return null;
  const { x, t } = found;
  const at = parts(t)!;
  const seen = new Map<string, number>();
  const lines: MoneyLine[] = [];
  const unread: string[] = [];
  t.rows.slice(0, MOST_LINES).forEach((r, row) => {
    if (isTotal(r)) return;
    const what = words(r[0] ?? '');
    const [plan, spent] = [at.plan >= 0 ? amount(r[at.plan]) : null, at.spent >= 0 ? amount(r[at.spent]) : null];
    if (what && plan === null && spent === null && [at.plan, at.spent].some((c) => c >= 0 && words(r[c] ?? ''))) unread.push(what);
    if (!what || (plan === null && spent === null)) return;
    const base = what.toLowerCase().slice(0, 160).trim();
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    lines.push({ key: n ? `${base}#${n + 1}` : base, row, what, plan, spent });
  });
  if (!lines.length) return null;
  const planned = lines.reduce((n, l) => n + (l.plan ?? 0), 0);
  const sign = /^\s*-?\s*([A-Z]{0,3}[$€£¥])/.exec(t.rows.flat().find((c) => /[$€£¥]/.test(c) && amount(c) !== null) ?? '')?.[1] ?? '$';
  return { heading: x.heading, columns: { plan: at.plan >= 0 ? words(t.head[at.plan]) : '', spent: at.spent >= 0 ? words(t.head[at.spent]) : '' }, lines, unread, budget: at.plan >= 0 ? planned : budgetProperty(props), sign };
}

export const spentOf = (m: Money): number => m.lines.reduce((n, l) => n + (l.spent ?? 0), 0);
/** What is left: null when nothing says how much there is, or the table never says what was spent. */
export const leftOf = (m: Money): number | null => (m.budget === null || !m.columns.spent ? null : m.budget - spentOf(m));

/** An amount in the words of the one it takes the place of: its sign, and its cents only where cents are written. */
export function amountLike(n: number, like: string, sign = '$'): string {
  const was = amountOf(like);
  const places = Number.isInteger(n) ? (was?.places ?? 0) : 2;
  const size = Math.abs(n).toLocaleString('en-AU', { minimumFractionDigits: places, maximumFractionDigits: places });
  return `${n < 0 ? '-' : ''}${was ? was.before : sign}${size}${was?.after ?? ''}`;
}

export interface MoneyChange { key: string; part: MoneyPart; to: number }

/** The section with those amounts written in, and with them what the table works out from them: what is left on that
 *  line, and its totals. A cell that didn't already add up is the person's own and is left as they wrote it. */
export function withAmounts(p: Project, changes: readonly MoneyChange[]): { heading: string; body: string } | null {
  const money = readMoney(p);
  const found = sectionOf(p);
  if (!money || !found?.t) return null;
  const { x, t } = found;
  const at = parts(t)!;
  let body = x.body;
  const rows = t.rows.map((r) => [...r]);
  const put = (row: number, col: number, n: number, like: string) => {
    const said = amountLike(n, like, money.sign);
    const bold = /^\*\*[\s\S]*\*\*$/.test((rows[row][col] ?? '').trim());
    rows[row][col] = bold ? `**${said}**` : said;
    body = setTableCells(body, row, { [col]: rows[row][col] });
  };
  const sum = (col: number, of: string[][]) => of.filter((r) => !isTotal(r)).reduce((n, r) => n + (amount(r[col]) ?? 0), 0);
  const totals = t.rows.flatMap((r, row) => (isTotal(r) ? [at.plan, at.spent, at.left].filter((c) => c >= 0 && amount(r[c]) !== null && Math.abs(amount(r[c])! - sum(c, t.rows)) < 0.005).map((col) => ({ row, col })) : []));
  for (const c of changes) {
    const line = money.lines.find((l) => l.key === c.key);
    const col = c.part === 'plan' ? at.plan : at.spent;
    if (!line || col < 0) continue;
    const was = t.rows[line.row];
    const adds = at.left >= 0 && line.plan !== null && amount(was[at.left]) !== null && Math.abs(amount(was[at.left])! - (line.plan - (line.spent ?? 0))) < 0.005;
    put(line.row, col, c.to, was[col] ?? '');
    if (adds) put(line.row, at.left, (amount(rows[line.row][at.plan]) ?? 0) - (at.spent >= 0 ? (amount(rows[line.row][at.spent]) ?? 0) : 0), was[at.left] ?? '');
  }
  for (const { row, col } of totals) put(row, col, sum(col, rows), t.rows[row][col] ?? '');
  return body === x.body || !tableRowLines(body).length ? null : { heading: x.heading, body };
}
