// SPDX-License-Identifier: AGPL-3.0-or-later
// A table asked for some of its rows: by words, by a column's values, by the least and the most of it, and in an order to
// look at. It only ever says which rows to show: nothing here changes a table. Pure: no window, no files.

import { plainText } from './plain-text';
import { amountOf, cellParts, cellWords, dayOf, orderOf, totalOf } from './table-edit';

export interface ColumnAsk {
  /** The values wanted, as `keyOf` has them; none is every one. */
  values: string[];
  /** As typed. What can't be read as a number or a day asks nothing. */
  least: string;
  most: string;
}
export interface Asks {
  words: string;
  columns: Record<number, ColumnAsk>;
  order: { col: number; down: boolean } | null;
}
export const NO_ASKS: Asks = { words: '', columns: {}, order: null };
export const NO_COLUMN: ColumnAsk = { values: [], least: '', most: '' };

export type ColumnKind = 'number' | 'day' | 'words';
/** The rows of a table, read once: what each cell says, ready to be looked through. */
export interface AskRows {
  cells: readonly (readonly string[])[];
  said: string[][];
  low: string[][];
  kinds: ColumnKind[];
}

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();
export function readRows(cells: readonly (readonly string[])[], cols: number): AskRows {
  const said = cells.map((r) =>
    Array.from({ length: cols }, (_, c) => {
      const { tick, words } = cellParts(r[c] ?? '');
      const text = plainText(cellWords(words)).replace(/\s+/g, ' ').trim();
      return text || (tick === null ? '' : tick ? 'Ticked' : 'Not ticked');
    }),
  );
  const kinds = Array.from({ length: cols }, (_, c): ColumnKind => {
    const filled = cells.map((r, i) => ({ cell: r[c] ?? '', said: said[i][c] })).filter((x) => x.said);
    const most = (n: number) => filled.length > 0 && n >= filled.length * 0.6;
    if (most(filled.filter((x) => amountOf(x.cell)).length)) return 'number';
    return most(filled.filter((x) => dayOf(x.said) !== null).length) ? 'day' : 'words';
  });
  return { cells, said, low: said.map((r) => r.map(plain)), kinds };
}

const sizeOf = (rows: AskRows, row: number, col: number): number | null => (rows.kinds[col] === 'number' ? (amountOf(rows.cells[row][col] ?? '')?.n ?? null) : dayOf(rows.said[row][col]));
/** What was typed as a least or a most, as a size to hold a cell against; null when it says neither a number nor a day. */
export const boundOf = (kind: ColumnKind, typed: string): number | null => (!typed.trim() || kind === 'words' ? null : kind === 'number' ? (amountOf(typed.trim())?.n ?? null) : dayOf(typed.trim()));

/** Every different thing a column says, in its own order, and how many rows say it. '' is an empty cell, last. */
export function valuesOf(rows: AskRows, col: number): { key: string; said: string; count: number }[] {
  const found = new Map<string, { key: string; said: string; count: number }>();
  for (const row of orderOf(rows.cells.map((r) => r[col] ?? ''))) {
    const key = rows.low[row][col];
    const had = found.get(key);
    if (had) had.count++;
    else found.set(key, { key, said: rows.said[row][col], count: 1 });
  }
  const none = found.get('');
  if (none) found.delete('');
  return [...found.values(), ...(none ? [none] : [])];
}

const asksOf = (kind: ColumnKind, c: ColumnAsk | undefined): c is ColumnAsk => !!c && (c.values.length > 0 || boundOf(kind, c.least) !== null || boundOf(kind, c.most) !== null);
export const columnAsks = (rows: AskRows, asks: Asks, col: number): boolean => asksOf(rows.kinds[col], asks.columns[col]);
/** Whether any row may be put away, and not only the order changed. */
export const asksRows = (rows: AskRows, asks: Asks): boolean => !!asks.words.trim() || rows.kinds.some((_, c) => columnAsks(rows, asks, c));

/** The rows to show, in the order to show them, from 0. `kept` stay whatever is asked: a row being written in never goes
 *  from under the caret. */
export function answer(rows: AskRows, asks: Asks, kept: ReadonlySet<number> = new Set()): number[] {
  const words = plain(asks.words).split(/\s+/).filter(Boolean);
  const cols = rows.kinds.map((kind, col) => ({ kind, col, ask: asks.columns[col] })).filter((c) => asksOf(c.kind, c.ask));
  const wants = cols.map(({ kind, col, ask }) => ({ col, values: ask.values.length ? new Set(ask.values) : null, least: boundOf(kind, ask.least), most: boundOf(kind, ask.most) }));
  const fits = (row: number): boolean => {
    if (!words.every((w) => rows.low[row].some((cell) => cell.includes(w)))) return false;
    return wants.every(({ col, values, least, most }) => {
      if (values && !values.has(rows.low[row][col])) return false;
      if (least === null && most === null) return true;
      const size = sizeOf(rows, row, col);
      return size !== null && (least === null || size >= least) && (most === null || size <= most);
    });
  };
  const all = asks.order ? orderOf(rows.cells.map((r) => r[asks.order!.col] ?? ''), asks.order.down) : rows.cells.map((_, i) => i);
  return all.filter((row) => kept.has(row) || fits(row));
}

/** The columns worth adding up: the ones the table adds up itself, or else its money, or else its amounts. A year, a
 *  number that names something and a share of a hundred are not added up. */
export function sumColumns(rows: AskRows, head: readonly string[], totals: readonly number[] = []): number[] {
  if (totals.length) return totals.filter((c) => rows.kinds[c] === 'number');
  const amounts = rows.kinds.flatMap((kind, col) => {
    if (kind !== 'number' || /^(?:#|no\.?|nr|id|year|age|phone|mobile|postcode|zip|rating|score|rank|room|week|page|version)\b|number|%/i.test(plainText(head[col] ?? '').trim())) return [];
    const all = rows.cells.map((r) => amountOf(r[col] ?? '')).filter((a) => a !== null);
    if (all.some((a) => a.after === '%') || all.every((a) => !a.before && !a.after && Number.isInteger(a.n) && a.n >= 1900 && a.n <= 2100)) return [];
    return [{ col, money: all.some((a) => a.before) }];
  });
  const money = amounts.filter((a) => a.money);
  return (money.length ? money : amounts).map((a) => a.col);
}
/** "4 of 26 rows, adding up to $3,120". */
export function sayAnswer(rows: AskRows, head: readonly string[], shown: readonly number[], totals: readonly number[] = []): string {
  const all = rows.cells.length;
  const said = `${shown.length === all ? (all === 1 ? 'The one row' : `All ${all} rows`) : `${shown.length} of ${all} rows`}`;
  if (!shown.length) return `${said} fit`.replace(/^0 of/, 'None of the').replace(/ rows fit$/, all === 1 ? ' row fits' : ' rows fit');
  const sums = sumColumns(rows, head, totals).slice(0, 2).flatMap((col) => {
    const sum = totalOf({ rows: [[...head], ...shown.map((r) => [...rows.cells[r]])], align: head.map(() => ''), widths: null, totals: {} }, col, 'total');
    return sum ? [{ sum, name: plainText(cellParts(head[col] ?? '').words).trim() }] : [];
  });
  if (!sums.length) return said;
  return `${said}, adding up to ${sums.length === 1 ? sums[0].sum : sums.map((s) => `${s.sum} (${s.name})`).join(' and ')}`;
}
