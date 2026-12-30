// Comments drawn in the note (3.1 wave A, #3): the words a comment is about carry a soft underline wash and a small
// badge with the number of messages; clicking either opens the thread in the Comments panel. The marks move with each
// edit, and the threads' words are kept up to date from them (state/comments.ts), so a comment follows its words.

import { StateEffect, StateField, type Extension, type Range } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { isMargin } from '../../../shared/margins';
import { loadComments, onComments, openCommentsPanel, placed, threadsMoved } from '../state/comments';
import { alsoInBoxes } from './within';

interface Mark {
  id: string;
  from: number;
  to: number;
  count: number;
  /** Written in the margin: drawn beside the page (parts/margins), its words only followed here. */
  margin: boolean;
}

const setMarks = StateEffect.define<Mark[]>();

class Badge extends WidgetType {
  constructor(
    readonly id: string,
    readonly count: number,
  ) {
    super();
  }
  eq(other: Badge) {
    return other.id === this.id && other.count === this.count;
  }
  toDOM() {
    const b = document.createElement('span');
    b.className = 'cm-nv-cmt-badge';
    b.dataset.comment = this.id;
    b.setAttribute('role', 'button');
    b.setAttribute('aria-label', `${this.count} comment${this.count === 1 ? '' : 's'}: open`);
    b.title = 'Open the comment';
    b.innerHTML = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
    const n = document.createElement('span');
    n.textContent = String(this.count);
    b.appendChild(n);
    return b;
  }
  ignoreEvent() {
    return false;
  }
}

function build(marks: Mark[]): DecorationSet {
  const out: Range<Decoration>[] = [];
  for (const m of marks) {
    if (m.to <= m.from) continue;
    if (m.margin) {
      out.push(Decoration.mark({ class: 'cm-nv-margin', attributes: { 'data-margin-of': m.id }, id: m.id }).range(m.from, m.to));
      continue;
    }
    out.push(Decoration.mark({ class: 'cm-nv-cmt', attributes: { 'data-comment': m.id }, id: m.id }).range(m.from, m.to));
    out.push(Decoration.widget({ widget: new Badge(m.id, m.count), side: 1, id: m.id }).range(m.to));
  }
  return Decoration.set(out, true);
}

const marksField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    let next = value.map(tr.changes);
    for (const e of tr.effects) if (e.is(setMarks)) next = build(e.value);
    return next;
  },
  provide: (f) => EditorView.decorations.from(f),
});

/** The marks' places now, by thread. */
function placesOf(view: EditorView): { id: string; from: number; to: number }[] {
  const out = new Map<string, { id: string; from: number; to: number }>();
  view.state.field(marksField).between(0, view.state.doc.length, (from, to, deco) => {
    const id = (deco.spec as { id?: string }).id;
    if (id && to > from && !out.has(id)) out.set(id, { id, from, to });
  });
  return [...out.values()];
}

/** @param inBox one box of a free page: its marks are the note's own, and only pressing them is here. */
export function commentMarks(path: string, inBox = false): Extension {
  const sync = ViewPlugin.fromClass(
    class {
      private off: () => void;
      private last = '';
      private drawn = 0;
      private gone = false;
      constructor(readonly view: EditorView) {
        this.off = onComments(() => this.draw());
        void loadComments(path).then(() => this.draw());
      }
      draw() {
        if (this.gone) return;
        const doc = this.view.state.doc;
        const marks = placed(path, doc.toString())
          .filter((p) => p.at && !p.thread.resolved)
          .map((p) => ({ id: p.thread.id, from: p.at!.from, to: p.at!.to, count: p.thread.messages.length, margin: isMargin(p.thread) }));
        const key = JSON.stringify(marks);
        if (key === this.last) return;
        this.last = key;
        // Not inside an update: drawn on the next frame. A closed editor is left alone, and words edited in between
        // are placed again rather than given the old places (3.1 review, 9 Dec 2026).
        queueMicrotask(() => {
          if (this.gone) return;
          if (this.view.state.doc !== doc) {
            this.last = '';
            this.draw();
            return;
          }
          this.drawn = marks.length;
          this.view.dispatch({ effects: setMarks.of(marks) });
        });
      }
      update(u: ViewUpdate) {
        if (!u.docChanged) return;
        const places = placesOf(u.view);
        if (places.length) threadsMoved(path, u.state.doc.toString(), places);
        // A mark whose words were all deleted leaves its badge behind, and Undo brings the words back without it:
        // both are placed again from the comments (3.1 review, 9 Dec 2026).
        if (places.length < this.drawn || u.transactions.some((t) => t.isUserEvent('undo') || t.isUserEvent('redo'))) {
          this.last = '';
          this.draw();
        }
      }
      destroy() {
        this.gone = true;
        this.off();
      }
    },
  );
  return [
    inBox ? [] : [marksField, alsoInBoxes.of((s) => s.field(marksField)), sync],
    EditorView.domEventHandlers({
      mousedown(event) {
        const badge = (event.target as HTMLElement).closest('.cm-nv-cmt-badge') as HTMLElement | null;
        if (badge) {
          event.preventDefault();
          openCommentsPanel(path, badge.dataset.comment ?? null);
          return true;
        }
        return false;
      },
      click(event) {
        const mark = (event.target as HTMLElement).closest('.cm-nv-cmt') as HTMLElement | null;
        if (mark && !window.getSelection()?.toString()) openCommentsPanel(path, mark.dataset.comment ?? null);
        return false;
      },
    }),
  ];
}
