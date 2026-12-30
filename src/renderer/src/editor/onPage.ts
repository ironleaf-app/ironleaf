// SPDX-License-Identifier: AGPL-3.0-or-later
// Where a note's words are in the window while they are written, and which words are at a point of it: the same on a page
// of lines and on one laid out freely, whose words are in the boxes.

import type { EditorView } from '@codemirror/view';
import { freeOn, wordsIn } from './freeDesk';

/** The editor that draws a place in the note, and where that place is in it. */
export function drawnAt(view: EditorView, pos: number): { view: EditorView; at: number } {
  const on = freeOn(view)?.at(pos);
  const it = on ? { view: on.box.view, at: pos - on.from } : { view, at: pos };
  return { ...it, at: Math.min(it.at, it.view.state.doc.length) };
}
/** The whole of the line a place is in, as wide as the words may run. */
export function lineOn(view: EditorView, pos: number): DOMRect {
  const on = drawnAt(view, pos);
  const block = on.view.lineBlockAt(on.at);
  const words = on.view.contentDOM.getBoundingClientRect();
  return new DOMRect(words.left, on.view.documentTop + block.top, words.width, block.height);
}
/** The place in the note's words at a point of the window; null where there are none. */
export const placeOn = (view: EditorView, x: number, y: number): number | null => {
  const free = freeOn(view);
  return free ? free.pointed(x, y) : view.posAtCoords({ x, y });
};
/** Whether the note is being written in. */
export const hasKeys = (view: EditorView): boolean => view.hasFocus || !!freeOn(view)?.typing?.hasFocus;
/** The words that something put in where the caret is goes into: on a free page a box, begun when there is none. */
export function toType(view: EditorView): EditorView {
  const free = freeOn(view);
  if (free && !free.typing) free.focus();
  return wordsIn(view);
}
/** The same, held for as long as those words are there: what is still being said goes on into the box it began in. */
export function typingIn(editor: () => EditorView | null): () => EditorView | null {
  let on: EditorView | null = null;
  return () => {
    if (on?.dom.isConnected) return on;
    const view = editor();
    return (on = view && toType(view));
  };
}
