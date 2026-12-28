// SPDX-License-Identifier: AGPL-3.0-or-later
// A Markdown table as something to work on by hand (9.0): its cells, rows and columns moved, sorted, totalled, coloured
// and written back. A table in a note stays a plain Markdown table. What Markdown has no mark for, how wide each column
// is and which ones are added up, is kept in one hidden line right above it, <!-- table: widths 30 50 20; total 3 -->,
// and the totals themselves are a real last row, so any app that opens the file shows them. docs/FORMAT.md says it for
// people. Pure: the note, the page as read, print, Word and sharing all ask here.

import { readDay } from './days';
import { plainText } from './plain-text';
import { barsOf, splitRow } from './table-row';
import { lookAt, styleLine, type StyledLine } from './text-style';

export type ColumnAlign = '' | 'left' | 'center' | 'right';
export const TOTALS = [
  { id: 'total', name: 'Total' },
  { id: 'average', name: 'Average' },
  { id: 'count', name: 'Count' },
  { id: 'smallest', name: 'Smallest' },
  { id: 'largest', name: 'Largest' },
] as const;
export type TotalKind = (typeof TOTALS)[number]['id'];

export interface Grid {
  /** The heading row, then every other row; the totals, when there are any, are the last. Cells as the file has them. */
  rows: string[][];
  align: ColumnAlign[];
  /** Each column's part of a hundred. */
  widths: number[] | null;
  totals: Record<number, TotalKind>;
  /** The table's own id, written under it (" ^id"). */
  id?: string;
}
export interface Spot {
  row: number;
  col: number;
}

const HIDDEN = /^\s{0,3}<!--\s*table:(.*)-->\s*$/;
const RULE_CELL = /^:?-+:?$/;
const ID_LINE = /^\s*\^[A-Za-z0-9][A-Za-z0-9-]{0,63}\s*$/;
export const isTableNote = (line: string): boolean => HIDDEN.test(line);
export const isRule = (line: string): boolean => {
  const cells = splitRow(line);
  return line.includes('-') && cells.length > 0 && cells.every((c) => RULE_CELL.test(c));
};
export const hasTotals = (g: Grid): boolean => Object.keys(g.totals).length > 0 && g.rows.length > 1;
/** One past the last row that holds a thing (the totals are not one). */
export const lastRow = (g: Grid): number => g.rows.length - (hasTotals(g) ? 1 : 0);

/** What the hidden line above a table says of it. */
export function readTableNote(line: string): Pick<Grid, 'widths' | 'totals'> | null {
  const m = HIDDEN.exec(line);
  if (!m) return null;
  const out: Pick<Grid, 'widths' | 'totals'> = { widths: null, totals: {} };
  for (const part of m[1].split(';')) {
    const [name, ...rest] = part.trim().toLowerCase().split(/\s+/);
    const nums = rest.map(Number).filter((n) => Number.isFinite(n) && n > 0);
    if (name === 'widths' && nums.length) out.widths = nums;
    else if (TOTALS.some((t) => t.id === name)) for (const n of nums) out.totals[n - 1] = name as TotalKind;
  }
  return out;
}

/** A table's lines (the hidden line above them, if there is one, first). Null when they aren't a table. */
export function readGrid(source: string): Grid | null {
  const lines = source.split('\n').filter((l) => l.trim());
  const note = lines[0] === undefined ? null : readTableNote(lines[0]);
  if (note) lines.shift();
  if (lines.length < 2 || !isRule(lines[1])) return null;
  const id = lines.length > 2 && ID_LINE.test(lines.at(-1)!) ? lines.pop()!.trim() : undefined;
  const rule = splitRow(lines[1]);
  const rows = [lines[0], ...lines.slice(2)].map(splitRow);
  const cols = Math.max(rule.length, rows[0].length);
  // A row with fewer cells than the heading has empty ones; the cells past the heading's last are not part of a table.
  for (const r of rows) {
    while (r.length < cols) r.push('');
    r.length = cols;
  }
  const align = Array.from({ length: cols }, (_, c): ColumnAlign => (/^:-+:$/.test(rule[c]) ? 'center' : /^-+:$/.test(rule[c]) ? 'right' : /^:-+$/.test(rule[c]) ? 'left' : ''));
  const totals = Object.fromEntries(Object.entries(note?.totals ?? {}).filter(([c]) => Number(c) < cols));
  return { rows, align, widths: note?.widths?.length === cols ? note.widths : null, totals, ...(id ? { id } : {}) };
}

