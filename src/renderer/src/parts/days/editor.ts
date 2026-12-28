// The finest dotted line under the words that lean on a day gone by, while a note is written. What it says is in Tip.tsx.

import { StateEffect, type Extension } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import type { EditorPlace } from '../types';
import { idOf, onKnown, wordsIn } from './known';

const found = StateEffect.define<DecorationSet>();
/** After the typing, not in it. */
const PAUSE = 350;
/** Longer than anybody's note: a log or a data file, left alone. */
const TOO_LONG = 600_000;

export function daysEditor({ path, tab }: EditorPlace): Extension {
  if (!tab || !path) return [];
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet = Decoration.none;
      timer = 0;
      gone = false;
      stop: () => void;
      constructor(readonly view: EditorView) {
        this.stop = onKnown(() => this.soon());
        this.soon(0);
      }
      soon(wait = PAUSE) {
        window.clearTimeout(this.timer);
        this.timer = window.setTimeout(() => void this.look(), wait);
      }
      async look() {
        const { doc } = this.view.state;
        const words = doc.length > TOO_LONG ? [] : await wordsIn(path, doc.toString());
        // Typed on meanwhile: that asks again by itself.
        if (this.gone || this.view.state.doc !== doc || (!words.length && !this.decorations.size)) return;
        const marks = words.map((w) => {
          const { from } = doc.line(w.line + 1);
          return Decoration.mark({ class: 'x-days-word', attributes: { 'data-day': idOf(w) } }).range(from + w.day, from + w.to);
        });
        this.view.dispatch({ effects: found.of(Decoration.set(marks, true)) });
      }
      update(u: ViewUpdate) {
        for (const t of u.transactions) for (const e of t.effects) if (e.is(found)) this.decorations = e.value;
        if (!u.docChanged) return;
        this.decorations = this.decorations.map(u.changes);
        this.soon();
      }
      destroy() {
        this.gone = true;
        window.clearTimeout(this.timer);
        this.stop();
      }
    },
    { decorations: (p) => p.decorations },
  );
}
