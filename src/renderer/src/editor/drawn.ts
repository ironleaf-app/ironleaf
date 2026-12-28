// The editor draws only what is near, and draws again when the lines in view change. Where neither the old place nor the
// new one has a line of its own in view (a page's top as tall as the window, and at its end what was said, one drawn
// block), it sees no change and leaves the page blank until something is typed (26 Dec 2026, CodeMirror 6.44:
// ViewState.measure moves the viewport and says nothing changed). So after a scroll the place it is at is compared with
// the place it last drew, and where they differ it is told to draw.

import { ViewPlugin, type EditorView } from '@codemirror/view';

export const drawnWhereItIs = ViewPlugin.fromClass(
  class {
    private from: number;
    private to: number;
    private frame = 0;
    constructor(private readonly view: EditorView) {
      ({ from: this.from, to: this.to } = view.viewport);
      view.scrollDOM.addEventListener('scroll', this.look, { passive: true });
    }
    update(): void {
      ({ from: this.from, to: this.to } = this.view.viewport);
    }
    destroy(): void {
      cancelAnimationFrame(this.frame);
      this.view.scrollDOM.removeEventListener('scroll', this.look);
    }
    /** Once a frame, after the editor has looked for itself. */
    private readonly look = (): void => {
      this.frame ||= requestAnimationFrame(() => {
        this.frame = 0;
        const { from, to } = this.view.viewport;
        if (from !== this.from || to !== this.to) this.view.dispatch({});
      });
    };
  },
);
