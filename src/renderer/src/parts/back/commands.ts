// The back of a page, by name and by key.

import type { Command } from '../../state/commands';
import { moveToBack, turnOver } from './state';

export const BACK_COMMANDS: Command[] = [
  { id: 'turn-over', name: 'Turn the page over', keywords: 'back of the page front private side doubts prices only me hidden aside notes to self', hotkey: 'Mod+Alt+B', icon: 'copy', note: true, run: ({ tab, path }) => path && turnOver(tab.id, path) },
  { id: 'to-the-back', name: 'Move these lines to the back of the page', keywords: 'hide private only me aside keep out of what is sent', icon: 'copy', note: true, editor: true, run: ({ tab, path }) => path && moveToBack(tab.id, path) },
];
