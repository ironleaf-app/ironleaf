// The pen on the page while it is written. Nothing is loaded for a note with no ink until a pen comes out, and all
// that is asked of the disk is whether there is any.

import { Prec, type Extension } from '@codemirror/state';
import { EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import { inkFileOf } from '../../../../shared/note-ink';
import type { EditorPlace } from '../types';
import type { EditorInk } from './editorInk';
import { onPen, penNow } from './pen';
import { rulesEditor } from './rulesEditor';

export const penEditor = (at: EditorPlace): Extension => (!at.tab || !inkFileOf(at.path) ? [] : [inkPlugin(at), rulesEditor, dropsPdf(at)]);

const inkPlugin = (at: EditorPlace) =>
  ViewPlugin.fromClass(
    class {
      private ink: EditorInk | null = null;
      private asked = false;
      private gone = false;
      private off: () => void;

      constructor(private view: EditorView) {
        this.off = onPen(() => penNow().out === at.tab && this.wake());
        if (penNow().out === at.tab) this.wake();
        else void window.nv.pen.read(at.path).then((file) => file && this.wake(), () => undefined);
      }
      wake(): void {
        if (this.asked || this.gone) return;
        this.asked = true;
        this.off();
        void import('./editorInk').then((m) => {
          if (!this.gone) this.ink = new m.EditorInk(this.view, at);
        });
      }
      update(u: ViewUpdate): void {
        this.ink?.update(u);
      }
      destroy(): void {
        this.gone = true;
        this.off();
        this.ink?.destroy();
      }
    },
    {
      eventHandlers: {
        pointerover(e) {
          if (e.pointerType === 'pen') this.wake();
        },
      },
    },
  );

/** One PDF dropped on the page: what to do with it is asked where it fell. */
const dropsPdf = (at: EditorPlace) =>
  Prec.high(
    EditorView.domEventHandlers({
      drop(event, view) {
        const files = event.dataTransfer?.files;
        const inside = event.dataTransfer?.getData('application/x-nv-paths') ?? '';
        const what = files?.length === 1 && /\.pdf$/i.test(files[0].name) ? files[0] : /^[^\n]+\.pdf$/i.test(inside) ? inside : null;
        if (!what || view.state.readOnly) return false;
        event.preventDefault();
        const { clientX, clientY } = event;
        void import('./pdfInto').then((m) => m.droppedPdf(view, { clientX, clientY }, at.tab, at.path, what));
        return true;
      },
    }),
  );
