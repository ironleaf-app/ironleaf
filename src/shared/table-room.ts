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
  return Math.max(wide(head), Math.min(word, 220), long > 160 ? 300 : long > 70 ? 230 : long > 40 ? 190 : long > 28 ? 160 : 0) + 24;
}

/** The room each column of a table needs, in pixels. Its words come without their marks. */
export function columnRooms(head: readonly string[], rows: readonly (readonly string[])[], wide: (word: string) => number = byLetters): number[] {
  const names = head.length ? head : (rows[0] ?? []).map(() => '');
  return names.map((h, c) => column(rows.map((r) => r[c] ?? ''), h, wide));
}
/** The room a whole table needs. */
export const tableRoom = (head: readonly string[], rows: readonly (readonly string[])[], wide?: (word: string) => number): number => columnRooms(head, rows, wide).reduce((n, w) => n + w, 0);

/** The columns with more to say than a day, a name or a sum. Where a row is a thing with its facts under it, each has twice
 *  the room of the others, in every row alike, so its words keep the line and the facts line up all the way down. */
export const longColumns = (rows: readonly (readonly string[])[]): boolean[] => {
  const out: boolean[] = [];
  for (const r of rows) r.forEach((cell, c) => (out[c] ||= cell.length > 30));
  return out;
};
/** A note's own column of words: a table that needs more than this has more to say than it can show side by side. */
export const isWordy = (head: readonly string[], rows: readonly (readonly string[])[]): boolean => head.length > 2 && tableRoom(head, rows) > 700;

/** A day, a time or a sum: never over two lines. */
export const SHORT_CELL = 10;

/** Set widths that need no more than this hold their words on a note's page. */
const HOLDS = 700;

/** How wide a page has to be before its table is shown as one (css/write.css): 800 px, 960, 1180 or 1400 with whole
 *  sentences in it that no set widths hold; 480 or 640 for an ordinary one, which only a card or the look beside a list hasn't got:
 *  a note's column of words is 680 wide beside its margin, and a table that fits there stays a table. */
export function roomStep(head: readonly string[], rows: readonly (readonly string[])[], widths?: readonly number[] | null): '0' | '1' | '2' | '3' | '4' | '5' {
  const least = widths ? leastRoom(head, rows, widths) : 0;
  const need = Math.max(tableRoom(head, rows), least);
  if (!isWordy(head, rows) || (widths && least <= HOLDS)) return (widths ? least : need) > 480 ? '1' : '0';
  return need > 1120 ? '5' : need > 900 ? '4' : need > 780 ? '3' : '2';
}

/** The room a table of set widths needs before its longest words fit their columns: any less, and it is wider than the
 *  page and moved sideways, never a word broken over two lines. */
export function leastRoom(head: readonly string[], rows: readonly (readonly string[])[], widths: readonly number[]): number {
  const need = widths.map((w, c) => {
    const words = [head[c] ?? '', ...rows.map((r) => r[c] ?? '')].flatMap((cell) => cell.split(/[\s/-]+/));
    return (Math.min(Math.max(0, ...words.map(byLetters)), 150) + 24) / Math.max(w / 100, 0.03);
  });
  return Math.min(1600, Math.round(Math.max(0, ...need)));
}
/** Whether its rows are shown as things with their facts, where there isn't room for it as a table. */
export const inCards = (head: readonly string[], rows: readonly (readonly string[])[]): boolean => head.length > 2 && tableRoom(head, rows) > 340;
