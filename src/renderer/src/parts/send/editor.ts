// A note sent as one file and taken back in pencil: what the page needs while it is written.

import { Compartment, type Extension } from '@codemirror/state';
import { ViewPlugin } from '@codemirror/view';
import type { EditorPlace } from '../types';
import { marks } from './marks';
import { onSends, sendsOf } from './state';

/** The pencil is loaded the first time this note has an answer to show. */
function answers(path: string): Extension {
  const slot = new Compartment();
  const watch = ViewPlugin.define((view) => {
    let gone = false;
    let asked = false;
    const look = (): void => {
      if (asked || !sendsOf(path).some((r) => r.back.length)) return;
      asked = true;
      void import('./pencil').then((m) => !gone && view.dispatch({ effects: slot.reconfigure(m.pencils(path)) }));
    };
    const off = onSends(look);
    // Not while the editor is still being made.
    queueMicrotask(look);
    return {
      destroy() {
        gone = true;
        off();
      },
    };
  });
  return [slot.of([]), watch];
}

export const sendEditor = (at: EditorPlace): Extension => (at.path && at.tab ? [marks, answers(at.path)] : marks);
