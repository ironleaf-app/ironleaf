// Which line of a note something on the page is, and where a line is on the page, writing or reading.

import { docs } from '../../state/docs';
import { editorFor } from '../../state/layout';
import type { NotePlace } from '../types';
import { placeOver } from './state';

const viewOf = (tab: string) => editorFor(tab)?.view() ?? null;
const lineOf = (el: Element | null | undefined): number | null => {
  const at = el?.closest<HTMLElement>('.reading-body [data-line]')?.dataset.line;
  return at ? Number(at) : null;
};

/** The words of a note as they stand now, however long ago `at` was handed out. */
export const wordsOf = (at: NotePlace): string => (at.mode === 'reading' ? undefined : editorFor(at.tabId)?.getText()) ?? docs.text(at.path) ?? at.text;

/** The line under the pointer, for the right-click menu; null anywhere but in a note's own words. */
export function lineUnder(target: HTMLElement | null, x: number, y: number): { tab: string; line: number } | null {
  const tab = placeOver(target)?.tabId;
  if (!tab) return null;
  const view = target!.closest('.note-editor .cm-content') ? viewOf(tab) : null;
  const pos = view?.posAtCoords({ x, y });
  const line = view ? (pos == null ? null : view.state.doc.lineAt(pos).number - 1) : lineOf(target);
  return line === null ? null : { tab, line };
}

/** The line the cursor is in; reading, the one with words picked out, or the first in sight. */
export function lineHere(at: NotePlace): number | null {
  if (at.mode !== 'reading') {
    const state = viewOf(at.tabId)?.state;
    return state ? state.doc.lineAt(state.selection.main.head).number - 1 : null;
  }
  const picked = document.getSelection();
  const box = at.within.current;
  const own = picked && !picked.isCollapsed && box?.contains(picked.anchorNode) ? lineOf(picked.anchorNode instanceof Element ? picked.anchorNode : picked.anchorNode?.parentElement) : null;
  const top = box?.getBoundingClientRect().top ?? 0;
  return own ?? lineOf([...(box?.querySelectorAll('.reading-body [data-line]') ?? [])].find((el) => el.getBoundingClientRect().top >= top));
}

/** Where a line is in the window; null when it isn't drawn. */
export function rectOf(at: NotePlace, line: number): DOMRect | null {
  const box = at.within.current?.getBoundingClientRect();
  if (!box) return null;
  let rect: DOMRect | null = null;
  if (at.mode === 'reading') {
    const all = [...(at.within.current?.querySelectorAll<HTMLElement>('.reading-body [data-line]') ?? [])].filter((el) => el.dataset.line && Number(el.dataset.line) <= line);
    const last = Math.max(...all.map((el) => Number(el.dataset.line)));
    rect = all.findLast((el) => Number(el.dataset.line) === last && !el.matches('input'))?.getBoundingClientRect() ?? null;
  } else {
    const view = viewOf(at.tabId);
    if (!view || line >= view.state.doc.lines) return null;
    const l = view.state.doc.line(line + 1);
    const block = view.lineBlockAt(l.from);
    const words = view.contentDOM.getBoundingClientRect();
    rect = new DOMRect(words.left, view.documentTop + block.top, words.width, block.height);
  }
  return rect && rect.bottom > box.top + 4 && rect.top < box.bottom - 4 ? rect : null;
}
