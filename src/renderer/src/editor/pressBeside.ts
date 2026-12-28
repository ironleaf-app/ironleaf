// The blank paper over and under a note's words is part of its page: a press there puts the caret on the first line or at
// the end, ready to type. The head and the foot are drawn by the page and not by the editor, so it doesn't see a press on
// them by itself, and the keys went nowhere.

import { EditorSelection, type Extension } from '@codemirror/state';
import { ViewPlugin, type EditorView } from '@codemirror/view';
import { wordsFrom } from './propsGuard';

const BLANK = '.note-head-host, .note-foot-host, .n-head, .n-foot';

export const pressBeside: Extension = ViewPlugin.fromClass(class {
  private readonly dom: HTMLElement;
  private readonly press: (e: MouseEvent) => void;
  constructor(view: EditorView) {
    this.dom = view.contentDOM;
    this.press = (e) => {
      const on = e.target as HTMLElement;
      if (e.button || e.shiftKey || e.defaultPrevented || !on.matches?.(BLANK)) return;
      e.preventDefault();
      view.focus();
      view.dispatch({ selection: EditorSelection.cursor(on.closest('.note-foot-host') ? view.state.doc.length : wordsFrom(view.state)), userEvent: 'select.pointer' });
    };
    this.dom.addEventListener('mousedown', this.press);
  }
  destroy() {
    this.dom.removeEventListener('mousedown', this.press);
  }
});