/** The table as lines of a note: its bars in line where the words are short enough for that to help. */
export function writeGrid(g: Grid): string {
  const cols = g.align.length;
  const wide = Array.from({ length: cols }, (_, c) => {
    const most = Math.max(3, ...g.rows.map((r) => (r[c] ?? '').length));
    return most > 48 ? 3 : most;
  });
  const line = (cells: string[]) => `| ${cells.map((c, i) => c.padEnd(wide[i])).join(' | ')} |`;
  const rule = g.align.map((a, c) => {
    const [l, r] = [a === 'left' || a === 'center' ? ':' : '', a === 'right' || a === 'center' ? ':' : ''];
    return l + '-'.repeat(Math.max(3, wide[c] - l.length - r.length)) + r;
  });
  const note = tableNote({ widths: g.widths, totals: hasTotals(g) ? g.totals : {} });
  const [head, ...rest] = g.rows.map((r) => line(Array.from({ length: cols }, (_, c) => r[c] ?? '')));
  return [...(note ? [note] : []), head, `| ${rule.join(' | ')} |`, ...rest, ...(g.id ? [` ${g.id}`] : [])].join('\n');
}

/** The hidden line that says this of a table; nothing when there is nothing to say. */
export function tableNote(g: Pick<Grid, 'widths' | 'totals'>): string {
  const says: string[] = [];
  if (g.widths) says.push(`widths ${g.widths.map((w) => Math.round(w * 10) / 10).join(' ')}`);
  for (const t of TOTALS) {
    const on = Object.keys(g.totals).map(Number).filter((c) => g.totals[c] === t.id).sort((a, b) => a - b);
    if (on.length) says.push(`${t.id} ${on.map((c) => c + 1).join(' ')}`);
  }
  return says.length ? `<!-- table: ${says.join('; ')} -->` : '';
}

/** Where a cell's words stand in the table's lines; null when the row was written without that cell. */
export function cellPlace(source: string, row: number, col: number): { from: number; to: number } | null {
  let at = 0;
  let n = -1;
  for (const line of source.split('\n')) {
    const skip = !line.trim() || (n < 0 && isTableNote(line));
    if (!skip) {
      n++;
      // The rule is the second line, and no row of the table.
      if (n === (row === 0 ? 0 : row + 1)) {
        const lead = /^\s*/.exec(line)![0].length;
        const bars = barsOf(line);
        const cuts = bars[0] === lead ? bars : [lead - 1, ...bars];
        if (!/\|\s*$/.test(line) || cuts.at(-1)! < line.trimEnd().length - 1) cuts.push(line.length);
        if (col + 1 >= cuts.length) return null;
        let [from, to] = [cuts[col] + 1, cuts[col + 1]];
        if (!line.slice(from, to).trim()) from = to = Math.min(from + 1, to);
        else {
          while (/\s/.test(line[from])) from++;
          while (/\s/.test(line[to - 1])) to--;
        }
        return { from: at + from, to: at + to };
      }
    }
    at += line.length + 1;
  }
  return null;
}

