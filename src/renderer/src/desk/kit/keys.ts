// Who has the keys. A list gives them back to a row once the notes have been read again, which can be a while after the
// press that asked for it: by then they may be somewhere else, and are left there.

import { EditorView } from '@codemirror/view';

/** Whether the keys may go to something in `here`: they are in it already, or nothing on the screen has them. */
export function keysFree(here: Element | null | undefined): boolean {
  const at = document.activeElement;
  return !at || at === document.body || !!here?.contains(at);
}

/** A key held down does its thing once: its repeats go nowhere until it is let go, whatever has the keys by then. */
export function heldOnce(key: string): void {
  const on = (e: KeyboardEvent) => {
    if (e.key !== key) return;
    if (e.type === 'keydown' && e.repeat) (e.preventDefault(), e.stopPropagation());
    else stop();
  };
  const stop = () => {
    window.removeEventListener('keydown', on, true);
    window.removeEventListener('keyup', on, true);
    window.removeEventListener('blur', stop);
  };
  window.addEventListener('keydown', on, true);
  window.addEventListener('keyup', on, true);
  window.addEventListener('blur', stop);
}

/** The keys back to what had them. Words being written have their caret again in the same moment: with the keys alone,
 *  letters typed at once would go nowhere. */
export function keysBack(to: HTMLElement): void {
  const words = to.isContentEditable ? EditorView.findFromDOM(to) : null;
  if (words) words.focus();
  else to.focus({ preventScroll: true });
}
