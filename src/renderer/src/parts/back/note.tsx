// The back of a page: the page turned over, the word that says something is on it, and its name in the note's menu.

import { useBack } from '../../state/docs';
import type { NotePart, NotePlace } from '../types';
import { BackOver } from './Back';
import { isOver, turnOver, useOver } from './state';

function BackDoor({ path, tabId }: NotePlace) {
  const on = useOver(tabId, path);
  const words = useBack(path);
  if (!on && !words) return null;
  return (
    <button type="button" className="d-word x-back-door" aria-pressed={on} title={on ? 'Back to the front of the page (Esc)' : 'Something is on the back of this page. Only you read it (Ctrl+Alt+B)'} onClick={() => turnOver(tabId, path)}>
      {on ? 'Turn it back' : 'On the back'}
    </button>
  );
}

export const backNote: NotePart = {
  Over: BackOver,
  Head: BackDoor,
  menu: ({ path, tabId }) => ({ view: [{ label: isOver(tabId, path) ? 'Turn it back to the front' : 'Turn it over', icon: 'copy', hotkey: 'Mod+Alt+B', run: () => turnOver(tabId, path) }] }),
};
