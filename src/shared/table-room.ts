// How wide a table has to be before every column in it can be read. A page with less room than that shows each row as a
// thing with its facts under its name, so a column of whole sentences is never squeezed to a few letters a line.

/** Without a screen to measure on: a letter of body type is about this wide. */
const byLetters = (word: string): number => word.length * 8;

/** One column: its longest word at least, and more for longer lines, up to a comfortable measure. */
function column(cells: readonly string[], head: string, wide: (word: string) => number): number {
  let long = 0;
  let word = 0;
  for (const cell of cells) {
    long = Math.max(long, cell.length);
    for (const w of cell.split(/[\s/]+/)) word = Math.max(word, wide(w));
  }
  return Math.max(wide(head), Math.min(word, 220), long > 160 ? 300 : long > 70 ? 230 : long > 28 ? 160 : 0) + 24;
}

/** The room a table needs, in pixels. Its words come without their marks. */
export function tableRoom(head: readonly string[], rows: readonly (readonly string[])[], wide: (word: string) => number = byLetters): number {
  const names = head.length ? head : (rows[0] ?? []).map(() => '');
  return names.reduce((n, h, c) => n + column(rows.map((r) => r[c] ?? ''), h, wide), 0);
}

/** The columns with whole sentences in them. Where a row is a thing with its facts under it, each has twice the room of the
 *  others, in every row alike, so the facts line up all the way down. */
export const longColumns = (rows: readonly (readonly string[])[]): boolean[] => {
  const out: boolean[] = [];
  for (const r of rows) r.forEach((cell, c) => (out[c] ||= cell.length > 60));
  return out;
};
/** A note's own column of words: a table that needs more than this has more to say than it can show side by side. */
export const isWordy = (head: readonly string[], rows: readonly (readonly string[])[]): boolean => head.length > 2 && tableRoom(head, rows) > 700;