/** A cell's words as they are typed: its breaks as new lines, its bars as bars. */
export const cellWords = (cell: string): string => cell.replace(/\\\|/g, '|').replace(/\s*<br\s*\/?>\s*/gi, '\n');
/** And as the file holds them: one line, no bar that would end the cell. */
export const wordsCell = (words: string): string =>
  words
    .split('\n')
    .map((l) => l.trim())
    .join('<br>')
    .replace(/^(?:<br>)+|(?:<br>)+$/g, '')
    .replace(/\\?\|/g, '\\|')
    .trim();

// ── What a cell holds ──

const TICK = /^\[([ xX])\](?=\s|$)\s*/;
export interface CellParts {
  /** A tick-box opens it. */
  tick: boolean | null;
  /** The colour of the whole cell. */
  shade?: string;
  /** Its words, without the tick-box or the cell's colour. */
  words: string;
}
export function cellParts(cell: string): CellParts {
  const m = TICK.exec(cell);
  const rest = m ? cell.slice(m[0].length) : cell;
  // An empty coloured cell is only its tag.
  const bare = /^<span style="background:([^"<>;]+)"><\/span>$/i.exec(rest);
  if (bare) return { tick: m ? m[1] !== ' ' : null, shade: bare[1].toLowerCase(), words: '' };
  const shade = lookAt(rest, 0).shade;
  return { tick: m ? m[1] !== ' ' : null, ...(shade ? { shade } : {}), words: shade ? styled(rest, { shade: undefined }).text : rest };
}
const styled = (s: string, look: Parameters<typeof styleLine>[3]): StyledLine => styleLine(s, 0, s.length, look);
export function shadeCell(cell: string, hex: string | undefined): string {
  const { tick, words } = cellParts(cell);
  const lead = tick === null ? '' : `[${tick ? 'x' : ' '}]`;
  const said = !hex ? words : words ? styled(words, { shade: hex }).text : `<span style="background:${hex}"></span>`;
  return lead && said ? `${lead} ${said}` : lead || said;
}
export const tickCell = (cell: string): string => cell.replace(TICK, (all, on: string) => all.replace(`[${on}]`, on === ' ' ? '[x]' : '[ ]'));
/** A tick-box put in front of a cell's words, or taken away. */
export const tickBox = (cell: string, on = !TICK.test(cell)): string => (on ? (TICK.test(cell) ? cell : `[ ] ${cell}`.trim()) : cell.replace(TICK, ''));

// ── Amounts, days and order ──

interface Amount {
  n: number;
  before: string;
  after: string;
  places: number;
}
const AMOUNT = /^\(?([-+−])?\s*((?:[A-Z]{1,3})?[$€£¥]|(?:AUD|NZD|USD|EUR|GBP)\s)?\s*([-−])?(\d{1,3}(?:,\d{3})+|\d+)?(\.\d+)?\s*(%|[a-zA-Z²³°]{1,6})?\)?$/;
/** An amount a cell says by itself: $1,250.00, 12%, 3.5 h, (40). */
export function amountOf(cell: string): Amount | null {
  const s = plainText(cellWords(cellParts(cell).words)).trim();
  const m = /\d/.test(s) ? AMOUNT.exec(s) : null;
  if (!m || (!m[4] && !m[5])) return null;
  const size = Number(`${(m[4] ?? '0').replace(/,/g, '')}${m[5] ?? ''}`);
  const under = !!m[1]?.match(/[-−]/) || !!m[3] || /^\(.*\)$/.test(s);
  return { n: under ? -size : size, before: (m[2] ?? '').replace(/\s+$/, ' '), after: m[6] ? (m[6] === '%' ? '%' : ` ${m[6]}`) : '', places: m[5] ? m[5].length - 1 : 0 };
}
const sayAmount = (n: number, like: Amount[], places: number): string => {
  const same = <K extends 'before' | 'after'>(k: K) => (like.every((a) => !a[k] || a[k] === like.find((b) => b[k])![k]) ? (like.find((a) => a[k])?.[k] ?? '') : '');
  const size = Math.abs(n).toLocaleString('en-AU', { minimumFractionDigits: places, maximumFractionDigits: places });
  return `${n < 0 ? '-' : ''}${same('before')}${size}${same('after')}`;
};

