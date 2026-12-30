// What the pen needs to know of a page, whichever way it is shown: being written, being read, on paper, on the way to
// the printer. All in the window's own pixels.

import { FIRST } from '../../../../shared/free-page';
import type { Box, Stand } from '../../../../shared/ink-layout';
import type { InkOn, Tie } from '../../../../shared/note-ink';

/** A word on the page: its letters in its line, as written. */
export interface PageWord extends Box {
  line: number;
  from: number;
  to: number;
}

/** A tie, and what the page says of it at once. */
export interface Place {
  tie: Tie;
  stand: Stand;
}

export interface Page {
  /** The box everything scrolls in: the pen draws over all of it. */
  scroller: HTMLElement;
  /** Where the words stand now; null when they aren't drawn on this page, or not yet. */
  stand(tie: Tie): Stand | null;
  /** What ink over this much of the page belongs to. */
  tie(over: Box, on?: InkOn): Place | null;
  /** The words on the rows this reaches. */
  words(over: Box): PageWord[];
  /** The letters from one word to another, or beside these lines. */
  tieWords(first: PageWord, last: PageWord): Place | null;
  /** Whole lines a bracket stands beside, when it does. */
  tieLines(over: Box, side: 'left' | 'right'): Place | null;
  /** It can be wider than the window, and drawn on all the way across. */
  readonly wide?: boolean;
  /** The sheet the ink lies on there: what the layers are put into, and how much larger it is shown than it is. */
  sheet(stand: Stand): HTMLElement;
}

/** Tenths of a free page's own lengths: fine enough for a pen. */
const FINE = 10;
/** Where a free page's ink stands, from where its corner is in the window; `zoom` is how much larger than life it is shown. */
export const cornerStand = (left: number, top: number, zoom = 1): Stand => ({ rows: [{ left, top, right: left, bottom: top }], em: FINE * zoom, column: { left, right: left }, edge: { left: -1e6, right: 1e6 } });
/** On a page that isn't a free one any more, its ink lies as it did against the first of the words. */
export const oldCorner = (column: { left: number }, top: number, zoom = 1): Stand => cornerStand(column.left - FIRST.left * zoom, top - FIRST.top * zoom, zoom);
/** Ink belongs to a box it lies on, and to the page when more of it is outside. */
export function mostlyOn(over: Box, on: Box): boolean {
  const [wide, tall] = [Math.max(1, over.right - over.left), Math.max(1, over.bottom - over.top)];
  const across = Math.min(over.right, on.right) - Math.max(over.left, on.left);
  const down = Math.min(over.bottom, on.bottom) - Math.max(over.top, on.top);
  return (Math.max(over.right - over.left ? 0 : 1, across) / wide) * (Math.max(over.bottom - over.top ? 0 : 1, down) / tall) > 0.55 && across >= 0 && down >= 0;
}

/** What is as light by night as by day. */
export const DAY = 'img, .x-pen-pdf';

/** Boxes that share a row made one, top to bottom. */
export function rowsOf(boxes: Iterable<DOMRect>): Box[] {
  const rows: Box[] = [];
  for (const b of boxes) {
    if (b.width < 0.5 || b.height < 2) continue;
    const row = rows.find((r) => Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > Math.min(r.bottom - r.top, b.height) * 0.5);
    if (!row) rows.push({ left: b.left, top: b.top, right: b.right, bottom: b.bottom });
    else {
      row.left = Math.min(row.left, b.left);
      row.right = Math.max(row.right, b.right);
      // The letters say how tall a row is, not a mark drawn larger or smaller among them.
      if (b.width > (row.right - row.left) / 2) (row.top = b.top), (row.bottom = b.bottom);
    }
  }
  return rows.sort((a, b) => a.top - b.top);
}

const segments = /[^\s\u200b]+/g;
/** The words in part of a line, from what is shown of it. */
export function* wordsIn(text: string, from: number, to: number): Generator<[number, number]> {
  let start = from;
  while (start > 0 && from - start < 60 && !/\s/.test(text[start - 1])) start--;
  let end = to;
  while (end < text.length && end - to < 60 && !/\s/.test(text[end])) end++;
  for (const m of text.slice(start, end).matchAll(segments)) yield [start + m.index, start + m.index + m[0].length];
}
