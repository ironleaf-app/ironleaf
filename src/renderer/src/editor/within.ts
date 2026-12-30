// An editor that is one part of a larger page (a box on a free page) keeps no Undo of its own: what is typed in it is a
// change to the note, so the note's own editor is the one that steps back, and says where the caret goes after.

import type { EditorState, StateCommand } from '@codemirror/state';
import { Facet } from '@codemirror/state';
import type { DecorationSet, EditorView } from '@codemirror/view';

export interface Outer {
  /** The editor that holds the whole note. */
  note: EditorView;
  /** Where in the note these words begin. */
  from(): number;
  /** Undone or put back there, with the caret where that was. */
  back(what: StateCommand): boolean;
}
export const within = Facet.define<Outer, Outer | null>({ combine: (v) => v[0] ?? null });

/** Marks placed on the whole note (a comment's words, a change suggested for it), which a free page shows in its boxes. */
export const alsoInBoxes = Facet.define<(state: EditorState) => DecorationSet>();

/** The editor that holds the whole note a set of words belongs to. */
export const wholeOf = (view: EditorView): EditorView => view.state.facet(within)?.note ?? view;
/** Where in its note a place in some words is. */
export const inWhole = (view: EditorView, at: number): number => (view.state.facet(within)?.from() ?? 0) + at;
/** Undo or Redo, from wherever in the note it is asked for. */
export function stepBack(view: EditorView, what: StateCommand): boolean {
  const outer = view.state.facet(within);
  return outer ? outer.back(what) : what(view);
}