/** What the totals row says under a column. */
export function totalOf(g: Grid, col: number, kind: TotalKind): string {
  const cells = g.rows.slice(1, lastRow(g)).map((r) => r[col] ?? '');
  if (kind === 'count') {
    const ticks = cells.map((c) => cellParts(c).tick).filter((t) => t !== null);
    return ticks.length ? `${ticks.filter(Boolean).length} of ${ticks.length}` : String(cells.filter((c) => plainText(c).trim()).length);
  }
  const all = cells.map(amountOf).filter((a): a is Amount => !!a);
  if (!all.length) return '';
  const nums = all.map((a) => a.n);
  const places = Math.max(...all.map((a) => a.places));
  const sum = nums.reduce((a, b) => a + b, 0);
  if (kind === 'average') return sayAmount(sum / nums.length, all, Math.max(places, Number.isInteger(sum / nums.length) ? 0 : Math.min(2, places + 1)));
  return sayAmount(kind === 'total' ? sum : kind === 'smallest' ? Math.min(...nums) : Math.max(...nums), all, places);
}

/** The totals row as it should now be: only the cells that say a total are touched. */
export function recount(g: Grid): Grid {
  if (!hasTotals(g)) return g;
  const last = [...g.rows.at(-1)!];
  let changed = false;
  for (const [c, kind] of Object.entries(g.totals)) {
    const col = Number(c);
    const { shade, words } = cellParts(last[col] ?? '');
    const bold = /^\*\*[\s\S]*\*\*$/.test(words) || !words;
    const said = totalOf(g, col, kind);
    const next = shadeCell(said && bold ? `**${said}**` : said, shade);
    if (next !== last[col]) (last[col] = next), (changed = true);
  }
  return changed ? { ...g, rows: [...g.rows.slice(0, -1), last] } : g;
}

/** A total under a column, of one kind or none. The first adds the row that holds them; the last takes it away. */
export function setTotal(g: Grid, col: number, kind: TotalKind | null): Grid {
  const had = hasTotals(g);
  const totals = { ...g.totals };
  if (kind) totals[col] = kind;
  else delete totals[col];
  const rows = g.rows.map((r) => [...r]);
  if (!Object.keys(totals).length) return { ...g, totals, rows: had ? rows.slice(0, -1) : rows };
  if (!had) {
    const blank = g.align.map(() => '');
    // It says what it is, in the first column that has no total of its own.
    if (kind && col !== 0) blank[0] = `**${TOTALS.find((t) => t.id === kind)!.name}**`;
    rows.push(blank);
  } else if (!kind) rows.at(-1)![col] = '';
  return recount({ ...g, rows, totals });
}

const kinds = new Intl.Collator('en-AU', { numeric: true, sensitivity: 'base' });
const ISO = /^\d{4}-\d{2}-\d{2}/;
export const dayOf = (s: string): number | null => (/\d/.test(s) && (ISO.test(s) || /^(?:[a-z]{3,9},?\s+)?\d{1,2}(?:[/.-]\d{1,2}|(?:st|nd|rd|th)?\s+[a-z]{3,9})|^[a-z]{3,9}\s+\d{1,2}\b/i.test(s)) ? (readDay(s)?.getTime() ?? null) : null);
/** Which way a column's cells go: amounts by size, days by date, words by letter; empty cells last either way. */
export function orderOf(cells: readonly string[], down = false): number[] {
  const words = cells.map((c) => plainText(cellWords(cellParts(c).words)).trim());
  const ticks = cells.map((c) => cellParts(c).tick);
  const filled = words.filter(Boolean);
  const most = (read: (s: string, i: number) => number | null): (number | null)[] | null => {
    const got = words.map(read);
    return filled.length && got.filter((x) => x !== null).length >= filled.length * 0.6 ? got : null;
  };
  const nums = most((_w, i) => amountOf(cells[i])?.n ?? null) ?? most((w) => (w ? dayOf(w) : null)) ?? (ticks.some((t) => t !== null) ? ticks.map((t) => (t === null ? null : Number(t))) : null);
  return cells.map((_, i) => i).sort((a, b) => {
    const [ea, eb] = nums ? [nums[a] === null, nums[b] === null] : [!words[a], !words[b]];
    if (ea !== eb) return ea ? 1 : -1;
    const by = nums && !ea ? nums[a]! - nums[b]! || kinds.compare(words[a], words[b]) : kinds.compare(words[a], words[b]);
    return (down ? -by : by) || a - b;
  });
}
/** The rows in the order of one column. */
export function sortRows(g: Grid, col: number, down = false): Grid {
  const body = g.rows.slice(1, lastRow(g));
  return { ...g, rows: [g.rows[0], ...orderOf(body.map((r) => r[col] ?? ''), down).map((i) => body[i]), ...g.rows.slice(lastRow(g))] };
}

