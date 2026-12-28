// Focus writing (3.1, 9 Dec 2026): the block being written stays bright while the rest of the note eases back, and
// the line being typed glides to the middle of the window (a gentle typewriter scroll), so the eye never hunts for the
// caret at the bottom of a tall ultrawide. The block is what a writer thinks of as "where I am": the paragraph, the
// one list item with its own sub-points, the whole table, the whole code block, or the heading alone. It only dims
// while the editor has the caret (a note read without typing is never greyed out), and a click never scrolls the page
// under the pointer: only typing and moving with the keys do. Settings › Writing › Focus writing, the View menu, or
// Ctrl+Shift+Enter (state/commands.ts 'focus-writing').

import { RangeSetBuilder, type Extension } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view';

const BLANK = /^\s*$/;
const HEADING = /^#{1,6}\s/;
const FENCE = /^\s*(```|~~~)/;
const ITEM = /^(\s*)(?:[-*+]|\d+[.)])\s/;
const TABLE = /^\s*\|/;
const indentOf = (line: string) => (/^\s*/.exec(line)?.[0].replace(/\t/g, '    ').length ?? 0);

/** The block around line `at` (0-based), as [first, last] line numbers (0-based, inclusive). Pure, for the test. */
export function focusBlockOf(lines: readonly string[], at: number): [number, number] {
  const n = lines.length;
  if (n === 0) return [0, 0];
  const i = Math.min(Math.max(at, 0), n - 1);
  // A fenced code block is one block, fences included.
  let open = -1;
  for (let k = 0; k < n; k++) {
    if (!FENCE.test(lines[k]!)) continue;
    if (open < 0) open = k;
    else {
      if (i >= open && i <= k) return [open, k];
      open = -1;
    }
    if (k > i && open < 0) break;
  }
  if (open >= 0 && i >= open) return [open, n - 1];
  const line = lines[i]!;
  if (BLANK.test(line) || HEADING.test(line)) return [i, i];
  // The run of written lines around it, stopped by blank lines, headings and fences.
  const stops = (l: string) => BLANK.test(l) || HEADING.test(l) || FENCE.test(l);
  let from = i;
  while (from > 0 && !stops(lines[from - 1]!)) from--;
  let to = i;
  while (to < n - 1 && !stops(lines[to + 1]!)) to++;
  // A table is read as a whole.
  if (TABLE.test(line)) return [from, to];
  // In a list: the item the caret is in, with its own deeper points, not the whole list.
  let start = -1;
  for (let k = i; k >= from; k--) {
    if (ITEM.test(lines[k]!) && (k === i || indentOf(lines[k]!) <= indentOf(line))) {
      start = k;
      break;
    }
  }
  if (start < 0) return [from, to];
  const depth = indentOf(lines[start]!);
  let end = start;
  while (end < to && !(ITEM.test(lines[end + 1]!) && indentOf(lines[end + 1]!) <= depth)) end++;
  return [start, end];
}

const lit = Decoration.line({ class: 'cm-focus-on' });

function litLines(view: EditorView): DecorationSet {
  const doc = view.state.doc;
  const head = doc.lineAt(view.state.selection.main.head).number - 1;
  // Read only a window of lines around the caret: a paragraph never runs to hundreds of lines, and a long note
  // stays quick to type in.
  const lo = Math.max(0, head - 200);
  const hi = Math.min(doc.lines - 1, head + 200);
  const slice: string[] = [];
  for (let k = lo; k <= hi; k++) slice.push(doc.line(k + 1).text);
  const [a, b] = focusBlockOf(slice, head - lo);
  const builder = new RangeSetBuilder<Decoration>();
  for (let k = a + lo; k <= b + lo; k++) {
    const l = doc.line(k + 1);
    builder.add(l.from, l.from, lit);
  }
  return builder.finish();
}

/** Whether a change should glide the caret's line to the middle: typing, deleting and moving with the keys. */
const steered = (u: ViewUpdate) =>
  u.transactions.some((tr) => tr.isUserEvent('input') || tr.isUserEvent('delete') || tr.isUserEvent('undo') || tr.isUserEvent('redo') || (tr.isUserEvent('select') && !tr.isUserEvent('select.pointer')));

const focusPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = litLines(view);
    }
    update(u: ViewUpdate) {
      if (u.docChanged || u.selectionSet) this.decorations = litLines(u.view);
      if ((u.docChanged || u.selectionSet) && steered(u)) {
        const view = u.view;
        view.requestMeasure({
          read: () => {
            const caret = view.coordsAtPos(view.state.selection.main.head);
            const box = view.scrollDOM.getBoundingClientRect();
            return caret ? caret.top - (box.top + box.height * 0.42) : 0;
          },
          write: (delta) => {
            // A small drift is left alone, so a line of typing never jiggles the page.
            if (Math.abs(delta) < 24) return;
            view.scrollDOM.scrollTo({ top: view.scrollDOM.scrollTop + delta, behavior: 'smooth' });
          },
        });
      }
    }
  },
  { decorations: (p) => p.decorations },
);

/** The editor's focus writing, on or off (a compartment in editor/setup.ts). */
export function focusWritingExtension(on: boolean): Extension {
  return on ? [focusPlugin, EditorView.editorAttributes.of({ class: 'nv-focus-writing' })] : [];
}
