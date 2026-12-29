// Notes in the margin: what the line and the menus run.

import { isPrivatePath } from '../../../../shared/private';
import type { Command } from '../../state/commands';
import { getState } from '../../state/store';

export const MARGIN_COMMANDS: Command[] = [
  {
    id: 'margin-note', name: 'Write in the margin', hotkey: 'Mod+Alt+N', keywords: 'marginalia side note aside annotate beside line comment jot', icon: 'alignRight', editor: true,
    when: () => getState().canEdit,
    run: ({ view, path }) => { if (view && path && !isPrivatePath(path)) void import('./margins').then((m) => m.writeInMargin(view, path)); },
  },
];