// ── Rows and columns ──

const placed = <T>(list: readonly T[], from: number, to: number): T[] => {
  const out = [...list];
  out.splice(to, 0, ...out.splice(from, 1));
  return out;
};
/** Where a column stands once the columns are moved about. */
const moved = (totals: Grid['totals'], at: (c: number) => number | null): Grid['totals'] =>
  Object.fromEntries(Object.entries(totals).flatMap(([c, k]) => (at(Number(c)) === null ? [] : [[at(Number(c)), k]])));

export function addRow(g: Grid, at: number, row?: string[]): Grid {
  const to = Math.min(Math.max(1, at), lastRow(g));
  return recount({ ...g, rows: g.rows.toSpliced(to, 0, row ? [...row] : g.align.map(() => '')) });
}
export function dropRows(g: Grid, from: number, to = from): Grid {
  const first = Math.max(1, from);
  const last = Math.min(to, lastRow(g) - 1);
  return last < first ? g : recount({ ...g, rows: g.rows.toSpliced(first, last - first + 1) });
}
export function moveRow(g: Grid, from: number, to: number): Grid {
  if (from < 1 || from >= lastRow(g)) return g;
  return { ...g, rows: placed(g.rows, from, Math.min(Math.max(1, to), lastRow(g) - 1)) };
}
/** Every column's part of the width again, when one comes or goes. */
const evened = (w: number[]): number[] => {
  const all = w.reduce((a, b) => a + b, 0);
  return w.map((x) => Math.round((x / all) * 1000) / 10);
};
export function addColumn(g: Grid, at: number): Grid {
  const to = Math.min(Math.max(0, at), g.align.length);
  return {
    ...g,
    rows: g.rows.map((r) => r.toSpliced(to, 0, '')),
    align: g.align.toSpliced(to, 0, ''),
    widths: g.widths && evened(g.widths.toSpliced(to, 0, 100 / (g.align.length + 1))),
    totals: moved(g.totals, (c) => (c >= to ? c + 1 : c)),
  };
}
export function dropColumn(g: Grid, col: number): Grid {
  if (g.align.length < 2) return g;
  const totals = moved(g.totals, (c) => (c === col ? null : c > col ? c - 1 : c));
  const rows = g.rows.map((r) => r.toSpliced(col, 1));
  const next = { ...g, rows, align: g.align.toSpliced(col, 1), widths: g.widths && evened(g.widths.toSpliced(col, 1)), totals };
  // The last total went with its column: so does the row that held it.
  return hasTotals(g) && !Object.keys(totals).length ? { ...next, rows: rows.slice(0, -1) } : next;
}
export function moveColumn(g: Grid, from: number, to: number): Grid {
  const at = placed(g.align.map((_, i) => i), from, Math.min(Math.max(0, to), g.align.length - 1));
  return { ...g, rows: g.rows.map((r) => at.map((c) => r[c] ?? '')), align: at.map((c) => g.align[c]), widths: g.widths && at.map((c) => g.widths![c]), totals: moved(g.totals, (c) => at.indexOf(c)) };
}
export const alignColumn = (g: Grid, col: number, align: ColumnAlign): Grid => ({ ...g, align: g.align.map((a, c) => (c === col ? align : a)) });

