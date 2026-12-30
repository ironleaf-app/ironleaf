// Pages on their way to the printer or into a PDF: given the note's paper and its ink before they go.

import { frameOf } from '../../../../shared/ink-outline';
import { inkFileOf } from '../../../../shared/note-ink';
import { paperLook } from '../../../../shared/paper-lines';
import { Board } from './board';
import { DrawnPage } from './drawnPage';
import { ruleSheet, tintSheets } from './drawnRules';
import { holdInk, letInkGo } from './ink';

export async function dressSheets(root: HTMLElement, path: string, text: string): Promise<void> {
  const { lines, colour } = paperLook(text);
  tintSheets(root, colour);
  if (lines !== 'plain') for (const sheet of root.querySelectorAll<HTMLElement>('.paper-sheet')) ruleSheet(sheet, sheet.querySelector<HTMLElement>('.paper-body')!, lines, null);
  const held = inkFileOf(path) ? holdInk(path, text) : null;
  if (!held) return;
  const ink = await held;
  ink.follow(text);
  // Every sheet of a page laid out freely is a window on the whole of it, with the ink that is seen through it.
  const cuts = [...root.querySelectorAll<HTMLElement>('.fp-cut')];
  if (ink.groups.length) for (const on of cuts.length ? cuts : [root]) new Board(new DrawnPage(on, on, () => text), ink).now();
  letInkGo(ink.path);
}

/** Where a drawn page has ink on it, for making room on paper for all of it. */
export async function inkOver(page: HTMLElement, path: string, text: string): Promise<DOMRect[]> {
  const held = inkFileOf(path) ? holdInk(path, text) : null;
  if (!held) return [];
  const ink = await held;
  ink.follow(text);
  const drawn = [...new Board(new DrawnPage(page, page, () => text), ink).measure().values()];
  letInkGo(ink.path);
  return drawn.flatMap(({ pieces }) =>
    pieces.map((p) => {
      const { left, top, right, bottom } = frameOf(p.strokes);
      return new DOMRect(p.left + left * p.across, p.top + top * p.down, (right - left) * p.across, (bottom - top) * p.down);
    }),
  );
}

/** Whether a note has been drawn on: for saying so where the drawing can't go. */
export async function hasInk(path: string): Promise<boolean> {
  return inkFileOf(path) !== null && !!(await window.nv.pen.read(path).catch(() => null));
}
