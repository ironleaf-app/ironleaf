// The ink of a note on the page while it is written.

import { EditorView, type ViewUpdate } from '@codemirror/view';
import type { InkGroup } from '../../../../shared/note-ink';
import type { EditorPlace } from '../types';
import { Easel } from './easel';
import { EditorPage } from './editorPage';
import { holdInk, letInkGo, type Ink } from './ink';

export class EditorInk {
  easel: Easel | null = null;
  private ink: Ink | null = null;
  private gone = false;

  constructor(
    private view: EditorView,
    at: EditorPlace,
  ) {
    const page = new EditorPage(view);
    void holdInk(at.path, view.state.doc.toString())?.then((ink) => {
      if (this.gone) return letInkGo(ink.path);
      this.ink = ink;
      ink.follow(view.state.doc.toString());
      const key = {};
      this.easel = new Easel({
        page, ink, tab: at.tab,
        note: { path: at.path, text: () => view.state.doc.toString() },
        measure: (read, write) => view.requestMeasure({ key, read, write }),
        show: (g) => this.show(g),
        back: () => view.focus(),
        canDraw: () => !view.state.readOnly && !ink.later,
        chosen: () => page.chosen(),
      });
    });
  }

  private async show(g: InkGroup): Promise<void> {
    const tie = this.ink?.found.get(g.id)?.tie;
    if (!tie || tie.line >= this.view.state.doc.lines) return;
    const line = this.view.state.doc.line(tie.line + 1);
    const at = this.view.coordsAtPos(Math.min(line.to, line.from + tie.from));
    const box = this.view.scrollDOM.getBoundingClientRect();
    if (at && at.top > box.top + 30 && at.bottom < box.bottom - 60) return;
    this.view.dispatch({ effects: EditorView.scrollIntoView(Math.min(line.to, line.from + tie.from), { y: 'start', yMargin: 90 }) });
    await new Promise((go) => setTimeout(go, 120));
  }

  update(u: ViewUpdate): void {
    if (u.docChanged) this.ink?.follow(u.state.doc.toString());
    if (u.docChanged || u.geometryChanged || u.viewportChanged) this.easel?.refresh();
  }

  destroy(): void {
    this.gone = true;
    this.easel?.destroy();
    if (this.ink) letInkGo(this.ink.path);
  }
}
