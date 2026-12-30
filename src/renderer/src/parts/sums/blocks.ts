// Working numbers, answers typed with =, graphs and solving: its ``` blocks as they are drawn while writing (the same drawing Reading fills in: read.ts, fill.ts).

import { redo, undo } from '@codemirror/commands';
import { EditorView, WidgetType } from '@codemirror/view';
import { stepBack } from '../../editor/within';
import type { BlockMaker } from '../types';
import { graphHtml } from '../../../../shared/graph-html';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

class GraphWidget extends WidgetType {
  constructor(readonly source: string) {
    super();
  }
  eq(o: GraphWidget) {
    return o.source === this.source;
  }
  get estimatedHeight() {
    return 420;
  }
  toDOM(view: EditorView) {
    const fig = document.createElement('figure');
    fig.className = 'x-sums-graph cm-nv-graph';
    fig.innerHTML = graphHtml(this.source, esc);
    this.wake(fig, view);
    return fig;
  }
  updateDOM(fig: HTMLElement, view: EditorView) {
    this.wake(fig, view);
    return true;
  }
  private wake(fig: HTMLElement, view: EditorView): void {
    const { source } = this;
    /** Where its lines stand in the note now; null when they have changed since. */
    const lines = (): { from: number; to: number } | null => {
      const { doc } = view.state;
      const fence = doc.lineAt(view.posAtDOM(fig));
      const from = fence.to + 1;
      return view.state.sliceDoc(from, from + source.length) === source ? { from, to: from + source.length } : null;
    };
    const canEdit = !view.state.readOnly;
    void import('./graph').then((m) =>
      m.live(fig, source, {
        ...(canEdit && {
          write: (next: string) => {
            const at = lines();
            if (at) view.dispatch({ changes: { ...at, insert: next }, userEvent: 'input.graph' });
          },
        }),
        undo: (again) => void stepBack(view, again ? redo : undo),
        open: () => {
          const at = lines();
          if (at) view.dispatch({ selection: { anchor: at.to } });
          view.focus();
        },
      }),
    );
  }
  ignoreEvent() {
    return true;
  }
}

export const SUMS_BLOCKS: Record<string, BlockMaker> = { graph: (source) => new GraphWidget(source) };
