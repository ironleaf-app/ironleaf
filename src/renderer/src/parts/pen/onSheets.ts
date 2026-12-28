// Pages on their way to the printer or into a PDF: given the note's paper and its ink before they go.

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
  if (ink.groups.length) new Board(new DrawnPage(root, root, () => text), ink).now();
  letInkGo(ink.path);
}

/** Whether a note has been drawn on: for saying so where the drawing can't go. */
export async function hasInk(path: string): Promise<boolean> {
  return inkFileOf(path) !== null && !!(await window.nv.pen.read(path).catch(() => null));
}
