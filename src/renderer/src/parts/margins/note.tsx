// Notes in the margin: what they add to a note's sheet and its menu.

import { lazy } from 'react';
import { runCommand } from '../../state/commands';
import type { NotePart, NotePlace } from '../types';

const Beside = lazy(() => import('./Beside'));

export const marginsNote: NotePart = {
  Over: (at: NotePlace) => (at.isPrivate || at.mode === 'source' ? null : <Beside {...at} />),
  menu: ({ canEdit }) => (canEdit ? { put: [{ label: 'Write in the margin', icon: 'alignRight', hint: 'Ctrl+Alt+N', run: () => runCommand('margin-note') }] } : {}),
};
