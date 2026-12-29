// The tables of a note as they stand in it: each row with the line it is on, and each cell with its place in that line, so
// one number can be changed without touching the rest. Code is left out. Pure.

import { barsOf, rowCells } from '../../table-row';
import { isRule } from '../../table-edit';

export interface CellAt {
  /** As it reads. */
  words: string;
  /** Where its words stand in the line. */
  from: number;
  to: number;
}
export interface RowAt {
  line: number;
  raw: string;
  cells: CellAt[];
}
export interface TableAt {
  /** The heading it stands under. */
  under: string;
  head: string[];
  rows: RowAt[];
}
const LINE = /^\s*\|.*\|\s*$/;
export const TOTALS = /^\W*(?:total|totals|sum|subtotal|average|avg|mean|all up|overall|year to date|ytd|to date)\b/i;

function cellsAt(raw: string): CellAt[] {
  const bars = barsOf(raw);
  return bars.slice(1).map((bar, i) => {
    const whole = raw.slice(bars[i] + 1, bar);
    const from = bars[i] + 1 + (whole.length - whole.trimStart().length);
    return { words: rowCells(`|${whole}|`)[0] ?? '', from, to: Math.max(from, bar - (whole.length - whole.trimEnd().length)) };
  });
}

export function tablesIn(text: string): TableAt[] {
  if (!text.includes('|')) return [];
  const lines = text.split(/\r?\n/);
  const out: TableAt[] = [];
  let under = '';
  let code = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(?:```|~~~)/.test(lines[i])) code = !code;
    if (code) continue;
    const h = /^#{1,6}\s+(.*?)\s*#*$/.exec(lines[i]);
    if (h) under = h[1];
    if (!LINE.test(lines[i]) || !LINE.test(lines[i + 1] ?? '') || !isRule(lines[i + 1])) continue;
    const rows: RowAt[] = [];
    let k = i + 2;
    for (; k < lines.length && LINE.test(lines[k]); k++) rows.push({ line: k, raw: lines[k], cells: cellsAt(lines[k]) });
    out.push({ under, head: rowCells(lines[i]), rows });
    i = k - 1;
  }
  return out;
}
