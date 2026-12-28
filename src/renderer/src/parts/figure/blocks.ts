// Figures: the block as it is drawn while writing.

import { EditorView, WidgetType } from '@codemirror/view';
import type { BlockMaker } from '../types';

class FigureWidget extends WidgetType {
  /** `under`: the drawing under its own words while they are written. */
  constructor(readonly source: string, readonly info: string, readonly under = false) {
    super();
  }
  eq(o: FigureWidget) {
    return o.source === this.source && o.info === this.info && o.under === this.under;
  }
  get estimatedHeight() {
    return 320;
  }
  toDOM(view: EditorView) {
    const fig = document.createElement('figure');
    fig.className = `x-fig cm-nv-fig${this.under ? ' is-under' : ''}`;
    this.wake(fig, view);
    return fig;
  }
  updateDOM(fig: HTMLElement, view: EditorView) {
    if (fig.classList.contains('is-under') !== this.under) return false;
    this.wake(fig, view);
    return true;
  }
  private wake(fig: HTMLElement, view: EditorView): void {
    const { source, info, under } = this;
    /** Where its fences stand in the note now; null when they have changed since. */
    const block = (): { from: number; to: number; first: number } | null => {
      const { doc } = view.state;
      const open = doc.lineAt(view.posAtDOM(fig));
      const from = open.to + 1;
      if (view.state.sliceDoc(from, from + source.length) !== source) return null;
      return { from: open.from, to: doc.lineAt(Math.min(doc.length, from + source.length + 1)).to, first: from };
    };
    const canEdit = !view.state.readOnly && !under;
    void import('./live')
      .then((m) =>
        m.live(fig, source, info, {
          ...(canEdit && {
            put: (next: string) => {
              const at = block();
              if (at) view.dispatch({ changes: { from: at.from, to: at.to, insert: next }, userEvent: 'input.figure' });
            },
            open: () => {
              const at = block();
              if (at) view.dispatch({ selection: { anchor: at.first } });
              view.focus();
            },
          }),
        }),
      )
      .then(() => view.requestMeasure());
  }
  ignoreEvent() {
    return true;
  }
}

export const FIGURE_BLOCKS: Record<string, BlockMaker> = { figure: (source, _path, info) => new FigureWidget(source, (info ?? '').replace(/^figure\s*/i, '')) };
/** The drawing under its own words, while the caret is in them. */
export const figureUnder = (source: string, info: string): WidgetType => new FigureWidget(source, info.replace(/^figure\s*/i, ''), true);
