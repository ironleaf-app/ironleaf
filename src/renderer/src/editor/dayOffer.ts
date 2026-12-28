// "Ring the plumber tomorrow at 3pm", typed as a plain line (9.0): a few quiet words after it offer to make it a task on
// that day. Pressed, or Ctrl+Enter, and it is one; typed past, and the line stays as it was written.

import { Prec, StateEffect, type Extension } from '@codemirror/state';
import { Decoration, EditorView, keymap, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';
import { plainOffer } from '../../../shared/note-task';

const offers = new WeakMap<EditorView, { at: number; line: string }>();
const due = StateEffect.define<null>();
/** Long enough that it never flickers under somebody typing. */
const PAUSE = 450;

function take(view: EditorView): boolean {
  const offer = offers.get(view);
  if (!offer) return false;
  const line = view.state.doc.lineAt(view.state.selection.main.head);
  if (line.from !== offer.at || view.state.readOnly) return false;
  view.dispatch({ changes: { from: line.from, to: line.to, insert: offer.line }, selection: { anchor: line.from + offer.line.length }, userEvent: 'input.toggle' });
  view.focus();
  return true;
}

class Offer extends WidgetType {
  constructor(readonly day: string) {
    super();
  }
  eq(other: Offer) {
    return other.day === this.day;
  }
  toDOM(view: EditorView) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'cm-day-offer';
    button.tabIndex = -1;
    button.append(`Make it a task for ${this.day}`);
    const key = document.createElement('kbd');
    key.textContent = 'Ctrl+Enter';
    button.append(key);
    button.addEventListener('mousedown', (e) => (e.preventDefault(), take(view)));
    return button;
  }
  ignoreEvent() {
    return true;
  }
}

/** Only plain writing: not in code, a table, a link or the note's details. */
const ELSEWHERE = /Code|Table|HTML|Frontmatter|Heading|Quote|Comment|Math/;

export function dayOffer(on: () => boolean): Extension {
  const plugin = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet = Decoration.none;
      timer = 0;
      update(u: ViewUpdate) {
        const now = u.transactions.some((t) => t.effects.some((e) => e.is(due)));
        if (now) return this.look(u.view);
        if (!u.docChanged && !u.selectionSet && !u.focusChanged) return;
        const at = offers.get(u.view);
        const line = u.state.doc.lineAt(u.state.selection.main.head);
        // Off at once when the line is left or changed; on again only after a pause in the typing.
        if (at && (u.docChanged || line.from !== at.at || !u.view.hasFocus)) this.clear(u.view);
        window.clearTimeout(this.timer);
        if (u.docChanged && u.view.hasFocus && u.transactions.some((t) => t.isUserEvent('input.type') || t.isUserEvent('delete'))) this.timer = window.setTimeout(() => u.view.dispatch({ effects: due.of(null) }), PAUSE);
      }
      clear(view: EditorView) {
        offers.delete(view);
        this.decorations = Decoration.none;
      }
      look(view: EditorView) {
        this.clear(view);
        const { main } = view.state.selection;
        if (!on() || !main.empty || !view.hasFocus || view.composing || view.state.readOnly) return;
        const line = view.state.doc.lineAt(main.head);
        const offer = plainOffer(line.text);
        if (!offer) return;
        for (let n: { name: string; parent: unknown } | null = syntaxTree(view.state).resolveInner(line.to, -1); n; n = n.parent as typeof n) if (ELSEWHERE.test(n.name)) return;
        offers.set(view, { at: line.from, line: offer.line });
        this.decorations = Decoration.set([Decoration.widget({ widget: new Offer(offer.day), side: 2 }).range(line.to)]);
      }
      destroy() {
        window.clearTimeout(this.timer);
      }
    },
    { decorations: (p) => p.decorations },
  );
  return [plugin, Prec.highest(keymap.of([{ key: 'Mod-Enter', run: take }]))];
}
