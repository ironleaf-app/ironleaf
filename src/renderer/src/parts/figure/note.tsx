// Figures: what they add to a note's menu.

import { runCommand } from '../../state/commands';
import type { NotePart } from '../types';

export const figureNote: NotePart = {
  menu: ({ canEdit }) => (canEdit ? { page: [{ label: 'Add a drawing', icon: 'flow', run: () => runCommand('figure:add') }] } : {}),
};
