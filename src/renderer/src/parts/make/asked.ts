// What each table on a sheet is asked for, for as long as the sheet is on that note: a table scrolled away and drawn
// again, or read instead of written, is as it was left. It is only in the window: closing the note forgets it.

import type { Asks } from '../../../../shared/table-asks';

const sheets = new WeakMap<Element, { path: string; asks: Map<string, Asks> }>();
const sheetOf = (el: Element): Element => el.closest('.d-sheet') ?? document.body;

export function askedOf(el: Element, path: string): Map<string, Asks> {
  const sheet = sheetOf(el);
  let held = sheets.get(sheet);
  if (held?.path !== path) sheets.set(sheet, (held = { path, asks: new Map() }));
  return held!.asks;
}
/** Whether any table of the note on this sheet is asked for anything. */
export const anyAsked = (el: Element, path: string): boolean => {
  const held = sheets.get(sheetOf(el));
  return held?.path === path && held.asks.size > 0;
};