/** Cells changed, each by its place, then the totals. */
export function setCells(g: Grid, change: (cell: string, row: number, col: number) => string, from: Spot = { row: 0, col: 0 }, to: Spot = { row: g.rows.length - 1, col: g.align.length - 1 }): Grid {
  return recount({ ...g, rows: g.rows.map((r, row) => (row < from.row || row > to.row ? r : r.map((c, col) => (col < from.col || col > to.col ? c : change(c, row, col))))) });
}
/** Cells put in from one place on, as a spreadsheet does: the table grows to hold them. */
export function putCells(g: Grid, at: Spot, cells: readonly (readonly string[])[]): Grid {
  let out = g;
  while (out.align.length < at.col + Math.max(0, ...cells.map((r) => r.length))) out = addColumn(out, out.align.length);
  while (lastRow(out) < at.row + cells.length) out = addRow(out, lastRow(out));
  return setCells(out, (c, row, col) => cells[row - at.row]?.[col - at.col] ?? c, at, { row: at.row + cells.length - 1, col: out.align.length - 1 });
}

/** Rows copied from a spreadsheet as plain words, a tab between cells; null when they are not that. */
export function tabbedCells(text: string): string[][] | null {
  const s = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '');
  if (!s.includes('\t')) return null;
  // A cell with a new line in it comes in quotes, its own quotes doubled.
  const rows: string[][] = [[]];
  for (let i = 0; i <= s.length; ) {
    let cell = '';
    const quoted = s[i] === '"' && /^"(?:[^"]|"")*"(?=\t|\n|$)/.exec(s.slice(i));
    if (quoted) {
      cell = quoted[0].slice(1, -1).replace(/""/g, '"');
      i += quoted[0].length;
    } else {
      const end = /[\t\n]/.exec(s.slice(i));
      cell = s.slice(i, end ? i + end.index : undefined);
      i += cell.length;
    }
    rows.at(-1)!.push(wordsCell(cell));
    if (s[i] === '\n') rows.push([]);
    i++;
  }
  return rows.length === 1 && rows[0].length < 2 ? null : rows;
}
/** The cells from one place to another, as plain words a spreadsheet takes. */
export const cellsTabbed = (g: Grid, from: Spot, to: Spot): string =>
  g.rows
    .slice(from.row, to.row + 1)
    .map((r) => r.slice(from.col, to.col + 1).map((c) => {
      const { tick, words } = cellParts(c);
      const said = cellWords(words).split('\n').map(plainText).join('\n') || (tick === null ? '' : tick ? 'Yes' : 'No');
      return /[\t\n"]/.test(said) ? `"${said.replace(/"/g, '""')}"` : said;
    }).join('\t'))
    .join('\n');

/** A new table from cells: the first row its heading. */
export function gridOf(cells: readonly (readonly string[])[]): Grid {
  const cols = Math.max(1, ...cells.map((r) => r.length));
  const rows = cells.map((r) => Array.from({ length: cols }, (_, c) => r[c] ?? ''));
  // A column of amounts lines up on the right, as a spreadsheet has it.
  const amounts = Array.from({ length: cols }, (_, c) => {
    const under = rows.slice(1).map((r) => r[c]).filter(Boolean);
    return under.length > 0 && under.every((x) => amountOf(x));
  });
  return { rows: rows.length ? rows : [Array.from({ length: cols }, () => '')], align: amounts.map((a) => (a ? 'right' : '')), widths: null, totals: {} };
}
