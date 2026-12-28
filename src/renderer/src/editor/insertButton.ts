// Insert › Button (9.0): the dialog first, then the block where the cursor was.

import type { EditorView } from '@codemirror/view';
import { writeButtons } from '../../../shared/buttons';
import { openModal } from '../state/modals';
import { insertBlock } from './commands';

/** A new button where the cursor is, once it has been chosen what it does. */
export function insertButton(view: EditorView): void {
  const path = view.dom.closest<HTMLElement>('[data-path]')?.dataset.path ?? '';
  openModal({
    kind: 'button',
    path,
    done: (button) => {
      if (!button || !view.dom.isConnected) return;
      insertBlock(view, `\`\`\`button\n${writeButtons([button])}\n\`\`\``);
      view.focus();
    },
  });
}
