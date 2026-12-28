// A table's own totals row (shared/table-edit.ts), kept right when a working number in the table changes. Pure.
// Tests: tests/sums.test.mjs.

import { cellPlace, hasTotals, isTableNote, lastRow, readGrid, recount } from './table-edit';
import { numberEdits, withEdits, type Edit, type NumberText, type Sheet } from './sums';

/** The lines of the table round a place: its hidden line above is part of it. */
function tableAround(text: string, at: number): { from: number; to: number } | null {
  const startOf = (p: number) => text.lastIndexOf('\n', p - 1) + 1;
  const endOf = (p: number) => {
    const e = text.indexOf('\n', p);
    return e < 0 ? text.length : e;
  };
  let [from, to] = [startOf(at), endOf(at)];
  if (!text.slice(from, to).includes('|') || to - from > 5000) return null;
  while (from > 0) {
    const prev = startOf(from - 1);
    const line = text.slice(prev, from - 1).replace(/\r$/, '');
    if (line.length > 5000) break;
    if (isTableNote(line)) {
      from = prev;
      break;
    }
    if (!line.includes('|')) break;
    from = prev;
  }
  while (to < text.length) {
    const next = endOf(to + 1);
    if (next - to > 5000 || !text.slice(to + 1, next).includes('|')) break;
    to = next;
  }
  return { from, to };
}

/** What the totals under the tables at these places should now say, where they say something else. */
function recountAt(text: string, places: readonly number[]): Edit[] {
  const out: Edit[] = [];
  const seen = new Set<number>();
  for (const at of places) {
    const span = tableAround(text, at);
    if (!span || seen.has(span.from)) continue;
    seen.add(span.from);
    const source = text.slice(span.from, span.to);
    if (!source.includes('<!--')) continue;
    const g = readGrid(source);
    if (!g || !hasTotals(g)) continue;
    const row = lastRow(g);
    recount(g).rows[row].forEach((insert, col) => {
      const place = insert === g.rows[row][col] ? null : cellPlace(source, row, col);
      if (place) out.push({ from: span.from + place.from, to: span.from + place.to, insert });
    });
  }
  return out.sort((a, b) => a.from - b.from);
}

/** Everything a note's words change by when some of its numbers do: the numbers, then the totals under them. */
export function changesFor(text: string, sheet: Sheet, texts: ReadonlyMap<number, NumberText>): { numbers: Edit[]; totals: Edit[]; text: string } {
  const numbers = numberEdits(text, sheet, texts);
  const next = withEdits(text, numbers);
  let moved = 0;
  const places = numbers.map((e) => {
    const at = e.from + moved;
    moved += e.insert.length - (e.to - e.from);
    return at;
  });
  const totals = recountAt(next, places);
  return { numbers, totals, text: withEdits(next, totals) };
}
