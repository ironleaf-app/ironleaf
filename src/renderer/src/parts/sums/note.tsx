// Working numbers, answers typed with =, graphs and solving: what it adds to a note's sheet and to a note's menu.

import { lazy } from 'react';
import { runCommand } from '../../state/commands';
import type { NotePart, NotePlace } from '../types';

const Strip = lazy(() => import('./Strip'));

export const sumsNote: NotePart = {
  // While a note is written its numbers are written as they are let go, so there is nothing to keep.
  Above: (at: NotePlace) => (/\d[^\n]{0,24}<!--/.test(at.text) && (at.mode === 'reading' || !at.canEdit) ? <Strip {...at} /> : null),
  menu: ({ canEdit }) => (canEdit ? { page: [{ label: 'Make a number work', icon: 'sum', run: () => runCommand('sums:number') }] } : {}),
};
