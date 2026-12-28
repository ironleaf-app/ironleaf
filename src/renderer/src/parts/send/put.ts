// Puts a place to fill in at the cursor, its own words ready to type over.

import { EditorView } from '@codemirror/view';
import type { GapKind } from '../../../../shared/send-gaps';
import { asKind, inside } from './marks';

export function putMark(view: EditorView, kind: GapKind): void {
  const { from, to } = view.state.selection.main;
  const said = view.state.sliceDoc(from, to).replace(/\s+/g, ' ').trim();
  const mark = asKind({ kind: 'words', label: said, choices: [] }, kind);
  // A mark needs a space before it when it follows a word, or it reads as part of it.
  const lead = from > 0 && /[^\s([>|]/.test(view.state.sliceDoc(from - 1, from)) ? ' ' : '';
  view.dispatch({ changes: { from, to, insert: lead + mark }, selection: inside(mark, from + lead.length), userEvent: 'input', effects: EditorView.scrollIntoView(from, { yMargin: 90 }) });
  view.focus();
}
